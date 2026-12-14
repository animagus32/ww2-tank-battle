"""Animate barking_dogo's textured M4 track links using their repeated UV layout."""
import numpy as np

from sketchfab_mesh import array, rebuild


def build_sherman_tracks(body, name, materials):
    (material, pieces), = materials.items()
    belts = []
    lateral_centers = []
    for side in (-1, 1):
        belt_pieces = []
        for points, faces, normals, uvs, indices in pieces:
            on_side = points[faces[indices, 0], 1] * side > 0
            if on_side.any():
                belt_pieces.append((points, faces, normals, uvs, indices[on_side]))
        label = 'L' if side > 0 else 'R'
        belt, vertices = rebuild(f'{name} tread {label}', belt_pieces, body, np.zeros(3), material)

        # Every UV point appears at the same fitting on each of the 77 shoes.
        # Sort these repeats around the loop, then shift to the preceding shoe.
        # Both poses thus land exactly on the artist's geometry, even at the sprockets.
        mesh = belt.data
        indices = np.empty(len(mesh.loops), dtype=np.int32)
        mesh.loops.foreach_get('vertex_index', indices)
        uvs = array(mesh.uv_layers.active.data, 'uv', 2)
        corners, inverse = np.unique(np.column_stack((uvs, vertices[indices])), axis=0, return_inverse=True)
        _, uv_groups, repeats = np.unique(corners[:, :2], axis=0, return_inverse=True, return_counts=True)
        if not np.all(repeats == 77):
            raise ValueError('Expected each M4 track UV to repeat on 77 links per side')
        positions = corners[:, 2:]
        center = (positions.min(0) + positions.max(0)) / 2
        angle = np.arctan2(positions[:, 2] - center[2], positions[:, 0] - center[0])
        order = np.lexsort((angle, uv_groups.ravel())).reshape(-1, 77)
        next_positions = np.empty_like(positions)
        next_positions[order] = positions[np.roll(order, 1, axis=1)]
        target = np.empty_like(vertices)
        target[indices] = next_positions[inverse.ravel()]

        belt['shoeCount'] = 77
        belt['shoePitch'] = float(np.median(np.linalg.norm(next_positions - positions, axis=1)))
        belts.append(belt)
        lateral_centers.append(float(np.median(vertices[:, 1])))
        belt.shape_key_add(name='Rest')
        belt.shape_key_add(name='Next shoe').data.foreach_set('co', target.ravel())

    # Steering uses equal lever arms about the hull centreline.
    half_gauge = (lateral_centers[1] - lateral_centers[0]) / 2
    belts[0]['trackOffset'] = half_gauge
    belts[1]['trackOffset'] = -half_gauge
