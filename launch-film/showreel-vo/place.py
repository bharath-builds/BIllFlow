"""Place the voice phrases on the 110 bpm grid -> voice.wav, plus a 60 Hz loudness envelope for the film.

Run: python3 place.py   (writes voice.wav and ../showreel/assets/voice-env.js)
"""
import json, os
import numpy as np
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
SR = 48000
B = 60 / 110
LENGTH = 24.0

# (file, beat it lands on). Each phrase's first sound sits on its beat.
LINES = [
    ('v01', 2), ('v02', 4), ('v03', 6),            # Speak. Bill. Done.
    ('v04', 8.25),                                  # Dhaal, two kilo.
    ('v05', 14.5),                                  # Billed.  (with the stamp)
    ('v06', 16.25), ('v07', 18.5),                  # Ramesh's khata. Updated.
    ('v08', 20.25), ('v09', 22),                    # UPI? Paid.
    ('v10', 24), ('v11', 26.75),                  # Six languages. One voice.
    ('v12', 28.5), ('v13', 30.5),                   # Your whole day. Counted.
    ('v14', 36.25), ('v15', 38),                    # BillFlow, just say it.
]

out = np.zeros(int(LENGTH * SR), dtype=np.float64)
placed = []
for name, beat in LINES:
    sr, x = wavfile.read(os.path.join(HERE, name + '.wav'))
    assert sr == SR, (name, sr)
    x = x.astype(np.float64) / 32768.0
    if x.ndim > 1:
        x = x.mean(axis=1)
    at = beat * B - 0.02           # consonant attack a hair before the beat
    i = int(at * SR)
    out[i:i + len(x)] += x[: len(out) - i]
    placed.append((name, round(at, 3), round(at + len(x) / SR, 3)))

wavfile.write(os.path.join(HERE, 'voice.wav'), SR, (np.clip(out, -1, 1) * 32767).astype(np.int16))

# 60 Hz RMS envelope, normalised 0..1, for the on-screen waveform and the HUD meter.
hop = SR // 60
frames = len(out) // hop
rms = np.array([np.sqrt(np.mean(out[k * hop:(k + 1) * hop] ** 2)) for k in range(frames)])
env = np.clip(rms / (np.percentile(rms[rms > 1e-4], 95) + 1e-9), 0, 1)
env = np.round(env, 3).tolist()
os.makedirs(os.path.join(HERE, '..', 'showreel', 'assets'), exist_ok=True)
with open(os.path.join(HERE, '..', 'showreel', 'assets', 'voice-env.js'), 'w') as f:
    f.write('// 60 Hz loudness of the voice-over (showreel-vo/place.py). Index = round(t*60).\n')
    f.write('window.VOICE_ENV = ' + json.dumps(env, separators=(',', ':')) + ';\n')

for p in placed:
    print(*p)
