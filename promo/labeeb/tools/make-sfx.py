"""Synthesises the ad's soft effects (key ticks, a tap, a whoosh) as 48 kHz mono WAVs in media/.
Pure standard library, seeded, so the same files come out every run."""
import math, random, struct, wave, pathlib

SR = 48000
OUT = pathlib.Path(__file__).resolve().parent.parent / "media"

def write(name, samples):
    peak = max(1e-9, max(abs(s) for s in samples))
    with wave.open(str(OUT / name), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s / peak * 0.89)) * 32767)) for s in samples))

def onepole(xs, a):  # low-pass, a in (0,1): higher = brighter
    y, out = 0.0, []
    for x in xs:
        y += a * (x - y); out.append(y)
    return out

def key(seed, tone):
    r = random.Random(seed); n = int(SR * 0.045)
    noise = [r.uniform(-1, 1) for _ in range(n)]
    hp = [noise[i] - (noise[i - 1] if i else 0) for i in range(n)]  # crude high-pass: a dry tick
    body = onepole(noise, 0.25)
    out = []
    for i in range(n):
        t = i / SR
        env = math.exp(-t * 160)
        thock = math.sin(2 * math.pi * tone * t) * math.exp(-t * 90) * 0.5
        out.append((hp[i] * 0.35 + body[i] * 0.6) * env + thock)
    return out

def tap():
    r = random.Random(7); n = int(SR * 0.12); out = []
    for i in range(n):
        t = i / SR
        out.append(math.sin(2 * math.pi * (420 - 1400 * t) * t) * math.exp(-t * 45) + r.uniform(-1, 1) * math.exp(-t * 400) * 0.25)
    return onepole(out, 0.5)

def whoosh(seconds=0.7):
    r = random.Random(11); n = int(SR * seconds)
    noise = [r.uniform(-1, 1) for _ in range(n)]
    out, y = [], 0.0
    for i in range(n):
        p = i / n
        a = 0.02 + 0.10 * math.sin(math.pi * p)        # filter opens and closes
        y += a * (noise[i] - y)
        env = math.sin(math.pi * min(1, p * 1.25)) ** 2 if p < 0.8 else math.sin(math.pi * 0.8 * 1.25) ** 2 * (1 - (p - 0.8) / 0.2)
        out.append(y * env)
    return out

for k, (seed, tone) in enumerate([(1, 180), (2, 200), (3, 170), (4, 215)]):
    write(f"sfx-key-{k + 1}.wav", key(seed, tone))
write("sfx-tap.wav", tap())
write("sfx-whoosh.wav", whoosh())
print("wrote", sorted(p.name for p in OUT.glob("sfx-*.wav")))
