"""Original music and foley for the playable orchard. Run with NumPy and ffmpeg."""
from pathlib import Path
import subprocess
import tempfile
import wave

import numpy as np

RATE = 32000
ART = Path(__file__).resolve().parents[3]/'runtime/bocage'
TAU = 2*np.pi


def encode(path, signal, options):
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp)/'audio.wav'
        with wave.open(str(wav), 'wb') as out:
            out.setparams((1 if signal.ndim==1 else signal.shape[1], 2, RATE, 0, 'NONE', ''))
            out.writeframes((np.clip(signal,-1,1)*32760).astype('<i2').tobytes())
        subprocess.run(['ffmpeg','-v','error','-y','-i',str(wav),*options,str(path)],check=True)


def foley():
    # Each mono slot is exactly two seconds. The first two loop without a gap.
    t = np.arange(2*RATE)/RATE
    rng = np.random.default_rng(218413)
    def grit(step, loop=False):
        points = rng.normal(size=2*step+1)
        if loop: points[-1]=points[0]
        return np.interp(t*step,np.arange(len(points)),points)
    engines=[]
    for loaded in (False,True):
        hz=34 if not loaded else 49
        p=TAU*hz*t+.17*np.sin(TAU*2*t)+.10*np.sin(TAU*3.5*t)
        exhaust=(np.sin(p)+.48*np.sin(2*p-.55)+.25*np.sin(3*p+.4)+.14*np.sin(5*p))
        chug=(.70+.22*np.cos(p*.5)+.08*np.cos(TAU*3*t)) if not loaded else (.66+.34*np.cos(TAU*12*t))
        shoe=(.5+.5*np.cos(TAU*(12 if loaded else 4)*t))**15
        engine=.46*exhaust*chug+.07*grit(190,True)+.045*grit(1400,True)
        engine+=shoe*(.26 if loaded else .06)*(.6*grit(6000,True)+np.cos(TAU*524*t))
        engines.append(np.tanh(engine))
    def strike(freq,fall):
        return np.sin(TAU*(freq*t+1.23*(1-np.exp(-t*30))))*np.exp(-fall*t)
    def late(signal,delay):
        frames=round(delay*RATE)
        return np.pad(signal,(frames,0))[:len(t)]
    def smooth(sig, width):
        w = max(2, int(width))
        cs = np.cumsum(np.pad(sig, (w, 0)))
        a = (cs[w:] - cs[:-w]) / w
        cs2 = np.cumsum(np.pad(a, (w, 0)))
        return (cs2[w:] - cs2[:-w]) / w

    def load_cannon_ref():
        ref_path = Path(__file__).resolve().parent / 'cannon-ref.flac'
        raw_bytes = subprocess.run(
            ['ffmpeg', '-v', 'error', '-i', str(ref_path), '-f', 'f32le', '-ac', '1', '-ar', str(RATE), '-'],
            capture_output=True, check=True
        ).stdout
        ref = np.frombuffer(raw_bytes, dtype='<f4').copy()
        peak = float(np.max(np.abs(ref)))
        return ref / peak if peak > 0 else ref

    cannon_ref = load_cannon_ref()

    def cannon(deep):
        raw = rng.normal(size=len(t))
        rate = 0.80 if deep else 1.06
        pos = np.arange(len(t)) * rate
        real = np.interp(pos, np.arange(len(cannon_ref)), cannon_ref, left=0.0, right=0.0)
        if deep:
            sub = smooth(real, 32)
            real = real * 0.88 + sub * 0.66
        # Close-range Friedlander blast wave P(t) = (1 - t/T+) * exp(-alpha * t) + supersonic muzzle-brake crack
        t_plus = 0.0068 if deep else 0.0045
        alpha = 130.0 if deep else 180.0
        friedlander = (1.0 - t / t_plus) * np.exp(-alpha * t) * (t < 0.045)
        crack_hi = (raw - smooth(raw, 4)) * np.exp(-t / (0.028 if deep else 0.018))
        crack_mid = (smooth(raw, 3) - smooth(raw, 12)) * np.exp(-t / (0.042 if deep else 0.028))
        shock = np.tanh((friedlander * 0.95 + crack_hi * 0.55 + crack_mid * 0.45) * 1.4) * (0.48 if deep else 0.44)
        # Understated band-passed mechanical breech recoil thud (+0.055s) and brass shell clink (+0.36s)
        breech_noise = (smooth(raw, 6) - smooth(raw, 28)) * np.exp(-t * 36.0)
        clink_noise = (smooth(raw, 2) - smooth(raw, 7)) * np.exp(-t * 28.0)
        mech = late(breech_noise, 0.055) * 0.13 + late(clink_noise, 0.36) * 0.09
        return real * 1.05 + shock + mech
    def band_noise(lo_hz, hi_hz, order=2):
        raw = rng.normal(size=len(t))
        freqs = np.fft.rfftfreq(len(t), 1.0 / RATE)
        hp = np.where(freqs > 0, 1.0 / np.sqrt(1.0 + (lo_hz / np.maximum(freqs, 1e-6)) ** (2 * order)), 0.0)
        lp = 1.0 / np.sqrt(1.0 + (freqs / hi_hz) ** (2 * order))
        sig = np.fft.irfft(np.fft.rfft(raw) * hp * lp, n=len(t))
        rms = float(np.sqrt(np.mean(sig ** 2)))
        return sig / rms if rms > 0 else sig

    def lp_sig(sig, fc_hz, order=2):
        pad = 1024
        padded = np.pad(sig, (pad, pad))
        freqs = np.fft.rfftfreq(len(padded), 1.0 / RATE)
        lp = 1.0 / np.sqrt(1.0 + (freqs / fc_hz) ** (2 * order))
        out = np.fft.irfft(np.fft.rfft(padded) * lp, n=len(padded))[pad:-pad]
        return out * np.minimum(1.0, np.arange(len(sig)) * (800.0 / RATE))

    def street_tail(sig, wet=0.22):
        tail = np.zeros_like(sig)
        for delay, amp, fc in ((0.042, 0.38, 1800), (0.095, 0.25, 1100), (0.175, 0.15, 700), (0.285, 0.09, 450)):
            tail += amp * lp_sig(late(sig, delay), fc)
        return sig + wet * tail

    def armor_modes(modes, grit_sig):
        out = np.zeros_like(t)
        for freq, amp, decay, bend in modes:
            phase = TAU * (freq * t + bend * (1.0 - np.exp(-t * 95.0))) + 0.22 * grit_sig * np.exp(-t * 48.0)
            out += amp * np.sin(phase) * np.exp(-t * decay)
        return out

    grit_hi = grit(5200)
    blast_ref = np.interp(np.arange(len(t)) * 1.24, np.arange(len(cannon_ref)), cannon_ref, left=0.0, right=0.0)
    wreck_ref = np.interp(np.arange(len(t)) * 0.74, np.arange(len(cannon_ref)), cannon_ref, left=0.0, right=0.0)

    hit_crunch = (
        0.42 * band_noise(900, 6200) * np.exp(-t * 72.0)
        + 0.32 * band_noise(2600, 9500) * np.exp(-t * 145.0)
        + 0.45 * strike(112, 22)
        + 0.34 * band_noise(50, 240) * np.exp(-t * 26.0)
        + armor_modes([(285, 0.24, 34, 9), (448, 0.18, 40, 12), (712, 0.14, 48, 16), (1090, 0.10, 56, 22), (1640, 0.06, 68, 28)], grit_hi)
    )
    hit_interior = late(
        0.72 * lp_sig(blast_ref, 980)
        + 0.36 * band_noise(155, 480) * np.exp(-t * 16.0)
        + 0.40 * band_noise(45, 110) * np.exp(-t * 11.0),
        0.014,
    )
    hit_spall = (
        late(0.18 * band_noise(1800, 6500) * np.exp(-t * 42.0), 0.055)
        + late(0.14 * band_noise(1800, 6500) * np.exp(-t * 36.0), 0.135)
        + late(0.10 * band_noise(1800, 6500) * np.exp(-t * 28.0), 0.26)
    )
    metal = street_tail(hit_crunch + hit_interior + hit_spall, wet=0.20)

    fried_nonpen = (1.0 - t / 0.0028) * np.exp(-t * 320.0) * (t < 0.016)
    nonpen_raw = (
        0.48 * band_noise(1500, 8200) * np.exp(-t * 120.0)
        + 0.38 * fried_nonpen
        + 0.50 * strike(86, 18)
        + 0.32 * band_noise(55, 220) * np.exp(-t * 30.0)
        + armor_modes(
            [(218, 0.28, 19, 8), (231, 0.24, 21, 8), (346, 0.22, 25, 11), (524, 0.18, 30, 14),
             (772, 0.14, 36, 18), (1148, 0.10, 44, 24), (1610, 0.07, 54, 30)],
            grit_hi,
        )
        + sum(late(amp * band_noise(2800, 9200) * np.exp(-t * 75.0), at) for at, amp in ((0.018, 0.18), (0.046, 0.13), (0.088, 0.09), (0.142, 0.05)))
    )
    nonpen = street_tail(nonpen_raw, wet=0.18)

    fried_wreck = (1.0 - t / 0.0085) * np.exp(-t * 115.0) * (t < 0.05)
    wreck_raw = (
        0.78 * (wreck_ref * 0.85 + 0.55 * lp_sig(wreck_ref, 240))
        + 0.42 * fried_wreck
        + 0.38 * band_noise(900, 6200) * np.exp(-t * 55.0)
        + 0.44 * strike(42, 6.5)
        + late(0.42 * band_noise(45, 780) * np.exp(-t * 3.0) + 0.24 * band_noise(2000, 7200) * np.exp(-t * 4.5), 0.075)
        + late(0.32 * armor_modes([(240, 0.25, 18, 7), (410, 0.20, 24, 10), (690, 0.14, 32, 14)], grit_hi) + 0.25 * band_noise(120, 950) * np.exp(-t * 12.0), 0.21)
        + late(0.24 * band_noise(140, 1400) * np.exp(-t * 14.0) + 0.18 * band_noise(2200, 7800) * np.exp(-t * 18.0), 0.44)
        + late(0.16 * band_noise(110, 900) * np.exp(-t * 11.0), 0.72)
    )
    wreck = street_tail(wreck_raw, wet=0.28)

    thud_ref = 0.22 * lp_sig(cannon_ref[:len(t)], 260) * np.exp(-t * 10.0)
    soil = 0.57 * strike(64, 14) + 0.56 * grit(710) * np.exp(-t * 20) + thud_ref
    brick = 0.47 * strike(99, 16) + 0.66 * grit(5400) * np.exp(-t * 32) + thud_ref * 0.7
    stone = 0.48 * strike(137, 20) + 0.42 * grit(4600) * np.exp(-t * 34) + thud_ref * 0.8
    for at in (.08, .135, .20, .29, .405, .526):
        grain = grit(2600) * np.exp(-t * 85)
        brick += late(grain, at) * (.27 - at * .35)
        soil += late(grain, at) * .105
        stone += late(grain, at + .016) * .12
    soil = street_tail(soil, wet=0.15)
    brick = street_tail(brick, wet=0.15)
    stone = street_tail(stone, wet=0.15)

    shots = []
    voices = [cannon(False), cannon(True), metal, wreck, soil, brick, stone]
    latch = (.24 * grit(2300) + .19 * np.sin(TAU * 420 * t)) * np.exp(-t * 70)
    latch += late((.33 * grit(3600) + .17 * np.sin(TAU * 790 * t)) * np.exp(-t * 95), .072)

    whiz_phi = TAU * (520.0 * t + (1520.0 / 5.6) * (1.0 - np.exp(-5.6 * t)))
    tumble = 0.52 + 0.48 * np.sin(TAU * (35.0 - 12.0 * np.minimum(t, 0.8)) * t)
    whiz = (
        (0.62 * np.sin(whiz_phi) + 0.26 * np.sin(2.0 * whiz_phi + 0.4) + 0.12 * np.sin(3.0 * whiz_phi + 0.9)) * tumble
        + 0.20 * band_noise(900, 3400)
    ) * np.exp(-t * 5.8)
    ricochet_raw = (
        0.46 * band_noise(2200, 9600) * np.exp(-t * 95.0)
        + armor_modes([(390, 0.20, 36, 10), (715, 0.18, 44, 16), (1360, 0.14, 56, 24), (2310, 0.09, 72, 34)], grit_hi)
        + 0.24 * strike(138, 28)
        + late(0.56 * whiz, 0.018)
    )
    ricochet = street_tail(ricochet_raw, wet=0.18)

    for idx, sound in enumerate([*voices, latch, ricochet, nonpen]):
        if idx < 2:
            sound = np.tanh(sound * 1.45)
            peak = np.max(np.abs(sound))
            if peak > 0:
                sound = sound * (0.97 / peak)
            sound = sound * np.minimum(1, t * 1000) * np.clip((2 - t) / 0.12, 0, 1)
        elif idx == 7:
            sound = np.tanh(sound * 1.33) * np.minimum(1, t * 1300) * np.minimum(1, (2 - t) * 15)
        else:
            sound = np.tanh(sound * 1.25)
            peak = np.max(np.abs(sound))
            if peak > 0:
                sound = sound * (0.94 / peak)
            sound = sound * np.minimum(1, t * 1200) * np.clip((2 - t) / 0.08, 0, 1)
        shots.append(sound)
    encode(ART/'orchard-foley.flac',np.concatenate([*engines,*shots]),['-c:a','flac'])


def score():
    # Sixteen bars in 4/4. Notes and reverberation are folded across the loop seam.
    beat=.64
    bar=4*beat
    size=round(16*bar*RATE)
    mix=np.zeros((size,2))
    rng=np.random.default_rng(713)
    def place(signal,when,volume,pan):
        start=round(when*RATE)%size
        stereo=signal[:,None]*volume*np.array([np.cos((1+pan)*np.pi/4),np.sin((1+pan)*np.pi/4)])
        n=min(len(signal),size-start)
        mix[start:start+n]+=stereo[:n]
        if n<len(signal): mix[:len(signal)-n]+=stereo[n:]
    def note(midi,start,length,voice,level,pan):
        sustain=length*beat
        attack,release={'bass':(.037,.24),'viola':(.23,.59),'horn':(.17,.65),'pluck':(.008,.28)}[voice]
        t=np.arange(round((sustain+release)*RATE))/RATE
        hz=440*2**((midi-69)/12)
        p=TAU*hz*t
        env=(1-np.exp(-t/attack))*np.clip(1-(t-sustain)/release,0,1)**2
        if voice=='bass':
            tone=np.sin(p)+.46*np.sin(2*p)+.19*np.sin(3*p+.2)
        elif voice=='pluck':
            tone=(np.sin(p)+.64*np.sin(2*p)+.22*np.sin(4*p))*np.exp(-4.5*t)
        elif voice=='horn':
            p+=.0015*hz*np.sin(TAU*4.7*t)*np.minimum(1,t*2)
            tone=np.sin(p)+.49*np.sin(2*p)+.27*np.sin(3*p)+.12*np.sin(4*p)
        else:
            tone=np.zeros(len(t))
            for drift in (.9983,1.0016):
                q=p*drift+.0016*hz*np.sin(TAU*(4.9+drift*.3)*t)
                tone+=sum(np.sin(k*q+.1*k)*(.5/k**1.35) for k in range(1,7))
        dry=tone*env
        place(dry,start*beat,level,pan)
        for delay,amp in ((.091,.13),(.183,.10),(.32,.07)):
            place(dry,start*beat+delay,level*amp,-pan)
    chords=[(38,53,57),(38,52,57),(34,50,53),(36,52,55),
            (38,53,57),(41,53,57),(36,52,55),(33,52,55),
            (38,53,57),(34,50,53),(41,53,57),(36,52,55),
            (34,50,53),(36,52,55),(33,49,52),(38,52,57)]
    # A three-note call returns an octave lower before the final unresolved chord.
    calls={1:[(0,69,1.4),(1.75,67,.7),(2.75,65,1.7)],4:[(.5,64,1.2),(2,65,2.4)],
           7:[(0,64,2.3)],9:[(0,72,1.3),(1.75,69,.85),(3,65,2.5)],
           12:[(.5,62,1.15),(2,64,1.65)],14:[(0,61,1.8),(2.5,57,2.3)]}
    for i,(root,third,fifth) in enumerate(chords):
        start=i*4
        note(root,start,3.55,'bass',.24,-.08)
        note(third,start+.10,3.50,'viola',.110,-.47)
        note(fifth,start+.28,3.34,'viola',.094,.45)
        for off,pitch in ((.50,root+12),(1.52,fifth),(2.50,root+12),(3.25,third)):
            note(pitch,start+off,.55,'pluck',.128 if off==.50 else .089,.24)
        for off,pitch,length in calls.get(i,[]):
            note(pitch,start+off,length,'horn',.161,-.16)
        for off in ([0,2.76,3.51] if i%4==3 else [0,2.5]):
            t=np.arange(round(.54*RATE))/RATE
            body=np.sin(TAU*(56*t+.72*(1-np.exp(-t*19))))*np.exp(-t*9)
            noise=rng.normal(0,.27,len(t))*np.exp(-t*52)
            place((body+noise)*np.minimum(1,t*135),(start+off)*beat,.17 if off==0 else .084,.14)
    encode(ART/'orchard-watch.mp3',np.tanh(mix*1.38),['-c:a','libmp3lame','-b:a','144k',
           '-metadata','title=果园守夜','-metadata','album=果园防线'])


if __name__=='__main__':
    foley()
    score()
