"""Build the voice track from the two recordings and mix it over the film's music.

Each line is cut from its recording (source in/out, seconds) and placed at a time in the film.
Run from launch-film/:  python3 audio/mix.py
"""
import subprocess

FILM_LEN = 38.4
# (file, source in, source out, place at, what is said)
LINES = [
    ('shopkeeper', 0.00, 3.17, 0.15, 'Daal do kilo, chawal paanch kilo, cheeni, tel'),
    ('narrator', 0.00, 1.27, 3.25, 'Six sixty-five'),
    ('narrator', 1.81, 4.07, 4.55, 'Most shops still run on a notebook'),
    ('narrator', 4.45, 5.93, 7.35, 'BillFlow just listens'),
    ('narrator', 5.97, 7.00, 10.45, "Say it, it's billed"),
    ('narrator', 7.26, 9.33, 13.50, "Say it, it's in the khata"),
    ('narrator', 9.70, 10.73, 16.60, "Say it, it's paid"),
    ('narrator', 10.93, 11.90, 19.70, 'Even a new product'),
    ('narrator', 12.18, 12.71, 22.60, 'In Hindi'),
    ('narrator', 12.93, 13.37, 23.28, 'Telugu'),
    ('narrator', 13.88, 14.24, 23.79, 'Tamil'),
    ('narrator', 14.61, 16.49, 24.30, 'Marathi, Bengali or English'),
    ('narrator', 16.77, 19.81, 27.00, 'And at closing time, your whole day, already added up'),
    ('narrator', 20.12, 23.17, 33.20, 'BillFlow. Speak. Bill. Done.'),
]

inputs, filters, labels = [], [], []
for i, (f, a, b, at, _) in enumerate(LINES):
    inputs += ['-i', f'audio/src/{f}.wav']
    # 15 ms fades at each cut so no click; resample to 48 kHz; place with a delay.
    filters.append(
        f'[{i}:a]atrim={a}:{b},asetpts=PTS-STARTPTS,aresample=48000,'
        f'afade=t=in:d=0.015,afade=t=out:st={b - a - 0.03:.3f}:d=0.03,adelay={int(at * 1000)}:all=1[v{i}]')
    labels.append(f'[v{i}]')
filters.append(''.join(labels) + f'amix=inputs={len(LINES)}:normalize=0,apad,atrim=0:{FILM_LEN},'
               'highpass=f=80,acompressor=threshold=-20dB:ratio=3:attack=5:release=120,'
               'loudnorm=I=-16:TP=-2:LRA=7[voice]')
subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', ';'.join(filters),
                '-map', '[voice]', '-ar', '48000', '-ac', '1', 'audio/voice.wav'], check=True)

# Music ducks under the voice (sidechain), then the mix is levelled to -14 LUFS.
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'film/assets/sound.wav', '-i', 'audio/voice.wav', '-filter_complex',
                '[1:a]asplit=2[vk][vm];'
                '[0:a]volume=-5dB[m];'
                '[m][vk]sidechaincompress=threshold=0.03:ratio=5:attack=15:release=350:makeup=1[duck];'
                '[vm]pan=stereo|c0=c0|c1=c0[vs];'
                '[duck][vs]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9[out]',
                '-map', '[out]', '-ar', '48000', 'audio/final-mix.wav'], check=True)
print('wrote audio/voice.wav and audio/final-mix.wav')
