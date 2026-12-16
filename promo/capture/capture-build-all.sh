#!/bin/sh
# Records every take of the "Build" promo (DESIGN-build.md) into public/frames/<take>/.
# Each take only saves the frames the edit uses (src/build/timeline.ts).
cd "$(dirname "$0")/.."
run() { TAKES=takes-build.js node capture/capture.mjs "$@" 2>&1 | grep -v ERR_FAILED; }
run build --to 421
run rack --to 90
run morph --to 119
run frames --to 178
# cut i is on screen from 29.5*i to 29.5*(i+1) frames after the first cut; cut5 runs on into the end
run cut0 --from 0 --to 31
run cut1 --from 28 --to 60
run cut2 --from 57 --to 90
run cut3 --from 87 --to 119
run cut4 --from 116 --to 149
run cut5 --from 146 --to 329
