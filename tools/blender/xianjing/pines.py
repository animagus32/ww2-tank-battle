"""Wind-pruned Huangshan pines, built from tapered limbs and needle-bearing shoots."""

import json
import math
import random

import bpy
from mathutils import Vector


UP = Vector((0, 0, 1))
EAST = Vector((1, 0, 0))
TAU = math.tau


class MeshPart:
    def __init__(self):
        self.verts = []
        self.faces = []
        self.paint = []

    def face(self, indices, material):
        self.faces.append(indices)
        self.paint.append(material)

    def make(self, name, materials, smooth):
        data = bpy.data.meshes.new(name)
        data.from_pydata(self.verts, [], self.faces)
        for material in materials:
            data.materials.append(material)
        data.polygons.foreach_set("material_index", self.paint)
        if smooth:
            data.polygons.foreach_set("use_smooth", [True] * len(self.faces))
        data.update()
        return data


def _bark(name, dark, light, dry=False):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*light, 1)
    mat.use_nodes = True
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs["Roughness"].default_value = 0.91
    tex = nodes.new("ShaderNodeTexCoord")
    vec = nodes.new("ShaderNodeVectorMath")
    vec.operation = 'MULTIPLY'
    vec.inputs[1].default_value = (4.2, 4.2, 1.5)
    link(tex.outputs['Object'], vec.inputs[0])
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 6
    noise.inputs["Detail"].default_value = 3.1
    noise.inputs["Roughness"].default_value = .74
    link(vec.outputs[0], noise.inputs['Vector'])
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = .29
    ramp.color_ramp.elements[0].color = (*dark, 1)
    ramp.color_ramp.elements[1].position = .67
    ramp.color_ramp.elements[1].color = (*light, 1)
    link(noise.outputs["Fac"], ramp.inputs[0])
    link(ramp.outputs[0], shader.inputs["Base Color"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = .33
    bump.inputs["Distance"].default_value = .01 if dry else .022
    if dry:
        link(noise.outputs["Fac"], bump.inputs["Height"])
    else:
        # Thin dark seams separate elongated scales on the mature bark.
        edges = nodes.new("ShaderNodeTexVoronoi")
        edges.feature = 'DISTANCE_TO_EDGE'
        edges.inputs["Scale"].default_value = 2.8
        rough_scale = nodes.new("ShaderNodeVectorMath")
        rough_scale.operation = 'SCALE'
        rough_scale.inputs["Scale"].default_value = .12
        link(noise.outputs["Color"], rough_scale.inputs[0])
        warped = nodes.new("ShaderNodeVectorMath")
        warped.operation = 'ADD'
        link(vec.outputs[0], warped.inputs[0])
        link(rough_scale.outputs[0], warped.inputs[1])
        link(warped.outputs[0], edges.inputs["Vector"])
        plate = nodes.new("ShaderNodeValToRGB")
        plate.color_ramp.elements[0].position = .01
        plate.color_ramp.elements[0].color = (.20,.17,.15,1)
        plate.color_ramp.elements[1].position = .10
        plate.color_ramp.elements[1].color = (.95,.92,.87,1)
        link(edges.outputs["Distance"], plate.inputs[0])
        shaded = nodes.new("ShaderNodeMixRGB")
        shaded.blend_type = 'MULTIPLY'
        shaded.inputs[0].default_value = .63
        link(ramp.outputs[0], shaded.inputs[1])
        link(plate.outputs[0], shaded.inputs[2])
        link(shaded.outputs[0], shader.inputs["Base Color"])
        link(plate.outputs[0], bump.inputs["Height"])
    link(bump.outputs[0], shader.inputs["Normal"])
    return mat


def _needle_material(name, color):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = .73
    # Needle undersides admit a small amount of warm transmitted sunlight.
    translucent = nodes.new("ShaderNodeBsdfTranslucent")
    translucent.inputs[0].default_value = (color[0] * 1.38, color[1] * 1.17, color[2], 1)
    mixer = nodes.new("ShaderNodeMixShader")
    mixer.inputs[0].default_value = .14
    link(bsdf.outputs[0], mixer.inputs[1])
    link(translucent.outputs[0], mixer.inputs[2])
    link(mixer.outputs[0], next(n for n in nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
    return mat


def _direction(radians):
    return Vector((math.cos(radians), math.sin(radians), 0))


def _ringframe(tangent):
    other = UP if abs(tangent.z) < .92 else EAST
    side = tangent.cross(other).normalized()
    return side, tangent.cross(side).normalized()


def _limb(part, points, widths, sides, rng, material=0, subdivisions=1):
    """Loft a continuous tapered tube with persistent asymmetric bark ribs."""
    pts = [Vector(p) for p in points]
    path = []
    for i in range(len(pts)-1):
        p0, p1 = pts[max(0, i-1)], pts[i]
        p2, p3 = pts[i+1], pts[min(len(pts)-1, i+2)]
        for j in range(subdivisions):
            t = j/subdivisions
            pos = .5 * (2*p1 + (-p0+p2)*t + (2*p0-5*p1+4*p2-p3)*t*t
                        + (-p0+3*p1-3*p2+p3)*t*t*t)
            path.append((pos, widths[i]*(1-t) + widths[i+1]*t))
    path.append((pts[-1], widths[-1]))
    first = len(part.verts)
    angles = [TAU*i/sides + rng.uniform(-.11,.11)/max(1, sides/7) for i in range(sides)]
    ribs = [rng.uniform(.80, 1.17) for _ in angles]
    forward = (path[1][0]-path[0][0]).normalized()
    side, across = _ringframe(forward)
    for i, (point, r) in enumerate(path):
        forward = (path[min(len(path)-1, i+1)][0]-path[max(0, i-1)][0]).normalized()
        side = (side - forward*side.dot(forward)).normalized()
        across = forward.cross(side)
        for j, a in enumerate(angles):
            twist = a + i*.044
            part.verts.append(point + (side*math.cos(twist) + across*math.sin(twist))*r*ribs[j])
        if i:
            row = first+i*sides
            for j in range(sides):
                nxt = (j+1)%sides
                part.face((row-sides+j, row-sides+nxt, row+nxt, row+j), material)
    row = first + (len(path)-1)*sides
    part.face(tuple(row+i for i in range(sides)), material)


def _spray(part, start, axis, length, shade, rng):
    """Paired needles along last year's shoot, broad near the base, silver at light."""
    axis = axis.normalized()
    side, cross = _ringframe(axis)
    count = rng.randint(18, 26)
    turn = rng.uniform(0, TAU)
    for j in range(count):
        t = (j+rng.random())/count
        node = start+axis*(length*t) + UP*(.043*t*t)
        ang = turn+j*2.40+rng.uniform(-.31,.31)
        radial = side*math.cos(ang) + cross*math.sin(ang)
        pair_side = axis.cross(radial)
        base = (radial*rng.uniform(.42, .85) + axis*rng.uniform(.50, .90)).normalized()
        nl = rng.uniform(.115,.215)*(.89+.31*math.sin(math.pi*t))
        for sign in (-1,1):
            aim = (base + sign*pair_side*rng.uniform(.055,.19)).normalized()
            tip = node + aim*nl
            tip.z -= nl*.13
            mid = node + aim*nl*.42 + radial*.014
            spread = pair_side*rng.uniform(.005,.009)
            i = len(part.verts)
            part.verts.extend((node, mid-spread, tip, mid+spread))
            tone = shade if rng.random() < .83 else max(0, min(4, shade+rng.choice((-1,1))))
            part.face((i,i+1,i+2,i+3), tone)


def _distant_tuft(part, center, axis, width, shade, rng):
    """Irregular scalloped sprays for pines smaller than a few dozen screen pixels."""
    side = Vector((-axis.y, axis.x, 0)).normalized()
    first = len(part.verts)
    part.verts.extend((center-UP*.085, center+UP*.12))
    for i in range(10):
        a = TAU*i/10
        d = (axis*(math.cos(a)*.39) + side*(math.sin(a)*.23))*width*rng.uniform(.72,1.28)
        part.verts.append(center+d+UP*rng.uniform(-.05,.05))
    for i in range(10):
        p, q = first+2+i, first+2+(i+1)%10
        part.face((first+1,p,q), shade)
        part.face((first,q,p), max(0,shade-1))


def _cone(part, loc, size, rng):
    axis = Vector((rng.uniform(-.28,.28),rng.uniform(-.28,.28),-1)).normalized()
    tx, ty = _ringframe(axis)
    for i in range(32):
        t = (i+.5)/32
        a = i*2.399
        r = math.sin(math.pi*t)**.65*size*.33
        out = tx*math.cos(a) + ty*math.sin(a)
        side = axis.cross(out)
        base = loc + axis*(size*t) + out*r*.65
        first = len(part.verts)
        part.verts.extend((base-side*size*.068, base+side*size*.068,
                           base+axis*.14*size+out*size*.13,
                           base-side*size*.09+axis*.08*size+out*size*.10))
        part.face((first,first+1,first+2,first+3), 2)


def _template(seed, wood_mats, green_mats, distant=False):
    rng = random.Random(seed)
    wood, leaves = MeshPart(), MeshPart()
    path = [(-.04,0,-.12),(.13,-.02,.34),(.09,.05,.83),(-.22,.12,1.39),
            (-.63,.17,2.05),(-.73,.10,2.57),(-.53,.06,3.12),
            (-.64,.09,3.68),(-1.00,.16,4.20),(-1.15,.26,4.74),
            (-1.11,.16,5.26),(-1.41,.23,5.78),(-1.63,.28,6.09)]
    trunk = [Vector((x+rng.uniform(-.065,.065),y+rng.uniform(-.07,.07),z)) for x,y,z in path]
    radii = [.59,.42,.34,.305,.274,.244,.218,.188,.156,.120,.091,.055,.018]
    _limb(wood,trunk,radii,8 if distant else 17,rng,0,2 if distant else 4)
    trunk_end = len(wood.verts)
    # Buttresses arch over a shelf and split into descending rock-seam roots.
    for i in range(9):
        a = (i+rng.uniform(-.25,.25))*TAU/9
        v = _direction(a)
        side = Vector((-v.y,v.x,0))
        reach = rng.uniform(1.12,2.15)
        root = [trunk[1], v*.47+UP*.13,
                v*.85+side*rng.uniform(-.26,.26)+UP*rng.uniform(.05,.21),
                v*reach+side*rng.uniform(-.30,.30)-UP*.12,
                v*(reach+.33)-UP*rng.uniform(.20,.54)]
        _limb(wood,root,[.25,.19,.13,.065,.009],6 if distant else 10,rng,0,2)
        if not distant:
            _limb(wood,[root[2],root[3]+side*.34,root[4]+side*.77],
                  [.076,.044,.006],6,rng,0,3)

    roots_end = len(wood.verts)

    def branch(origin, az, length, thickness, lift, top, fork=False):
        direction = _direction(az)
        side = Vector((-direction.y,direction.x,0))
        swing = rng.uniform(-.46,.46)
        bend = rng.uniform(-.12,.12)
        p1 = origin + direction*(length*.24) + side*swing*.32 - UP*length*(.035+bend)
        p2 = origin + direction*(length*.62) + side*swing + UP*(lift*.24-.09)
        p3 = origin + direction*(length*.83) + side*swing*.73 + UP*(lift*.58)
        end = origin + direction*length + side*swing*.67 + UP*lift
        _limb(wood,[origin,p1,p2,p3,end],
              [thickness, thickness*.81, thickness*.51, thickness*.29, .018],
              6 if distant else 10,rng,0,2)
        # A bare interior stretch makes the crown read as a series of wind-shaped shelves.
        level_tone = rng.choice((1,2,2,3)) if top else rng.choice((1,1,2,2))
        n = max(3,int(length*2.05))
        for j in range(n):
            t = .27 + .70*(j+rng.uniform(.00,.21))/n
            knots = [origin,p1,p2,p3,end]
            spans = (0,.24,.62,.83,1)
            k = next(k for k in range(4) if t<=spans[k+1])
            base = knots[k].lerp(knots[k+1],(t-spans[k])/(spans[k+1]-spans[k]))
            for sign in (-1,1):
                w = (1.0-t*.65) * min(length*.55,1.45)*rng.uniform(.72,1.14)
                twig_dir = _direction(az + sign*rng.uniform(.63,1.25))
                b = base + twig_dir*(w*.53) + UP*rng.uniform(.015,.09)
                tip = base + twig_dir*w + UP*rng.uniform(.16,.35)
                _limb(wood,[base,b,tip],[max(.028,thickness*.27*(1-t*.52)),.026,.009],5,rng,1,1 if distant else 2)
                if distant:
                    _distant_tuft(leaves,tip,twig_dir,rng.uniform(1.15,1.65),level_tone,rng)
                    if j%2==0:
                        _distant_tuft(leaves,b,twig_dir,rng.uniform(1,1.5),level_tone,rng)
                    continue
                for q in range(6):
                    f = rng.uniform(.30,.99)
                    attach = (base.lerp(b,f*2) if f<.5 else b.lerp(tip,(f-.5)*2))
                    qdir = _direction(az+sign*.62+rng.uniform(-.95,.95))
                    tend = attach + qdir*rng.uniform(.14,.38)+UP*rng.uniform(.044,.18)
                    _limb(wood,[attach,tend],[.014,.005],4,rng,1)
                    tone = max(0,min(4,level_tone+rng.choice((-1,0,0,0,1))))
                    _spray(leaves,tend,qdir+UP*rng.uniform(.40,1.3),rng.uniform(.16,.30),tone,rng)
                    if q%2==0:
                        bud = _direction(az + sign*.85+rng.uniform(-1.65,1.65))
                        _spray(leaves,tend,bud+UP*rng.uniform(.32,.96),rng.uniform(.14,.26),tone,rng)
                if rng.random()<.14:
                    _cone(wood,b,rng.uniform(.095,.145),rng)
        if not fork and length>1.75:
            # The larger boughs fork a second time past the bare heel. The two
            # adjacent fans form a broken shelf, with uneven edges and open sky.
            sign = rng.choice((-1,1))
            branch(p1.lerp(p2,rng.uniform(.25,.58)), az+sign*rng.uniform(.51,.96),
                   length*rng.uniform(.61,.84), thickness*.57, lift*rng.uniform(.64,1.10), top, True)
        if distant:
            _distant_tuft(leaves,end,direction,1.45,level_tone,rng)
        else:
            for q in range(6):
                tuft = _direction(az+rng.uniform(-1.20,1.2)) + UP*rng.uniform(.42,1.12)
                _spray(leaves,end,tuft,rng.uniform(.16,.28),level_tone,rng)

    # Older long limbs emerge at different heights rather than repeated concentric whorls.
    levels = [(3,.13,3.48,.58),(4,3.36,3.10,.64),(5,5.18,2.73,.48),
              (6,2.28,2.87,.62),(7,.64,2.6,.46),(7,4.14,2.1,.61),
              (8,5.73,2.12,.39),(9,2.82,1.99,.42),(9,1.37,1.53,.48),
              (10,4.31,1.81,.52),(11,.40,1.23,.42),(11,2.91,1.29,.46),
              (12,5.12,.86,.25),(12,1.89,.73,.34)]
    for idx, az, length, lift in levels:
        branch(trunk[idx],az+rng.uniform(-.31,.31),length*rng.uniform(.89,1.10),
               min(radii[idx]*.78,.040+length*.041),lift,idx>=9)
    # Sun-bleached dead spur below the living branches.
    _limb(wood,[trunk[4],trunk[4]+Vector((.08,-.69,-.13)),
                trunk[4]+Vector((.28,-1.06,.05)),trunk[4]+Vector((.39,-1.13,.23))],
          [.115,.069,.038,.008],7,rng,2,2)
    label = ('Crag' if distant else 'Old pine')+' '+str(seed)
    timber = wood.make(label+' • wood and cones', wood_mats, True)
    timber['first_root_vertex'] = trunk_end
    timber['end_root_vertex'] = roots_end
    return (timber,
            leaves.make(label+' • pine sprays', green_mats, distant))


def _groves(scene, parent, green, bark, sites):
    """Plant dense groves on the actual rock mesh; reject cliff faces and convex peaks."""
    rng = random.Random(18291)
    woods = bpy.data.collections.new("山林 | Sheltered mountain forest")
    parent.children.link(woods)
    # Valley-aligned coordinates, measured on the range meshes in terrain.py.
    east, north = (.8882,.45945), (-.45945,.8882)
    def world(s,d):
        return east[0]*s+north[0]*d,east[1]*s+north[1]*d
    def hit(obj,x,y):
        ok,p,n,_ = obj.ray_cast(Vector((x,y,130)),Vector((0,0,-1)))
        if ok:
            return p.z,abs(n.z)
        return None
    palette = [_needle_material('山林 | '+name,rgb) for name,rgb in (
        ('Juniper shade',(.018,.030,.023)),('Cool yew',(.026,.045,.036)),
        ('Pine green',(.033,.052,.035)),('Evergreen oak',(.040,.060,.038)),
        ('Bronzed tips',(.055,.073,.043)))] + [bark]
    for m in palette[:-1]:
        bs=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        bs.inputs['Specular IOR Level'].default_value=.19
    downland = 0

    def crown(mesh,x,y,z,height,kind,tone):
        # Small crooked trunks carry sparse limbs. Each terminal spray is a fan
        # of separate blades with sky between the shoots even along the skyline.
        base=Vector((x,y,z))
        phase=rng.uniform(0,TAU)
        prevailing=Vector((math.cos(phase),math.sin(phase),0))
        lean=prevailing*(height*rng.uniform(.07,.22))
        def stem(p,q,r0,r1):
            t=(q-p).normalized()
            u,v=_ringframe(t)
            a=len(mesh.verts)
            for point,r in ((p,r0),(q,r1)):
                mesh.verts.extend([point+u*r,point+(-u*.5+v*.866)*r,point+(-u*.5-v*.866)*r])
            for j in range(3):
                n=(j+1)%3
                mesh.face((a+j,a+n,a+3+n,a+3+j),5)
        def spray(at,direction,width,reach,shade):
            # The needle sprays bow on two planes. Slivers of open sky between
            # the fanned blades keep small trees from reading as opaque blobs.
            dx,dy=direction.x,direction.y
            cross=Vector((-dy,dx,0))
            for i in range(6):
                v=(i-2.5)/2.5+rng.uniform(-.18,.18)
                root=at+direction*(reach*rng.uniform(0,.46))
                tip=root+direction*(reach*rng.uniform(.52,1.03))+cross*(v*width)
                tip.z+=reach*(rng.uniform(.14,.75)+.15*abs(v))
                belly=root.lerp(tip,.42)
                belly.z+=reach*.08
                offset=cross*width*rng.uniform(.13,.26)
                a=len(mesh.verts)
                mesh.verts.extend((root,belly-offset,tip,belly+offset))
                mesh.face((a,a+1,a+2,a+3),shade)
        kink=base+UP*(height*.47)+lean*.28
        apex=base+UP*(height*.89)+lean
        stem(base-UP*height*.055,kink,height*.037,height*.024)
        stem(kink,apex,height*.027,height*.007)
        boughs=(5,6,7)[kind]
        for j in range(boughs):
            t=.29+.62*j/(boughs-1)
            attach=(base.lerp(kink,t/.47) if t<.47 else kink.lerp(apex,(t-.47)/.44))
            az=phase+j*2.404+rng.uniform(-.46,.46)
            direct=_direction(az)
            breadth=(.39,.49,.42)[kind]
            radius=height*breadth*(1.12-.50*t)*rng.uniform(.78,1.12)
            elbow=attach+direct*radius*.46-UP*height*rng.uniform(.015,.055)
            end=elbow+direct*radius*.54+UP*height*rng.uniform(.044,.10)
            stem(attach,elbow,height*.020,height*.010)
            stem(elbow,end,height*.012,height*.005)
            for k in range(5):
                d=_direction(az+(-1 if k%2 else 1)*rng.uniform(.16,1.02))
                start=elbow.lerp(end,rng.uniform(.04,1))
                reach=height*rng.uniform(.10,.17)
                p=start+d*reach*.42+UP*reach*.14
                stem(start,p,height*.006,height*.003)
                shade=max(0,min(4,tone+rng.choice((-1,0,0,1))))
                spray(p,d,height*rng.uniform(.077,.145),reach,shade)
    # The lowland trees share editable native meshes. A few thousand individually
    # sized trees then cost just a point cloud per slope and three dozen small meshes.
    source=bpy.data.collections.new('Forest library | 小乔木枝型')
    variants=3
    for kind in range(3):
        for tone in range(5):
            for v in range(variants):
                index=(kind*5+tone)*variants+v
                mesh=MeshPart()
                crown(mesh,0,0,0,1,kind,tone)
                name='Grove sapling %02d'%index
                ob=bpy.data.objects.new(name,mesh.make(name,palette,False))
                source.objects.link(ob)
    graph=bpy.data.node_groups.new('分株 | Native grove instances','GeometryNodeTree')
    graph.interface.new_socket(name="Geometry",in_out='INPUT',socket_type='NodeSocketGeometry')
    graph.interface.new_socket(name="Geometry",in_out='OUTPUT',socket_type='NodeSocketGeometry')
    nodes=graph.nodes
    link=graph.links.new
    group_in=nodes.new('NodeGroupInput')
    group_out=nodes.new('NodeGroupOutput')
    plants=nodes.new('GeometryNodeCollectionInfo')
    plants.inputs['Collection'].default_value=source
    plants.inputs['Separate Children'].default_value=True
    plants.inputs['Reset Children'].default_value=True
    inst=nodes.new('GeometryNodeInstanceOnPoints')
    inst.inputs['Pick Instance'].default_value=True
    link(group_in.outputs['Geometry'],inst.inputs['Points'])
    link(plants.outputs['Instances'],inst.inputs['Instance'])
    link(inst.outputs['Instances'],group_out.inputs['Geometry'])
    for attr,kind,socket in [('form','INT','Instance Index'),('turn','FLOAT_VECTOR','Rotation'),('growth','FLOAT_VECTOR','Scale')]:
        field=nodes.new('GeometryNodeInputNamedAttribute')
        field.data_type=kind
        field.inputs['Name'].default_value=attr
        link(field.outputs['Attribute'],inst.inputs[socket])
    def sapling(rows,x,y,z,height,kind,tone):
        variant=(kind*5+tone)*variants+rng.randrange(variants)
        rz=rng.uniform(-math.pi,math.pi)
        rows.append(((x,y,z),variant,(0,0,rz),(height*rng.uniform(.80,1.12),height*rng.uniform(.81,1.13),height)))
    def finish(rows,label,count):
        if not count:
            return
        geo=bpy.data.meshes.new(label+' • sites')
        geo.from_pydata([r[0] for r in rows],[],[])
        geo.attributes.new('form','INT','POINT').data.foreach_set('value',[r[1] for r in rows])
        for i,attr in [(2,'turn'),(3,'growth')]:
            geo.attributes.new(attr,'FLOAT_VECTOR','POINT').data.foreach_set('vector',[v for r in rows for v in r[i]])
        geo.update()
        ob=bpy.data.objects.new('GEO-'+label,geo)
        woods.objects.link(ob)
        mod=ob.modifiers.new('Forest canopy','NODES')
        mod.node_group=graph
        ob['Planted crowns']=count

    ranges=sorted((o for o in scene.objects if 'Distant folded watershed' in o.name),key=lambda o:o.name)
    for index,obj in enumerate(ranges):
        rows=[]
        count=0
        sampled=set()
        ds=[v.co.x*north[0]+v.co.y*north[1] for v in obj.data.vertices]
        center=(max(ds)+min(ds))*.5
        width=(max(ds)-min(ds))/4.70
        for _ in range(25):
            s=rng.uniform(-center*.61,center*.69)
            d=center+rng.uniform(-.88,-.08)*width
            px,py=world(s,d)
            site=hit(obj,px,py)
            if not site or site[1]<.43:
                continue
            gx,gy=world(s+3.3,d+.7)
            g=hit(obj,gx,gy)
            if g and site[0]-g[0]>4.4:
                continue
            hw=rng.uniform(4.1,9.6)*(1+.20*index)
            dep=hw*rng.uniform(.42,.91)
            species=rng.choices((0,1,2),(4,4,2))[0]
            shade=rng.choices((0,1,2,3),(1,4,5,2))[0]
            for _ in range(rng.randint(28,46)):
                xx,yy=world(s+rng.gauss(0,hw*.62),d+rng.gauss(0,dep*.62))
                ground=hit(obj,xx,yy)
                if not ground or ground[1]<.49:
                    continue
                key=round(xx/1.12),round(yy/1.12)
                if key in sampled:
                    continue
                sampled.add(key)
                size=rng.uniform(1.05,2.96)*(.73+.34*ground[1])
                kind=species if rng.random()<.80 else rng.randrange(3)
                tone=max(0,min(4,shade+rng.choice((-1,0,0,0,1))))
                sapling(rows,xx,yy,ground[0]-.08,size,kind,tone)
                count+=1
        finish(rows,'Distant forest canopy %02d'%(index+1),count)
        downland+=count

    gorge=next((o for o in scene.objects if 'split batholiths and granite needles' in o.name),None)
    count=0
    if gorge:
        rows=[]
        sampled=set()
        for (sx,sy,sz),_ in sites:
            d=sx*north[0]+sy*north[1]
            if not 30<d<76:
                continue
            # Prefer lateral shoulder shelves several metres below the bare crown.
            for _ in range(80):
                t=rng.uniform(0,TAU)
                r=rng.uniform(1.4,7.2)
                x,y=sx+r*math.cos(t),sy+r*math.sin(t)
                g=hit(gorge,x,y)
                if not g or g[1]<.63 or not sz-19<g[0]<sz-2.5:
                    continue
                key=round(x/.95),round(y/.95)
                if key in sampled:
                    continue
                sampled.add(key)
                sapling(rows,x,y,g[0]-.07,rng.uniform(.73,1.55),rng.choice((0,1,1,2)),rng.choice((1,1,2,2,3)))
                count+=1
        finish(rows,'Ravine shoulder woodland',count)
    woods['Planted crowns']=downland+count


def build(scene, extra_sites=None):
    """Add grounded summit trees and linked crag stands; scale 1 is a six-metre pine."""
    wood_mats = [_bark("松皮 | Iron bark", (.036,.021,.015),(.201,.138,.084)),
                 _bark("松梢 | Copper shoots",(.065,.032,.015),(.25,.124,.047),True),
                 _bark("枯木 | Weathered wood",(.089,.063,.042),(.32,.246,.149),True)]
    green_mats = [_needle_material("松针 | "+label,c) for label,c in (
        ("Deep interior",(.017,.033,.020)),("Blue-black",(.027,.057,.039)),
        ("Old needles",(.051,.098,.058)),("Sun side",(.081,.145,.073)),
        ("Spring tips",(.137,.202,.090)))]
    forest = bpy.data.collections.new("崖松 | Wind-pruned pines")
    scene.collection.children.link(forest)
    near = bpy.data.collections.new("近景 | Summit trees")
    far = bpy.data.collections.new("远景 | Crag stands")
    forest.children.link(near)
    forest.children.link(far)
    large = [_template(i,wood_mats,green_mats) for i in (117,762)]
    small = [_template(i,wood_mats,green_mats,True) for i in (83,49,719)]

    summit = next((o for o in scene.objects if 'continuous granite spine' in o.name), None)
    ledgestone = next((o for o in scene.objects if 'broken ledgestone' in o.name), None)
    rocks = [o for o in (summit,ledgestone) if o]

    def stone_height(x,y,default):
        hits = []
        for obj in rocks:
            hit, position, _, _ = obj.ray_cast(Vector((x,y,9)), Vector((0,0,-1)))
            if hit:
                hits.append(position.z)
        return max(hits,default=default)

    def planted_timber(mesh, site, scale, turn):
        # Conform only the root flare and roots to the local rock shelf. The
        # overlying branches and needles keep their original joint positions.
        wood = mesh.copy()
        ca,sa = math.cos(turn),math.sin(turn)
        first,end = wood['first_root_vertex'],wood['end_root_vertex']
        for vert in list(wood.vertices)[first:end]:
            lx,ly,lz = vert.co
            radius = math.hypot(lx,ly)
            weight = max(0,min(1,(radius-.24)/.49))
            if weight <= 0:
                continue
            wx = site[0]+(lx*ca-ly*sa)*scale
            wy = site[1]+(lx*sa+ly*ca)*scale
            surface = stone_height(wx,wy,site[2])
            # A few bark ridges break the ground plane near the buttress.
            # Root ends dive into the crevice as the rock falls away.
            embed = .045+.087*min(1,radius/1.5)+.042*math.sin(3.8*math.atan2(ly,lx))
            vert.co.z += weight*((surface-site[2])/scale-embed)
        wood.update()
        return wood

    def plant(name, prototype, site, scale, turn, group):
        base = bpy.data.objects.new(name,None)
        group.objects.link(base)
        base.empty_display_type = 'PLAIN_AXES'
        base.empty_display_size = .25
        if group == near and rocks:
            surface = stone_height(site[0],site[1],site[2])
            site = (site[0],site[1],surface)
            prototype = (planted_timber(prototype[0],site,scale,turn),prototype[1])
        base.location = (site[0],site[1],site[2]-.135*scale)
        base.rotation_euler.z = turn
        base.scale = (scale,scale,scale)
        for mesh,suffix in zip(prototype,("Branches","Needles")):
            obj = bpy.data.objects.new("GEO-"+name+" • "+suffix,mesh)
            group.objects.link(obj)
            obj.parent = base

    # Lower eastern ledge is nearest to the camera: keep the path sight line open.
    hero_sites = [
        ("迎风 | West elder",(-10,-5,.52),1.13,.09,large[0]),
        ("听雨 | East sentinel",(9.6,1.5,.72),.73,2.84,large[1]),
        ("姊妹 | North sister",(-8.2,5.8,.38),.66,1.92,large[1]),
        ("石隙 | Ridge sapling",(5.4,-17.5,-2.5),.28,2.24,large[0]),
        ("矮松 | Path dwarf",(-4.2,-12.7,-1.75),.54,.67,large[1])]
    for label,site,scale,turn,proto in hero_sites:
        plant(label,proto,site,scale,turn,near)
    if extra_sites is None:
        extra_sites = json.loads(scene.get('xianjing_rock_pine_sites','[]'))
    rng = random.Random(2521)
    for i,(site,scale) in enumerate(extra_sites):
        valley_depth = -.45945*site[0]+.8882*site[1]
        if valley_depth>28:
            if i%6:
                continue
            scale *= .68
            plant(f"山松 {i+1:03d}",rng.choice(small),site,scale,rng.uniform(-math.pi,math.pi),far)
        else:
            plant(f"山松 {i+1:03d}",rng.choice(large),site,scale,rng.uniform(-math.pi,math.pi),near)
    _groves(scene, forest, green_mats, wood_mats[0], extra_sites)
    return forest
