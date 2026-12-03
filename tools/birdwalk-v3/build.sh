#!/bin/bash
export PATH=$PATH:/home/box/blender-5.2.2-linux-x64
cd /workspace/toes-v2
for c in red_junglefowl archaeopteryx asteriornis; do blender -b -P rebake_v4.py -- $c 2>&1 | grep -i "stride\|Traceback\|Error"; done
cd /workspace/redescubre-dino-wt-walk3/tools && node optimize-models.mjs --src /workspace/toes-v2/out4 --only archaeopteryx,asteriornis,red_junglefowl 2>&1 | grep "→"; cd .. && git checkout data/stages.json
cd /workspace/toes-v2; M=/workspace/redescubre-dino-wt-walk3/models
blender -b -P measure.py -- $M/archaeopteryx.glb 1.4 0.8 3.8 6.6 2>&1 | grep RESULT
blender -b -P measure.py -- $M/asteriornis.glb 1.4 0.6 4 6.8 2>&1 | grep RESULT
blender -b -P measure.py -- $M/red_junglefowl.glb 1.5 0.65 4.2 7 2>&1 | grep RESULT
