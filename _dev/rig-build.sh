#!/bin/bash
# 3Dの部品を撮って、サイト用の絵（images/rig/）にする。使い方： _dev/rig-build.sh <途中の絵の置き場> <細かさ> [装置の名前…]
cd "$(dirname "$0")/.."; T=$1; SPP=${2:-48}; shift 2; mkdir -p "$T" images/rig
r(){ blender -b --python-exit-code 1 --python _dev/rig-parts.py -- --out "$T" --rig "$1" --what "$2" --samples $SPP --scale ${3:-2} 2>&1 | grep -E "rror|Traceback|line [0-9]" ; }
for n in "$@"; do case $n in
 home-l) r $n art,wheel,gate,funnel,tap;; home-p) r $n art,wheel,gate,funnel,tap;; svc) r $n art,gate;; flow) r $n art,funnel,cap0,cap1,cap2,cap3,cap4;; sea) r $n art,boat,buoy;; tank) r $n art,gate;; lab|salon|merge) r $n art,funnel,wheel;; *) r $n art;; esac; done
