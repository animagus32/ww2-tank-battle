"""Tileable, packed paint maps for the field-built architecture."""
import bpy
import numpy as np

from geometry import MATERIALS, mat


def paint_workshop_surfaces():
    # The mesh builder projects these metre-sized tiles around the curved huts and gable ends.
    size=384
    y,x=np.mgrid[:size,:size]/size
    rng=np.random.default_rng(3107)
    grain=rng.normal(0,1,(size,size))
    stain=np.sin(2*np.pi*(x+.22*np.sin(2*np.pi*y)))+np.cos(2*np.pi*(y*2+x))
    corrugation=np.cos(2*np.pi*x*20)
    sheets=np.clip((stain-.35)*.48,0,1)
    zinc=np.array([112,124,110])+((9*corrugation+4*stain+2.5*grain)[:,:,None])
    zinc+=sheets[:,:,None]*np.array([9,-2,-7])

    # Twenty-four staggered courses in a 2.4 m tile. Mipmaps merge the mortar at driving distance.
    row=np.floor(y*24).astype(int)
    u=x*10+.5*(row%2)
    col=np.floor(u).astype(int)%10
    variation=rng.uniform(-1,1,(24,10))[row,col]
    mortar=np.clip(np.minimum(np.minimum(u%1,1-u%1)*5,np.minimum(y*24%1,1-y*24%1)*2)*5,0,1)
    bricks=np.array([141,102,77])+(12*variation+grain*3+stain*3)[:,:,None]
    brick=np.array([165,151,123])+(bricks-[165,151,123])*mortar[:,:,None]
    board=np.floor(y*12).astype(int)
    knot=np.sin(2*np.pi*(x+board*.31))
    veins=np.sin(2*np.pi*(y*97+.14*knot+.18*np.sin(2*np.pi*x*2)))
    seam=np.exp(-(np.minimum(y*12%1,1-y*12%1)/.05)**2)
    timber=np.array([122,112,83])+(rng.uniform(-6,6,12)[board]+3*veins+2.1*grain-24*seam)[:,:,None]
    for name,rgb,meters in [('Workshop corrugation',zinc,2.2),('Workshop red brick',brick,2.4),
                            ('Weathered siding',timber,2.15),('Crate slats',timber+[24,13,4],1.5)]:
        mat(name,'ffffff',.84)
        m=MATERIALS[name]
        image=bpy.data.images.new(name+' finish',width=size,height=size)
        rgba=np.ones((size,size,4),dtype='f')
        rgba[:,:,:3]=np.clip(rgb/255,0,1)
        image.pixels.foreach_set(rgba.ravel())
        image.pack()
        tex=m.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image=image
        m.node_tree.links.new(tex.outputs['Color'],m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
        m['tile_size']=meters
