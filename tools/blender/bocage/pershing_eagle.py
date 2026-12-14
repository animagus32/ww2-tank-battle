"""Register Artemis03's textured Eagle 7 meshes for the orchard garage."""
import numpy as np

from sketchfab_mesh import connected_parts, rebuild


def fit_pershing_width(groups, bounds, ratio):
    # The source fenders would widen the spawn clearance of the entire roster.
    # Fit the chassis and running gear to the existing footprint, keeping the
    # turret fittings and circular bore at the original uniform scale.
    for group, materials in groups.items():
        if group not in ('hull', 'belt') and not isinstance(group, tuple):
            continue
        for corner in bounds[group]:
            corner[1] *= ratio
        for pieces in materials.values():
            for points, _, normals, _, _ in pieces:
                points[:, 1] *= ratio
                normals[:, :, 1] /= ratio
                normals /= np.linalg.norm(normals, axis=2, keepdims=True)


def pershing_parts(obj, data):
    points, faces = data[:2]
    label = obj.parent.name
    if label == 'polySurface669':
        # Give the long whip its own pivot for the game's radio sway.
        for indices in connected_parts(points, faces):
            height = points[faces[indices], 2].max()
            yield 'antenna' if height > 250 else 'turret', indices
        return
    number = label.removeprefix('polySurface')
    if number.isdigit() and 998 <= int(number) <= 1023:
        group = ('wheel', label)
    else:
        group = {
            'polySurface675': 'hull',
            'polySurface673': 'gun',
            'polySurface674': 'shield',
            'polySurface880_f_0_101': 'belt',
        }[label]
    yield group, np.arange(len(faces))


def _link_blocks(points, faces, indices):
    # The artist exported three pin strips together (3 × 128 triangles) and
    # two tread pads together (84 + 60). Only the strips start with a narrow band.
    width = np.ptp(points[faces[indices], 1])
    blocks = {384: [], 144: []}
    start = 0
    while start < len(indices):
        sample = indices[start:start + 60]
        size = 384 if np.ptp(points[faces[sample], 1]) < .2 * width else 144
        blocks[size].append(indices[start:start + size])
        start += size
    return blocks


def build_pershing_tracks(body, name, materials):
    (material, pieces), = materials.items()
    (points, faces, normals, uv, indices), = pieces
    half_gauge = (np.abs(points[:, 1]).min() + np.abs(points[:, 1]).max()) / 2
    blocks = {}
    for side in (1, -1):
        selection = indices[points[faces[indices, 0], 1] * side > 0]
        blocks[side] = _link_blocks(points, faces, selection)

    # One pad pair is absent on the right. The two runs share the same X/Z
    # outline, so copy just that pair, retaining its UVs and corner normals.
    left, right = blocks[1][144], blocks[-1][144]
    if len(right) == len(left) - 1:
        def pad_centers(pads):
            return points[faces[np.asarray(pads)]].mean(axis=(1, 2))[:, [0, 2]]

        distance = np.linalg.norm(pad_centers(left)[:, None] - pad_centers(right), axis=2)
        missing = left[distance.min(axis=1).argmax()]
        vertices, remap = np.unique(faces[missing], return_inverse=True)
        right.append(np.arange(len(faces), len(faces) + len(missing)))
        faces = np.vstack((faces, remap.reshape(-1, 3) + len(points)))
        points = np.vstack((points, points[vertices] - [0, 2 * half_gauge, 0]))
        normals = np.vstack((normals, normals[missing]))
        uv = np.vstack((uv, uv[missing]))

    for side, rings in blocks.items():
        if any(len(parts) != 48 for parts in rings.values()):
            raise ValueError('Expected 48 complete Eagle 7 links per side')
        # Identical triangle order within each block gives an exact one-link
        # shape key, including at both bends. The lower run travels toward -X.
        ordered = []
        for parts in rings.values():
            parts = np.asarray(parts)
            centers = points[faces[parts]].mean(axis=(1, 2))
            relative = centers - (centers.min(0) + centers.max(0)) / 2
            angle = np.arctan2(relative[:, 2], relative[:, 0])
            ordered.append(parts[np.argsort(angle)])
        links = np.hstack(ordered)
        pieces = [(points, faces, normals, uv, links.ravel())]
        label = 'L' if side > 0 else 'R'
        belt, vertices = rebuild(f'GEO-{name} tread {label}', pieces, body, np.zeros(3), material)
        corners = np.empty(len(belt.data.loops), dtype=np.int32)
        belt.data.loops.foreach_get('vertex_index', corners)
        target = np.empty_like(vertices)
        target[corners] = points[faces[np.roll(links, 1, axis=0)]].reshape(-1, 3)
        belt['shoeCount'] = len(links)
        belt['shoePitch'] = float(np.median(np.linalg.norm(target - vertices, axis=1)))
        belt['trackOffset'] = float(-side * half_gauge)
        belt.shape_key_add(name='Rest')
        belt.shape_key_add(name='Next shoe').data.foreach_set('co', target.ravel())
