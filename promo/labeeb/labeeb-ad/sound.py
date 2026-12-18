"""The sound of the Labeeb film, written before the picture (BOARD.md, "Sound"). Music first: calm, one chord a bar in
D major, a recorded grand piano (VCSL Steinway B, CC0) over a soft pad made here, and every event the picture shows
placed inside it. This file writes those events to kit/times.gen.ts, so the film and the sound read one clock.
  python sound.py     writes media/sound.wav (48 kHz stereo) and kit/times.gen.ts
75 beats a minute at 60 frames a second: a beat is 48 frames (0.8 s), a bar four beats (3.2 s). 9 bars, 28.8 s."""
import json, pathlib, subprocess, wave
import numpy as np

SR, FPS, FB, BEATS = 48000, 60, 48, 36
BEAT = FB / FPS
N = int(BEATS * BEAT * SR) + 3 * SR
rng = np.random.default_rng(7)
STEMS = {k: [np.zeros(N), np.zeros(N)] for k in ("piano", "pad", "bass", "fx")}

# ---- the film's events, in beats. The picture imports these (kit/times.gen.ts).
T = {
    # bar 0: the trouble. A page that will not stop, tabs piling up; the line says it
    "OPEN": 0, "SAY1": [0.5, 1.25, 2.0], "TABS": [1.0, 1.5, 2.0, 2.5, 3.0], "HUSH": 3.4,
    # the hint appears in the dark, and the name arrives with the first chord
    "STAR": 3.7, "NAME": 4, "SUB": 4.5,
    # bars 2-3: one hint, and the page is quiet (reading mode)
    "DROP": 7.0, "RSAY": [8.0, 8.75], "MENU": 8.5, "RTAP": 10.0, "RCLEAR": 10.1, "RREAD": 11.5,
    # bars 4-5: the assistant. A question, and its answer arrives
    "AGO": 15.25, "ASAY": [16.0, 16.5, 17.0, 17.5], "ASK": 17.75, "ANSWER": 18.5, "ASAY2": [21.25, 22.0], "NOTE": 21.25,
    # bar 6: the privacy, on the device
    "PGO": 24.0, "PSAY": [24.5, 25.75, 26.5],
    # bars 7-8: the hint goes home to the eye of the mark
    "END": 28.0, "LOGO": 28.6, "TITLE": 29.5, "LINE": 30.75, "AVAIL": 31.75,
}

def tt(d): return np.arange(int(d * SR)) / SR
def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def lowpass(x, fc, order=4):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X /= np.sqrt(1 + (f / fc) ** (2 * order)); return np.fft.irfft(X, len(x))
def band(x, lo, hi):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 8) / np.sqrt(1 + (f / hi) ** 8); return np.fft.irfft(X, len(x))
def put(stem, x, beat, gain=1.0, pan=0.0):
    """x is mono or (n, 2) stereo"""
    a = int(round(beat * BEAT * SR)); n = min(len(x), N - a)
    if n <= 0 or a < 0: return
    gl, gr = np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414
    if x.ndim == 1: l = r = x[:n]
    else: l, r = x[:n, 0], x[:n, 1]
    STEMS[stem][0][a:a + n] += l * gain * gl; STEMS[stem][1][a:a + n] += r * gain * gr

# ---- the piano: recorded notes a major third apart, each moved at most two semitones by resampling
PIANO_DIR = pathlib.Path("media/sounds/vcsl-grand-piano-steinway-b")
NAMES = {0: "C", 4: "E", 8: "Gs"}
_cache = {}
def sample(midi_root):
    if midi_root in _cache: return _cache[midi_root]
    name = NAMES[midi_root % 12] + str(midi_root // 12 - 1)
    with wave.open(str(PIANO_DIR / f"{name}.wav")) as w:
        sr, ch, sw, n = w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes(); raw = w.readframes(n)
    b = np.frombuffer(raw, np.uint8).reshape(-1, sw)
    if sw == 3: v = (b[:, 0].astype(np.int32) | (b[:, 1].astype(np.int32) << 8) | (b[:, 2].astype(np.int32) << 16)); v = np.where(v >= 1 << 23, v - (1 << 24), v) / float(1 << 23)
    else: v = np.frombuffer(raw, "<i2") / 32768.0
    v = v.reshape(-1, ch)
    if ch == 1: v = np.repeat(v, 2, 1)
    v = v[: int(sr * 9)]                                            # nine seconds is longer than any note here
    t_old = np.arange(len(v)) / sr; t_new = np.arange(int(len(v) * SR / sr)) / SR
    v = np.stack([np.interp(t_new, t_old, v[:, 0]), np.interp(t_new, t_old, v[:, 1])], 1)
    onset = int(np.argmax(np.abs(v).max(1) > 0.01)); v = v[max(0, onset - 48):]   # trim the silence before the hammer
    _cache[midi_root] = v / (np.abs(v).max() + 1e-9); return _cache[midi_root]

def piano(m, d=2.5, vel=0.6):
    roots = [r for r in range(24, 109) if r % 12 in NAMES]
    root = min(roots, key=lambda r: abs(r - m)); s = sample(root)
    ratio = 2 ** ((m - root) / 12); idx = np.arange(0, len(s) - 1, ratio)
    x = np.stack([np.interp(idx, np.arange(len(s)), s[:, 0]), np.interp(idx, np.arange(len(s)), s[:, 1])], 1)
    n = min(len(x), int((d + 0.9) * SR)); x = x[:n].copy()
    rel = np.ones(n); k = int(d * SR)
    if k < n: rel[k:] = np.linspace(1, 0, n - k) ** 2              # the damper comes down after d seconds
    x *= rel[:, None]
    soft = 1800 + 5200 * vel                                        # a softer touch is darker
    x = np.stack([lowpass(x[:, 0], soft, 2), lowpass(x[:, 1], soft, 2)], 1)
    return x * (0.25 + 0.75 * vel) ** 1.4

def roll(ms, beat, d=3.0, vel=0.5, spread=0.03, gain=1.0, pan=0.0):
    for i, m in enumerate(ms): put("piano", piano(m, d, vel * (0.92 if i else 1.0)), beat + i * spread / BEAT, gain, pan + 0.12 * (i - len(ms) / 2) / max(1, len(ms)))

# ---- the pad: detuned saws, filtered dark, slow in and slow out
def pad(ms, d, fc=1100):
    t = tt(d); x = np.zeros(len(t))
    for m in ms:
        for det in (-0.07, 0.0, 0.08):
            f = hz(m + det); ph = (f * t + rng.random()) % 1.0; x += (2 * ph - 1) * 0.33
    x = lowpass(x, fc, 3)
    env = np.minimum(1, t / 1.4) * np.minimum(1, (d - t) / 1.2).clip(0, 1)
    return x * env / len(ms) * 0.9

def sub(m, d):
    t = tt(d); return np.sin(2 * np.pi * hz(m) * t) * np.minimum(1, t / 0.08) * np.minimum(1, (d - t) / 0.6).clip(0, 1) * 0.5

# ---- the interface: low and soft, inside the music
def tap(g=1.0):
    t = tt(0.14); x = np.sin(2 * np.pi * (520 - 1500 * t) * t) * np.exp(-t / 0.03) + band(rng.standard_normal(len(t)), 1200, 4000) * np.exp(-t / 0.004) * 0.3
    return x * g * 0.55
def whoosh(d=0.9, g=1.0):
    t = tt(d); x = rng.standard_normal(len(t)); k = np.sin(np.pi * t / d) ** 2
    return (band(x, 300, 1800) * (1 - t / d) + band(x, 1800, 6000) * (t / d) * 0.6) * k * g * 0.45
def shimmer(d=1.6, g=1.0, base=2093.0):
    """the hint: a few high partials that glint and fade"""
    t = tt(d); x = np.zeros(len(t))
    for i, r in enumerate((1.0, 1.5, 2.0, 3.0)):
        x += np.sin(2 * np.pi * base * r * t + i) * np.exp(-t / (0.5 / (1 + i * 0.4))) * (0.5 / (1 + i))
    return x * np.minimum(1, t / 0.01) * g * 0.35
def page_tick(g=1.0):
    t = tt(0.04); return band(rng.standard_normal(len(t)), 2500, 7000) * np.exp(-t / 0.006) * g * 0.4

# ---- the harmony: one chord a bar from the name (bar 1). [voicing, bass]
D = 62
CH = {
    1: ([54, 57, 61, 64], 38),          # Dmaj9 (F#3 A3 C#4 E4 over D2)
    2: ([54, 57, 61, 62], 35),          # Bm(add9)
    3: ([54, 59, 62, 66], 43),          # Gmaj7
    4: ([57, 62, 64, 69], 45),          # Asus4
    5: ([57, 61, 64, 66], 42),          # D/F#
    6: ([54, 57, 59, 62, 66], 43),      # Gmaj9
    7: ([55, 59, 62, 66], 40),          # Em9
    8: ([54, 57, 61, 64, 69], 38),      # Dmaj9, home
}
for bar, (ms, root) in CH.items():
    b0 = bar * 4; last = bar == 8
    d = 5.5 if last else 4 * BEAT + 0.3
    put("pad", pad([m + 12 for m in ms[:3]] + [root + 12], d + (1.0 if last else 0)), b0, 0.55 if bar > 1 else 0.4)
    put("bass", sub(root, d), b0, 0.5)
    roll([root + 12] + ms, b0, 3.2 if not last else 6.0, 0.42 if bar > 1 else 0.5, 0.035, 0.8)
    if 2 <= bar <= 7:                                               # the pattern: broken chord in quavers, an octave up, very soft
        up = [m + 12 for m in ms]
        for e, i in enumerate([0, 2, 1, 3, 2, 1, 3, 2]):
            if e == 0: continue
            put("piano", piano(up[i % len(up)], 1.4, 0.28), b0 + e * 0.5, 0.42, pan=0.25 if e % 2 else -0.25)

# ---- bar 0, the trouble: no chord. Single notes out of the dark, and each tab a tick, then quiet
for b, m, v in ((0, 78, 0.45), (1.5, 73, 0.38), (2.5, 76, 0.35)): put("piano", piano(m, 2.2, v), b, 0.8, pan=0.2)
for b in T["TABS"]: put("fx", page_tick(), b, 0.5, pan=-0.3 + 0.15 * T["TABS"].index(b))
for i in range(10): put("fx", page_tick(0.5), 0.2 + i * 0.3, 0.25, pan=0.4)          # the page scrolling under the eye
# ---- the hint, and the name
put("fx", shimmer(2.0), T["STAR"], 0.6)
for i, m in enumerate((74, 81)): put("piano", piano(m, 3.5, 0.5), T["NAME"] + 0.02 + i * 0.5, 0.75, pan=0.15)      # "la-beeb": two notes, a fifth
# ---- reading mode
put("fx", whoosh(1.0, 0.6), T["DROP"] - 0.4, 0.5)
put("fx", whoosh(0.6, 0.5), T["MENU"] - 0.1, 0.35); put("fx", tap(), T["RTAP"], 0.8); put("fx", shimmer(1.2, 0.6, 2349.3), T["RTAP"], 0.45)
put("piano", piano(78, 2.4, 0.42), T["RCLEAR"] + 0.25, 0.6, pan=0.3)
# ---- the assistant
put("fx", whoosh(1.0, 0.7), T["AGO"] - 0.3, 0.55)
put("fx", tap(), T["ASK"], 0.7)
for i, m in enumerate((69, 74, 76, 78)): put("piano", piano(m, 1.8, 0.4), T["ANSWER"] + i * 0.5, 0.55, pan=-0.2 + 0.13 * i)   # the answer arriving, a line at a time
# ---- privacy
put("fx", whoosh(1.2, 0.6), T["PGO"] - 0.2, 0.5)
# ---- the end: the hint goes home; the mark; the line
put("fx", shimmer(2.4, 1.0, 1760.0), T["END"] + 0.2, 0.55)
put("fx", tap(0.8), T["LOGO"], 0.45)
for i, m in enumerate((78, 76, 74)): put("piano", piano(m, 3.0 if i < 2 else 5.0, 0.45), T["LINE"] + i * 0.5, 0.7, pan=0.1)   # the line, answered home

# ---- the mix
GAIN = {"piano": 1.0, "pad": 0.75, "bass": 0.7, "fx": 0.9}
L = sum(STEMS[k][0] * GAIN[k] for k in STEMS); R = sum(STEMS[k][1] * GAIN[k] for k in STEMS)
# a little room: a few early reflections and a soft tail, so the piano is in a space and not in a box
def room(x, seed):
    r = np.random.default_rng(seed); n = int(1.8 * SR); t = np.arange(n) / SR
    ir = r.standard_normal(n) * np.exp(-t / 0.45) * 0.035; ir[0] = 1.0
    for d, g in ((0.011, 0.25), (0.019, 0.2), (0.031, 0.14)): ir[int(d * SR)] += g
    y = np.fft.irfft(np.fft.rfft(x, len(x) + n) * np.fft.rfft(ir, len(x) + n))[: len(x)]; return y
L, R = room(L, 1), room(R, 2)
mix = np.stack([L, R], 1)
end = int(BEATS * BEAT * SR); fade = int(2.0 * SR); mix = mix[:end]; mix[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.5
mix *= 0.7 / np.abs(mix).max()
out = pathlib.Path("media"); out.mkdir(exist_ok=True); raw = out / "sound-raw.wav"; final = out / "sound.wav"
with wave.open(str(raw), "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype("<i2").tobytes())
TARGET = -14.5
p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(raw), "-af", f"loudnorm=I={TARGET}:TP=-2.5:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace")
m = json.loads(p.stderr[p.stderr.rindex("{"):p.stderr.rindex("}") + 1])
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-af", f"loudnorm=I={TARGET}:TP=-2.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true", "-ar", str(SR), "-c:a", "pcm_s16le", str(final)], check=True)
raw.unlink()

# ---- the one clock, written for the picture (kit/times.gen.ts) and for vd
CLOCK = {"FPS": FPS, "FB": FB, "BEATS": BEATS, "DURATION": round(BEATS * BEAT, 6), "BPM": round(60 / BEAT, 6)}
CUES = [[n, T[n]] for n in ("STAR", "NAME", "RTAP", "ASK", "END", "LOGO", "LINE")]
CUES = sorted(([n, round(b * BEAT, 4)] for n, b in CUES), key=lambda c: c[1])
pathlib.Path("kit/times.gen.ts").write_text("// generated by sound.py: the film's clock and its events in beats, the same numbers the sound was made from\n"
                                            + "".join(f"export const {k} = {json.dumps(v)};\n" for k, v in (("CLOCK", CLOCK), ("TIMES", T), ("CUES", CUES))), encoding="utf-8", newline="\n")
score = pathlib.Path("score.json"); s = json.loads(score.read_text(encoding="utf-8"))
if (s.get("fps"), s.get("duration"), s.get("bpm")) != (FPS, CLOCK["DURATION"], CLOCK["BPM"]):
    s.update(fps=FPS, duration=CLOCK["DURATION"], bpm=CLOCK["BPM"]); score.write_text(json.dumps(s, indent=1), encoding="utf-8", newline="\n")
print(f"sound.py: media/sound.wav, {CLOCK['DURATION']} s at {CLOCK['BPM']} bpm; kit/times.gen.ts")
