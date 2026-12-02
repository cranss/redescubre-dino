# Fuente del atlas de follaje

1. `python3 download_models.py fern_02 shrub_02 shrub_03 grass_medium_02 island_tree_01 tree_small_02 pachira_aquatica_01 fir_sapling_medium` baja los modelos 1K de Poly Haven (CC0).
2. Sirve esta carpeta (con los modelos y un enlace `vendor` → `../../vendor`) con `python3 -m http.server 8101`.
3. `r.html` expone `window.load(modelo)`, `window.shot(...)` (render ortográfico, luz neutra, alfa = cobertura de la malla)
   y `window.uvshot(...)` (la malla aplanada en espacio UV: recorta las frondas sueltas). `rs.mjs` los maneja con Playwright.
4. Con los PNG resultantes: `python3 tools/build_foliage_atlas.py <carpeta>` arma `textures/foliage/atlas-*.webp` y `src/game/scenery/atlasData.js`.
Los PNG intermedios no se versionan (pesan ~3 MB c/u); están en /home/box/team/redescubre/geon/foliage-src/.
