# /// script
# requires-python = ">=3.11.4,<3.14"
# dependencies = ["numpy==2.4.6", "sherpa-onnx==2.0.4"]
# ///
"""Rebuild the Mandarin calls with `uv run --no-project tools/blender/shanghai/radio.py`.

Kokoro-82M-v1.1-zh (Apache-2.0), https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh
INT8 conversion and speaker map by sherpa-onnx
https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html
Only the generated WAV files are needed by the game.
"""

import hashlib
from pathlib import Path
import tarfile
from urllib.request import urlretrieve
import wave

import numpy as np
import sherpa_onnx


ROOT = Path(__file__).resolve().parents[3]
OUTPUT = ROOT / "runtime/shanghai/radio"
CACHE = ROOT / "dist/shanghai-sound/tts"
MODEL = "kokoro-int8-multi-lang-v1_1"
URL = f"https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/{MODEL}.tar.bz2"
SHA256 = "259c9c8bc906d6078e4e0570421885dabb68b539c2f970fcbb890a58eeaf3e9c"
RATE = 16000
LEAD, LOOKOUT, CREW, DISPATCH = 82, 69, 66, 17  # zm_056, zm_030, zm_020, zf_024

# Speaker, line, base delivery speed and small changes in pace (%) across
# the take. Keep each utterance intact so the voice carries across clauses.
CALLS = {
    "start": (LEAD, "弟兄们，苏州河就交给咱们了！", 1.05, (3, -2, 5, 4, -3)),
    "wave": (LOOKOUT, "看见了！又来了一队！", 1.08, (5, 1, 7, -2)),
    "wave2": (LOOKOUT, "当心，敌车又来了！", 1.12, (7, -1, 3, 1)),
    "wave3": (LOOKOUT, "等等，后头还有一队！", 1.03, (-2, 2, 6, -1)),
    "final": (LEAD, "再撑一阵，这是最后一拨了！", 1.04, (5, -1, 5, -3)),
    "reinforce": (CREW, "嘿，援兵到了！", 1.18, (6, -1, 4, -2)),
    "repair": (CREW, "行了，车修好了！", 1.15, (0, -3, 3, -4)),
    "breach": (LOOKOUT, "糟了，他们冲进来了！", 1.11, (7, 0, 6, 2)),
    "win": (LEAD, "守住了！咱们守住了！", .98, (5, -2, 6, -3)),
    "lost": (LEAD, "这道防线，咱们没守住。", .95, (1, -2, 0, -6)),
    "bridge": (DISPATCH, "车队要过桥，拜托各位了！", 1.13, (0, 3, 0, 4, -3)),
    "bridge2": (DISPATCH, "第二批车也出发了。", 1.1, (1, -3, 2, -3)),
    "bridge3": (DISPATCH, "最后一批车，靠你们了！", 1.06, (-1, 1, 2, -4)),
    "mill": (LEAD, "看好了，厂里可不能断电。", 1.03, (2, -1, 4, -2)),
    "port": (LEAD, "船还在装货，守好码头！", 1.11, (1, 3, 6, -1)),
    "sailing": (DISPATCH, "码头回话，船已经开了。", 1.06, (-1, 2, 1, -3)),
    "sailing2": (DISPATCH, "船离岸了，谢谢你们！", 1.04, (2, 1, -1, -5)),
}


def speaker():
    CACHE.mkdir(parents=True, exist_ok=True)
    archive = CACHE / (MODEL + ".tar.bz2")
    download = archive if archive.exists() else archive.with_suffix(".part")
    if download != archive:
        urlretrieve(URL, download)
    with download.open("rb") as src:
        if hashlib.file_digest(src, "sha256").hexdigest() != SHA256:
            raise ValueError(f"Unexpected archive checksum for {download}")
    if download != archive:
        download.replace(archive)
    path = CACHE / MODEL
    required = ("model.int8.onnx", "voices.bin", "tokens.txt", "lexicon-zh.txt", "espeak-ng-data", "dict")
    if not all((path / name).exists() for name in required):
        with tarfile.open(archive) as tar:
            tar.extractall(CACHE, filter="data")
    kokoro = sherpa_onnx.OfflineTtsKokoroModelConfig(
        model=str(path / "model.int8.onnx"),
        voices=str(path / "voices.bin"),
        tokens=str(path / "tokens.txt"),
        lexicon=str(path / "lexicon-zh.txt"),
        data_dir=str(path / "espeak-ng-data"),
        dict_dir=str(path / "dict"),
    )
    model = sherpa_onnx.OfflineTtsModelConfig(kokoro=kokoro, num_threads=2)
    return sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=model))


def radio(audio, pace):
    rate = audio.sample_rate
    x = np.asarray(audio.samples, dtype=float)
    speech = np.flatnonzero(abs(x) > .009 * abs(x).max())
    # The model sometimes treats a comma as a full stop. Shorten only
    # long silences, retaining the breath on either side of the pause.
    keep = rate // 20
    end = speech[-1] + rate // 14
    x = x[:end]
    for i in reversed(np.flatnonzero(np.diff(speech) > rate * .17)):
        x = np.concatenate((x[:speech[i] + keep], x[speech[i+1] - keep:]))
    x = x[max(0, speech[0] - rate // 28):]

    # Preserve the low register and soften the high end before resampling.
    # The game's Web Audio mixer adds the radio clicks once per call.
    f = np.fft.rfftfreq(len(x), 1/rate)
    band = (1 + (90/np.maximum(f, 1))**6)**-.5 * (1 + (f/5750)**24)**-.5
    x = np.fft.irfft(np.fft.rfft(x)*band, n=len(x))
    speed = np.interp(np.linspace(0, len(pace)-1, len(x)), np.arange(len(pace)), pace)
    t = np.cumsum(1 / (rate * (1 + speed/100)))
    x = np.interp(np.arange(0, t[-1], 1/RATE), t, x)
    x[:100] *= np.linspace(0, 1, 100)
    x[-100:] *= np.linspace(1, 0, 100)

    # Reduce gain around loud syllables without saturating the waveform.
    x *= .16 / np.sqrt(np.mean(x*x))
    radius = RATE // 100
    windows = np.lib.stride_tricks.sliding_window_view(np.pad(abs(x), radius), 2*radius+1)
    gain = .9 / np.maximum(.9, windows.max(axis=1))
    kernel = np.hanning(2*radius+1)
    x *= np.convolve(gain, kernel/kernel.sum(), mode="same")
    return np.rint(x*32767).astype("<i2")


def main():
    tts = speaker()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for key, (sid, line, speed, pace) in CALLS.items():
        pcm = radio(tts.generate(line, sid=sid, speed=speed), pace)
        if not RATE / 2 < len(pcm) < 3 * RATE:
            raise ValueError(f"Out-of-range radio duration for {key}: {len(pcm)/RATE:.2f} s")
        with wave.open(str(OUTPUT / (key + ".wav")), "wb") as out:
            out.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            out.writeframes(pcm.tobytes())
        print(f"{key:<10} {len(pcm)/RATE:.2f} s   {line}", flush=True)


if __name__ == "__main__":
    main()
