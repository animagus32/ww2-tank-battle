"""Description of one battle map: what it builds, how it is measured and what blocks what."""
from dataclasses import dataclass, field
from typing import Callable, Optional, Tuple


@dataclass
class MapSpec:
    """Everything the shared landscape builder needs to know about one playable map."""

    id: str
    glb: str
    surface: str
    title: str = ''
    half_width: int = 100
    half_depth: int = 70
    standalone: bool = False
    # Film set collections this map keeps (the town extends the preserved orchard film).
    film_collections: Tuple[str, ...] = ()
    prune_film: bool = False
    inner_canopies: bool = False
    # Ground shape and surface painting.
    elevation: Optional[Callable[[float, float], float]] = None
    road_distance: Optional[Callable[[float, float], float]] = None
    is_plaza: Optional[Callable[[float, float], bool]] = None
    is_water: Optional[Callable[[float, float], bool]] = None
    drive_clearance: Optional[float] = None
    # Additional rail support and impassable deck edges, measured from the visible geometry.
    drive_surface: Optional[Callable] = None
    layered_cover: bool = False
    plaza_distance: Optional[Callable[[float, float], float]] = None
    plaza_bounds: Optional[Tuple[float, float, float, float]] = None
    ground_match: str = 'Town ground'
    # Layout data baked for the game, all in Blender coordinates.
    landmarks: list = field(default_factory=list)
    bricks: list = field(default_factory=list)
    patrol: list = field(default_factory=list)
    spawns: dict = field(default_factory=dict)
    field_trees: list = field(default_factory=list)
    # Geometry.
    build: Optional[Callable] = None
    # Returns (masonry, hard, soft, trunks) object lists for the collision bake.
    obstacle_sets: Optional[Callable] = None
    # Extra minimap props: (x, y, width, depth, yaw, kind).
    props: Optional[Callable] = None
