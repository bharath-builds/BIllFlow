#!/bin/sh
# Voice-over (Isha, macOS system voice, placed by place.py) over the om score, music ducked under the voice.
# Usage: sh mix.sh <rendered.mp4> <out.mp4>
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
IN="$1"; OUT="$2"
ffmpeg -loglevel error -y -i "$IN" -i "$HERE/voice.wav" -filter_complex "
[1:a]aresample=48000,highpass=f=90,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,loudnorm=I=-15:TP=-2:LRA=7,asplit=2[v][sc];
[0:a]aresample=48000,volume=-4dB[m];
[m][sc]sidechaincompress=threshold=0.04:ratio=4:attack=8:release=220[md];
[md][v]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=9[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 256k -ar 48000 -movflags +faststart "$OUT"
ffmpeg -hide_banner -i "$OUT" -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I|Peak):" | tr -s ' '
