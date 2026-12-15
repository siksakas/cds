#!/bin/sh
# Records every take of the screen-recording promo, one after another
cd "$(dirname "$0")/.."
for t in u-session u-pan u-var0 u-var1 u-var2 u-var3 u-var4 u-var5 u-var6; do
    rm -rf "public/frames/$t"
    node capture/user.mjs "$t" 2>&1 | grep -v ERR_FAILED
done
echo ALL DONE
