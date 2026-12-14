"""The game, terrain mesh and painted summer lanes share these X/Z coordinates."""
import math
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import trimesh

HALF_X, HALF_Z = 100, 70
EXTENT_X, EXTENT_Z = 230, 165
PLAZA_RADIUS = 14
BRIDGE_Z = 39
ROUTES = [
    (10, [(-84, 0), (-62, -2), (-35, 1), (-14, 0), (14, 0), (35, -1), (61, 2), (84, 0)]),
    (9, [(-81, -4), (-76, -24), (-60, -45), (-36, -49), (-12, -40), (11, -43),
         (37, -49), (62, -44), (75, -25), (81, -4)]),
    (9, [(-82, 5), (-76, 30), (-59, 46), (-33, 45), (0, 53), (33, 46),
         (57, 49), (75, 29), (82, 5)]),
    (8, [(0, 1), (0, 14), (1, 26), (0, BRIDGE_Z), (0, 53), (4, 63), (12, 73)]),
    (7, [(-37, 0), (-37, -15), (-32, -32), (-36, -49)]),
    (7, [(38, 0), (38, -19), (35, -32), (37, -49)]),
]
COURTS = [(-83, 0), (83, 0)]


def spline(waypoints):
    points = np.array([waypoints[0], *waypoints, waypoints[-1]], dtype=float)
    line = []
    for a, b, c, d in zip(points, points[1:], points[2:], points[3:]):
        for t in np.linspace(0, 1, 14, endpoint=False):
            line.append(.5 * (2*b + (-a+c)*t + (2*a-5*b+4*c-d)*t*t + (-a+3*b-3*c+d)*t**3))
    return np.array([*line, waypoints[-1]])


LANES = [(width, spline(points)) for width, points in ROUTES]
CROSSINGS = [spline(points) for points in [
    [(-47,-65),(-46,-58),(-45,-48),(-44,-37),(-40,-30),(-34,-26)],
    [(50,-65),(47,-57),(47,-47),(48,-36),(42,-29),(36,-25)],
    [(-46,29),(-48,39),(-47,47),(-45,58),(-43,66)],
    [(48,30),(47,40),(46,48),(44.5,59),(44,66)],
]]


def height(x, z):
    # Keep the driving area in the centimetre range supported by makeBoard.
    rise = .62 + .33*np.cos(x*.028) - .69*np.sin(z*.028) + .29*np.cos(x*.047+z*.031)
    outside = np.maximum(np.abs(x)-104, np.abs(z)-75)
    rim = np.clip(outside/54, 0, 1)
    hills = 9 + 5*np.cos(.049*x+.022*z) + 4*np.sin(.036*z-.021*x)
    return np.clip(rise, -.32, 2.13) + rim**2 * hills


def flower_plot(x, z):
    edge = np.abs(x)
    north = ((edge > 12) & (edge < 67) & (z < -27+.055*edge) & (z > -70)) | (
        (edge > 68) & (edge < 100) & (z < -35) & (z > -63))
    south = (edge > 31+.07*z) & (edge < 62+.08*z) & (z > 41+.09*x) & (z < 63-.045*x)
    return north | south


def paint_farm_lane(draw, px, line, normal, width):
    """Build up a broken grass crown between two worn wheel paths on the outer lanes."""
    distance = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    wear = np.clip((np.abs(line[:,1])-16)/14, 0, 1)
    weave = .22*np.sin(.14*distance) + .14*np.sin(.31*distance+.5)
    crown = np.maximum(0, .46+.40*np.sin(distance*.18)+.23*np.cos(distance*.38))*wear
    rut = (.32+.11*np.sin(.28*distance))*wear
    for offset, radius, tint in [(0, crown, '#a29b62'), (-width*.21, rut, '#ad9066'),
                                 (width*.21, rut, '#ad9066')]:
        left = line + normal*(weave+offset-radius)[:,None]
        right = line + normal*(weave+offset+radius)[:,None]
        for i in range(1, len(line)):
            if max(radius[i-1],radius[i]) > .07:
                draw.polygon([px(*v) for v in (left[i-1],left[i],right[i],right[i-1])], fill=tint)


def paint_ground(scale=7):
    w, h = 2*EXTENT_X*scale+1, 2*EXTENT_Z*scale+1
    x = np.arange(w, dtype=np.float32)[None, :]/scale - EXTENT_X
    z = np.arange(h, dtype=np.float32)[:, None]/scale - EXTENT_Z
    stroke = np.sin(x*.49+z*.79+2*np.sin(x*.19)) + .7*np.sin(z*.95-x*.26)
    broad = 5*np.sin(.092*x+.043*z) + 5*np.cos(.07*z-.034*x)
    patch = np.where(stroke>.82, 4, np.where(stroke<-.85, -3, 0)) + broad
    img = np.empty((h,w,3), dtype=np.uint8)
    flowers = flower_plot(x,z)
    furrow = np.cos((x+.18*z+.55*np.sin(z*.13))*2.3)
    for channel, (green, gold) in enumerate(zip((109,148,76), (163,156,58))):
        base = np.where(flowers, gold+patch+9*furrow, green+patch)
        distance = np.clip(np.maximum(np.abs(x)-105,np.abs(z)-76)/60,0,1)
        ridge = (70,125,120)[channel]+broad*1.2
        img[:,:,channel] = base*(1-distance*.83)+ridge*distance*.83
    painting = Image.fromarray(img)
    draw = ImageDraw.Draw(painting)
    # Each visible road and its gameplay mask use the same spline and shoulder width.
    mask = Image.new('L', (w,h))
    road = ImageDraw.Draw(mask)
    crossing_mask = Image.new('L', (w,h))
    headlands = ImageDraw.Draw(crossing_mask)
    def px(x,z):
        return (round((x+EXTENT_X)*scale), round((z+EXTENT_Z)*scale))
    def oval(pen,x,z,rx,rz,color):
        pen.ellipse([px(x-rx,z-rz),px(x+rx,z+rz)], fill=color)
    # Grassy headlands with two faint wheel marks lead from each gap into the crop.
    for line in CROSSINGS:
        points = [px(*point) for point in line]
        draw.line(points, fill='#9b9f65', width=7*scale, joint='curve')
        headlands.line(points, fill=195, width=7*scale, joint='curve')
        tangent = np.gradient(line, axis=0)
        normal = tangent[:, ::-1]*[1,-1] / np.linalg.norm(tangent,axis=1)[:,None]
        for offset in (-1.0,1.0):
            draw.line([px(*point) for point in line+offset*normal], fill='#b7a477',
                      width=max(1,round(.45*scale)), joint='curve')
    for lane_index, (width, line) in enumerate(LANES):
        points = [px(x,z) for x,z in line]
        for extra, color in [(1.15,'#989556'), (.55,'#b29a68'), (0,'#c9a67a')]:
            draw.line(points, fill=color, width=round((width+extra)*scale), joint='curve')
        road.line(points, fill=255, width=round(width*scale), joint='curve')
        directions = np.gradient(line, axis=0)
        normal = directions[:, ::-1] * [1,-1]
        normal /= np.linalg.norm(normal, axis=1)[:,None]
        if lane_index in (1,2):
            paint_farm_lane(draw, px, line, normal, width)
        else:
            for offset in [-.25,.25]:
                track = line + normal*(offset*width)
                draw.line([px(x,z) for x,z in track], fill='#cdb080', width=max(1,scale//3))
    for x,z in COURTS:
        oval(draw,x,z,15,17,'#cfae7d')
        oval(road,x,z,15,17,255)
    oval(road,0,0,PLAZA_RADIUS,PLAZA_RADIUS,255)
    oval(draw,0,0,PLAZA_RADIUS+.3,PLAZA_RADIUS+.3,'#a39682')
    # Concentric courses with staggered radial joints keep the capture point legible at road level.
    rng = random.Random(42)
    stone = ['#c7b59b','#d6c4a9','#cdbca6','#d8c8b3','#c7b8a2','#d2bea2']
    for ring in range(1, 20):
        r = ring*PLAZA_RADIUS/19
        inner = (ring-1)*PLAZA_RADIUS/19
        count = max(4, round(2*math.pi*r/1.3))
        for i in range(count):
            a = (i+.5*(ring%2))*math.tau/count
            b = a+math.tau/count
            polygon = [px(radius*math.cos(t),radius*math.sin(t)) for radius,t in
                       [(inner+.035,a),(r-.04,a),(r-.04,b-.009),(inner+.035,b-.009)]]
            draw.polygon(polygon,fill=rng.choice(stone))
    # Short strokes along the grass blades and worn lanes break up large flat colour fields.
    for _ in range(41000):
        x,z = rng.uniform(-130,130),rng.uniform(-90,90)
        p = px(x,z)
        if math.hypot(x,z)<PLAZA_RADIUS: continue
        tint = rng.choice(['#b6a073','#e1c99b']) if mask.getpixel(p) else rng.choice(
            ['#8a9958','#b7ba72','#9fb068','#a8b764'])
        draw.line([p,px(x+rng.uniform(.13,.71),z-.13)], fill=tint,width=1)
    return painting, mask, crossing_mask, scale


def paint_gardens(texture,scale,surface):
    def px(x,z):
        return (round((x+EXTENT_X)*scale),round((z+EXTENT_Z)*scale))
    draw=ImageDraw.Draw(texture)
    shadows=Image.new('L',texture.size)
    shade=ImageDraw.Draw(shadows)
    rng=random.Random(174)
    for x,z,w,d,yaw,*_ in surface.buildings:
        for sign in [-1,1]:
            # Garden walks terminate at the front and rear thresholds.
            walk=[]
            for dx,dz in [(-.8,0),(.8,0),(1.3,4),(-1.3,4)]:
                offset=(d*.5+dz)*sign
                walk.append(px(x+dx*math.cos(yaw)-offset*math.sin(yaw),
                               z+dx*math.sin(yaw)+offset*math.cos(yaw)))
            draw.polygon(walk,fill='#bdad82')
        corners=[]
        for dx,dz in [(-.54,-.54),(.56,-.54),(.56,.56),(-.54,.56)]:
            corners.append(px(x+1+dx*w*math.cos(yaw)-dz*d*math.sin(yaw),
                              z+.9+dx*w*math.sin(yaw)+dz*d*math.cos(yaw)))
        shade.polygon(corners,fill=115)
    for x,z in surface.trees:
        shade.ellipse([px(x-2.7,z-1.8),px(x+5.0,z+4.0)],fill=120)
        for _ in range(45):
            dx,dz=rng.uniform(-5.5,5.5),rng.uniform(-4,4)
            if dx*dx/30+dz*dz/16<1:
                draw.line([px(x+dx,z+dz),px(x+dx+.32,z+dz-.04)],fill=rng.choice(
                    ['#819951','#97a35b','#c2bc72']),width=2)
    # Pigment under eaves and foliage complements the moving vehicle shadow.
    shaded=Image.merge('RGB',tuple(band.point(lambda v,f=f: int(v*f))
                                  for band,f in zip(texture.split(),(.59,.72,.80))))
    texture.paste(shaded,mask=shadows.filter(ImageFilter.GaussianBlur(scale*.35)))


def terrain_mesh(texture):
    xs=np.arange(-EXTENT_X,EXTENT_X+1,2)
    zs=np.linspace(-EXTENT_Z,EXTENT_Z,2*EXTENT_Z//2+1)
    x,z=np.meshgrid(xs,zs)
    elevation=height(x,z)
    vertices=np.column_stack((x.ravel(),elevation.ravel(),z.ravel()))
    # Explicit normals follow the continuous hills. Without them the runtime
    # uses flat shading and cannot offset the shadow lookup along the slope.
    dz,dx=np.gradient(elevation,zs,xs)
    normals=np.column_stack((-dx.ravel(),np.ones(x.size),-dz.ravel()))
    normals/=np.linalg.norm(normals,axis=1,keepdims=True)
    grid=np.arange(x.size).reshape(x.shape)
    a,b,c,d=[part.ravel() for part in (grid[:-1,:-1],grid[1:,:-1],grid[:-1,1:],grid[1:,1:])]
    faces=np.vstack((np.stack((a,b,c),axis=1),np.stack((b,d,c),axis=1)))
    uv=np.column_stack(((vertices[:,0]+EXTENT_X)/(2*EXTENT_X), 1-(vertices[:,2]+EXTENT_Z)/(2*EXTENT_Z)))
    material=trimesh.visual.material.PBRMaterial(name='Painted summer pasture',baseColorTexture=texture,
                                                  metallicFactor=0,roughnessFactor=1)
    return trimesh.Trimesh(vertices,faces,vertex_normals=normals,process=False,
                           visual=trimesh.visual.TextureVisuals(uv=uv,material=material))
