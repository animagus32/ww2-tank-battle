"""Front at Dawn. Original 32-bar game loop using the CC0 VSCO 2 CE recordings.

The sampler and room run only when rebuilding the MP3. The browser needs
neither the sample library nor a synthesizer. See the adjacent README.
"""
from pathlib import Path
from urllib.parse import quote
import subprocess

import numpy as np
import soundfile as sf
from scipy import signal

REVISION = '440300901dfe9275fd84e0b7763af1f8443ae62e'
SOURCE = f'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/{REVISION}/'
BEAT = .64
BARS = 32

# Concert MIDI keys, filename, stereo seat, high-pass frequency, onset lead.
# The library labels middle C as C3 on the orchestral takes and C4 on keys/harp.
STRINGS = 'Strings/'
PERC = 'Percussion/'
MARCH = 'VSCO 1 Percussion/drums/snare/drum3_marching/snare3_'
SEATS = {
    'bass': ((28,31,34,36,38,40,42), STRINGS+'Solo Contrabass/SusNV/BKCtbss_SusNV_{}_v3_rr1.wav', .15, 32, .033),
    'cello': ((36,40,43,47,50,53,57,60), STRINGS+'Cello Section/susvib/susvib_{}_v3_1.wav', .33, 55, .066),
    'bow': ((36,40,43,47,50,53,57,60), STRINGS+'Cello Section/spic/spic_{}_v2_RR%s.wav', .28, 68, .012),
    'viola': ((48,52,55,59,62,65,69), STRINGS+'Viola Section/susvib/ViolaEns_susvib_{}_v2_1.wav', -.12, 130, .075),
    'strings': ((55,59,62,66,69,72,76,79), STRINGS+'Violin Section/susVib/VlnEns_susVib_{}_v2.wav', -.44, 165, .086),
    'spic': ((55,59,62,66,69,72,76), STRINGS+'Violin Section/Spic/VlnEns_Spic_{}_v2_rr1.wav', -.49, 180, .016),
    'tremolo': ((62,66,69,72,76), STRINGS+'Violin Section/Trem/VlnEns_Trem_{}_v1.wav', .39, 200, .11),
    'horn': ((50,53,57,60), 'Brass/F Horn/sus/MOHorn_sus_{}_v2_1.wav', -.23, 110, .064),
    'horns': ((50,53,57,60), 'Brass/F Horn/sus/MOHorn_sus_{}_v3_1.wav', .06, 108, .055),
    'brass': ((39,41,46,50,53), 'Brass/Tenor Trombone/sus/tenortbn_sus_{}_v2_1.wav', .38, 56, .04),
    'trumpet': ((57,60,63,67), 'Brass/Trumpet/sus/Sum_SHTrumpet_sus_{}_v1_rr1.wav', .21, 165, .045),
    'oboe': ((58,62,65,70,74), 'Woodwinds/Oboe/Vib/Oboe_Vib_{}_v1_Main.wav', -.04, 200, .052),
    'piano': ((43,48,55,60,67,72,79), 'Keys/Upright Nr1/UR1_{}_pp_RR1.wav', -.14, 100, .002),
    'harp': ((45,48,52,55,59,62,65,69,72), STRINGS+'Harp/KSHarp_{}_mf.wav', .47, 145, .004),
}


def take(folder, name):
    path = folder/name
    if not path.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix('.part')
        subprocess.run(['curl', '-fsSL', '--retry', '3', SOURCE+quote(name), '-o', str(tmp)], check=True)
        tmp.replace(path)
    return path


def filter_signal(samples, rate, frequency, kind):
    sections = signal.butter(2, frequency, btype=kind, output='sos', fs=rate)
    return signal.sosfilt(sections, samples, axis=0).astype(np.float32)


def fold(bus, sound, frame):
    start = frame % len(bus)
    first = min(len(sound), len(bus)-start)
    bus[start:start+first] += sound[:first]
    if first < len(sound):
        bus[:len(sound)-first] += sound[first:]


class Orchestra:
    def __init__(self, folder, rate):
        self.folder = Path(folder)
        self.rate = rate
        self.dry = np.zeros((round(BARS*4*BEAT*rate), 2), np.float32)
        self.send = np.zeros_like(self.dry)
        self.rng = np.random.default_rng(194406)
        self.strokes = 0
        self.samples = {}

    def mic(self, path, low):
        if (path, low) in self.samples:
            return self.samples[path, low]
        data, hz = sf.read(take(self.folder, path), dtype='float32', always_2d=True)
        data = data.mean(axis=1)
        data = filter_signal(data, hz, low, 'highpass')
        if hz != self.rate:
            data = signal.resample_poly(data, self.rate, hz)
        # Balance the different microphone distances using short-term energy.
        block = self.rate//16
        levels = (data[:len(data)//block*block].reshape(-1, block)**2).mean(axis=1)
        data /= max(np.sqrt(levels.max()), np.max(abs(data))/7)
        onset = np.argmax(abs(data) > .065*np.max(abs(data)))
        self.samples[path, low] = data[max(0, onset-self.rate//125):]
        return self.samples[path, low]

    def place(self, samples, beat, volume, seat, send, lead=0):
        when = round((beat*BEAT-lead+self.rng.normal(0, .007))*self.rate)
        angle = (seat+1)*np.pi/4
        pair = (samples*volume)[:, None]*np.array([np.cos(angle), np.sin(angle)], np.float32)
        fold(self.dry, pair, when)
        fold(self.send, pair*send, when)

    def note(self, voice, key, at, length, level, swell=0):
        keys, path, seat, low, lead = SEATS[voice]
        root = min(keys, key=lambda k:abs(k-key))
        octave = root//12-(1 if voice in ('piano','harp') else 2)
        name = 'C C# D D# E F F# G G# A A# B'.split()[root % 12]+str(octave)
        if voice == 'bow':
            self.strokes += 1
            path = path % (1+self.strokes%2)
        data = self.mic(path.format(name), low)
        short = voice in ('bow','spic','harp','piano')
        attack = .003 if short else min(.155, length*BEAT*.2)
        release = .095 if short else min(.28, .095+length*.045)
        delay = min(lead, length*BEAT*.18)
        # Independent timings, small intonation differences and alternating bow strokes.
        ratio = 2**((key-root+self.rng.normal(0, .022))/12)
        end = length*BEAT+delay
        n = min(round((end+release)*self.rate), int((len(data)-1)/ratio))
        t = np.arange(n)/self.rate
        wave = np.interp(t*self.rate*ratio, np.arange(len(data)), data)
        env = np.minimum(1, t/attack)*np.clip((min(end+release,n/self.rate)-t)/release, 0, 1)**1.6
        if not short:
            env *= (1+swell*(np.minimum(1,t/end)-.5))*(.88+.12*np.sin(np.pi*t/end))
        wave = (wave*env).astype(np.float32)
        self.place(wave, at, level*self.rng.uniform(.966,1.035), seat, .35, delay)

    def drum(self, at, strength, soft=False):
        name = 'BDrumNewhit_v4_rr2_Sum.wav' if soft else 'BDrumNewhit_v6_rr1_Sum.wav'
        self.place(self.mic(PERC+name, 28)[:self.rate*2], at, strength, 0, .25, .014)
        # A short descending resonance gives the concert drum weight on small speakers.
        t = np.arange(self.rate)/self.rate
        phase = np.pi*2*(48*t+.92*(1-np.exp(-31*t)))
        body = (np.sin(phase)+.32*np.sin(2*phase))*np.exp(-6.8*t)*np.minimum(1,t*85)
        self.place(body.astype(np.float32), at, .95*strength, 0, .19)

    def snare(self, at, strength):
        name = self.rng.choice(['f_1','f_2','mp_1'] if strength>.12 else ['p_1','p_3','pp_1'])
        self.place(self.mic(MARCH+name+'.wav', 135), at, strength, -.26, .38, .012)

    def cymbal(self, at, strength, rise=False):
        name = 'susCymb1-cresc-Short_v1.wav' if rise else 'susCymb1-hit_mp_rr1.wav'
        wave = self.mic(PERC+name, 500)
        lead = np.argmax(abs(wave))/self.rate if rise else .01
        self.place(wave, at, strength, .29, .5, lead)

    def mix(self):
        # Decorrelated reflections and a darker late tail. Wrap the hall as well
        # as the dry instruments so the loop never has to fade through silence.
        rate = self.rate
        dry = self.dry
        t = np.arange(round(2.9*rate))/rate
        for ch in (0,1):
            ir = self.rng.standard_normal(len(t))*np.exp(-2.6*t)*np.clip((t-.035)/.055,0,1)
            ir = filter_signal(ir, rate, 4900, 'lowpass')
            ir /= np.linalg.norm(ir)
            for delay, gain in [(25,.25),(46,-.25),(72,.23),(118,-.18)]:
                ir[round(rate*(delay+self.rng.uniform(-5,5))*.001)] += gain
            source = .72*self.send[:,ch]+.74*self.send[:,1-ch]
            tail = signal.oaconvolve(filter_signal(source, rate, 150, 'highpass'), ir)
            dry[:,ch] += tail[:len(dry)]
            dry[:len(tail)-len(dry),ch] += tail[len(dry):]
        # Shared stereo gain, with circular lookahead across the repeat.
        from scipy.ndimage import maximum_filter1d, uniform_filter1d
        peak = maximum_filter1d(np.max(abs(dry),axis=1), rate//5, mode='wrap')
        level = uniform_filter1d(peak, rate//6, mode='wrap')
        dry /= np.maximum(.9,level[:,None])**.32
        mix = .93*np.tanh(dry*.73)
        # Give the browser's resampler a quiet boundary in both channels.
        # Move the cut by at most 12 ms, preserving the exact bar count.
        cuts = np.arange(-round(.012*rate), 1)
        cost = np.max(abs(mix[cuts]), axis=1) + np.max(abs(mix[cuts-1]), axis=1)
        cost += .6*np.max(abs(mix[cuts+1]-mix[cuts-2]), axis=1)
        return np.roll(mix, -cuts[cost.argmin()], axis=0)


# Bass, low strings, inner voice, upper voice, colour tone. Inversions let
# the bass move under held notes instead of simply following chord roots.
DM = (38,45,53,62,69)
BB = (34,41,53,62,69)
F = (29,41,53,60,69)
C = (36,43,52,60,67)
GM = (31,43,53,58,67)
A = (33,45,52,61,69)
FA = (33,41,53,60,69)
CE = (40,43,52,60,67)
AM = (33,45,52,60,69)
CHANGES = (
    DM, BB, F, CE, DM, BB, GM, A,
    DM, DM, BB, C, GM, BB, AM, A,
    BB, F, C, DM, BB, FA, GM, A,
    DM, C, BB, FA, GM, DM, BB, A,
)
ENERGY = (
    .84,.79,.84,.89,.95,.94,1.01,1.03,
    .71,.69,.74,.78,.81,.85,.91,.97,
    .94,.93,.98,1.00,.99,.95,1.01,1.03,
    .53,.49,.54,.56,.63,.68,.77,.83,
)
# Four phrases. Pairs give sounding pitch and length in beats, zero for rests.
CALL = (
    (57,1, 62,1.5, 64,.5, 65,1), (62,2.5, 60,.5, 58,1),
    (57,1.5, 53,.5, 57,1, 60,1), (55,2, 0,1, 55,.5, 57,.5),
    (65,1.5, 64,.5, 62,1, 57,1), (58,1, 60,1, 62,2),
    (58,1, 62,1, 60,.5, 58,.5, 55,1), (57,2, 61,1, 64,.75, 0,.25),
)
ANSWER = (
    (74,2.5, 72,.5, 70,1), (69,2, 65,1, 69,1),
    (67,1, 72,1.5, 74,.5, 76,1), (77,1.5, 76,.5, 74,2),
    (77,1, 81,1, 79,.5, 77,.5, 74,1), (72,1.5, 69,.5, 65,1, 69,1),
    (70,1.5, 74,.5, 77,1, 76,.5, 74,.5), (76,2.5, 73,1, 0,.5),
)


def render(folder, rate):
    band = Orchestra(folder, rate)
    note = band.note

    def phrase(voice, bar, line, volume, transpose=0):
        start = bar*4
        for key, beats in zip(line[::2], line[1::2]):
            if key:
                gain = volume*(1 if beats >= 1 else .81)
                note(voice, key+transpose, start, beats*.955, gain, .27)
            start += beats
        assert abs(start-(bar+1)*4)<.001

    for i, ((bass,low,mid,upper,high), power) in enumerate(zip(CHANGES,ENERGY)):
        t = 4*i
        bridge = 8 <= i < 16
        quiet = 24 <= i < 30
        # Tied harmony, with an occasional suspended fourth resolving on beat 3.
        note('bass', bass, t, 3.87, .17*power, .26)
        note('cello', low, t, 3.91, .097*power, .42)
        note('viola', mid, t+.04, 3.83, .094*power, .43)
        if i%8==7:
            note('strings', 62, t, 1.92, .096*power)
            note('strings', 61, t+2, 1.86, .11*power, .6)
        else:
            note('strings', upper, t+.035, 3.82, (.057 if bridge else .083)*power, .53)
        if i%8 in (2,3,5,6,7) and not quiet:
            note('tremolo', high, t, 3.92, .052*power, .95)
        if i in (0,2,4,5,6,7,12,14,15,16,18,19,20,22,23,30,31):
            note('brass', bass+12 if bass<36 else bass, t, 2.6 if i%2==0 else 3.74, .117*power, .62)

        # Bow accents alternate between a broad pulse and a quicker 3+3+2 figure.
        root = bass if bass>=36 else bass+12
        if quiet or i==0:
            note('piano', root+12, t, 3.8, .16)
            for j, key in enumerate((mid,upper,high,upper,mid+12)):
                note('harp', key, t+(.05,.5,1.5,2.5,3.5)[j], 2.1, (.10,.12,.14,.09,.07)[j])
        else:
            pattern = (root,low,root+12,low,mid,root+12,low,mid) if i%2==0 else (root,root+12,mid,low,root+12,mid,low,root+12)
            if i%8==7:
                pattern = (45,52,57,45,52,57,61,0)
            for j, key in enumerate(pattern):
                if not key or (i<4 and j in (1,4,7)) or (bridge and i%2==1 and j==4):
                    continue
                accent = (1,.37,.56,.9,.45,.52,.82,.45)[j]
                note('bow', key, t+j*.5, .54, (.23 if bridge else .177)*power*accent)
                if 3<=i<24 and j in (0,3,6):
                    note('spic', upper if j!=3 else high, t+j*.5+.013, .53, .109*power*accent)
                elif 12<=i<24 and j in (1,5,7):
                    note('spic', mid+12, t+j*.5, .34, .045*power)
            if i in (1,3,5,9,11,13,17,19,21,30):
                for j, key in enumerate((low+12,upper,high,mid+12)):
                    note('harp', key, t+2.45+j*.32, 1.4, .083)

        if i<8:
            # First eight bars accompany the four camera moves.
            phrase('horn', i, CALL[i], .196)
            if i>=2:
                phrase('horns', i, CALL[i], .09)
            if i>=4:
                phrase('strings', i, CALL[i], .086, 12)
            if i in (0,1,3,5,7):
                phrase('piano', i, CALL[i], .102, 12)
        elif bridge:
            if i in (8,10,12,14):
                note('horns', low+12, t, 1.6, .115, .41)
                note('brass', low, t+2.5, 1.14, .105)
            if i>=12:
                phrase('cello', i, CALL[i-8], .115, -12)
        elif i<24:
            phrase('strings', i, ANSWER[i-16], .137)
            phrase('horns', i, ANSWER[i-16], .157, -12)
            if i>=18:
                phrase('trumpet', i, ANSWER[i-16], .079, -12)
        else:
            phrase('piano', i, CALL[i-24], .157, 12)
            if i in (24,25,26,27):
                phrase('oboe', i, CALL[i-24], .086, 12)
            if i>=28:
                phrase('cello', i, CALL[i-24], .136)
            if i>=30:
                phrase('horn', i, CALL[i-24], .12)

        if not quiet:
            band.drum(t, .42*power)
            if i%2 or bridge:
                band.drum(t+2.5, .257*power, True)
            if i in (3,7,11,15,19,23,31):
                band.drum(t+3.5, .247, True)
            if i>=2:
                level = .77 if i<4 or i>=30 else 1
                for offset, strength in ((1,.122),(2.76,.052),(3,.145)):
                    band.snare(t+offset, strength*level*power)
                if i%2:
                    for j in range(4 if i%4==3 else 2):
                        band.snare(t+3.5+.125*j, (.056+.015*j)*level)
                if bridge or 18<=i<24:
                    band.snare(t+.72,.047)
                    band.snare(t+1.53,.078)
        if i in (0,4,8,16,20,24):
            band.cymbal(t,.077 if i in (4,16) else .044)
        if i in (4,8,16,20,24):
            band.cymbal(t,.058, True)
    band.samples.clear()
    return band.mix()
