"""Makes the film's voice, music and clicks, and mixes them into assets/sound.m4a.

Run: uv run --no-project --python 3.12 --with kokoro-onnx --with soundfile python video/sound.py
The voice is Kokoro, which runs on this computer. HyperFrames keeps its model in ~/.cache/hyperframes/tts.
"""
import pathlib, subprocess, tempfile
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro
from build import CUES, LENGTH, LINES

RATE = 48000
here = pathlib.Path(__file__).parent
models = pathlib.Path.home() / '.cache/hyperframes/tts'
size = int(LENGTH * RATE)
noise = np.random.default_rng(7)
# Kokoro says "sa-shay" by itself. The film says "SATCH-et".
SAY = {'sˈæʃeɪ': 'sˈætʃɛt'}

def add(track, sound, at):
    """Lays a sound on a track, cut at the end of the film."""
    start = int(at * RATE)
    sound = sound[:max(0, size - start)]
    track[start:start + len(sound)] += sound

def note(pitch, seconds, attack, fade, tones):
    """One soft note. Pitch is a MIDI number, and tones are the strengths of its overtones."""
    t = np.arange(int(seconds * RATE)) / RATE
    hz = 440 * 2 ** ((pitch - 69) / 12)
    wave = sum(a * np.sin(2 * np.pi * hz * (i + 1) * t) for i, a in enumerate(tones))
    return wave * np.minimum(1, t / attack) * np.exp(-t / fade) * np.minimum(1, (seconds - t) / .08)

# Voice
kokoro = Kokoro(str(models / 'models/kokoro-v1.0.onnx'), str(models / 'voices/voices-v1.0.bin'))
voice, ends = np.zeros(size), 0
for at, words in LINES:
    sounds = kokoro.tokenizer.phonemize(words, 'en-us')
    for usual, ours in SAY.items():
        sounds = sounds.replace(usual, ours)
    assert ('sachet' in words.lower()) == any(ours in sounds for ours in SAY.values()), f'check how "{words}" is said: {sounds}'
    said, rate = kokoro.create(sounds, voice='af_heart', speed=1.0, is_phonemes=True)
    assert at >= ends, f'"{words}" starts before the last line ends'
    ends = at + len(said) / rate
    assert ends < LENGTH, f'"{words}" runs past the end'
    t = np.arange(int(len(said) * RATE / rate)) * rate / RATE
    add(voice, np.interp(t, np.arange(len(said)), said), at)
voice /= np.abs(voice).max()

# Music: four slow chords and a light plucked pattern, 80 beats a minute.
music, beat = np.zeros(size), .75
chords = [(45, 60, 64, 67), (41, 57, 60, 64), (48, 55, 60, 64), (43, 55, 59, 62)]
for bar in range(int(LENGTH / (4 * beat)) + 1):
    root, *rest = chords[bar % 4]
    for pitch in (root, *rest):
        add(music, .16 * note(pitch, 4 * beat + .5, .6, 4, (1, .3, .1)), bar * 4 * beat)
    if bar:
        for step in range(8):
            add(music, .13 * note(rest[(step * 2 + bar) % 3] + 12, 1, .004, .22, (1, .25, .08)), (bar * 4 + step / 2) * beat)
music *= np.minimum(1, np.arange(size) / RATE / 1.0) * np.minimum(1, (LENGTH - np.arange(size) / RATE) / 2.0)
music /= np.abs(music).max()
# The music drops while the voice speaks.
loud = np.convolve(np.abs(voice) > .02, np.ones(RATE // 2) / (RATE // 2), 'same') > 0
smooth = np.convolve(np.pad(loud.astype(float), RATE // 4, 'edge'), np.ones(RATE // 2) / (RATE // 2), 'same')[RATE // 4:-RATE // 4]
music *= .16 - .1 * smooth

# Clicks, pops and whooshes
def click():
    t = np.arange(int(.05 * RATE)) / RATE
    return .5 * noise.normal(size=len(t)) * np.exp(-t / .003) + .4 * np.sin(2 * np.pi * 1900 * t) * np.exp(-t / .008)

def pop():
    t = np.arange(int(.16 * RATE)) / RATE
    return .6 * np.sin(2 * np.pi * (520 * t + 900 * t ** 2)) * np.exp(-t / .035) * np.minimum(1, t / .003)

def whoosh():
    t = np.arange(int(.55 * RATE)) / RATE
    soft = np.convolve(noise.normal(size=len(t)), np.ones(24) / 24, 'same')
    return .9 * soft * np.sin(np.pi * t / .55) ** 2

effects = np.zeros(size)
for name, at in CUES:
    add(effects, {'click': click, 'pop': pop, 'whoosh': whoosh}[name](), at)

mix = .8 * voice + music + .3 * effects
with tempfile.TemporaryDirectory() as folder:
    sf.write(f'{folder}/mix.wav', mix / max(1, np.abs(mix).max()), RATE)
    # One fixed volume for the whole film, about as loud as other videos online.
    report = subprocess.run(['ffmpeg', '-hide_banner', '-i', f'{folder}/mix.wav', '-af', 'ebur128', '-f', 'null', '-'], check=True, capture_output=True, text=True).stderr
    loudness = float(report[report.rindex('I:') + 2:].split()[0])
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{folder}/mix.wav', '-af', f'volume={-16 - loudness:.2f}dB,alimiter=limit=.84:level=false', '-ar', str(RATE), '-ac', '2',
                    '-c:a', 'aac', '-b:a', '192k', str(here / 'assets/sound.m4a')], check=True)
print('voice ends', round(ends, 2), 'of', LENGTH)
