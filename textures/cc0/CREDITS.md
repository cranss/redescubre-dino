# Texturas CC0 (dominio público)

Albedo (diffuse) reducido a 512×512 desde la versión 1K de Poly Haven (https://polyhaven.com), licencia CC0 1.0.

| Archivo | Original en Poly Haven |
|---|---|
| rock_boulder_dry.jpg | https://polyhaven.com/a/rock_boulder_dry |
| coast_sand_01.jpg | https://polyhaven.com/a/coast_sand_01 |
| brown_mud_dry.jpg | https://polyhaven.com/a/brown_mud_dry |
| aerial_grass_rock.jpg | https://polyhaven.com/a/aerial_grass_rock |
| mossy_rock.jpg | https://polyhaven.com/a/mossy_rock |

## Follaje con fotos (textures/foliage/atlas-2048.webp y atlas-1024.webp)

Atlas de 2048×2048 px (y copia de 1024×1024 para `?q=low`) armado con `tools/build_foliage_atlas.py`.
Los recortes salen de **modelos fotoescaneados de Poly Haven (licencia CC0 1.0, https://polyhaven.com/license)**,
dibujados con luz neutra y fondo transparente (`tools/ph_render`, three.js) y recortados/enmascarados en el atlas
(el color se «dilata» bajo el alfa para que no haya halos oscuros en los bordes). Son derivados; Poly Haven no exige crédito,
pero se deja constancia:

| Recorte(s) del atlas | Modelo de Poly Haven | Autoría (según Poly Haven) |
|---|---|---|
| broadA, broadB (copas de roble/laurel) | https://polyhaven.com/a/island_tree_01 | Rob Tuytel, Rico Cilliers |
| acacA, acacB (hojas compuestas) | https://polyhaven.com/a/tree_small_02 | Rico Cilliers |
| pachA, pachB (hojas grandes tipo magnolia) | https://polyhaven.com/a/pachira_aquatica_01 | Rob Tuytel, Rico Cilliers |
| sprayA–D (ramas de conífera) | https://polyhaven.com/a/fir_sapling_medium | Rob Tuytel, Rico Cilliers |
| fernB, fernD, frond0–3 (helechos, frondas) | https://polyhaven.com/a/fern_02 | Rob Tuytel, Rico Cilliers |
| shrubA, shrubC (arbustos bajos) | https://polyhaven.com/a/shrub_02 | Rico Cilliers |
| flowerA (arbusto florecido) | https://polyhaven.com/a/shrub_03 | Rico Cilliers |
| grassC, grassD, grassE (matas de pasto) | https://polyhaven.com/a/grass_medium_02 | Rico Cilliers |
| bark (corteza de troncos) | https://polyhaven.com/a/bark_brown_02 | Rob Tuytel |

Nota científica: Poly Haven no tiene plantas del Mesozoico. Los recortes son plantas actuales usadas como *aproximación visual*
(conífera ≈ araucariácea/podocarpácea; hoja compuesta ≈ primeras angiospermas; frondas ≈ helechos arbóreos/cicadófitas).
No hay gingko en el atlas (no hay una foto CC0 adecuada a mano).
