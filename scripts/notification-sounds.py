"""Makes the notification sounds from scratch: severe, alerts, soon, small and storm. All are breath across a
bottle: two notes each, one for small. Only severe has a room's echo. 48 kHz, 24-bit, stereo in
docs/notification-sounds, and as top-quality Ogg in the Android app (res/raw/notify_*.ogg). Run from the repo root:
python scripts/notification-sounds.py (needs numpy and soundfile)."""
from pathlib import Path
import numpy as np
import soundfile as sf

RATE = 48000
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'notification-sounds'
RAW = ROOT / 'android' / 'app' / 'src' / 'main' / 'res' / 'raw'
D4, G4, A4, B4, D5 = 293.66, 392.0, 440.0, 493.88, 587.33
rng = np.random.default_rng(5)


def clock(seconds): return np.arange(int(seconds * RATE)) / RATE


def filtered(x, gain):
    """Runs x through a filter given as loudness by pitch."""
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    return np.fft.irfft(np.fft.rfft(x, axis=0) * gain(f)[:, None], len(x), axis=0)


def make_room(seconds, bands, build, gap=0):
    """The sound of a room: thousands of echoes, separate in each ear, whose highs die first.
    bands: (from, to, seconds to fade). build: how the echoes swell in. gap: seconds before the first."""
    t = clock(seconds)
    noise = rng.standard_normal((len(t), 2))
    out = np.zeros_like(noise)
    for low, high, fade in bands:
        out += filtered(noise, lambda f: 1 / (1 + (low / np.maximum(f, 1)) ** 6) / (1 + (f / high) ** 6)) * np.exp(-t / fade)[:, None]
    out = np.concatenate([np.zeros((int(gap * RATE), 2)), out * build(t)[:, None]])
    return out / np.sqrt((out ** 2).sum(0))


def in_room(x, room, amount):
    size = len(x) + len(room)
    wet = np.fft.irfft(np.fft.rfft(x, size, axis=0) * np.fft.rfft(room, size, axis=0), size, axis=0)[:len(x)]
    return x + amount * wet


def air(length, freq, width):
    """Hiss around one pitch; width is in octaves."""
    x = filtered(rng.standard_normal((length, 2)), lambda f: np.exp(-(np.log2(np.maximum(f, 1) / freq) / width) ** 2))
    return x / np.abs(x).max()


def shaped(ears, t, attack, length):
    x = np.stack(ears, 1)
    rise = np.sin(np.clip(t / attack, 0, 1) * np.pi / 2) ** 2
    return x / np.abs(x).max() * (rise * np.exp(-np.maximum(t - length, 0) / 0.05))[:, None]


def breath(freq, length, ring=0.3):
    """A hollow note that slides up into place, with a puff of breath at the front."""
    t = clock(length + 0.5)
    q = 2 * np.pi * np.cumsum(freq * 2 ** (-1.2 * np.exp(-t / 0.025) / 12)) / RATE
    x = shaped([np.exp(-t / ring) * (np.sin(q + 0.1 * side) + 0.12 * np.sin(2 * q) + 0.3 * np.exp(-t / 0.12) * np.sin(3 * q + 0.3 * side))
                for side in (0, 1)], t, 0.012, length)
    return x + 0.3 * air(len(t), 2 * freq, 0.5) * (np.clip(t / 0.008, 0, 1) * np.exp(-t / 0.05))[:, None]


def full_breath(freq, length, ring=0.3):
    """The same note in finer detail: three spread voices that drift a little, and a layer of crisp
    air. Low notes lean on their overtones, since a phone can hardly play the note itself."""
    t = clock(length + 0.9)
    low = np.clip((440 - freq) / 146, 0, 1)
    ears = []
    for side in (0, 1):
        x = np.zeros(len(t))
        for j, (cents, loud) in enumerate(((0, 1), (-4, 0.32), (4.5, 0.32))):
            drift = 1.5 * np.sin(2 * np.pi * (4.1 + 0.6 * j) * t + j + side) * np.clip(t / 0.25, 0, 1)
            q = 2 * np.pi * np.cumsum(freq * 2 ** ((-120 * np.exp(-t / 0.025) + cents * (1 - 2 * side) + drift) / 1200)) / RATE + 0.5 * j * side
            x += loud * ((1 - 0.35 * low) * np.sin(q) + (0.16 + 0.4 * low) * np.exp(-t / (0.35 + 0.3 * low)) * np.sin(2 * q)
                         + 0.26 * np.exp(-t / 0.14) * np.sin(3 * q + 0.4 * side) + 0.07 * np.exp(-t / 0.08) * np.sin(5 * q))
        ears.append(x * np.exp(-t / ring))
    puff = (np.clip(t / 0.007, 0, 1) * np.exp(-t / 0.05))[:, None]
    trail = (np.clip(t / 0.03, 0, 1) * np.exp(-t / (ring * 0.7)))[:, None]
    n = len(t)
    return (shaped(ears, t, 0.01, length) + 0.26 * air(n, 2 * freq, 0.35) * puff + 0.1 * air(n, 7000, 0.7) * puff
            + 0.035 * air(n, 3 * freq, 0.25) * trail + 0.012 * air(n, 9000, 0.6) * trail)


def loudness(x):
    """Decibels at the loudest 0.4 s, as an ear hears it from a phone speaker (little below 500 Hz)."""
    x = x.mean(1)
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    ear = 1.2589 * 12194 ** 2 * f ** 4 / ((f ** 2 + 20.6 ** 2) * np.sqrt((f ** 2 + 107.7 ** 2) * (f ** 2 + 737.9 ** 2)) * (f ** 2 + 12194 ** 2))
    heard = np.fft.irfft(np.fft.rfft(x) * ear / np.sqrt(1 + (500 / np.maximum(f, 1)) ** 8), len(x))
    size = int(0.4 * RATE)
    total = np.cumsum(np.concatenate([[0], heard ** 2]))
    return 10 * np.log10(((total[size:] - total[:-size]) / size).max())


def eased(x, top):
    """Turns down only the tallest peaks, smoothly, so it adds no buzz."""
    size = int(0.012 * RATE)
    peaks = np.lib.stride_tricks.sliding_window_view(np.pad(np.abs(x).max(1), 2 * size, mode='edge'), 2 * size + 1).max(1)
    window = np.hanning(2 * size + 1) / np.hanning(2 * size + 1).sum()
    span = len(peaks) + 2 * size
    smooth = np.fft.irfft(np.fft.rfft(peaks, span) * np.fft.rfft(window, span), span)[2 * size:2 * size + len(x)]
    return x * np.minimum(1, top / np.maximum(smooth, 1e-6))[:, None]


def save(name, level, seconds, room, amount, *notes):
    """level: see loudness. notes: (when, loudness, sound)."""
    x = np.zeros((int(seconds * RATE), 2))
    for at, gain, y in notes:
        i = int(at * RATE)
        y = y[:len(x) - i]
        x[i:i + len(y)] += gain * y
    x = in_room(x, room, amount)
    fade = int(0.8 * RATE)
    x[-fade:] *= (np.cos(np.linspace(0, np.pi / 2, fade)) ** 2)[:, None]
    x *= 10 ** ((level - loudness(x)) / 20)
    for _ in range(4):
        x = eased(x, 0.8)
        x *= 10 ** ((level - loudness(x)) / 20)
    assert np.abs(x).max() < 0.95, f'{name} is too loud to play cleanly'
    sf.write(OUT / f'{name}.wav', x, RATE, subtype='PCM_24')
    RAW.mkdir(exist_ok=True)
    with sf.SoundFile(RAW / f'notify_{name}.ogg', 'w', RATE, 2, format='OGG', subtype='VORBIS', compression_level=0.1) as ogg:
        for i in range(0, len(x), 4096):  # libsndfile can crash on one long Ogg write
            ogg.write(x[i:i + 4096])


# Barely there: it only keeps the notes from sounding cut off.
close = make_room(1.4, ((180, 500, 0.26), (500, 1400, 0.234), (1400, 4000, 0.156), (4000, 11000, 0.083)), lambda t: np.clip(t / 0.012, 0, 1))
room = make_room(1.6, ((250, 700, 0.272), (700, 2000, 0.32), (2000, 5000, 0.24), (5000, 13000, 0.144)), lambda t: 1 - np.exp(-t / 0.025), 0.012)

# A big drop to a long, low note.
save('severe', -18.5, 2.54, room, 0.45, (0, 0.9, full_breath(A4, 0.2)), (0.24, 1, full_breath(D4, 0.8)))
# A smaller drop.
save('alerts', -20.5, 1.85, close, 0.12, (0, 0.9, breath(B4, 0.22)), (0.27, 1, breath(G4, 0.7)))
# A jump up.
save('soon', -21, 1.66, close, 0.12, (0, 0.85, breath(G4, 0.13)), (0.16, 1, breath(D5, 0.55)))
# One note.
save('small', -23, 1.5, close, 0.12, (0, 1, breath(A4, 0.45)))
# A high start and a drop: between severe and alerts in loudness.
save('storm', -19.5, 2, close, 0.12, (0, 0.9, full_breath(D5, 0.16)), (0.2, 1, full_breath(A4, 0.65)))
