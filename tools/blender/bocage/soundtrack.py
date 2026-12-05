"""Synthesize an original stereo film bed from the same editorial cue sheet as Blender."""
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from story import BEATS, DURATION, cue_times


def write_mix(output,perspectives):
    rate=32000
    t=np.arange(DURATION*rate)/rate
    rng=np.random.default_rng(194407)
    mix=np.zeros((len(t),2))
    def air(times, spacing):
        xx=np.arange(0,times[-1]+spacing*2,spacing)
        return np.interp(times,xx,rng.normal(0,1,len(xx)))
    for channel in range(2):
        phase=np.cumsum(2*np.pi*(39+3*np.sin(t*.27+channel*.6)+1.9*air(t,.41))/rate)
        motion=.12+.055*np.sin(t*.45+channel*.54)
        mix[:,channel]+=motion*(np.sin(phase)+.35*np.sin(phase*2)+.14*np.cos(phase*4))
        mix[:,channel]+=.024*air(t,.011)+.011*air(t,.0007)
        ticks=np.maximum(0,np.cos(phase*.46))**13
        mix[:,channel]+=.067*ticks*air(t,.00016)
    def layer(waveform,when,level,pan):
        start=round(when*rate)
        length=min(len(waveform),len(t)-start)
        if length<=0:
            return
        angle=(1+pan)*np.pi/4
        mix[start:start+length]+=level*waveform[:length,None]*np.array([np.cos(angle),np.sin(angle)])

    for i,(_,who,_) in enumerate(BEATS):
        report,impact=cue_times(i)
        (distance,pan),(impact_distance,impact_pan)=perspectives[i]
        near=1/(1+distance/32)
        u=t[:rate*2]
        # A short broadband edge, a lower chest note and two softer mechanical transients.
        grain=rng.normal(0,.53,len(u))
        edge=(grain-np.roll(grain,1))*np.exp(-u*(69+rng.uniform(-6,6)))
        weight=(.84 if who.startswith('2') else 1.02)*rng.uniform(.95,1.05)
        thump=np.sin(2*np.pi*(39*weight*u+1.20*(1-np.exp(-u*22))))*np.exp(-u*9.8)
        body=thump*.88+air(u,.0032)*np.exp(-u*9.4)+.55*air(u,.013)*np.exp(-u*4.2)
        direct=(edge*(.45+.65*near)+body)*np.minimum(1,u*1000)
        layer(direct,report,.73+.40*near,pan)
        mechanism=(.37*air(u,.00065)+.17*np.sin(2*np.pi*286*u))*np.exp(-u*57)
        layer(mechanism,report+.10,.21*near,pan)
        layer(mechanism,report+.61,.095*near,pan)
        # Reflections share the report's texture but lose its sharp leading edge.
        for delay,level,offset in [(.13,.19,-.39),(.27,.13,.48),(.49,.088,-.32),(.76,.05,.26)]:
            layer(body,report+delay+rng.uniform(-.017,.017),level,np.clip(pan*.33+offset,-1,1))
        u=t[:rate]
        earth=(np.sin(2*np.pi*(33*u+.88*(1-np.exp(-u*19))))*.65+air(u,.005)*.71)*np.exp(-u*8.3)
        layer(earth*np.minimum(1,u*200),impact,.60/(1+impact_distance/68),impact_pan)
        for _ in range(8):
            grit=air(u,.0008)*np.exp(-u*rng.uniform(48,96))
            layer(grit,impact+rng.uniform(.12,.69),rng.uniform(.04,.095),np.clip(impact_pan+rng.uniform(-.24,.24),-1,1))
    envelope=np.minimum(np.clip(t/1.25,0,1),np.clip((DURATION-t)/3,0,1))
    pcm=(np.tanh(mix*1.24)*envelope[:,None]*29500).astype('<i2')
    with tempfile.TemporaryDirectory() as temp:
        wav=Path(temp)/'mix.wav'
        with wave.open(str(wav),'wb') as file:
            file.setparams((2,2,rate,len(t),'NONE','not compressed'))
            file.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg','-v','error','-y','-i',str(wav),'-codec:a','libmp3lame',
                        '-b:a','112k',str(output)],check=True)
