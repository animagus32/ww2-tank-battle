"""Procedural RGBA branch atlas shared by the airfield, orchard and hill. Rows run bottom to top."""
import math
import random

import numpy as np


def branch_pixels():
    size = 256
    atlas = np.zeros((2*size,2*size,4),dtype=np.float32)
    for tile in range(4):
        rng = random.Random(7180+tile)
        row,col = divmod(tile,2)
        pixels = atlas[row*size:(row+1)*size,col*size:(col+1)*size]
        pixels[:,:,:3] = [.29,.38,.19]

        def stroke(start,end,width,rgb,leaf=False):
            x,y = start
            dx,dy = end[0]-x,end[1]-y
            length = math.hypot(dx,dy)
            x0=max(0,math.floor(min(x,x+dx)-width-1))
            y0=max(0,math.floor(min(y,y+dy)-width-1))
            x1=min(size,math.ceil(max(x,x+dx)+width+1))
            y1=min(size,math.ceil(max(y,y+dy)+width+1))
            if x0>=x1 or y0>=y1:return
            v,u = np.ogrid[y0:y1,x0:x1]
            along=((u-x)*dx+(v-y)*dy)/(length*length)
            side=((v-y)*dx-(u-x)*dy)/length
            taper=np.clip(1-abs(2*along-1)**1.5,0,1) if leaf else 1
            mask=(along>=0)&(along<=1)&(abs(side)<=width*taper)
            # The two halves catch different light. Keep the midrib visible in the larger leaves.
            shade=np.where(side>0,1.12,.92) if leaf else 1
            color=np.array(rgb)/255
            patch=pixels[y0:y1,x0:x1]
            patch[:,:,:3][mask]=(shade[:,:,None]*color)[mask] if leaf else color
            patch[:,:,3][mask]=1

        base=np.array([size*.5,8.])
        # Lobed branch tips crowd one another on the outside of an old hedge.
        # Paint the shaded forks first, then the lighter flush on the sun-facing twigs.
        buds=[]
        for fan in (-1,1,0):
            root=base+np.array([fan*2,0])
            crown=np.array([126+fan*rng.uniform(57,82)+rng.uniform(-14,14),
                            rng.uniform(170,203) if fan else rng.uniform(206,228)])
            elbow=root+(crown-root)*.55+np.array([fan*rng.uniform(-19,10),rng.uniform(6,18)])
            for tier in range(1,8):
                f=tier/7
                tip=(1-f)**2*base+2*(1-f)*f*elbow+f*f*crown
                stroke(root,tip,2.9-1.9*f,(100,89,62))
                if tier>=2:
                    for sign in (-1,1):
                        attach=root+(tip-root)*rng.uniform(.1,.85)
                        side=sign*rng.uniform(22,43)*(1-.30*f)
                        bud=attach+np.array([side, rng.uniform(7,23)+6*f])
                        stroke(attach,bud,1.2,(106,100,66))
                        buds.append((attach,bud))
                root=tip
        for root,bud in buds:
            bearing=math.atan2(bud[1]-root[1],bud[0]-root[0])
            flush=rng.uniform(-12,17)+9*(bud[1]/size)+[-17,3,-4,10][tile]
            for j in range(1,7):
                attach=root+(bud-root)*(j/6)
                for hand in (-1,1):
                    blade=rng.uniform(12,22)
                    angle=bearing+hand*rng.uniform(.46,1.36)
                    point=attach+blade*np.array([math.cos(angle),math.sin(angle)])
                    value=flush+rng.uniform(-10,13)
                    stroke(attach,point,blade*rng.uniform(.29,.42),
                           (87+value,109+value*.90,55+value*.65),True)

    return atlas
