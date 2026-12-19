"""Original background music for the Sightline video (made from code: no samples, no downloads).
Soft pads + plucked arpeggio + light kick, 96 BPM, 4 minutes, 48 kHz stereo WAV. Usage: python music.py <out.wav>"""
import numpy as np, wave, os, sys

SR = 48000
BPM = 96
BEAT = 60 / BPM
BAR = 4 * BEAT
DUR = 240.0
OUT = sys.argv[1] if len(sys.argv) > 1 else "music_bed.wav"

def midi(n): return 440.0 * 2 ** ((n - 69) / 12)

# Fmaj7 - G6 - Em7 - Am7, voiced warm (different from the WAICY bed)
CHORDS = [[41, 48, 52, 57, 60], [43, 50, 55, 59, 64], [40, 47, 55, 59, 62], [45, 52, 55, 60, 64]]
ARP = [[72, 77, 81, 76], [71, 74, 79, 76], [71, 74, 79, 83], [72, 76, 81, 79]]

N = int(DUR * SR)
L = np.zeros(N); R = np.zeros(N)
t_all = np.arange(N) / SR

def add(sig, start, pan=0.0):
    i = int(start * SR); j = min(N, i + len(sig))
    if j <= i: return
    s = sig[: j - i]
    L[i:j] += s * (1 - max(0, pan)); R[i:j] += s * (1 + min(0, pan))

def pad(notes, dur):
    n = int(dur * SR); t = np.arange(n) / SR
    env = np.minimum(1, t / 1.6) * np.minimum(1, (dur - t) / 1.4).clip(0, 1)
    s = np.zeros(n)
    for k, m in enumerate(notes):
        f = midi(m)
        for det in (-0.12, 0.0, 0.11):
            fd = f * 2 ** (det / 12)
            s += (np.sin(2 * np.pi * fd * t) + 0.18 * np.sin(4 * np.pi * fd * t + 0.3)) / (1 + k * 0.25)
    return s * env * 0.022

def pluck(m, dur=1.2):
    n = int(dur * SR); t = np.arange(n) / SR; f = midi(m)
    env = np.exp(-t * 4.2) * np.minimum(1, t / 0.006)
    s = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) * np.exp(-t * 6) + 0.1 * np.sin(6 * np.pi * f * t) * np.exp(-t * 9)
    return s * env * 0.05

def kick():
    n = int(0.35 * SR); t = np.arange(n) / SR
    f = 52 + 70 * np.exp(-t * 28)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t * 9) * 0.16

def bass(m, dur):
    n = int(dur * SR); t = np.arange(n) / SR; f = midi(m - 12)
    env = np.minimum(1, t / 0.02) * np.exp(-t * 0.9) * np.minimum(1, (dur - t) / 0.1).clip(0, 1)
    return (np.sin(2 * np.pi * f * t) + 0.2 * np.sin(4 * np.pi * f * t)) * env * 0.07

bars = int(DUR / BAR)
for b in range(bars):
    t0 = b * BAR; c = b % 4
    add(pad(CHORDS[c], BAR + 1.2), t0)
    add(bass(CHORDS[c][0], BAR * 0.95), t0)
    intro = b < 2
    outro = b >= bars - 2
    if not intro:
        for k in range(8):
            m = ARP[c][k % 4] + (12 if (k == 6 and b % 2) else 0)
            add(pluck(m), t0 + k * BEAT / 2, pan=(-0.35 if k % 2 else 0.35))
    if 2 <= b < bars - 2:
        for beat in (0, 2):
            add(kick(), t0 + beat * BEAT)

# simple stereo echo for space
d = int(BEAT * 0.75 * SR)
L[d:] += R[:-d] * 0.22; R[d:] += L[:-d] * 0.22

# fade in/out
fade = np.ones(N); fi, fo = int(2.5 * SR), int(5 * SR)
fade[:fi] = np.linspace(0, 1, fi); fade[-fo:] = np.linspace(1, 0, fo)
L *= fade; R *= fade
peak = max(np.abs(L).max(), np.abs(R).max())
L, R = L / peak * 0.7, R / peak * 0.7
pcm = (np.stack([L, R], 1) * 32767).astype(np.int16)
with wave.open(OUT, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print(OUT, f"{DUR:.0f}s")
