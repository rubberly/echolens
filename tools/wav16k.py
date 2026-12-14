# Converts a WAV file to 16 kHz, mono, 16-bit (what Whisper and the sound model take), trimming silence at the ends.
# usage: python tools/wav16k.py in.wav out.wav
import sys, wave, struct

def read(path):
    with wave.open(path, 'rb') as w:
        ch, width, rate, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
        raw = w.readframes(n)
    if width != 2:
        raise SystemExit('need 16-bit input')
    s = struct.unpack('<%dh' % (len(raw) // 2), raw)
    mono = [sum(s[i:i + ch]) / ch for i in range(0, len(s), ch)]
    return mono, rate

def resample(x, rate, to=16000):
    if rate == to:
        return x
    step = rate / to
    out, n = [], int(len(x) / step)
    for i in range(n):
        p = i * step
        j = int(p)
        f = p - j
        a = x[j]
        b = x[j + 1] if j + 1 < len(x) else a
        out.append(a + (b - a) * f)
    return out

def trim(x, rate=16000, pad=0.25):
    thr = max(abs(v) for v in x) * 0.02
    i = next((k for k, v in enumerate(x) if abs(v) > thr), 0)
    j = len(x) - next((k for k, v in enumerate(reversed(x)) if abs(v) > thr), 0)
    p = int(pad * rate)
    return x[max(0, i - p):min(len(x), j + p)]

x, rate = read(sys.argv[1])
y = trim(resample(x, rate))
with wave.open(sys.argv[2], 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
    w.writeframes(struct.pack('<%dh' % len(y), *[max(-32768, min(32767, int(v))) for v in y]))
