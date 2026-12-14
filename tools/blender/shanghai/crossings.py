"""Interchangeable river works and cross streets for the two game layouts."""
import json
from math import pi, sin
from pathlib import Path
from random import Random

from riverfront import lantern

LAYOUT=json.loads((Path(__file__).resolve().parents[3]/'lib'/'shanghai-layout.json').read_text())
SPANS=[s for s in LAYOUT['bridges'] if s['id']!='central']


def in_approach(x, margin=0):
    return any(abs(x-span['x'])<span['width']/2+margin for span in SPANS)


def trestle(p,x,y,side,half):
    """Timber pile caps bear on three driven posts and two diagonal braces."""
    dx=side*(half+.27)
    p.box((x+dx/2,y,-.665),(abs(dx)+.75,.48,.34),'Bark')
    p.tube((x+dx,y,-3.05),(x+dx,y,.31),.294,.254,'Cedar',10)
    for h in (-1.38,-.929,.16):
        p.tube((x+dx,y,h),(x+dx,y,h+.092),.306,.306,'Iron',10)
    p.rod([(x+dx,y,-1.98),(x+dx*.35,y,-.749)],.143,'Cedar',6)


def west(p,span):
    """Weathered freight planks, wheel strips, X-railed walkways and gas lamps."""
    x,half=span['x'],span['width']/2
    rng=Random(419)
    p.box((x,-60,-.294),(span['width']+1.3,36,.414),'Bark')
    for j in range(120):
        y=-42.15-j*.30
        tint=rng.choice(['Cedar','Bark','Cedar','Cedar'])
        p.box((x,y,-.051),(span['width']+1.17,.291,.138),tint)
        for s in (-1,1):
            p.box((x+s*(half-.462),y,.022),(.083,.082,.018),'Iron')
    for s in (-1,1):
        dx=x+s*(half+.286)
        for i in range(4):
            p.box((x+s*(.63+i*1.53),-60,-.53),(.192,36,.264),'Bark')
        for i in range(12):
            y=-43.5-3*i
            for off in (-.245,.245):
                p.box((x+s*1.53+off,y,.041),(.482,2.968,.052),'Cedar')
            p.box((dx,y,.21),(.68,3,.42),'Bark')
            for h in (.53,1.52):
                p.box((dx,y,h),(.217,3.01,.136),'Cedar')
            for q in (-1,1):
                p.rod([(dx,y-1.46,1.027+q*.466),(dx,y+1.46,1.027-q*.466)],.066,'Bark',4)
        for i in range(13):
            y=-42-3*i
            if i%3==0:
                trestle(p,x,y,s,half)
                if s>0:
                    p.tube((x,y,-3.05),(x,y,-.51),.284,.331,'Bark',9)
            p.box((dx,y,.994),(.29,.31,1.586),'Cedar')
            for h in (.414,1.54):
                p.box((dx,y,h),(.322,.341,.101),'Iron')
            p.box((dx,y,1.794),(.381,.394,.146),'Ochre')
            if i in (0,6,12):
                lantern(p,dx,y,1.857)
            if i in (0,12):
                p.box((dx,y,.813),(1.02,1.135,1.626),'Soot')
                p.box((dx,y,1.687),(1.13,1.196,.156),'Granite')


def east(p,span):
    """Riveted, half-through goods span with embedded tracks and signal lamps."""
    x,half=span['x'],span['width']/2
    p.box((x,-60,-.426),(span['width']+1.1,36,.782),'Iron')
    for i in range(24):
        y=-42.75-1.5*i
        p.box((x,y,-.041),(span['width'],1.484,.113),'Paving')
        for side in (-1,1):
            for h in (-.45,.45):
                p.box((x+side*3.428,y+h,.018),(.12,.094,.014),'Iron')
    for s in (-1,1):
        for i in range(50):
            y=-37.75-i
            p.box((x+s*.871,y,.019),(.411,.157,.025),'Rust')
        p.box((x+s*.871,-62,.034),(.137,49,.044),'Iron')
        p.box((x+s*.871,-62,.061),(.093,49,.016),'Granite')
        dx=x+s*(half+.195)
        for h in (-.74,.20,1.41):
            p.box((dx,-60,h),(.431,36,.106),'Steel')
        p.box((dx,-60,-.243),(.178,36,.975),'Steel')
        for i in range(12):
            y=-43.5-3*i
            for side in (-1,1):
                p.rod([(dx,y-1.5,.824+.563*side),(dx,y+1.5,.824-.563*side)],.096,'Steel',4)
            p.box((dx,y,.822),(.318,.312,.174),'Iron')
            for z in (-.58,.073):
                for k in range(5):
                    p.box((dx+s*.106,y-1.075+k*.535,z),(.121,.087,.089),'Rust')
        for i in range(13):
            y=-42-i*3
            p.box((dx,y,.418),(.289,.207,2.266),'Iron')
            p.box((dx,y,1.555),(.406,.368,.116),'Rust')
            if i%4==0:
                p.box((dx,y,-1.096),(1.65,2.02,3.76),'Soot')
                p.box((dx,y,.79),(1.726,2.133,.31),'Granite')
                p.box((dx,y,1.279),(.899,1.039,1.137),'Brick')
                p.box((dx,y,1.879),(1.043,1.181,.19),'Granite')
                lantern(p,dx,y,1.957)
            if i in (0,12):
                # Diagonal hazard strips face the street at both ends.
                for row in range(4):
                    p.box((dx,y+(-1 if i else 1)*.535,1.061+row*.197),
                          (.793,.089,.106),'Ochre',(0,.234,0))


def arcade(api,p,x):
    """A tiled gateway through each end of the cross street."""
    group=LAYOUT['arcades']
    y=-group['z']
    half=group['width']/2
    for side in (-1,1):
        p.box((x,y+side*(half+1),2.9),(11.39,2,5.8),'Brick')
        p.box((x,y+side*(half+1),.48),(11.57,2.067,.96),'Soot')
        for off in (-5.61,-2,2,5.61):
            u=x+off
            p.box((u,y+side*(half+.186),2.91),(.451,.518,5.821),'Granite')
            p.box((u,y+side*(half+.186),5.501),(.681,.776,.313),'Bone')
        for off in (-4,0,4):
            api.window(p,x+off,y+side*(half-.056),3.358,1.511,2.071)
        for sign in (-1,1):
            u=x+side*5.763
            v=y+sign*(half+1)
            p.box((u,v,3.067),(.558,1.993,6.13),'Brick')
            p.box((u,v,.574),(.717,2.119,1.149),'Granite')
            p.box((u,v,5.612),(.854,2.119,.381),'Bone')
            p.oval((u+side*.53,v,4.115),(.398,.395,.682),'Red',10,6)
            p.box((u+side*.53,v,3.154),(.081,.081,.61),'Ochre')
        p.box((x+side*5.724,y,6.517),(.738,12.31,1.814),'Brick')
        p.box((x+side*6.095,y,6.49),(.16,5.244,1.312),'Granite')
        p.box((x+side*6.19,y,6.49),(.086,4.997,1.172),'Tea')
        api.letters(p,'永寧里' if x<0 else '福康里',x+side*6.257,y,6.49,3.63,
                    'Bone',along=True,reverse=side<0)
        p.box((x+side*5.77,y,7.53),(1.342,12.97,.227),'Eaves')
        for dx in (-1,1):
            p.box((x+side*5.77+dx*.467,y,7.78),(1.09,13.642,.214),'Tile',(0,dx*.42,0))
        p.box((x+side*5.77,y,8.036),(.27,13.604,.159),'Eaves')
    p.box((x,y,.016),(12.74,group['width'],.027),'Paving')


def market(part,collection,label):
    # Set back the eastern shop to give the goods bridge a full-width exit.
    part.finish('Legacy'+label,collection)
    part.vertices[:]=[(x+LAYOUT['market']['shift'],y,z) for x,y,z in part.vertices]
    part.finish('Conquest'+label,collection)


def build(api):
    collection=api.collection('Conquest connections')
    for span in SPANS:
        p=api.Part()
        if span['id']=='west':
            west(p,span)
        else:
            east(p,span)
        p.finish('Conquest'+span['id'].capitalize(),collection)
    p=api.Part()
    group=LAYOUT['arcades']
    for x,dx in zip(group['xs'],group['offsets']):
        arcade(api,p,x+dx)
    p.finish('ConquestArcades',collection)
