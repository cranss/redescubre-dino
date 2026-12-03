#!/bin/bash
# usage: strips.sh outdir tag clip
OUT=$1; TAG=$2; CLIP=$3
export RW=300
declare -A OSV=( [red_junglefowl]=0.95 [archaeopteryx]=0.62 [asteriornis]=0.95 )
declare -A CZV=( [red_junglefowl]=0.4 [archaeopteryx]=0.24 [asteriornis]=0.4 )
for c in red_junglefowl archaeopteryx asteriornis; do
  OS=${OSV[$c]} CZ=${CZV[$c]} blender -b -P rnd.py -- $4/$c.glb $OUT $c $CLIP 12 2>&1 | grep -i "Traceback\|Error" -A3
  for v in front back side; do python3 mont2.py $OUT $c $CLIP $v $OUT/$c-$CLIP-strip-$v.png 12; done
done
