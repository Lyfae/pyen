"""Writes public/soundtrack.wav: split-flap clatter timed to the board changes, over a soft
synthesized bed. Everything is generated here, so nothing needs a licence.
Run from the promo folder:  python soundtrack.py   (needs numpy)"""
import wave
import numpy as np

SR, FPS, LEN = 48000, 60, 33.0
N = int(SR * LEN)
rng = np.random.default_rng(4)
bed, sfx = np.zeros((N, 2)), np.zeros((N, 2))


def add(buf, at, sig, gain=1.0, pan=0.0):
    i = int(at * SR)
    sig = sig[: max(0, N - i)]
    buf[i : i + len(sig), 0] += sig * gain * (1 - max(0, pan))
    buf[i : i + len(sig), 1] += sig * gain * (1 + min(0, pan))


def tick():
    n = int(SR * 0.022)
    t = np.arange(n) / SR
    noise = np.diff(rng.normal(size=n + 1))
    f = rng.uniform(1700, 2900)
    return (noise * 0.35 + np.sin(2 * np.pi * f * t) * 0.5) * np.exp(-t * 330)


# (frame on the whole timeline, cells in the row): keep in step with the cues in src/scenes.
S = dict(open=0, screens=210, studio=570, pauses=990, cost=1320, end=1710)
FLAPS = [(S["open"] + 16, 15), (S["open"] + 52, 15), (S["screens"] + 44, 5), (S["screens"] + 74, 3), (S["screens"] + 104, 5),
         (S["screens"] + 225, 6), (S["pauses"] + 14, 7), (S["pauses"] + 126, 7), (S["pauses"] + 239, 7)]
FLAPS += [(S["cost"] + at + d, c) for at in (24, 136, 236) for d, c in ((0, 8), (8, 4), (14, 6))]
FLAPS += [(S["end"] + 18, 4), (S["end"] + 92, 4)]
for frame, cells in FLAPS:
    for c in range(cells):
        for s in range(9 - c % 3):
            at = (frame + c * 1.3 + s * 3) / FPS + rng.uniform(0, 0.006)
            add(sfx, at, tick(), 0.16 * rng.uniform(0.5, 1), (c / max(1, cells - 1) - 0.5) * 0.7)
for frame in (S["studio"] + 130, S["studio"] + 270):  # mouse clicks
    add(sfx, frame / FPS, tick(), 0.8)
    add(sfx, frame / FPS + 0.07, tick(), 0.45)

# The bed: four chords, a pad, a plucked figure and a soft pulse at 96 beats a minute.
beat = 60 / 96
chords = [(53, 57, 60, 64), (55, 59, 62, 67), (57, 60, 64, 67), (48, 55, 59, 64)]
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
bar = beat * 4
for b in range(int(LEN / bar) + 1):
    chord = chords[b % 4]
    n = int(SR * (bar + 1.2))
    t = np.arange(n) / SR
    env = np.minimum(1, t / 0.9) * np.minimum(1, np.maximum(0, (bar + 1.2 - t) / 1.2))
    for k, m in enumerate(chord):
        f = hz(m)
        pad = sum(np.sin(2 * np.pi * f * d * t + k) + 0.3 * np.sin(4 * np.pi * f * d * t) for d in (0.997, 1.003))
        add(bed, b * bar, pad * env, 0.028, (k - 1.5) * 0.3)
    add(bed, b * bar, np.sin(2 * np.pi * hz(chord[0] - 24) * t) * env, 0.09)
    if b >= 1:
        for i in range(8):
            m = chord[(0, 2, 1, 3, 2, 0, 3, 1)[i]] + 12 + (12 if i in (3, 6) else 0)
            tt = np.arange(int(SR * 0.9)) / SR
            pluck = (np.sin(2 * np.pi * hz(m) * tt) + 0.25 * np.sin(6 * np.pi * hz(m) * tt)) * np.exp(-tt * 6) * np.minimum(1, tt / 0.004)
            for echo, g in ((0, 1), (beat * 0.75, 0.35), (beat * 1.5, 0.14)):
                add(bed, b * bar + i * beat / 2 + echo, pluck, 0.06 * g, 0.4 if i % 2 else -0.4)
    if 1 <= b * bar < 100 and b >= 1:
        for i in range(4):
            tt = np.arange(int(SR * 0.3)) / SR
            add(bed, b * bar + i * beat, np.sin(2 * np.pi * (48 * tt + 3 * (1 - np.exp(-tt * 40)))) * np.exp(-tt * 13), 0.2)

t = np.arange(N) / SR
bed *= (np.minimum(1, t / 1.2) * np.minimum(1, np.maximum(0, (LEN - 0.1 - t) / 2.2)))[:, None]
mix = np.tanh((bed * 1.4 + sfx * 0.45) * 1.2)
mix *= 0.7 / np.abs(mix).max()
with wave.open("public/soundtrack.wav", "wb") as w:
    w.setnchannels(2), w.setsampwidth(2), w.setframerate(SR)
    w.writeframes((mix * 32767).astype("<i2").tobytes())
print("peak bed %.2f sfx %.2f" % (np.abs(bed).max(), np.abs(sfx).max()))
