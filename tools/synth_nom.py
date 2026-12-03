#!/usr/bin/env python3
"""Sintetiza audio/ogg|mp3/sfx_nom.* ("om-nom-nom"). Original Fabulaser, sin muestras de terceros (CC0)."""
import numpy as np, subprocess
from scipy.signal import lfilter
SR=32000
rng=np.random.default_rng(7)
def res(x,f,bw):
    r=np.exp(-np.pi*bw/SR); th=2*np.pi*f/SR
    a=[1,-2*r*np.cos(th),r*r]; return lfilter([1-r],a,x)
def syll(dur,f0a,f0b,form,nasal_tail):
    n=int(dur*SR); t=np.arange(n)/SR
    f0=np.linspace(f0a,f0b,n)*(1+0.012*np.sin(2*np.pi*6*t))
    ph=np.cumsum(f0)/SR; src=2*(ph%1)-1; src=src-np.mean(src)
    src=src*(1+0.0*t)
    out=sum(res(src,f,bw)*g for f,bw,g in form)
    # nasal m: low-pass murmur crossfade
    k=int(nasal_tail*n)
    mur=res(src,260,120)*2.2+res(src,1100,300)*0.2
    w=np.zeros(n); w[n-k:]=np.linspace(0,1,k)
    out=out*(1-w)+mur*w
    env=np.minimum(1,np.minimum(t/0.025,(dur-t)/0.03))
    return out*env
O=[(450,90,1.0),(850,110,0.6),(2500,200,0.12)]
Oo=[(380,80,1.0),(700,100,0.7),(2400,200,0.1)]
parts=[]
def click(a=0.5):
    n=int(0.012*SR); c=rng.standard_normal(n)*np.exp(-np.arange(n)/(0.002*SR)); c=res(c,1800,900)*a*8; return c
seq=[(0.17,150,140,O,0.55),(0.14,185,150,Oo,0.6),(0.14,172,140,Oo,0.6)]
sig=np.zeros(0)
for i,(d,a,b,f,nt) in enumerate(seq):
    s=syll(d,a,b,f,nt); gap=np.zeros(int(0.045*SR))
    sig=np.concatenate([sig,click(0.6) if i else np.zeros(0),s,gap])
sig=np.concatenate([sig,click(0.4)])
sig=sig/np.max(np.abs(sig))*0.8
pcm=(sig*32767).astype('<i2')
open('/tmp/nom.raw','wb').write(pcm.tobytes())
for ext,codec in (('ogg',['-c:a','libopus','-b:a','48k']),('mp3',['-c:a','libmp3lame','-b:a','64k'])):
    subprocess.run(['ffmpeg','-y','-loglevel','error','-f','s16le','-ar',str(SR),'-ac','1','-i','/tmp/nom.raw']+codec+[f'audio/{ext}/sfx_nom.{ext}'],check=True)
print(len(sig)/SR,'s')
