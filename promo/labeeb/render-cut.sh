#!/bin/sh
# Renders the film with raea (vd export stops on raea 0.1.17's goal-check crash on Windows), lays sound.wav under it,
# and scans it. Usage: sh render-cut.sh N   (from promo/labeeb)
set -e
N=$1; cd "$(dirname "$0")/labeeb-ad"
~/.raea/bin/raea render main.tsx --composition film -o ../out/film/cut$N-picture.mp4 --quality master 2>&1 | grep -E "APPLIED|errors" || true
~/.raea/bin/ffmpeg.exe -v error -y -i ../out/film/cut$N-picture.mp4 -i media/sound.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -shortest ../out/film/cut$N.mp4
~/.venvs/video-decompiler/Scripts/python.exe ~/.claude/skills/video-decompiler/tools/vd.py scan "$(cygpath -w "$PWD/../out/film/cut$N.mp4")" 2>&1 | grep -E "^check|^fix|holds total|loudness|scan:"
