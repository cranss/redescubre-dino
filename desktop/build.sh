#!/bin/bash
# Arma las versiones de escritorio sin conexión de Dinastía desde el árbol del repo (archivos servidos).
# Uso: desktop/build.sh [plataformas...]   (por defecto: win32 linux)
# Salida: $OUT (por defecto /workspace/dino-desktop/out)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="${REPO:-$(cd "$HERE/.." && pwd)}"
WORK="${WORK:-/workspace/dino-desktop}"
OUT="${OUT:-$WORK/out}"
STAGE="$WORK/stage/app"
PLATS=("${@:-win32 linux}")
[[ $# -eq 0 ]] && PLATS=(win32 linux)

rm -rf "$STAGE" && mkdir -p "$STAGE/game" "$OUT"
# Solo lo que se sirve en dino.fabulaser.com (sin tools/, models-src/, borradores).
for d in index.html css data src ui audio models textures vendor; do cp -a "$REPO/$d" "$STAGE/game/"; done
rm -rf "$STAGE/game/ui/sprites-draft" "$STAGE/game/ui/end/embryo-egg.png"
cp "$HERE/main.js" "$HERE/icon.png" "$HERE/audio-instr.js" "$STAGE/"
node -e '
const p=require(process.argv[1]);
const o={name:p.name,productName:p.productName,version:p.version,description:p.description,main:p.main,author:p.author,license:p.license,private:true};
require("fs").writeFileSync(process.argv[2],JSON.stringify(o,null,2));
' "$HERE/package.json" "$STAGE/package.json"
echo "stage: $(du -sh "$STAGE" | cut -f1)  files: $(find "$STAGE/game" -type f | wc -l)"

for plat in "${PLATS[@]}"; do
  case "$plat" in
    win32) ICON="$HERE/icon.ico" ;;
    darwin) ICON="$HERE/icon.icns" ;;
    *) ICON="$HERE/icon.png" ;;
  esac
  ARCH=x64
  "$HERE/node_modules/.bin/electron-packager" "$STAGE" Dinastia \
    --platform="$plat" --arch="$ARCH" --electron-version=45.6.1 \
    --out="$OUT" --overwrite --asar --prune=false \
    --app-copyright="Fabulaser" --win32metadata.ProductName="Dinastía" --win32metadata.FileDescription="Dinastía — Evolución o extinción" \
    $( [[ "$plat" == darwin ]] && echo --icon="$ICON" ) \
    $( [[ "$plat" == win32 && -n "${WITH_RCEDIT:-}" ]] && echo --icon="$ICON" ) \
    --quiet
done
ls -la "$OUT"
