"""Authored screen action. Times are film seconds, positions are on the miniature set."""
import math
from bisect import bisect_right
from dataclasses import dataclass

FPS = 24
DURATION = 54
POSTER = 30.25
KNOTS = (0,8,16,24,32,40,48,54)


@dataclass(frozen=True)
class Vehicle:
    call: str
    sherman: bool
    branch: int
    x: tuple
    turret: tuple


UNITS = (
    Vehicle('218',True,0,(-26,-20,-13,-10,-6,-5,-1.8,1.0),(-15,3,25,5,34,9,20,0)),
    Vehicle('224',True,0,(-37,-30,-23,-19,-16,-13,-10,-8.4),(12,-9,1,27,14,31,3,8)),
    Vehicle('231',True,1,(-23,-18,-14,-9.5,-8.7,-6,-4,-1.4),(4,-10,-33,-4,-25,-35,-9,-2)),
    Vehicle('237',True,1,(-34,-29,-25,-20,-18,-16.6,-13.4,-10.6),(-8,15,4,-17,-40,-12,-8,5)),
    Vehicle('413',False,0,(26,21,16.2,12,10.5,11,14.3,17.4),(14,-16,-2,-30,-5,-26,-8,2)),
    Vehicle('414',False,0,(37,31.6,27.2,23.6,20,21.3,24.8,27.6),(-12,8,-14,-37,-3,-18,9,0)),
    Vehicle('415',False,1,(23,17.4,13.5,10.2,9.2,8.8,11.1,13.4),(-9,13,35,3,23,8,32,0)),
    Vehicle('416',False,1,(34,28.6,24.7,20.6,19.2,19.2,21.3,23.7),(9,-5,19,5,34,18,-3,6)),
)

# Each flash is an editorial cue paired with a separately placed puff in the scenery.
# The cart cue leaves a standing smoke column for the last two shots.
BEATS = (
    (9.50,'413',(-12.2,-9.9)), (13.75,'218',(14.1,-.7)),
    (17.25,'231',(16.1,10.8)), (20.25,'415',(-11.5,4.3)),
    (22.75,'224',(17.1,-5.9)), (25.5,'414',(-6.3,-9.1)),
    (27.85,'218',(9.0,-.5)), (30.15,'416',(-16.1,4.7)),
    (32.9,'237',(11.4,10.4)), (35.55,'413',(-6.4,-8.4)),
    (38.2,'231',(14.3,9.0)), (41.65,'224',(12.1,-.9)),
    (44.2,'415',(-5.2,4.25)), (47.55,'218',(18.4,-6.0)),
)

def cue_times(index):
    start = BEATS[index][0]
    return round(start*FPS)/FPS, round((start+.55+.07*(index%4))*FPS)/FPS


def sample(values, time):
    """Cubic interpolation with monotone tangents and stationary holds."""
    i = min(len(KNOTS)-2,max(0,bisect_right(KNOTS,time)-1))
    def tangent(j):
        if j==0 or j==len(values)-1:
            return 0
        before=(values[j]-values[j-1])/(KNOTS[j]-KNOTS[j-1])
        after=(values[j+1]-values[j])/(KNOTS[j+1]-KNOTS[j])
        return 0 if before*after<=0 else 2*before*after/(before+after)
    dt=KNOTS[i+1]-KNOTS[i]
    u=max(0,min(1,(time-KNOTS[i])/dt))
    return ((2*u**3-3*u*u+1)*values[i]+(u**3-2*u*u+u)*dt*tangent(i)
            +(-2*u**3+3*u*u)*values[i+1]+(u**3-u*u)*dt*tangent(i+1))


# A shot follows a vehicle's translation, or looks across the fixed set for an ensemble shot.
@dataclass(frozen=True)
class Shot:
    start: float
    title: str
    subject: str
    eye: tuple
    end_eye: tuple
    look: tuple
    end_look: tuple
    lens: int


SHOTS = (
    Shot(0,'车队驶入果园','',(-39,-21,6.4),(-32,-26.6,12.2),(-21,-2,1.7),(-8,-.2,1.3),30),
    Shot(6.8,'四号坦克先开火','413',(-11,-13,5),(-8,-12,4),(-.4,0,1.3),(-.8,0,1.6),38),
    Shot(12.1,'谢尔曼穿过树篱','218',(6,-12,4),(2,-13,4.7),(.7,.2,1.5),(1,.4,1.6),37),
    Shot(16.0,'果园北路','231',(-9,-13,7),(-5,-11,5.6),(2,.2,1.1),(1,.25,1.5),34),
    Shot(19.0,'两条乡道','',(-16,-45,24),(-8,-41,21),(1,1,1),(.4,.8,1.1),34),
    Shot(24.6,'酒坊外的扬尘','',(-18,-20,8),(-14,-19,7),(2.3,-.7,1.15),(3.2,-.3,1.2),31),
    Shot(29.3,'后车加入交锋','416',(6.5,-9.6,4.2),(4.8,-8.8,4.5),(-1,0,1.4),(-.4,0,1.5),35),
    Shot(32.4,'越过田埂','237',(5,-10,6.3),(7,-9.8,5.4),(.8,0,1.5),(1.5,-.7,1.5),32),
    Shot(37.3,'穿过烟幕','',(0,-27,9),(5,-23,8),(2,2,1.45),(4,1,1.65),32),
    Shot(43.0,'车队再次起行','',(-2,-32,14),(-5,-34,16),(5,-.3,1.1),(5,0,1),38),
    Shot(48.5,'烟尘散去','',(-5,-39,20),(-13,-62,35),(4,.8,1.0),(2.0,1,1.1),33),
)
