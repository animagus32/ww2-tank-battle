"""Raised, planted field edges on the orchard side of the four town courtyard walls."""
from dataclasses import dataclass

from planted_banks import planted_bank


@dataclass(frozen=True)
class OrchardWall:
    name: str
    x: float
    y: float
    length: float
    # Centres in wall-local metres: along the masonry, then inwards into the orchard.
    line: tuple
    # Station fraction, earthen relief, and canopy height above the crest.
    profile: tuple


ORCHARD_WALLS = (
    OrchardWall('Northwest cider yard', -54,22,11,
        ((4.25,1.00),(1.6,1.35),(-1.7,1.50),(-3.10,3.25),(-3.12,5.65),(-2.35,8.35)),
        ((0,.12,.36),(.20,.78,1.12),(.46,1.67,2.00),(.68,1.94,1.75),(.84,1.09,1.38),(1,.14,.42))),
    OrchardWall('Northeast kitchen garden', 58,22,10,
        ((-3.95,.97),(-1.60,1.32),(.95,1.57),(2.40,2.65),(2.45,4.50),(1.68,7.40)),
        ((0,.09,.37),(.22,.64,1.20),(.39,.48,.68),(.63,.97,1.36),(.78,1.31,1.75),(1,.10,.30))),
    OrchardWall('Southwest orchard fold', -54,-21,11,
        ((-4.27,1.02),(-1.40,1.33),(1.35,1.12),(2.92,2.60),(3.08,5.00),(2.55,7.15)),
        ((0,.10,.44),(.20,.93,1.50),(.39,1.23,1.78),(.56,.62,.81),(.78,.92,1.20),(1,.12,.32))),
    OrchardWall('Southeast orchard bend', 58,-20,10,
        ((3.90,1.04),(1.10,1.27),(-1.40,1.42),(-2.54,3.36),(-2.75,5.65),(-2.06,8.50)),
        ((0,.10,.40),(.23,1.08,1.58),(.39,1.62,1.95),(.57,1.18,1.32),(.74,1.85,2.18),(1,.11,.34))),
)


def orchard_bank(coll, wall, elevation):
    inward = -1 if wall.y>0 else 1
    line = [(wall.x+u,wall.y+inward*v) for u,v in wall.line]
    bank,heart = planted_bank(coll,wall.name,line,wall.profile,elevation,wall_edge=(wall.y,inward))
    bank['orchardBank'] = heart['orchardBank'] = True
    if max(rise for _,rise,_ in wall.profile) <= 1.35:
        bank['driveSurface'] = True
    heart['softCrest'] = bool(bank.get('driveSurface'))
