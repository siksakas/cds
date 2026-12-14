#!/bin/bash
# Renders QA stills at the given frames into out/qa/<tag>/ and tiles them: ./qa.sh v2 40 200 ...
tag=$1; shift; mkdir -p out/qa/$tag
for f in "$@"; do npx remotion still src/index.ts ShelfPromo out/qa/$tag/$f.png --frame=$f --log=error >/dev/null 2>&1 || echo "fail $f"; done
n=$#; inputs=""; for f in "$@"; do inputs="$inputs -i out/qa/$tag/$f.png"; done
filter=$(python3 -c "
n=$n; print(''.join(f'[{i}]scale=640:-1[s{i}];' for i in range(n))+''.join(f'[s{i}]' for i in range(n))+f'xstack=inputs={n}:layout='+'|'.join(f'{(i%3)*640}_{(i//3)*360}' for i in range(n))+':fill=gray')")
ffmpeg -loglevel error -y $inputs -filter_complex "$filter" out/qa/$tag/sheet.jpg
