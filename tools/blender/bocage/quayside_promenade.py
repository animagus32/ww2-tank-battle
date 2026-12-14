"""Close-range materials and details for the public quay, in Blender metres."""
import math
import random

import bpy
import numpy as np

from geometry import MATERIALS, Part
from mathutils import Vector


def granite_paving():
    """Bake colour and relief from the same periodic field of hand-dressed setts."""
    material = MATERIALS['Harbour granite']
    size, span, courses = 1024, 4.8, 17
    axis = (np.arange(size) + .5) / size
    x, y = np.meshgrid(axis, axis)
    rng = np.random.default_rng(886)

    def noise(freq):
        field = rng.uniform(-1, 1, (freq, freq))
        sx, sy = x*freq, y*freq
        i, j = sx.astype(int), sy.astype(int)
        u, v = sx-i, sy-j
        u, v = u*u*(3-2*u), v*v*(3-2*v)
        return ((1-v)*((1-u)*field[j,i]+u*field[j,(i+1)%freq])
                + v*((1-u)*field[(j+1)%freq,i]+u*field[(j+1)%freq,(i+1)%freq]))

    cloud = noise(7)
    chip = noise(68)
    gravel = rng.normal(0, 1, x.shape)
    # Displace both sides of each joint together. Tiles meet at the image edges.
    xx = (x + .0028*noise(12) + .0016*noise(39) + .0008*chip)*span
    yy = (y + .0046*noise(4) + .0026*noise(16) + .0013*noise(57)) % 1 * span
    edges = np.r_[0, np.cumsum(rng.uniform(.85, 1.15, courses))]
    edges *= span/edges[-1]
    height = np.zeros_like(x)
    face = np.zeros_like(x)
    tint = np.zeros((*x.shape, 3))
    for j in range(courses):
        row = (yy >= edges[j]) & (yy < edges[j+1])
        widths = rng.uniform(.65, 1.42, rng.integers(13,17))
        ends = np.r_[0, widths.cumsum()] * span / widths.sum()
        u = (xx[row] + rng.uniform(0, span)) % span
        i = np.searchsorted(ends[1:], u)
        v = yy[row] - edges[j]
        half_w, half_h = (ends[i+1]-ends[i])*.5, (edges[j+1]-edges[j])*.5
        r = rng.uniform(.038,.078,len(widths))[i]
        # Neighbouring blocks tip independently in the bed, leaving small diagonal joints.
        u = u + (v-half_h)*rng.uniform(-.126,.126,len(widths))[i]
        v = v + (u-ends[i]-half_w)*rng.uniform(-.065,.065,len(widths))[i]
        dx, dy = abs(u-ends[i]-half_w)-(half_w-r), abs(v-half_h)-(half_h-r)
        dist = r + .009*chip[row] - np.hypot(np.maximum(dx,0),np.maximum(dy,0))-np.minimum(np.maximum(dx,dy),0)
        bevel = np.clip((dist-.004)/.035,0,1)
        bevel = np.sqrt(bevel*(2-bevel))
        surface = np.clip((dist-.002)/.011,0,1)
        crown = np.clip(1-((v-half_h)/half_h)**2,0,1)
        level = rng.uniform(.015,.031,len(widths))[i]
        lean = rng.uniform(-.026,.026,len(widths))[i]*(u-ends[i]-half_w)
        height[row] = bevel*level + (.0065*crown+lean)*surface
        face[row] = surface
        warm, light = rng.normal(0,1,len(widths))[i], rng.normal(0,7.5,len(widths))[i]
        tint[row] = np.array([157,150,142])+light[:,None]+warm[:,None]*[6,1,-4]
    flecks = noise(149)
    hairline = .64*chip+.36*noise(27)
    height += face*(.0018*chip+.0008*flecks-.0019*(hairline>.56))
    surface_rgb = tint + (7.8*cloud+8.0*chip+5.2*flecks+2.8*gravel)[...,None]
    sand = np.array([136,126,113])+(10*chip+6.3*gravel)[...,None]
    rgb = sand*(1-face[...,None])+surface_rgb*face[...,None]
    # Shallow occlusion survives grazing views where individual normal texels minify.
    rgb *= (.87+.13*np.clip(height/.025,0,1))[...,None]
    gx = (np.roll(height,-1,1)-np.roll(height,1,1))*size/(2*span)
    gy = (np.roll(height,-1,0)-np.roll(height,1,0))*size/(2*span)
    normals = np.dstack((-gx,-gy,np.ones_like(x)))
    normals /= np.linalg.norm(normals,axis=2,keepdims=True)

    nodes, links = material.node_tree.nodes, material.node_tree.links
    bs = nodes.get('Principled BSDF')
    for label, pixels, space in [('River granite and sand',rgb/255,'sRGB'),
                                 ('Dressed granite shoulders',normals*.5+.5,'Non-Color')]:
        img = bpy.data.images.new(label, width=size, height=size, alpha=False)
        img.colorspace_settings.name = space
        rgba = np.ones((size,size,4),np.float32)
        rgba[:,:,:3] = np.clip(pixels,0,1)
        img.pixels.foreach_set(rgba.ravel())
        img.pack()
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = img
        if space == 'sRGB':
            links.new(tex.outputs['Color'],bs.inputs['Base Color'])
        else:
            normal = nodes.new('ShaderNodeNormalMap')
            normal.inputs['Strength'].default_value = .90
            links.new(tex.outputs['Color'],normal.inputs['Color'])
            links.new(normal.outputs['Normal'],bs.inputs['Normal'])
    material['tile_size'] = span


def quay_courses(p, ax, ay, bx, by):
    # UVs are laid in courses parallel to the embankment; the street bends into the hall.
    n = math.ceil((bx-ax)/3)
    for k in range(n):
        x0, x1 = ax+(bx-ax)*k/n, ax+(bx-ax)*(k+1)/n
        y0, y1 = ay+(by-ay)*k/n, ay+(by-ay)*(k+1)/n
        p.shape([(x0,y0-24,0),(x1,y1-24,0),(x1,y1,0),(x0,y0,0)],[(0,1,2,3)],'Harbour granite')


def dress_paving_uvs(obj):
    layer = obj.data.uv_layers.active
    for poly in obj.data.polygons:
        mat = obj.data.materials[poly.material_index]
        if mat.name != 'Harbour granite':
            continue
        for li in poly.loop_indices:
            x,y,_ = obj.data.vertices[obj.data.loops[li].vertex_index].co
            layer.data[li].uv = ((x+.9*math.sin(y*.14))/mat['tile_size'],
                (y-.12*x+1.65*math.sin(x*.071)+.33*math.sin(y*.17+x*.12))/mat['tile_size'])


def lime_tree(coll,x,y,h,seed):
    """A crown of forked twigs with folded, cordate leaves and gaps to the sky."""
    p, rng = Part(), random.Random(seed)
    origin = Vector((x,y,0))
    fork = origin+Vector((.26,-.11,h*.35))
    p.tube(origin,fork,.38,.24,'Bark umber',11)
    shades = ('Leaf shade','Leaf olive','Leaf linden','Leaf honey','Leaf silver')

    def spray(root,heading,length,rise,light):
        axis = Vector((math.cos(heading),math.sin(heading),rise))
        side = Vector((-axis.y,axis.x,0))
        tip = root+axis*length
        p.tube(root,tip,.022,.007,'Bark twig',5)
        for k in range(1,7):
            along = k/7
            for flip in (-1,1):
                base = root+axis*(length*along)
                out = (axis*rng.uniform(.03,.80)+side*flip).normalized()
                width = Vector((-out.y,out.x,rng.uniform(-.45,.45)))
                size = rng.uniform(.135,.215)*(1.12-.23*along)
                leaf = base+out*size*.06
                mid = leaf+out*size*.55
                mid.z += rng.uniform(-.018,.038)
                end = leaf+out*size*1.38
                end.z -= size*rng.uniform(.20,.85)
                w = width*size*rng.uniform(.58,.79)
                notch = leaf+out*size*.17
                ridge = mid+Vector((0,0,size*.17))
                outline = [leaf,notch-out*size*.20+w*.54,notch+w*.83,mid+w,
                           mid+out*size*.36+w*.66,mid+out*size*.63+w*.27,end,
                           mid+out*size*.61-w*.32,mid+out*size*.33-w*.70,mid-w,notch-w*.82,
                           notch-out*size*.18-w*.48]
                j = min(4,max(0,round(light+rng.uniform(-1.75,1.15))))
                n=len(outline)
                left,right=ridge+width*.006,ridge-width*.006
                p.shape(outline+[left,right],[(i,(i+1)%n,n if i<6 else n+1) for i in range(n)],
                        shades[j],range(n))
                # The midrib shares both blade edges, including in the shadow pass.
                p.shape([leaf,left,end,right],[(0,1,2),(0,2,3)],shades[min(j+1,4)])

    leader=origin+Vector((.46,.19,h*.67))
    p.tube(fork,leader,.248,.103,'Bark umber',10)
    for k in range(14):
        a = k*2.40+rng.uniform(-.29,.29)
        dx,dy = math.cos(a),math.sin(a)
        radius = h*rng.uniform(.24,.49)
        top = h*(1.27-radius/h*.99)
        elbow = fork+Vector((dx*radius*.40,dy*radius*.40,(top-fork.z+origin.z)*.54))
        end = origin+Vector((dx*radius,dy*radius,top))
        pit=fork.lerp(leader,.03+.66*((k*7)%13)/12)
        p.tube(pit,elbow,.15 if k<5 else .11,.082,'Bark umber',8)
        p.tube(elbow,end,.102,.045,'Bark umber',7)
        # Dark interior sprays sit back from the visible leaf tips.
        for u in range(5):
            crown=elbow.lerp(end,.62+.07*u)+Vector((rng.uniform(-.55,.55),rng.uniform(-.55,.55),rng.uniform(.44,1.05)))
            p.oval(crown,(rng.uniform(.65,1.04),rng.uniform(.73,1.13),rng.uniform(.38,.64)),
                   'Leaf olive' if u%2 else 'Leaf shade',9,5)
        for j in range(5):
            ang = a+rng.uniform(-1.65,1.65)
            start = elbow.lerp(end,.34+j*.15)
            length = rng.uniform(.85,1.72)
            dest = start+Vector((math.cos(ang)*length,math.sin(ang)*length,rng.uniform(-.6,.84)))
            p.tube(start,dest,.053,.019,'Bark twig',6)
            for i in range(7):
                heading = ang+(-1 if i%2 else 1)*rng.uniform(.40,1.46)
                shoot = dest.lerp(start,i*.10)
                spray(shoot,heading,rng.uniform(.54,.93),rng.uniform(-.72,.78),
                      2.2+(dest.z/h-.8)*2-.5*math.cos(heading))
    # Older waterside trees lean over the towpath toward the light. Drooping fans
    # hang below the main crown, leaving irregular windows between the boughs.
    for arm,azimuth in enumerate((-.25,-.94,-1.78,.27)):
        direction=Vector((math.cos(azimuth),math.sin(azimuth),0))
        knee=origin+direction*h*.25+Vector((0,0,h*(.57+.025*arm)))
        wrist=origin+direction*h*.55+Vector((0,0,h*(.72+.025*arm)))
        p.tube(fork,knee,.154,.109,'Bark umber',9)
        p.tube(knee,wrist,.110,.061,'Bark umber',8)
        for k in range(7):
            a=azimuth+(k-3)*.38
            dest=wrist+Vector((math.cos(a)*1.52,math.sin(a)*1.52,-.35+.43*math.sin(k)))
            p.tube(wrist,dest,.052,.023,'Bark twig',6)
            for j in range(7):
                shoot=dest.lerp(wrist,j*.10)
                b=a+(-1 if j%2 else 1)*rng.uniform(.32,1.41)
                spray(shoot,b,rng.uniform(.61,.99),rng.uniform(-.64,.32),2.25)
    obj=p.finish('Linden / articulated boughs and leaves',coll)
    return obj


def wicker(p,x,y,z,r,h,flowers,rng):
    n=14
    def ring(radius,at):
        return [(x+radius*math.cos(math.tau*i/n),y+radius*.81*math.sin(math.tau*i/n),z+at) for i in range(n)]
    p.rings([ring(r*.71,0),ring(r,h)],'Wicker shade')
    for j in range(7):
        t=(j+.5)/7
        rad=r*(.71+.29*t)
        p.rings([ring(rad+.006,h*t),ring(rad+.013,h*t+.018)],'Reed straw')
    for i in range(n):
        a=math.tau*i/n
        p.tube((x+.72*r*math.cos(a),y+.59*r*math.sin(a),z),
               (x+r*math.cos(a),y+.82*r*math.sin(a),z+h),.014,.012,'Wicker shade',5)
    for side in (-1,1):
        pts=[(x+r*.80*math.cos(t*math.pi/8),y+side*r*.38,z+h+r*.82*math.sin(t*math.pi/8)) for t in range(9)]
        p.rod(pts,.022,'Reed straw',5)
    if flowers:
        bouquet(p,x,y,z+h,r,flowers,rng)


def bouquet(p,x,y,z,r,color,rng):
    for j in range(23):
        a=rng.uniform(0,math.tau)
        spread=r*math.sqrt(rng.random())
        u,v=x+spread*math.cos(a),y+spread*math.sin(a)
        t=z+r*rng.uniform(.28,1.19)
        base=(x+.24*(u-x),y+.24*(v-y),z-.07)
        p.tube(base,(u,v,t),.011,.005,'Leaf olive',4)
        dx,dy=.09*math.cos(a),.09*math.sin(a)
        p.shape([(u-dx,v-dy,t-.10),(u-dy*.48,v+dx*.48,t-.04),
                 (u+dx,v+dy,t+.013),(u+dy*.48,v-dx*.48,t-.06)],[(0,1,2),(0,2,3)],'Leaf linden')
        for k in range(3):
            bx,by,bz=u+rng.uniform(-.04,.04),v+rng.uniform(-.04,.04),t+rng.uniform(0,.07)
            rr=rng.uniform(.036,.062)
            for i in range(5):
                b=(i+.5)*math.tau/5
                p.shape([(bx,by,bz),(bx+rr*math.cos(b-.48),by+rr*math.sin(b-.48),bz+.021),
                         (bx+rr*1.10*math.cos(b),by+rr*1.10*math.sin(b),bz+.031),
                         (bx+rr*math.cos(b+.48),by+rr*math.sin(b+.48),bz+.021)],[(0,1,2,3)],color if k!=2 else ('Shell pink' if color=='Geranium' else 'Awning cream'))
            centre=[(bx+.018*math.cos(i*math.tau/5),by+.018*math.sin(i*math.tau/5),bz+.019) for i in range(5)]
            p.shape(centre,[(0,1,2,3,4)],'Produce')


def linen_awning(p,f,w,idx):
    # Canvas sags away from the wall rail. Rounded scallops follow the loose hem.
    colors=(('Rose canvas','Rose canvas','Bleached rose'),('Brick linen','Linen stripe'),
            ('Salmon linen','Salmon linen','Sunlit linen'))[idx]
    width=w-.86
    divisions=16
    for j in range(divisions):
        material=colors[j%len(colors)] if idx==1 else colors[-1] if j in (3,12) else colors[0]
        vertices=[]
        for k in range(5):
            v=k/4
            for l in range(5):
                u=l/4
                scallop=math.sin(math.pi*u)
                vertices.append(((j+u-divisions*.5)*width/divisions,f-.28-v*1.73,
                    3.70-.70*v-.19*math.sin(v*math.pi)-.039*v*scallop))
        faces=[(k*5+i,k*5+i+1,k*5+i+6,k*5+i+5) for k in range(4) for i in range(4)]
        p.shape(vertices,faces,material)
        bottom=[(u,v-.018,z-.072-.15*math.sin(i*math.pi/4)**.65) for i,(u,v,z) in enumerate(vertices[-5:])]
        p.shape(vertices[-5:]+bottom,[(i,i+1,i+6,i+5) for i in range(4)],material)
        x=(j-divisions*.5)*width/divisions
        if j%2==0:
            p.rod([(x,f-.28-v*1.73,3.705-.70*v-.19*math.sin(v*math.pi)) for v in (0,.25,.5,.75,1)],.011,'Canvas seam',5)
    for x in (-width*.49,width*.49):
        p.rod([(x,f-.29,2.27),(x,f-1.22,2.63),(x,f-2,2.99)],.032,'Cast iron',6)
    p.tube((-width/2,f-2,2.96),(width/2,f-2,2.96),.037,.037,'Cast iron',8)


def shopfront(p,f,w,idx,rng):
    paint=('Harbour blue','French sage','Harbour blue')[idx]
    trim=('Window putty','Sage paint','Window putty')[idx]
    depth=f+.90
    p.box((0,depth,1.58),(w-.36,.14,3.16),'Shop interior')
    p.box((0,f+.34,.18),(w-.37,1.18,.32),'Parquet')
    # The centre door is set back into a porch between two display windows.
    door=-.48 if idx!=1 else .58
    p.box((door,f+.35,1.48),(1.25,.11,2.62),paint)
    p.box((door,f+.27,1.91),(.92,.055,1.43),'Bottle glass')
    for z in (1.26,1.94,2.60):
        p.box((door,f+.21,z),(.99,.07,.057),trim)
    p.box((door,f+.20,1.94),(.048,.08,1.42),trim)
    for u in (-.24,.24):
        p.box((door+u,f+.24,.72),(.38,.05,.56),trim)
        p.box((door+u,f+.20,.72),(.30,.044,.46),paint)
    p.tube((door+.47,f+.13,1.06),(door+.47,f+.13,1.35),.027,.028,'Aged brass',8)
    p.box((door,f-.13,.24),(1.39,.98,.115),'Chalk mortar')
    for lo,hi in ((-w*.5+.29,door-.73),(door+.73,w*.5-.29)):
        mid=(lo+hi)*.5; width=hi-lo
        for u in (lo,hi):
            p.box((u,f-.14,1.62),(.13,.21,2.94),paint)
            p.box((u,f-.21,1.60),(.061,.12,2.78),trim)
        p.box((mid,f-.10,.50),(width,.19,.63),paint)
        p.box((mid,f-.16,2.98),(width,.23,.13),paint)
        bays=max(2,round(width/.88))
        for k in range(bays):
            u=lo+(k+.5)*width/bays; bay=width/bays
            p.box((u,f-.216,.49),(bay-.13,.044,.41),trim)
            p.box((u,f-.244,.49),(bay-.21,.036,.34),paint)
            p.box((u,f+.62,1.70),(bay-.07,.09,1.7),'Shelf shadow')
            for tier,z in enumerate((.88,1.53)):
                p.box((u,f+.30,z),(bay-.04,.58,.06),'Honey wood')
                if k%2==tier and idx!=0:
                    wicker(p,u,f+.21,z+.05,bay*.30,.21,None,rng)
                    for j in range(4):
                        p.oval((u+(j-1.5)*.098,f+.20,z+.30),(.12,.10,.084),'Produce',8,4)
                elif idx==0:
                    p.tube((u,f+.22,z+.03),(u,f+.22,z+.33),.11,.14,'Terracotta',10)
                    bouquet(p,u,f+.22,z+.33,.17,'Geranium' if k%2 else 'Ivory petal',rng)
                else:
                    for j in range(3):
                        px=u+(j-1)*.18
                        mat=('Bottle jade','Bottle amber','Bottle glass')[(j+k+tier)%3]
                        p.tube((px,f+.20,z+.035),(px,f+.20,z+.26),.073,.078,mat,9)
                        p.tube((px,f+.20,z+.26),(px,f+.20,z+.31),.078,.034,mat,9)
                        p.tube((px,f+.20,z+.31),(px,f+.20,z+.39),.034,.032,mat,9)
                        p.tube((px,f+.20,z+.14),(px,f+.20,z+.20),.080,.079,'Linen stripe',9)
            p.box((u,f-.13,2.71),(bay-.05,.055,.36),'Bottle glass')
            if k:
                p.box((lo+k*bay,f-.12,1.90),(.047,.085,2.05),trim)
        for z in (.84,2.48,2.93):
            p.box((mid,f-.20,z),(width,.18,.074),trim)
    p.box((0,f-.14,3.25),(w-.31,.31,.46),paint)
    p.box((0,f-.32,3.07),(w-.22,.13,.075),trim)
    for side in (-1,1):
        px=side*w*.35
        wicker(p,px,f-.97,.17,.34,.47,'Ivory petal' if side<0 else 'Geranium',rng)
        if idx!=1:
            wicker(p,px+side*.48,f-.76,.17,.24,.34,None,rng)
    linen_awning(p,f,w,idx)
    return paint


def flower_pail(p,x,y,z,r,h,rng):
    p.tube((x,y,z),(x,y,z+h),r*.76,r,'Weathered zinc',14)
    for t in (.10,.76,.97):
        rt=r*(.76+.24*t)+.012
        p.tube((x,y,z+h*t),(x,y,z+h*t+.024),rt,rt,'Upper sash',14)
    for side in (-1,1):
        p.tube((x+side*r*.96,y-.052,z+h*.73),(x+side*r*.99,y+.052,z+h*.73),.035,.038,'Cast iron',6)
    for k in range(7):
        angle=k*2.4
        u,v=x+.56*r*math.cos(angle), y+.56*r*math.sin(angle)
        top=z+h+r*(1.21 if k==0 else rng.uniform(.61,1.02))
        p.tube((x,y,z+h-.02),(u,v,top),.017,.010,'Leaf olive',5)
        for j in range(11):
            a=j*2.4
            rad=r*.36*math.sqrt(j/11)
            xx,yy=u+rad*math.cos(a),v+rad*math.sin(a)
            zz=top+r*.23*math.cos(j/11*math.pi*.5)
            p.oval((xx,yy,zz),(.055,.053,.046),'Ivory petal' if j%3 else 'Awning cream',7,3)
        for j in range(3):
            a=angle+j*2.1
            dx,dy=math.cos(a)*r*.72,math.sin(a)*r*.72
            p.shape([(u,v,top-.16),(u+dx*.52-dy*.3,v+dy*.52+dx*.3,top-.08),
                     (u+dx,v+dy,top-.13),(u+dx*.52+dy*.3,v+dy*.52-dx*.3,top-.10)],
                    [(0,1,2),(0,2,3)],'Leaf olive')
