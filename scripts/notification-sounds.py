"""Makes the notification sounds from scratch: severe, soon and small. 48 kHz, 24-bit, stereo in
docs/notification-sounds, and as top-quality Ogg in the Android app (res/raw/notify_*.ogg). Run from the repo root:
python scripts/notification-sounds.py (needs numpy and soundfile)."""
from pathlib import Path
import numpy as np
import soundfile as sf

RATE = 48000
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'notification-sounds'
RAW = ROOT / 'android' / 'app' / 'src' / 'main' / 'res' / 'raw'
D3, D4, A4, D5, A5 = 146.83, 293.66, 440.0, 587.33, 880.0
rng = np.random.default_rng(5)


def clock(seconds): return np.arange(int(seconds * RATE)) / RATE


def filtered(x, gain):
    """Runs x through a filter given as loudness by pitch."""
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    return np.fft.irfft(np.fft.rfft(x, axis=0) * gain(f)[:, None], len(x), axis=0)


def make_room(seconds, fade):
    """The sound of a room: thousands of echoes, separate in each ear, whose highs die first."""
    t = clock(seconds)
    noise = rng.standard_normal((len(t), 2))
    out = np.zeros_like(noise)
    for low, high, life in ((180, 500, 1.0), (500, 1400, 0.9), (1400, 4000, 0.6), (4000, 11000, 0.32)):
        band = filtered(noise, lambda f: 1 / (1 + (low / np.maximum(f, 1)) ** 6) / (1 + (f / high) ** 6))
        out += band * np.exp(-t / (fade * life))[:, None]
    out *= np.clip(t / 0.012, 0, 1)[:, None]  # a moment before the walls answer
    return out / np.sqrt((out ** 2).sum(0))


def in_room(x, room, amount):
    size = len(x) + len(room)
    wet = np.fft.irfft(np.fft.rfft(x, size, axis=0) * np.fft.rfft(room, size, axis=0), size, axis=0)[:len(x)]
    return x + amount * wet


def knock(length, dark, life):
    """The touch of the mallet or hammer."""
    x = filtered(rng.standard_normal((length, 2)) * np.exp(-np.arange(length) / RATE / life)[:, None],
                 lambda f: 1 / (1 + (f / dark) ** 4))
    return x / np.abs(x).max()


def piano(freq, ring):
    """A struck piano note. As on the real thing: overtones run slightly sharp, high ones die
    first, three strings a hair apart, and a quick fade that settles into a longer one."""
    t = clock(ring * 6)

    def ear(side):
        x = np.zeros(len(t))
        for k in range(1, 25):
            f = freq * k * np.sqrt(1 + 0.0004 * k * k)
            # The hammer strikes an eighth of the way along, which mutes every eighth overtone.
            loud = abs(np.sin(np.pi * k / 8)) / k ** 1.25 * np.exp(-f / 3600)
            fade = 0.7 * np.exp(-t * (1 + 0.28 * k) / (ring * 0.45)) + 0.3 * np.exp(-t * (1 + 0.16 * k) / (ring * 1.4))
            for j, cents in enumerate((-0.7, 0.1, 0.8)):
                x += loud * fade * np.sin(2 * np.pi * f * 2 ** ((cents + side * 0.4) / 1200) * t + 0.3 * j + 0.5 * side * k)
        return x
    x = np.stack([ear(0), ear(1)], 1)
    return (x / np.abs(x).max() + 0.09 * knock(len(t), 1800, 0.012)) * np.minimum(1, t / 0.002)[:, None]


def chime(freq, ring, bright, attack):
    """A soft mallet on a tuned bar: a pure note, a few glassy overtones that die early, and
    two bars a hair apart so it shimmers."""
    t = clock(ring * 6)

    def ear(side):
        x = np.zeros(len(t))
        for times, loud, speed in ((1, 1, 1), (2, 0.24 * bright, 1.5), (3, 0.1 * bright, 2.2),
                                   (3.93, 0.09 * bright, 3.2), (6.8, 0.035 * bright, 6)):
            for cents in (-1.1, 1.3):
                x += loud * np.exp(-t * speed / ring) * np.sin(2 * np.pi * freq * times * 2 ** ((cents + side * 0.8) / 1200) * t + 0.4 * side * times)
        return x
    x = np.stack([ear(0), ear(1)], 1)
    rise = np.sin(np.clip(t / attack, 0, 1) * np.pi / 2) ** 2
    return (x / np.abs(x).max() + 0.05 * bright * knock(len(t), 5000, 0.004)) * rise[:, None]


def pressed(x):
    """Evens out a note, so its ring is nearly as loud as its strike. Follows the volume
    smoothly, so it adds no buzz."""
    size = int(0.03 * RATE)
    total = np.cumsum(np.pad((x ** 2).mean(1), (size, size)))
    volume = np.sqrt(np.maximum(total[2 * size:] - total[:-2 * size], 0) / (2 * size)) + 0.02
    return x * (volume ** -0.5)[:, None]


def save(name, peak, seconds, room, amount, *notes):
    """notes: (when, loudness, sound)."""
    x = np.zeros((int(seconds * RATE), 2))
    for at, gain, y in notes:
        i = int(at * RATE)
        y = y[:len(x) - i]
        x[i:i + len(y)] += gain * y
    x = in_room(x, room, amount)
    fade = int(0.6 * RATE)
    x[-fade:] *= (np.cos(np.linspace(0, np.pi / 2, fade)) ** 2)[:, None]
    x *= peak / np.abs(x).max()
    sf.write(OUT / f'{name}.wav', x, RATE, subtype='PCM_24')
    RAW.mkdir(exist_ok=True)
    with sf.SoundFile(RAW / f'notify_{name}.ogg', 'w', RATE, 2, format='OGG', subtype='VORBIS', compression_level=0.1) as ogg:
        for i in range(0, len(x), 4096):  # libsndfile can crash on one long Ogg write
            ogg.write(x[i:i + 4096])


hall, small_room = make_room(2.2, 0.42), make_room(1.4, 0.26)

# Two piano notes falling to a deep one, with its octave below.
low = piano(D3, 1.1) * 0.7
top = piano(D4, 1.0)
low[:len(top)] += top
save('severe', 0.94, 2.8, hall, 0.3, (0, 0.8, pressed(piano(A4, 0.5))), (0.24, 1, pressed(low)))
# Two chimes rising.
save('soon', 0.68, 1.9, small_room, 0.3, (0, 0.85, chime(D5, 0.28, 1, 0.005)), (0.16, 1, chime(A5, 0.32, 1, 0.005)))
# One soft note.
save('small', 0.44, 1.7, small_room, 0.32, (0, 1, chime(D5, 0.3, 0.45, 0.014)))
