"""Timber shop bays on the tram street and repairs to the tiled roofs.

Use the existing window grid, stone sills and three-metre shop modules.
All dimensions are in the Blender map's axes, before the glTF conversion.
"""
import math


class Front:
    """A side elevation. Depth is measured out from the masonry."""

    def __init__(self, part, wall, side):
        self.part, self.wall, self.side = part, wall, side

    def point(self, y, z, depth):
        return self.wall + self.side * depth, y, z

    def box(self, y, z, depth, width, height, thickness, paint):
        self.part.box(self.point(y, z, depth), (thickness, width, height), paint)

    def facing(self, y, z, depth, width, height, paint, tilt=0):
        # Thin appliqués, louvre blades and painted lines share one outward face.
        self.part.shape([self.point(y + a*width/2, z + b*height/2, depth - b*tilt)
                         for a, b in [(-1,-1),(1,-1),(1,1),(-1,1)]],
                        [(0,1,2,3) if self.side > 0 else (3,2,1,0)], paint)

    def shutter(self, y, z, paint, closed=False):
        # The open leaf sits alongside the old window. A closed pair covers it.
        width = 1.68 if closed else .68
        depth = .23 if closed else .11
        self.box(y, z, depth, width, 1.85, .12, 'Bark')
        self.facing(y, z, depth+.067, width-.11, 1.72, 'Shade')
        for j in range(10):
            self.facing(y, z-.735+j*.163, depth+.114, width-.17, .135, paint, .039)
        for dz in (-.88, 0, .88):
            self.box(y, z+dz, depth+.105, width, .09, .105, paint)
        if closed:
            self.box(y, z, depth+.113, .093, 1.83, .116, 'Cedar')

    def shop(self, y, paint, goods):
        """Replace an existing ground-floor window visually, retaining its sill inside."""
        self.box(y, 1.55, .21, 2.73, 2.69, .36, 'Bark')
        self.facing(y, 1.65, .406, 2.49, 1.46, 'Shade')
        self.facing(y, 2.56, .408, 2.48, .32, 'Paper' if goods=='tea' else 'Glass')
        for yy in (-1.27, 1.27):
            self.box(y+yy, 1.54, .411, .155, 2.63, .185, paint)
            self.box(y+yy, .45, .418, .225, .42, .24, 'Granite')
        for z in (.95, 2.35, 2.80):
            self.box(y, z, .45, 2.67, .09, .18, 'Cedar')
        for j in range(-3, 4):
            self.box(y+j*.303, 2.56, .435, .052, .37, .069, 'Bark')
        if goods=='door':
            for s in (-1,1):
                yy = y+s*.574
                self.box(yy, 1.30, .48, 1.104, 2.00, .107, paint)
                self.facing(yy, .822, .55, .89, .82, 'Bark')
                self.facing(yy, .822, .575, .71, .66, 'Cedar')
                self.facing(yy, 1.81, .55, .89, .80, 'Glass')
                for a in [-1,1]:
                    self.box(yy+a*.16, 1.81, .57, .052, .86, .07, 'Bark')
                self.box(yy, 1.81, .57, .95, .054, .07, 'Bark')
                self.box(y+s*.151, 1.20, .595, .078, .29, .075, 'Ochre')
            return

        for j in range(-2,3):
            self.facing(y+j*.442, .60, .417, .397, .48, paint)
        self.box(y, 1.00, .535, 2.8, .105, .38, 'Cedar')
        self.box(y, 1.59, .50, 2.34, .082, .217, 'Bark')
        # Merchandise is modelled in the recess behind the timber counter.
        for row in range(2):
            bottom=1.055+row*.58
            for i in range(5):
                yy=y+(i-2)*.437
                k=(i+3*row)%5
                ink=['Rust','Tea','Cedar','Bone','Drab'][k]
                if goods=='rice':
                    h=.31+.021*k
                    sack='Bone' if k%2 else 'Mortar'
                    self.part.tube(self.point(yy,bottom,.544),self.point(yy,bottom+h,.544),
                                   .176,.131,sack,7)
                    self.part.tube(self.point(yy,bottom+h,.544),self.point(yy,bottom+h+.085,.544),
                                   .052,.115,'Cedar',7)
                    self.box(yy,bottom+.17,.696,.084,.089,.039,'Red')
                elif goods=='tea':
                    h=.26+k*.046
                    self.box(yy,bottom+h/2,.536,.30,h,.22,ink)
                    self.box(yy,bottom+h,.536,.34,.056,.25,'Ochre')
                    self.facing(yy,bottom+h/2,.657,.12,.152,'Paper')
                elif goods=='books':
                    for side in [-1,1]:
                        h=.31+.04*((k+side)%5)
                        self.box(yy+.098*side,bottom+h/2,.505,.18,h,.18,ink if side>0 else 'Steel')
                        self.facing(yy+.098*side,bottom+h-.065,.612,.168,.04,'Bone')
                elif i!=4:
                    for j in range(2+k%2):
                        self.box(yy+.218,bottom+.058+j*.116,.52,.418,.11,.21,
                                 [ink,'Bone','Steel'][j])

    def awning(self, y, length, paint, rolled=False):
        reach=.62 if rolled else 1.14
        self.box(y,3.08,.22,length+.19,.21,.46,'Bark')
        self.box(y,3.15,.455,length+.22,.065,.082,'Ochre')
        self.part.tube(self.point(y-length/2,2.76,reach),self.point(y+length/2,2.76,reach),
                       .138,.138,paint,9)
        for s in [-1,1]:
            yy=y+s*(length/2-.13)
            self.part.rod([self.point(yy,3.07,.37),self.point(yy,2.76,reach),
                           self.point(yy,2.46,.43)],.037,'Iron',5)
        pitch=math.atan2(.29,reach-.27)
        count=13 if length>4 else 7
        for i in range(count):
            width=length/count
            yy=y-length/2+(i+.5)*width
            color='Bone' if i%2 else paint
            self.part.box(self.point(yy,2.97,(reach+.27)/2),
                          (math.hypot(reach-.27,.29),width,.061),color,(0,self.side*pitch,0))
            if not rolled:
                self.box(yy,2.71,reach+.125,width,.21,.049,color)
                self.facing(yy,2.632,reach+.16,width,.039,'Ochre')
        if rolled:
            for dy in [-.35,.35]:
                self.part.tube(self.point(y+dy*length-.05,2.76,reach),
                               self.point(y+dy*length+.05,2.76,reach),.155,.155,'Bone',9)

    def lantern(self, y):
        self.box(y,3.17,.52,.072,.085,1.06,'Iron')
        self.box(y,3.04,.91,.029,.32,.029,'Iron')
        self.part.oval(self.point(y,2.59,.91),(.216,.216,.36),'Red',10,5)
        for z in (2.26,2.92):
            self.part.tube(self.point(y,z-.057,.91),self.point(y,z+.057,.91),.145,.145,'Ochre',8)
        self.box(y,2.10,.91,.057,.246,.057,'Red')

    def enamel(self, api, y, letter, color):
        self.box(y,1.84,.086,.834,1.18,.217,'Ink')
        self.facing(y,1.84,.22,.786,1.13,'Bone')
        self.facing(y,1.84,.241,.67,1.01,color)
        start=len(self.part.vertices)
        api.letters(self.part,letter,*self.point(y,1.84,.26),.518,'Bone',along=True)
        if self.side<0:
            # Reverse reading direction and winding together for the west face.
            for i in range(start,len(self.part.vertices)):
                x,yy,z=self.part.vertices[i]
                self.part.vertices[i]=(x,2*y-yy,z)

    def washing(self,y):
        # Keep the sagging line attached to two brackets above the balcony.
        for dy in [-2.17,2.17]:
            self.box(y+dy,6.19,.57,.075,.08,1.15,'Bark')
        def line(dy):
            return 6.02+.17*(dy/2.17)**2
        self.part.rod([self.point(y+d,line(d),1.07) for d in [-2.17,-1,0,1,2.17]],.021,'Iron',4)
        for offset,w,h,color in [(-1.39,.62,.83,'Bone'),(-.52,.82,1.02,'Steel'),(.84,.54,.78,'Paper')]:
            pts=[]
            for j in range(7):
                d=offset+w*(j/6-.5)
                pts.extend([self.point(y+d,line(d)+.028,1.07),
                            self.point(y+d,line(d)-h+.039*(j%2),1.14+.085*math.sin(j*2))])
            faces=[(i,i+1,i+3,i+2) for i in range(0,12,2)]
            self.part.shape(pts,faces if self.side>0 else [f[::-1] for f in faces],color)


def entrance(p,x,front,trim):
    """Inset the existing two door leaves under the main shop sign."""
    for side in [-1,1]:
        dx=x+side*.54
        for z,h in [(.83,.86),(2.08,.97)]:
            p.box((dx,front-.304,z),(.82,.079,h),'Bark')
            p.box((dx,front-.351,z),(.69,.053,h-.145),trim)
        for dy in [-.365,.365]:
            p.box((dx+dy,front-.335,1.504),(.055,.049,2.31),'Cedar')
        xx=x+side*1.25
        p.box((xx,front-.227,.421),(.43,.592,.453),'Mortar')
        p.box((xx,front-.292,2.72),(.445,.591,.232),'Granite')
        # A narrow lattice and small window transom beneath the striped awning.
        xx=x+side*10.9*.316
        for dy in [-.37,.37]:
            p.box((xx+dy,front-.171,1.525),(.053,.063,1.13),trim)
        p.box((xx,front-.168,1.19),(1.53,.062,.074),trim)
        p.box((xx,front-.168,1.84),(1.53,.062,.074),trim)
    p.box((x,front-.485,2.992),(2.695,.212,.28),'Bark')
    p.box((x,front-.612,2.992),(2.421,.062,.13),'Ochre')
    p.box((x,front-.659,2.965),(.346,.182,.358),'Granite')


def roof(p,x,y,d,h,style):
    """Roof height follows map.roof's 1.9 m rise above the wall head."""
    half=d/2
    angle=math.atan2(1.9,half)
    def surface(dy):
        return h+1.9*(1-abs(dy)/half)
    def tile(dx,dy,w,length,thick,paint,offset=.18):
        p.box((x+dx,y+dy,surface(dy)+offset),(w,length,thick),paint,
              (-math.copysign(angle,dy),0,0))

    # Capped ridge ends and a narrow lead seam at one verge.
    for side in [-1,1]:
        start=(x+side*4.77,y,h+2.08)
        end=(x+side*5.88,y,h+2.32)
        p.tube(start,end,.154,.233,'Eaves',7)
        p.tube(end,(end[0]+side*.086,y,end[2]),.243,.243,'Mortar',7)
    tile(-4.96,-half*.5,.114,math.hypot(half,1.9),.084,'Mortar',.188)

    if style%3==0:
        # A small gabled dormer with a deep sill and a recessed casement.
        xx=x+(-1.6 if style%2 else 1.9)
        yy=y-half*.68
        z=surface(yy-y)+1.43
        p.box((xx,yy+1,z-.79),(2.21,2.09,1.58),'Soot')
        p.box((xx,yy-.096,z-.55),(1.72,.12,.974),'Bark')
        p.box((xx,yy-.171,z-.55),(1.48,.085,.80),'Glass')
        p.box((xx,yy-.213,z-1.02),(1.96,.37,.14),'Granite')
        p.box((xx,yy-.221,z-.55),(.086,.079,.81),'Bone')
        p.box((xx,yy-.219,z-.49),(1.51,.079,.077),'Bone')
        p.shape([(xx-1.11,yy-.043,z),(xx+1.11,yy-.043,z),(xx,yy-.043,z+.485)],[(0,1,2)],'Bark')
        for s in (-1,1):
            p.box((xx+s*.608,yy+.97,z+.241),(1.457,2.49,.157),'Tile',(0,s*.415,0))
        p.box((xx,yy+.97,z+.535),(.193,2.56,.166),'Eaves')
    else:
        dx=-2.16 if style%2 else 1.84
        dy=-half*.51
        tile(dx,dy,2.58,1.92,.144,'Iron',.208)
        tile(dx,dy,2.35,1.67,.091,'Glass',.29)
        for s in [-1,1]:
            tile(dx+s*.39,dy,.078,1.72,.086,'Mortar',.35)
        tile(dx,dy,2.44,.072,.096,'Mortar',.35)

    if style%2:
        # A patch of mismatched replacement tiles on the rear pitch.
        for j in range(5):
            dy=half*(.32+.088*j)
            tile(-1.3+(j%3)*.29,dy,1.77+(j%2)*.53,.083*half,.112,'Soot',.21)
            if j!=3:
                tile(-.92,dy,.83+(j%2)*.45,.083*half,.101,'Tile',.272)
    if style%4!=1:
        xx,yy=x-3.74,y+half*.362
        z=surface(yy-y)
        p.box((xx,yy,z+.47),(.78,.73,1.42),'Brick')
        p.box((xx,yy,z+1.196),(.935,.91,.178),'Mortar')
        for s in (-1,1):
            base=(xx+s*.195,yy,z+1.26)
            top=(base[0],yy,z+1.86+s*.12)
            p.tube(base,top,.163,.131,'Rust',8)
            p.tube(top,(top[0],yy,top[2]+.099),.155,.155,'Bark',8)
            p.tube((top[0],yy,top[2]+.096),(top[0],yy,top[2]+.124),.103,.103,'Shade',7)


def build(api):
    coll=api.collection('Tram street shopfronts and roof repairs')
    shops,roofs=api.Part(),api.Part()
    for x in (-13,13):
        inward=1 if x<0 else -1
        for i,(y,d,floors) in enumerate([(-22,14,2),(15,15,3),(43,14,2)]):
            # Match the existing side windows and leave the corner signs clear.
            bays=[y-d/2+1.6+j*3 for j in range(int(d/3))]
            near=Front(shops,x+inward*5.45,inward)
            far=Front(shops,x-inward*5.45,-inward)
            paint=['Cedar','Tea','Bark'][i] if x<0 else ['Steel','Cedar','Tea'][i]
            goods=['rice','cloth','cloth'][i] if x<0 else ['books','tea','tea'][i]
            entrance(shops,x,y-d/2,paint)
            near.shop(bays[1],paint,'door' if x<0 else goods)
            near.shop(bays[2],paint,goods if x<0 else 'door')
            near.awning((bays[1]+bays[2])/2,5.68,paint,(x<0)==(i==1))
            near.shutter(bays[3],1.83,paint,closed=True)
            near.shutter(bays[1]-1.19,5.05,paint)
            near.shutter(bays[-1]+1.18,5.05,paint)
            near.enamel(api,bays[3]+1.5,['米','布','衣'][i] if x<0 else ['書','茶','藥'][i],paint)
            if i!=2:
                near.lantern(bays[2]+1.53)
            if (x<0 and i==0) or (x>0 and i==1):
                near.washing(y)
            far.shop(bays[2],paint,'door')
            far.awning(bays[2],2.82,paint,i!=1)
            far.shutter(bays[1],1.83,'Cedar',True)
            far.shutter(bays[-1]+1.15,5.05,paint)
            if i==1:
                far.lantern(bays[2]-1.56)
                near.shutter(bays[-1],8.27,paint,True)
            roof(roofs,x,y,d,3.22*floors+.44,i if x<0 else [4,6,5][i])
            if i!=1:
                # The narrower rear wing starts exactly where the shop ends.
                wing=Front(shops,x+inward*5.4,inward)
                first=y+8.6
                wing.shop(first,paint,'door' if i==2 else goods)
                wing.awning(first,2.85,'Red' if x<0 else 'Tea',x>0)
                wing.shutter(first+3,1.83,'Cedar',True)
                wing.shutter(first+1.2,5.05,paint)
                # A smaller roof lantern over the stairwell in the annex.
                height=3.22*floors+.44
                xx,yy=x-inward*1.7,y+10
                roofs.box((xx,yy,height+1.83),(2.15,1.19,1.04),'Bark')
                roofs.box((xx,yy-.607,height+2.04),(1.91,.087,.424),'Glass')
                for dx in [-.65,0,.65]:
                    roofs.box((xx+dx,yy-.661,height+2.04),(.09,.124,.476),'Mortar')
                roofs.box((xx,yy,height+2.36),(2.475,1.52,.153),'Eaves')
                if not i:
                    wing.lantern(first+1.55)

    # The outer mill houses have randomly chosen story counts. Read their wall
    # corners once, without consuming any of the scene builder's random stream.
    heights={}
    for v in api.bpy.data.objects['GEO-Mill district'].data.vertices:
        x,y,z=v.co
        if abs(abs(x)-35.4)<.002:
            key=round(x,1),round(y,2)
            heights[key]=max(z,heights.get(key,0))
    for x in [-41,41]:
        side=1 if x<0 else -1
        wall=x+side*5.6
        front=Front(shops,wall,side)
        for i,y in enumerate([-25,-10,6,21,38,53]):
            h=heights.get((wall,y-6))
            if not h:  # The warehouse occupies these lots.
                continue
            paint='Tea' if i%2 else 'Bark'
            front.shutter(y-1.4,1.83,paint,True)
            front.shutter(y+1.6,5.05,paint,True)
            if i%2==0:
                front.shop(y+1.6,paint,'door')
                front.awning(y+1.6,2.81,paint,True)
            roof(roofs,x,y,12,h,i+(1 if x<0 else 0))
    shops.finish('Timber shops and shutters',coll)
    roofs.finish('Tram street dormers and skylights',coll)
