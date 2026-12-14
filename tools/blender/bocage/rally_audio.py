"""Build the racing foley bank from nicStage's two credited field recordings."""
import argparse
import subprocess
from pathlib import Path

import numpy as np

from arcade_audio import ART, RATE, encode


def read_mono(path):
    result = subprocess.run(
        ['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'],
        check=True, capture_output=True,
    )
    return np.frombuffer(result.stdout, dtype='<f4')


def loop(path, start):
    length = 4 * RATE
    overlap = round(.18 * RATE)
    source = read_mono(path)
    first = round(start * RATE)
    excerpt = source[first:first + length + overlap]
    if len(excerpt) != length + overlap:
        raise ValueError(f'{path} is too short for the selected running section')
    out = excerpt[:length].copy()
    # Crossfade the continuation onto the beginning to retain the natural cadence at the seam.
    fade = np.linspace(0, np.pi / 2, overlap)
    out[:overlap] = excerpt[length:] * np.cos(fade) + out[:overlap] * np.sin(fade)
    out -= out.mean()
    out *= min(.90 / np.max(np.abs(out)), .21 / np.sqrt(np.mean(out ** 2)))
    return out


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('idle', type=Path, help='Sherman E8 starting up and running, Freesound 368670')
    parser.add_argument('drive', type=Path, help='Sherman E8 driving, Freesound 368671')
    args = parser.parse_args()
    # Retain the orchard near/heavy reports and armor impact without re-synthesizing them.
    reports = read_mono(ART / 'orchard-foley.flac')[4 * RATE:10 * RATE]
    encode(ART / 'rally-foley.flac',
           np.concatenate([loop(args.idle, 35.4), loop(args.drive, 48.3), reports]),
           ['-c:a', 'flac'])
