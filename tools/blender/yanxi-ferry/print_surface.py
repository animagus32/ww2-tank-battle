"""Fine xuan fibres and broken ink contours, packed into the scene."""
import bpy
import numpy as np


def _paper_grain():
    """Periodic, zero-mean paper tooth, with short bundles of pulled pulp."""
    size=768
    rng=np.random.default_rng(184712)
    def standard(a):
        return (a-a.mean())/max(.00001,a.std())
    def soft(a,radius):
        # A separable box kernel with wrap-around, so adjacent repeats join.
        for axis in (0,1):
            a=sum(np.roll(a,k,axis) for k in range(-radius,radius+1))/(2*radius+1)
        return a
    def fibres(dx,dy,length):
        seed=rng.standard_normal((size,size),dtype=np.float32)
        result=np.zeros_like(seed)
        for k in range(-length,length+1):
            weight=1-abs(k)/(length+1)
            result+=weight*np.roll(seed,(round(dy*k),round(dx*k)),axis=(0,1))
        result=standard(result)
        return np.maximum(result-.80,0)
    fleck=rng.standard_normal((size,size),dtype=np.float32)
    cloud=standard(soft(rng.standard_normal((size,size),dtype=np.float32),7))
    pulp=standard(.60*fibres(1,.34,9)+.40*fibres(-.44,1,6))
    grain=.10*fleck+.044*cloud-.085*pulp
    # Two chromatically close pigments. Their mean stays neutral for overlay.
    tile=np.clip(.5+grain,.08,.92)
    tiled=np.tile(tile,(2,3))
    values=np.ones(tiled.shape+(4,),np.float32)
    values[:,:,0]=tiled*.989+.0065
    values[:,:,1]=tiled
    values[:,:,2]=tiled*1.012-.007
    image=bpy.data.images.new('Yanxi • Fine xuan pulp / fibre proof',
                              width=values.shape[1],height=values.shape[0],alpha=False)
    image.colorspace_settings.name='Non-Color'
    image.pixels.foreach_set(values.ravel())
    image.update()
    image.pack()
    return image


def setup_print(scene):
    """Overlay microscope-scale variation without replacing render-layer light or ink."""
    tree=bpy.data.node_groups.new('砚溪渡 • Fine fibres and pigment', 'CompositorNodeTree')
    tree.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
    def node(kind,x,y,label):
        out=tree.nodes.new(kind)
        out.location=(x,y)
        out.label=label
        return out
    source=node('CompositorNodeRLayers',0,200,'Scene light, wash and brush geometry')
    source.scene=scene
    grain=node('CompositorNodeImage',0,-40,'Embedded xuan fibres')
    grain.image=_paper_grain()
    scale=node('CompositorNodeScale',220,-40,'Match the camera output')
    scale.inputs['Type'].default_value='Render Size'
    scale.inputs['Frame Type'].default_value='Stretch'
    tree.links.new(grain.outputs['Image'],scale.inputs['Image'])
    # Follow abrupt changes in the underlying wash. Break and soften the
    # contours on the fibres, leaving open sky and distant hills light.
    join=tree.links.new
    contours=node('CompositorNodeFilter',245,445,'Dry-brush edges')
    contours.inputs['Type'].default_value='Sobel'
    join(source.outputs['Image'],contours.inputs['Image'])
    spread=node('CompositorNodeBlur',448,445,'Faint bleed around the nib')
    spread.inputs['Size'].default_value=(1.5,1.5)
    join(contours.outputs[0],spread.inputs['Image'])
    ink=node('ShaderNodeMath',650,445,'Concentrate the edge pigment')
    ink.operation='MULTIPLY'
    ink.inputs[1].default_value=1.02
    ink.use_clamp=True
    join(spread.outputs[0],ink.inputs[0])
    tip=node('ShaderNodeMath',860,445,'Bond to the fibres')
    tip.operation='MULTIPLY'
    join(ink.outputs[0],tip.inputs[0])
    join(scale.outputs[0],tip.inputs[1])
    outline=node('ShaderNodeMixRGB',1064,310,'Indigo-black ink')
    outline.blend_type='MULTIPLY'
    outline.inputs[2].default_value=(.075,.13,.14,1)
    join(tip.outputs[0],outline.inputs[0])
    join(source.outputs['Image'],outline.inputs[1])
    tone=node('ShaderNodeMixRGB',1280,180,'Pigment catching the tooth of the paper')
    tone.blend_type='OVERLAY'
    tone.inputs[0].default_value=.175
    tree.links.new(outline.outputs[0],tone.inputs[1])
    tree.links.new(scale.outputs['Image'],tone.inputs[2])
    out=node('NodeGroupOutput',1500,180,'Finished print')
    tree.links.new(tone.outputs[0],out.inputs['Image'])
    scene.compositor_effects.new('宣纸纤维 • Paper finish').node_group=tree
    return tree
