#!/bin/sh
# Maintainers only. Rebuilds assets/fonts from the full OFL fonts in $1, keeping the characters the cards use.  pip install fonttools brotli
set -e; cd "$(dirname "$0")/../assets"; T=$(mktemp); cat cards.js app.js page.html ../scripts/habits.mjs > "$T"; python3 -c "print(''.join(map(chr,range(32,127)))+'−·↑가억만조년월일시개')" >> "$T"
s(){ pyftsubset "$1/$2" --text-file="$T" --flavor=woff2 --layout-features='*' --output-file="fonts/$3"; }
s "$1" BlackHanSans.ttf display.woff2; s "$1" NanumGothicCoding.ttf mono.woff2; s "$1" NanumGothicCoding-Bold.ttf mono-bold.woff2; s "$1" Pretendard-Bold.ttf body.woff2; rm "$T"; ls -l fonts
