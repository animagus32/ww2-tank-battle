"""Ink landscape around Yanxi Ferry. All distances in metres, with Z up."""
import math
import random
from pathlib import Path

from crossings import LOWER_BANK, NORTH_LANE, SOUTH_LANE, UPSTREAM_EAST, UPSTREAM_WEST, WEST_BANK

UPPER_ROAD = UPSTREAM_WEST + UPSTREAM_EAST + NORTH_LANE[1:2]
MIDDLE_ROAD = WEST_BANK + [(-34,-5)]
LOWER_ROAD = LOWER_BANK + SOUTH_LANE[1:2]

# Control points describe the river centre and changing half-width. Below the
# hill bridge the stream opens into a broad shoal, then skirts the south wall.
_STREAM = [(-57,101,6.0),(-62,77,6.2),(-49,55,6.2),(-51,33,8.1),
           (-48.4,12,8.4),(-48,-5,9.0),(-48,-22,8.0),(-40,-35,6.0),
           (-24,-43.5,5.7),(-4,-48.5,8.4),(12,-49,8.7),(30,-50,7.6),
           (49,-52,7.2),(69,-58,6.5),(95,-57,7.5),(118,-64,7.0)]


def _catmull(points, divisions):
    result=[]
    for k in range(len(points)-1):
        a,b,c,d=points[max(0,k-1)],points[k],points[k+1],points[min(k+2,len(points)-1)]
        for j in range(divisions):
            t=j/divisions
            result.append(tuple(.5*(2*q+(-p+r)*t+(2*p-5*q+4*r-s)*t*t+
                                   (-p+3*q-3*r+s)*t*t*t) for p,q,r,s in zip(a,b,c,d)))
    return result+[points[-1]]


RIVER=_catmull(_STREAM,5)
BACKWATER=_catmull([(-32,-40,2.7),(-38,-47,3.2),(-40,-56,4.7),
                    (-29,-64,5.6),(-12,-69,6.0),(-5,-78,6.8),
                    (-10,-88,8.7),(-16,-99,9.5),(-8,-111,10.8),
                    (12,-118,12.5),(29,-122,13.0),(46,-134,13.8),
                    (54,-151,13.0),(48,-169,13.7),(58,-189,14.0)],5)


def _segments(points):
    rows=[]
    for a,b in zip(points,points[1:]):
        dx,dy=b[0]-a[0],b[1]-a[1]
        rows.append((a[0],a[1],dx,dy,1/(dx*dx+dy*dy),
                     a[2] if len(a)>2 else 0,
                     b[2]-a[2] if len(a)>2 else 0))
    return rows


_RIVER_SEGMENTS=_segments(RIVER)
_BACKWATER_SEGMENTS=_segments(BACKWATER)
_ROUTES=[_segments(road) for road in (UPPER_ROAD,MIDDLE_ROAD,LOWER_ROAD)]


def _nearest(x,y,segments):
    best=1e20
    value=0
    for ax,ay,vx,vy,inverse,start,change in segments:
        dx,dy=x-ax,y-ay
        along=min(1,max(0,(dx*vx+dy*vy)*inverse))
        d2=(dx-along*vx)**2+(dy-along*vy)**2
        if d2<best:
            best=d2
            value=start+along*change
    return math.sqrt(best),value


def _smooth(start,end,x):
    t=min(1,max(0,(x-start)/(end-start)))
    return t*t*(3-2*t)


def _bell(x,y,cx,cy,sx,sy):
    return math.exp(-((x-cx)/sx)**2-((y-cy)/sy)**2)


def ground_height(x,y):
    """Continuous drive surface, sampled by both the landscape and the road meshes."""
    # Town, the bridge abutments, and the north gate have level foundations.
    if x>=-34 and -36<=y<=66:
        return .18
    h=.18
    hill=4.0*_bell(x,y,-74,35,25,23)+1.15*_bell(x,y,-40,67,24,10)
    hill+=.5*_bell(x,y,-93,-9,16,23)
    ridge=(9*_bell(x,y,-96,11,10,18)+14*_bell(x,y,-87,49,10,16)+
           10*_bell(x,y,-76,67,13,9)+5*_bell(x,y,-57,79,12,7))
    h+=hill+ridge*(.84+.18*math.sin(.54*x+.18*y)+.11*math.sin(.21*x-.37*y))
    if y<-57:
        # Foreground headlands are beyond the playable routes. Their tree
        # roots and rock ledges follow the same slope as the split stream.
        for cx,cy,sx,sy,rise in [(-37,-82,14,13,7.6),(8,-91,12,16,10.4),
                                 (29,-90,20,9,5.2),(-49,-110,20,16,7.0),
                                 (66,-74,13,12,6.2)]:
            h+=rise*_bell(x,y,cx,cy,sx,sy)*(.77+.16*math.sin(.31*x+.22*y)
                                            +.15*abs(math.sin(.65*x-.28*y)))
    if x<-29 or y<-33 or y>65:
        dist,width=_nearest(x,y,_RIVER_SEGMENTS)
        # Exposed riverbed rises to a cobbled ford along the southern route.
        if dist<width+3:
            h=-2.20+(h+2.20)*_smooth(width-2.6,width+2.3,dist)
            if -71<x<31 and -65<y<-34:
                road,_=_nearest(x,y,_ROUTES[2])
                width_weight=math.exp(-(road/5.5)**4)
                ends=_smooth(-71,-60,x)*(1-_smooth(20,31,x))
                h+=max(0,-1.16-h)*width_weight*ends
    if y<-39 and -62<x<79:
        d,w=_nearest(x,y,_BACKWATER_SEGMENTS)
        if d<w+3:
            cut=-2.25+(h+2.25)*_smooth(w-1.9,w+2.3,d)
            road=_nearest(x,y,_ROUTES[2])[0] if y>-57 else 20
            h+=(cut-h)*_smooth(4.9,7.1,road)
    # Make the ends of the main bridge flush with the approaches.
    for xx in (-60,-36):
        d=math.hypot(x-xx,y+5)
        if d<4:
            h=.18+(h-.18)*_smooth(1.6,4,d)
    return h


def _outside_road(x,y,clearance=6.3):
    return all(_nearest(x,y,r)[0]>clearance for r in _ROUTES)


def _surface_wash(obj,weights,shades):
    """A vertex wash dries into streaks; low areas retain the base paper colour."""
    from studio import linear_color
    mesh=obj.data
    mask=mesh.attributes.new('Pooled mountain ink','FLOAT','POINT')
    mask.data.foreach_set('value',weights)
    mat=mesh.materials[0].copy()
    mat.name=obj.name.removeprefix('GEO-')+' • Brushed wash'
    mesh.materials[0]=mat
    nodes=mat.node_tree.nodes
    join=mat.node_tree.links.new
    base=next(n for n in nodes if n.type=='VALTORGB')
    pigment=nodes.new('ShaderNodeAttribute')
    pigment.attribute_name=mask.name
    fibres=nodes.new('ShaderNodeVectorMath')
    fibres.operation='MULTIPLY'
    fibres.inputs[1].default_value=(.8,.72,.16)
    position=next(n for n in nodes if n.type=='NEW_GEOMETRY')
    join(position.outputs['Position'],fibres.inputs[0])
    drag=nodes.new('ShaderNodeTexNoise')
    drag.inputs['Scale'].default_value=1.22
    drag.inputs['Roughness'].default_value=.81
    drag.inputs['Detail'].default_value=3
    join(fibres.outputs[0],drag.inputs['Vector'])
    tones=nodes.new('ShaderNodeValToRGB')
    for stop,pos,hex_color in zip(tones.color_ramp.elements,(.32,.64),shades):
        stop.position=pos
        stop.color=linear_color(hex_color)
    join(drag.outputs['Fac'],tones.inputs[0])
    tint=nodes.new('ShaderNodeMixRGB')
    join(pigment.outputs['Fac'],tint.inputs[0])
    join(base.outputs['Color'],tint.inputs[1])
    join(tones.outputs['Color'],tint.inputs[2])
    for node in nodes:
        if node.type in {'BSDF_DIFFUSE','EMISSION'}:
            join(tint.outputs[0],node.inputs['Color'])


def _terrain(api):
    # A fine grid along the river keeps the brush-shaped bank silhouettes clean.
    b=api.batch('Landscape','宣岸 • Paper banks and pine slope')
    nx,ny=187,203
    verts=[]
    faces=[]
    for j in range(ny):
        for i in range(nx):
            x=-108+220*i/(nx-1)
            y=-155+246*j/(ny-1)
            z=ground_height(x,y)
            verts.append((x,y,z))
            if i and j:
                p=j*nx+i
                faces.append((p-nx-1,p-nx,p,p-1))
    # A very broad skirt eases down flush with the paper horizon. A cliff at
    # the rectangular grid boundary otherwise casts a ruler-straight shadow.
    border=(list(range(nx))+
            [j*nx+nx-1 for j in range(1,ny)]+
            [nx*(ny-1)+i for i in range(nx-2,-1,-1)]+
            [j*nx for j in range(ny-2,0,-1)])
    previous=border
    for distance in (7,17,32,53,78):
        ring=[]
        for idx in border:
            x,y,z=verts[idx]
            weight=_smooth(0,78,distance)
            ring.append(len(verts))
            verts.append((2+(x-2)*(1+distance/110),-32+(y+32)*(1+distance/123),
                          z*(1-weight)-2.57*weight))
        for k,a in enumerate(previous):
            n=(k+1)%len(previous)
            faces.append((a,ring[k],ring[n],previous[n]))
        previous=ring
    b.mesh(verts,faces,'paper')
    obj=b.finish()
    weights=[]
    for x,y,z in verts:
        # Broken ink on exposed west-facing pine spurs. Flat town and meadow
        # stay pale, so the road and rooftops can take the foreground.
        spine=(.69+.18*math.sin(.36*x+.13*y)+.12*math.sin(.84*x-.31*y))
        weight=_smooth(.22,6.3,z)*spine
        # Pale tea wash connects the small irregular plots between the shops
        # and streets. It dies away at the outer foot of the ramparts.
        edge=min(x+34,94-x,y+36,65-y)
        weight+=_smooth(-5,4,edge)*(.25+.07*math.sin(.29*x+.18*y)+
                                   .055*math.sin(.49*y-.1*x))
        if x<-35 or y<-37:
            # Water deposits a pale silt line well inland of the wet edge.
            delta,w=_nearest(x,y,_RIVER_SEGMENTS if y>-55 else _BACKWATER_SEGMENTS)
            band=math.exp(-((delta-w-2.6)/3.9)**2)
            weight+=.33*band*(.68+.32*math.cos(.39*x-.31*y))
        weights.append(min(.98,weight))
    _surface_wash(obj,weights,('434e44','818977'))
    for face in obj.data.polygons:
        face.use_smooth=True

    _stream_wash(api,RIVER,'砚溪 • Deep water beside the walls',-1.45)
    _stream_wash(api,BACKWATER,'回汀 • Heron pools and the southern reed bend',-1.465)


def _stream_wash(api,course,name,water_level):
    river=api.batch('Landscape',name)
    wverts=[]
    waterfaces=[]
    wash=[]
    across=(-1,-.76,-.38,0,.38,.76,1)
    for i,(x,y,width) in enumerate(course):
        a,c=course[max(i-1,0)],course[min(i+1,len(course)-1)]
        dx,dy=c[0]-a[0],c[1]-a[1]
        norm=math.hypot(dx,dy)
        nx,ny=-dy/norm,dx/norm
        for side in across:
            wverts.append((x+side*nx*(width+1),y+side*ny*(width+1),water_level))
            # Shallow sides reflect the paper sky. Just one bank catches a
            # translucent dark sweep; it changes sides flowing around a bend.
            focus=.40*math.sin(i*.085+.4)
            wash.append(.41+.56*math.exp(-((side-focus)/.63)**2)*
                        (.81+.19*math.cos(i*.13)))
        if i:
            row=len(across)*i
            for j in range(len(across)-1):
                k=row+j
                waterfaces.append((k-len(across),k,k+1,k-len(across)+1))
    river.mesh(wverts,waterfaces,'paper')
    water=river.finish()
    _surface_wash(water,wash,('435e60','81988e'))


def _stroke(batch,xy,widths,heights,mat):
    """Tapered ribbon for a brush mark on a surface."""
    vertices=[]
    faces=[]
    for i,(x,y) in enumerate(xy):
        a=xy[max(0,i-1)]
        c=xy[min(len(xy)-1,i+1)]
        dx,dy=c[0]-a[0],c[1]-a[1]
        norm=math.hypot(dx,dy) or 1
        nx,ny=-dy*widths[i]/norm,dx*widths[i]/norm
        vertices.extend(((x+nx,y+ny,heights[i]),(x-nx,y-ny,heights[i])))
        if i:
            j=i*2
            faces.append((j-2,j-1,j+1,j))
    batch.mesh(vertices,faces,mat)


def _water_marks(api,rng,course):
    wave=api.batch('Landscape','水纹 • Reflections in loose dry strokes')
    for i in range(530):
        j=rng.randrange(1,len(course)-1)
        x,y,width=course[j]
        a,c=course[j-1],course[j+1]
        dx,dy=c[0]-a[0],c[1]-a[1]
        mag=math.hypot(dx,dy)
        dx,dy=dx/mag,dy/mag
        lateral=rng.uniform(-.85,.85)*width
        x-=dy*lateral
        y+=dx*lateral
        if not (-105<x<110 and -145<y<89) or ground_height(x,y)>-1.61:
            continue
        length=rng.uniform(.55,3.2)
        # Sideways broken dashes catch the sky; very few dark marks on open water.
        sx,sy=.91+.13*dx,.09+.27*dy
        pts=[(x,y),(x+.28*length*sx,y+length*sy*.3+.05),
             (x+.67*length*sx,y+length*sy*.72),(x+length*sx,y+length*sy)]
        w=rng.uniform(.025,.080)
        _stroke(wave,pts,[.004,w,.72*w,.003],[-1.426]*4,
                rng.choice(('paper','paper','mist2','mist1')))
    # With sparse long strokes along the outside bends, the channel appears to
    # flow between the small pools of reflected sky instead of a coloured band.
    for anchor in (16,27,39,52,65):
        for line in range(5):
            pts=[]
            heights=[]
            for j in range(anchor,min(anchor+6,len(course)-1)):
                x,y,width=course[j]
                p,n=course[j-1],course[j+1]
                dx,dy=n[0]-p[0],n[1]-p[1]
                length=math.hypot(dx,dy)
                shift=(.47+.061*line)*width*(-1 if anchor%2 else 1)
                xx,yy=x-dy/length*shift,y+dx/length*shift
                if ground_height(xx,yy)>-1.58:
                    break
                pts.append((xx,yy))
                heights.append(-1.423)
            if len(pts)>2:
                ws=[.006+.055*math.sin(math.pi*k/(len(pts)-1)) for k in range(len(pts))]
                _stroke(wave,pts,ws,heights,'mist1' if line in (1,4) else 'paper')
    wave.finish()


def _riparian_willows(api,rng):
    """Gnarled subtropical willows with hanging calligraphic leaf clusters."""
    canopy=api.batch('Landscape','溪柳 • Weeping willow and shoreline brush')
    for idx,(x,y,s) in enumerate([(-68,-25,.84),(-61,12,1.08),(-39,22,.83),
                                  (-57,-36,.82),(-10,-56,.92),(34,-42,.81),
                                  (58,-45,.92),(77,-65,.92)]):
        if not _outside_road(x,y,5.25):
            continue
        z=ground_height(x,y)-.15
        if z<-1.8:
            continue
        def pos(a,b,h):
            return (x+a*s,y+b*s,z+h*s)
        root,knuckle,center=pos(0,0,0),pos(.32,.12,1.15),pos(.21,-.13,2.35)
        canopy.tube(root,knuckle,.38*s,.26*s,'wood',8)
        canopy.tube(knuckle,center,.28*s,.20*s,'charcoal',8)
        for arm in range(7):
            theta=.61*idx+arm*2.40+rng.uniform(-.25,.25)
            dx,dy=math.cos(theta),math.sin(theta)
            w=rng.uniform(1.2,2.65)
            h=rng.uniform(3.10,4.82)
            elbow=pos(dx*w*.45,dy*w*.45,h-.65)
            tip=pos(dx*w,dy*w,h)
            canopy.tube(center,elbow,.17*s,.09*s,'charcoal',6)
            canopy.tube(elbow,tip,.096*s,.028*s,'wood',5)
            for j in range(12):
                t=rng.uniform(.17,1.08)
                side=rng.uniform(-.87,.87)
                tx=dx*w*t-dy*side
                ty=dy*w*t+dx*side
                top=h+rng.uniform(-.26,.18)
                fall=rng.uniform(1.08,2.05)
                points=[pos(tx,ty,top),pos(tx+dx*.30,ty+dy*.30,top-.30),
                        pos(tx+dx*.32+.12,ty+dy*.33,top-.64*fall),
                        pos(tx+dx*.29+.29,ty+dy*.27,top-fall)]
                canopy.line(points,.014*s,'reed',4)
                for blade in range(5):
                    u=(blade+rng.uniform(.08,.92))/5
                    w0=.039*s
                    cx,cy,cz=pos(tx+dx*.26+u*.22,ty+dy*.28,top-fall*u)
                    side_sign=1 if blade%2 else -1
                    ex=cx+(.04+dx*.06-dy*side_sign*.16)*s
                    ey=cy+(dy*.06+dx*side_sign*.16)*s
                    end=(ex,ey,cz-.36*s)
                    canopy.mesh([(cx,cy,cz),((cx+ex)/2+w0,(cy+ey)/2+w0,cz-.14*s),
                                 end,((cx+ex)/2-w0,(cy+ey)/2-w0,cz-.18*s)],
                                [(0,1,2,3)],rng.choice(('jade','jade','reed')))
    canopy.finish()


def _slope_drawing(api,rng):
    brush=api.batch('Landscape','近岑 • Brush lines and shrub stems on the pine ridge')
    for cx,cy,s in [(-94,9,1.1),(-86,30,1),(-90,46,1.2),(-82,55,1.1),
                    (-72,64,.9),(-59,73,.75),(-50,80,.75)]:
        for group in range(7):
            px=cx+rng.uniform(-5,4)*s
            py=cy+rng.uniform(-4,6)*s
            if not _outside_road(px,py,7):
                continue
            for k in range(rng.randint(4,7)):
                xx,yy=px+k*rng.uniform(.11,.24),py+rng.uniform(-.4,.4)
                pts=[]
                h=[]
                length=rng.uniform(1.25,4.8)*s
                for t in (0,.25,.5,.76,1):
                    qx=xx+length*t*.52+.13*math.sin(math.pi*t+.4*k)
                    qy=yy-length*t*.84+.18*math.sin(t*math.pi)
                    pts.append((qx,qy));h.append(ground_height(qx,qy)+.11)
                _stroke(brush,pts,[.01,.085*s,.073*s,.047*s,.006],h,
                        rng.choice(('stone_dark','jade','stone')))
    brush.finish()


def _boulder(batch,x,y,z,rx,ry,h,rng,near=True):
    """Fractured rock built in three irregular rings, with a slanted broken top."""
    # Pick the stone geometry before clipping it to the verge so a change of
    # one road does not move all subsequent clusters in the seeded drawing.
    sides=rng.choice((6,7,8))
    pts=[]
    phi=rng.uniform(0,6.28)
    rings=[(phi+i*math.tau/sides+rng.uniform(-.12,.12),rng.uniform(.77,1.20)) for i in range(sides)]
    slant=rng.uniform(-.24,.24)
    for dz,scale,xb,yb in ((-.17,.74,0,0),(.32,1.0,.04,0),(.82,.74,.13,-.03),(1.0,.39,.18,-.07)):
        for a,k in rings:
            xx,yy=math.cos(a)*rx*k,math.sin(a)*ry*k
            pts.append((x+xx*scale+xb*rx,y+yy*scale+yb*ry,
                        z+h*(dz+slant*math.cos(a)+rng.uniform(-.09,.09))))
    if not _outside_road(x,y,5.65+1.36*max(rx,ry)):
        return
    tone='stone' if near else 'stone_light'
    for l in range(3):
        faces=[(l*sides+i,l*sides+(i+1)%sides,(l+1)*sides+(i+1)%sides,(l+1)*sides+i) for i in range(sides)]
        batch.mesh(pts,faces,(tone if l==1 else ('stone_light' if l==2 else 'stone_dark')))
    batch.mesh(pts,[tuple(range(3*sides,4*sides))],'stone_light')


def _banks(api,rng):
    b=api.batch('Landscape','滩石 • Broken stone bars and fractured ledges')
    for j in range(4,len(RIVER)-4):
        if rng.random()<.57:
            continue
        x,y,width=RIVER[j]
        a,c=RIVER[j-1],RIVER[j+1]
        dx,dy=c[0]-a[0],c[1]-a[1]
        norm=math.hypot(dx,dy)
        dx,dy=dx/norm,dy/norm
        side=rng.choice((-1,1))
        for q in range(rng.randint(3,8)):
            shift=rng.uniform(-4,4)
            off=width+ rng.uniform(-2.4,1.7)
            xx,yy=x+dx*shift-dy*side*off,y+dy*shift+dx*side*off
            if not (-103<xx<107 and -67<yy<82) or not _outside_road(xx,yy,5.6):
                continue
            z=ground_height(xx,yy)
            radius=rng.uniform(.24,1.20)
            _boulder(b,xx,yy,z-.12,radius,radius*rng.uniform(.51,.82),
                     rng.uniform(.18,.68),rng,False)
    for x,y,s in [(-91,0,1.5),(-86,19,1.0),(-93,36,1.5),(-82,48,1.3),
                  (-72,58,1.8),(-61,65,1.8),(-48,77,1.0),(-88,-18,.9)]:
        for i in range(rng.randint(3,6)):
            xx,yy=x+rng.uniform(-4,4),y+rng.uniform(-4,4)
            if not _outside_road(xx,yy):
                continue
            r=rng.uniform(.7,2.2)*s
            _boulder(b,xx,yy,ground_height(xx,yy)-.25*r,r,r*.73,r*.95,rng)
    b.finish()


def _headlands(api,rng):
    stone=api.batch('Landscape','苔矶 • Mossy ledges and river-polished shoals')
    scrub=api.batch('Landscape','丛汀 • Broken shoreline thickets')
    for px,py,extent in [(-38,-79,1.1),(-40,-86,.82),(8,-92,1.55),(21,-93,.88),
                         (-45,-106,1.18),(64,-73,.96),(-63,21,.68),(-74,52,.85)]:
        for k in range(17):
            x=px+rng.uniform(-5.4,5.4)*extent
            y=py+rng.uniform(-3.5,3.5)*extent
            if not _outside_road(x,y,6.2):
                continue
            span=rng.uniform(1.0,3.7)*extent
            z=ground_height(x,y)
            _boulder(stone,x,y,z-.14*span,span,span*rng.uniform(.46,.88),
                     span*rng.uniform(.34,.79),rng)
    for course in (RIVER,BACKWATER):
        for j in range(2,len(course)-2,2):
            x,y,width=course[j]
            a,c=course[j-1],course[j+1]
            dx,dy=c[0]-a[0],c[1]-a[1]
            mag=math.hypot(dx,dy)
            dx,dy=dx/mag,dy/mag
            side=rng.choice((-1,1))
            off=side*(width+rng.uniform(-1.5,2.0))
            xx,yy=x-dy*off,y+dx*off
            if not _outside_road(xx,yy,5.8) or not (-100<xx<107 and -143<yy<82):
                continue
            for q in range(rng.randint(6,12)):
                drift=rng.uniform(-4,4)
                xx2=xx+dx*drift+rng.uniform(-.8,.8)
                yy2=yy+dy*drift+rng.uniform(-.8,.8)
                radius=rng.uniform(.28,1.7)
                _boulder(stone,xx2,yy2,ground_height(xx2,yy2)-radius*.14,
                         radius,radius*.62,radius*.44,rng,False)
            for q in range(rng.randint(7,14)):
                bx=xx-dy*side*rng.uniform(.7,3.1)+rng.uniform(-2,2)
                by=yy+dx*side*rng.uniform(.7,3.1)+rng.uniform(-2,2)
                bz=ground_height(bx,by)
                if bz<-1.7 or not _outside_road(bx,by,7.6):
                    continue
                size=rng.uniform(.45,1.32)
                for twig in range(8):
                    az=rng.uniform(0,math.tau)
                    vx,vy=math.cos(az),math.sin(az)
                    reach=rng.uniform(.32,1.05)*size
                    end=(bx+vx*reach,by+vy*reach,bz+rng.uniform(.38,1.18)*size)
                    scrub.tube((bx,by,bz),end,.033*size,.012,'wood',4)
                    for blade in range(4):
                        w=rng.uniform(.09,.19)*size
                        f=.35+blade*.17
                        mx=bx+(end[0]-bx)*f
                        my=by+(end[1]-by)*f
                        mz=bz+(end[2]-bz)*f
                        sx,sy=(1 if blade%2 else -1)*vy,(1 if blade%2 else -1)*-vx
                        scrub.mesh([(mx,my,mz),(mx+sx*w+vx*w,my+sy*w+vy*w,mz+.07),
                                    (mx+sx*w*2.3+vx*w*1.5,my+sy*w*2.3+vy*w*1.5,mz+.19),
                                    (mx+sx*w-vx*w,my+sy*w-vy*w,mz+.055)],
                                   [(0,1,2,3)],rng.choice(('moss','jade','reed')))
    stone.finish()
    scrub.finish()


def _passing_geese(api):
    flock=api.batch('Landscape','归雁 • Seven wild geese returning to the valley')
    for x,y,z,yaw,tilt,s in [(-24,82,12,.34,.19,1.13),(-21,83.4,12.3,.39,.42,1.08),
                             (-18,84.7,12.5,.35,-.13,1.02),(-15,85.8,12.9,.18,.29,.94),
                             (-13.5,88.4,13.1,.13,-.11,.91),(-12,91.3,13.5,.20,.40,.82),
                             (-9.3,92.1,13.6,.23,.16,.76)]:
        dx,dy=math.cos(yaw),math.sin(yaw)
        def pt(a,b,h):
            return (x+s*(a*dx-b*dy),y+s*(a*dy+b*dx),z+s*h)
        flock.mesh([pt(-.4,0,0),pt(.08,-.13,.05),pt(.60,0,.11),pt(.06,.13,.05)],
                   [(0,1,2,3)],'charcoal')
        for side in (-1,1):
            flock.mesh([pt(-.22,0,0),pt(.13,side*.07,.08),pt(.29,side*.62,.20+tilt*.45),
                        pt(-.27,side*1.13,tilt),pt(-.03,side*.60,.10+tilt*.50)],
                       [(0,1,2,4),(2,3,4)],'charcoal')
    flock.finish()


def _reeds(api,rng):
    batch=api.batch('Landscape','芦花 • Split blades, seed plumes and sedge')
    for px,py in [(-76,-31),(-73,-35),(-70,-48),(-58,-44),(-50,-56),(-44,-43),
                  (-36,-52),(-28,-38),(-23,-57),(-9,-40),(2,-54),(25,-56),(39,-45),
                  (48,-59),(65,-52),(81,-65),(-58,4),(-59,13),(-44,24),(-39,65),
                  (-46,-54),(-35,-60),(-26,-68),(-21,-74),(-12,-76),(1,-79),
                  (-19,-85),(-20,-89),(-24,-100),(-7,-102),(0,-108),
                  (10,-110),(14,-127),(22,-116),(-45,-48),(60,-51)]:
        for clump in range(20):
            cx,cy=px+rng.uniform(-3.2,3.2),py+rng.uniform(-2.0,2.0)
            if not _outside_road(cx,cy,5.4):
                continue
            cz=ground_height(cx,cy)-.1
            if cz< -1.8:
                continue
            h=rng.uniform(.75,2.05)
            for k in range(8):
                az=rng.random()*math.tau
                reach=h*rng.uniform(.22,.75)
                x,y=cx+math.cos(az)*.13,cy+math.sin(az)*.13
                xx,yy=math.cos(az)*reach+.12,math.sin(az)*reach
                w=h*rng.uniform(.013,.033)
                nx,ny=-math.sin(az)*w,math.cos(az)*w
                mid=(x+xx*.39,y+yy*.39,cz+h*.48)
                tip=(x+xx,y+yy,cz+h*rng.uniform(.41,.88))
                batch.mesh([(x,y,cz),(mid[0]+nx,mid[1]+ny,mid[2]),tip,
                            (mid[0]-nx,mid[1]-ny,mid[2])],[(0,1,2,3)],
                           rng.choice(('reed','jade','pale_wood')))
            if clump%2==0:
                tip=(cx+.27,cy+.12,cz+h*1.05)
                batch.tube((cx,cy,cz),tip,.018,.012,'reed',4)
                batch.tube(tip,(tip[0]+.12,tip[1]+.04,tip[2]+.23*h),
                           .038*h,.012,'pale_wood',5)
    batch.finish()


def _pines(api,rng):
    """Use the project's sculpted Huangshan pine mesh templates as ink silhouettes."""
    import importlib.util
    import bpy
    path=Path(__file__).resolve().parents[1]/'xianjing'/'pines.py'
    spec=importlib.util.spec_from_file_location('yanxi_huangshan_pines',path)
    pines=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(pines)
    timber=[api.material(m) for m in ('charcoal','wood','pale_wood')]
    fans=[api.material(m) for m in ('ink','charcoal','jade','roof','roof_light')]
    meshes=[pines._template(seed,timber,fans,distant=True) for seed in (59,102,247)]
    # Each tree remains individually editable; repeated instances share source meshes.
    group=bpy.data.collections.new('苍松 • Wind-bent pine groves')
    api.scene.collection.children.link(group)
    sites=[(-93,-9,1.15),(-91,2,1.5),(-90,13,1.05),(-95,18,.85),(-85,27,1.22),
           (-91,34,1.45),(-80,45,1.38),(-87,50,1.42),(-83,55,1.28),(-76,60,1.0),
           (-74,67,1.2),(-66,67,1.4),(-57,72,.96),(-48,78,.85),(-41,81,.9),
           (-66,24,.85),(-60,28,.80),(-80,-25,.60),(-70,-31,.64),(-61,-15,.72),
           (-38,-80,1.5),(-42,-83,1.2),(-35,-84,.91),(-42,-86,.61),
           (8,-88,1.82),(12,-90,1.42),(15,-93,.96),(3,-85,1.0),(19,-94,.80),
           (-47,-106,1.53),(-42,-108,1.22),(-51,-111,1.04),(64,-75,1.39),(69,-73,.89)]
    for x,y in [(-93.4,16),(-84,41),(-81,48),(-65,67),(-57,71),(26,-88)]:
        for _ in range(4):
            sites.append((x+rng.uniform(-3.7,3.7),y+rng.uniform(-3.2,3.2),rng.uniform(.48,.93)))
    for i,(x,y,s) in enumerate(sites):
        if not _outside_road(x,y,4.7):
            continue
        z=ground_height(x,y)
        az=rng.uniform(-math.pi,math.pi)
        for data in meshes[i%len(meshes)]:
            obj=bpy.data.objects.new('GEO-岸松 %02d • '%(i+1)+data.name,data)
            group.objects.link(obj)
            obj.location=(x,y,z)
            obj.rotation_euler.z=az
            obj.scale=(s,s,s)


class _Massif:
    """A group of jointed peaks; one height function drives rock and wash strokes."""

    def __init__(self, peaks, seed):
        self.peaks=peaks
        self.seed=seed
        self.spurs=[]
        rng=random.Random(seed*17)
        for cx,cy,rx,ry,h in peaks:
            # Jointed shoulders beside an asymmetric summit, in uneven groups.
            for index in range(rng.choice((2,3,4))):
                a=rng.uniform(0,math.tau)
                d=rng.uniform(.16,.53)
                self.spurs.append((cx+rx*d*math.cos(a),cy+ry*d*math.sin(a),
                                   rx*rng.uniform(.23,.46),ry*rng.uniform(.29,.56),
                                   h*rng.uniform(.48,.94),rng.uniform(-.44,.44)))
        self.left=min(x-rx*1.3 for x,y,rx,ry,h in peaks)
        self.right=max(x+rx*1.3 for x,y,rx,ry,h in peaks)
        self.bottom=min(y-ry*1.3 for x,y,rx,ry,h in peaks)
        self.top=max(y+ry*1.3 for x,y,rx,ry,h in peaks)

    def height(self,x,y):
        seed=self.seed
        u=x+1.9*math.sin(.12*y+.04*x+seed)+.9*math.sin(.29*y+.11*x)
        v=y+1.2*math.sin(.10*x-.09*y+seed)
        # Each spur is anisotropic; some sides are long talus fans and others
        # present a broken near-vertical wall of granite beside a cleft.
        first,second=0,0
        for k,(cx,cy,rx,ry,h) in enumerate(self.peaks):
            dx,dy=(u-cx)/rx,(v-cy)/ry
            a=dx+.22*dy*math.cos(k)
            r2=a*a+dy*dy
            if r2>=1:
                continue
            ridge=(1-r2**.48)**(.95+.26*math.cos(k))
            angle=math.atan2(dy,dx)
            fissure=(abs(math.sin(3*angle+1.8*math.sqrt(r2)+k))**.64-.48)
            profile=h*ridge*(1+fissure*.41)
            if profile>first:
                second,first=first,profile
            elif profile>second:
                second=profile
        value=first+.14*second
        for cx,cy,rx,ry,h,tilt in self.spurs:
            if abs(u-cx)>rx*1.4 or abs(v-cy)>ry*1.35:
                continue
            dx,dy=(u-cx)/rx,(v-cy)/ry
            r=abs(dx+tilt*dy)**1.30+abs(dy)**1.44
            if r<1:
                blade=h*(1-r)**1.20
                value=max(value,blade+value*.22)
        undulate=(.54*math.sin(.65*x+.22*y+seed)+.32*math.sin(.20*x-.8*y)
                  +.24*math.sin(1.14*x+.53*y))*min(1,value*.22)
        return value+undulate-1.9


def _ranges(api,rng):
    layers=[
        ('远岫 • Furthest ridge', 'mist3', 'mist2', [
            (-143,122,38,25,34),(-119,122,26,29,39),(-98,117,24,27,35),
            (-73,124,28,29,44),(-49,128,18,26,37),(-24,123,32,24,21),
            (7,133,31,26,36),(29,130,25,24,31),(67,128,32,25,45),
            (99,120,39,26,38),(129,107,31,22,37),(146,95,21,19,30)]),
        ('烟峦 • Mist beyond the pass', 'mist3', 'mist2', [
            (-133,94,32,22,30),(-116,88,22,22,32),(-96,93,27,21,26),
            (-70,100,22,21,32),(-46,106,26,20,23),(13,110,27,20,19),
            (38,108,20,15,26),(59,109,25,21,23),(88,99,25,20,30),
            (111,89,34,21,28),(130,69,29,21,24)]),
        ('山骨 • Pine ridge behind the town', 'mist2', 'stone', [
            (-108,68,20,22,19),(-93,72,17,16,26),(-76,81,18,13,15),
            (-57,91,17,15,18),(-41,96,14,14,12),(43,89,16,15,11),
            (60,89,14,13,14),(77,84,19,14,11),(103,76,19,14,16),
            (116,62,17,17,18)])]
    # East of the city, two distant ridges close the view from the bridge
    # and the market. Their long axes run along the far bank, beyond the map.
    east=[
        ('潮岚 • Far estuary', 'mist3', 'mist2', [
            (256,-155,49,69,63),(257,-89,49,54,60),(268,-67,59,67,44),
            (254,-38,38,53,52),(250,9,42,70,32),(241,45,47,56,42),
            (251,92,52,63,54),(253,142,42,55,61),(248,179,43,62,49),
            (242,226,42,52,65),(254,264,42,60,52)]),
        ('平远 • Haze beyond the towers','mist3','mist2',[
            (182,-110,32,46,31),(190,-64,36,49,45),(183,-32,29,45,31),
            (179,18,39,49,25),(182,65,34,53,38),(178,109,31,50,29),
            (176,164,34,47,41),(193,208,42,61,47)])]
    for n,(name,base,shading,peaks) in enumerate(layers+east):
        li=n%3
        part=api.batch('Landscape',name)
        mountain=_Massif(peaks,13+17*li)
        step=2.6 if n>=3 else 1.35
        nx=max(2,round((mountain.right-mountain.left)/step))
        ny=max(2,round((mountain.top-mountain.bottom)/step))
        vert,faces=[],[]
        ids={}
        def point(i,j):
            key=(i,j)
            if key not in ids:
                x=mountain.left+i*(mountain.right-mountain.left)/nx
                y=mountain.bottom+j*(mountain.top-mountain.bottom)/ny
                ids[key]=(x,y,mountain.height(x,y))
            return ids[key]
        # Reuse vertices so the skyline remains clean in silhouette and the
        # transition at each hill foot is irregular instead of a rectangular card.
        vertex_ids={}
        for i in range(nx):
            for j in range(ny):
                corners=((i,j),(i+1,j),(i+1,j+1),(i,j+1))
                coords=[point(*k) for k in corners]
                if max(p[2] for p in coords)<.15:
                    continue
                face=[]
                for k,p in zip(corners,coords):
                    if k not in vertex_ids:
                        vertex_ids[k]=len(vert)
                        vert.append(p)
                    face.append(vertex_ids[k])
                faces.append(face)
        part.mesh(vert,faces,base)
        rock=part.finish()
        if rock:
            weights=[]
            fog=[]
            for x,y,z in vert:
                # Each spine divides into one inked face and one pale face.
                dx=mountain.height(x+.55,y)-mountain.height(x-.55,y)
                dy=mountain.height(x,y+.55)-mountain.height(x,y-.55)
                side=min(1,max(.04,.39+.42*dx-.19*dy))
                weights.append((.14+.86*side)*_smooth(.15,7,z))
                # Let the bottom disappear in meandering banks of mist. The
                # height is measured on the mesh, not a camera-facing card.
                drift=(1.1*math.sin(.10*x-.055*y)+.8*math.sin(.19*x+.064*y+li))
                fog.append(_smooth(.85+drift,8.8+drift+2.2*(2-li),z)*
                           (.76,.88,.99)[li])
            pig=(('b5bcb5','d1d2c5'),('85948f','b1bcb0'),('42514c','839389'))[li]
            _surface_wash(rock,weights,pig)
            rock.visible_shadow=False
            attr=rock.data.attributes.new('谷雾 • Valley mist','FLOAT','POINT')
            attr.data.foreach_set('value',fog)
            tree=rock.data.materials[0].node_tree
            surface=next(n for n in tree.nodes if n.type=='OUTPUT_MATERIAL')
            pigment=surface.inputs['Surface'].links[0].from_socket
            blend=tree.nodes.new('ShaderNodeMixShader')
            air=tree.nodes.new('ShaderNodeBsdfTransparent')
            density=tree.nodes.new('ShaderNodeAttribute')
            density.attribute_name=attr.name
            tree.links.new(density.outputs['Fac'],blend.inputs[0])
            tree.links.new(air.outputs[0],blend.inputs[1])
            tree.links.new(pigment,blend.inputs[2])
            tree.links.new(blend.outputs[0],surface.inputs['Surface'])
            for face in rock.data.polygons:
                face.use_smooth=True

        # "Hemp fibre" lines are pooled in small fans. Following the actual slope
        # keeps each stroke attached when viewing the range from a new camera.
        hatch=api.batch('Landscape',name+' • 皴')
        for cx,cy,rx,ry,h in peaks:
            for q in range(4 if li<2 else 6):
                theta=rng.uniform(math.pi*.98,math.pi*1.93)
                spread=rng.uniform(.12,.22)
                for s in range(rng.randint(3,7)):
                    a=theta+s*spread*.16
                    start=rng.uniform(.20,.48)
                    length=rng.uniform(.18,.44)
                    pts=[]
                    heights=[]
                    for t in (0,.21,.43,.66,.83,1):
                        r=start+length*t
                        bend=.10*math.sin(5*t+q)*t
                        xx=cx+rx*r*math.cos(a+bend)
                        yy=cy+ry*r*math.sin(a+bend)
                        zz=mountain.height(xx,yy)
                        if zz<=7.0:
                            break
                        pts.append((xx,yy))
                        heights.append(zz+.13)
                    if len(pts)>2:
                        w=rng.uniform(.072,.19)
                        ws=[w*(.16+.84*math.sin(math.pi*k/(len(pts)-1))**.72)
                            for k in range(len(pts))]
                        _stroke(hatch,pts,ws,heights,shading)
        hatch.finish()
        if li>0:
            ridge_trees=api.batch('Landscape',name+' • 崖松')
            for cx,cy,rx,ry,h in peaks:
                for k in range(15):
                    xx=cx+rng.uniform(-.70,.55)*rx
                    yy=cy+rng.uniform(-.62,.14)*ry
                    zz=mountain.height(xx,yy)
                    if zz<6:
                        continue
                    tall=rng.uniform(.68,1.75)*(1.0 if li==2 else .80)
                    dye='stone_dark' if li==2 else 'mist1'
                    ridge_trees.tube((xx,yy,zz-.12),(xx-.14,yy,zz+tall),
                                    tall*.054,tall*.021,dye,4)
                    for m in range(4):
                        at=.34+.16*m
                        sgn=1 if m%2 else -1
                        r=tall*(.55-.27*at)
                        top=zz+tall*at
                        ridge_trees.mesh([(xx-.1,yy,top),(xx+sgn*r,yy+.08,top+.08),
                                         (xx+sgn*r*1.2,yy,top+.22*tall),
                                         (xx+sgn*r*.58,yy-.15,top+.27*tall)],
                                        [(0,1,2,3)],dye)
            ridge_trees.finish()


def _scroll(api):
    """A real rolled edge: continuous spiral section, deckled lip and layered end."""
    b=api.batch('Landscape','展卷 • Curl of xuan paper at the entrance')
    cx,cy=-97,-36
    length=35
    verts=[]
    faces=[]
    sections=38
    turns=65
    # Paper enters from the inner sheet at x ~ -92 and curls up toward the left.
    # At the first turn both value and tangent approach the flat ground gently.
    for j in range(sections+1):
        u=j/sections
        yy=cy+(u-.5)*length
        bend=.50*math.sin(u*math.tau*.8)-.9*(u-.5)
        edgefade=.72+.28*math.sin(math.pi*u)**.5
        for i in range(turns+1):
            angle=i/turns*math.tau*1.37
            radius=(2.82-1.48*i/turns)*edgefade
            xx=cx+bend-.13*(yy-cy)-radius*math.sin(angle)
            zz=.27+radius*(1-math.cos(angle))+.28*i/turns
            verts.append((xx,yy,zz))
            if i and j:
                k=j*(turns+1)+i
                faces.append((k-turns-2,k-turns-1,k,k-1))
    # The inward-facing revolution has aged in the binding; the broad front
    # remains light. Their overlap reads as rolled paper even from the high shot.
    for band,shade in ((range(0,28),'plaster'),(range(28,42),'sand'),
                       (range(42,65),'pale_wood')):
        selected=[face for i,face in enumerate(faces) if i%turns in band]
        b.mesh(verts,selected,shade)
    for j in (0,sections):
        pts=[verts[j*(turns+1)+i] for i in range(turns+1)]
        b.line(pts,.068,'wood',5)
        sign=-1 if j==0 else 1
        x,y,_=pts[0]
        z=1.96
        ax,ay=-.13*sign,sign
        b.tube((x,y-.12*sign,z),(x+ax*.75,y+ay*.75,z),.44,.43,'wood',12)
        b.tube((x+ax*.75,y+ay*.75,z),(x+ax*1.16,y+ay*1.16,z),
               .51,.45,'pale_wood',12)
    # Feather the flat lip toward the tank. It climbs just off the surrounding sheet.
    right=[verts[j*(turns+1)] for j in range(sections+1)]
    lip=[]
    lipfaces=[]
    for j,(x,y,z) in enumerate(right):
        endx=x+4.4+.14*math.sin(y*1.3)+.075*math.sin(y*3.53)
        lip.extend(((x,y,z),(endx,y,ground_height(endx,y)+.027)))
        if j:
            k=j*2
            lipfaces.append((k-2,k-1,k+1,k))
    b.mesh(lip,lipfaces,'paper')
    b.finish()


def build_landscape(api):
    """Build the river valley and paper scroll in the new scene."""
    rng=random.Random(194405)
    _terrain(api)
    _ranges(api,rng)
    _banks(api,rng)
    _reeds(api,rng)
    _headlands(api,rng)
    _water_marks(api,rng,RIVER)
    _water_marks(api,rng,BACKWATER)
    _riparian_willows(api,rng)
    _slope_drawing(api,rng)
    _pines(api,rng)
    _scroll(api)
    _passing_geese(api)
