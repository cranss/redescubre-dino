# Dinastía — Evolución o extinción

Juego de navegador para **Chile Re-Descubre** (Congreso Futuro). Tema: *las aves son los últimos dinosaurios*.

Título e interfaz visual según el kit de Dirección E Risografía (tipografía **Baloo 2** + **Nunito**, licencias SIL OFL en `ui/fonts/`).

Recorres **4 etapas** de tu linaje, con una tarjeta de datos antes de cada una:

1. **Eodromaeus** · Triásico, Ischigualasto (amenazas: *Herrerasaurus*, *Saurosuchus*).
2. **Archaeopteryx** · Jurásico tardío, Solnhofen (convivió con *Juravenator* y *Compsognathus*). Tarjeta extra con *Chilesaurus*, el tesoro chileno.
3. **Asteriornis** («wonderchicken») · Cretácico final, costa. El *Mosasaurus* ataca desde el agua y después cae **el asteroide**: hay que esquivar el impacto.
4. **Gallus gallus** (gallo selvático) · Holoceno, bosque de bambú (amenaza: águila serpentera).

Y al final... te conviertes en **gallina**. 🐔 (con un dato real del Laboratorio de Ontogenia y Filogenia, U. de Chile).

Una partida completa dura alrededor de 1 minuto. Los textos y fuentes vienen de la investigación revisada y están en `data/stages.json` (pantalla **Fuentes** dentro del juego).

## Cómo se juega

| Acción | Teclado | Celular / tablet |
| --- | --- | --- |
| Moverse | WASD o flechas | Palanca (cruz a la izquierda) |
| Correr (gasta energía) | Shift (o K) | Botón naranja con flecha (etapas 1, 3 y 4) |
| Aletear (solo etapa 2) | Espacio o J | Botón naranja con ala («Aletear»): un salto corto que ayuda a escapar |
| Seguir / cerrar tarjeta | Enter, Espacio o clic | Tocar el botón o la pantalla |

- Cómete los bichos más chicos para sumar puntos.
- Si un depredador te alcanza, pierdes una vida (♥) y un punto.
- Llega a la meta de puntos para evolucionar.
- En la etapa 3, no te acerques al agua (el Mosasaurus golpea donde ves el aro). Cuando cae el asteroide, esquiva los círculos naranjos hasta que pase.
- En la etapa 4 el águila avisa con una marca antes de lanzarse en picada.

El botón de accesibilidad (título y HUD) abre **calidad** (Alta / Baja), **sonido** y **menos movimiento**.

## Cómo correrlo localmente

No necesita compilación. Son módulos ES estáticos y basta cualquier servidor
estático (abrir `index.html` con doble clic no funciona por `fetch` y módulos).

```bash
git clone https://github.com/cranss/redescubre-dino.git
cd redescubre-dino
python3 -m http.server 8080
# abre http://localhost:8080
```

También sirve `npx serve .` o cualquier hosting estático.

### Parámetros útiles (URL)

- `?quality=low` o `?quality=high`: fija la calidad. Por defecto es Alta, y baja sola si el FPS no da.
- `?demo=1&cards=auto`: piloto automático y tarjetas que se cierran solas, para grabar el video.
- `?stage=2`: abre la tarjeta de la etapa 2 (1 a 4). `?skip=3` juega directo la etapa 3.
- `?shot=escape|coast|ending|sources|cameo`: escenas fijas para capturas.
- `?tod=0..24`: hora del día en la etapa 1 (0 medianoche, 6 amanecer, 12 mediodía, 18 atardecer). Con `?tod` el reloj queda quieto; agrega `&cycle=1` para que avance. Sin `?tod` parte a las 9:00 y el día pasa lento (24 h en ~8 min; `&day=SEG` cambia la duración).

## Estructura

```
index.html            entrada (importmap → vendor/three.module.js)
css/style.css         capas del juego, HUD sobre el 3D, paneles de pausa/accesibilidad
ui/                   kit visual v1.3: tokens, tipografías OFL, fondos, cards, HUD, sprites 2D
data/stages.json      etapas: especie, ciencia, presas, amenazas, textos y campos de UI
data/copy.es-CL.json  copys del kit (título, HUD, final, dato real, fuentes)
src/main.js           arranque, calidad, bucle
src/engine/           renderer, cámara, entrada (teclado + táctil), audio (Safari: mp3 de respaldo), sombras
src/game/             juego (etapas por datos), arena, bichos, UI en vivo
src/game/triassic/    etapa 1: terreno, vegetación (sin pasto), ciclo día/noche
src/engine/skyDome.js cielo procedural: degradé, nubes fbm, sol, luna, estrellas
vendor/               three.js r156 (MIT) + GLTFLoader + decoder meshopt (MIT)
models/               modelos GLB (Tripo3D), optimizados
audio/                música y efectos originales (ogg + mp3)
tools/                optimize-models.mjs (gltf-transform)
```

Las etapas se definen solo con datos. Para agregar o cambiar una, edita
`data/stages.json`. Cada modelo acepta `"glb": "models/archivo.glb"`, y si no
lo tiene (o falla al cargar) usa una figura simple de respaldo. El modelo se
normaliza solo al cargar (tamaño `fit`, pies en el suelo, mirando al frente) y se anima
con rebote, bamboleo e inclinación.

### Etapa 1: paisaje (boceto)

Ischigualasto (Triásico, ~230 Ma), todo procedural y sin texturas pesadas:

- **Terreno**: llanura aluvial árida con un cauce de río seco que la cruza y cerros de «badlands» estratificados (rojos, ocres, cremas). `arena.heightAt(x,z)` es la misma función de la malla: los bichos pisan el terreno (el jugador baja al cauce). Malla polar de ~16 mil triángulos, un draw call.
- **Vegetación sin pasto**: las gramíneas aparecen recién en el Cretácico tardío, así que **no hay pasto a propósito**. Hay coníferas, *Dicroidium* (semillas-helecho de fronda bifurcada), colas de caballo (*Neocalamites*), helechos y cicadófitas bajas, en parches. Todo instanciado, con recorte por frustum, raleo por distancia, LOD de árboles y sombras solo en Alta.
- **Cielo**: degradé + nubes con ruido fbm (shader barato), sol, luna, estrellas y nebulosa de noche; el color de la niebla coincide con el horizonte.
- **Calidad**: Alta/Baja escala densidad, alcance y sombras de la vegetación (en caliente).

### Modelos 3D

Pon los GLB descargados en una carpeta (`models-src/<id>.glb`) y:

```bash
cd tools && npm install
node optimize-models.mjs --src ../ruta/de/glb      # ~6k tris (tope 8k, mín. 3k; presas menos), texturas ≤1024 (512 presas), meshopt
```

Los GLB juntos deben pesar menos de ~60 MB; el script lo informa.

### Ajustes de redacción científica (`settings` en stages.json)

- `wording.relation`: cómo se dice la relación depredador/presa en pantalla ("Convivió con").
- `kpgCause`: `"asteroid"` (por defecto; los volcanes solo son un brillo lejano) o `"volcano"` (volcán prominente).

### Audio

Música por etapa, bucle de escape del asteroide, fanfarria de la gallina y efectos. Se elige Ogg/Opus
y, si el navegador no lo soporta (Safari antiguo), mp3. El audio se desbloquea con el primer toque.

## Créditos

- **Fabulaser SpA**: diseño, programación y arte. Motor derivado de Webgeons (Fabulaser).
- Modelos 3D creados con **Tripo3D**.
- Audio original: Fabulaser (ver `audio/README.md`).
- Investigación: Laboratorio de Ontogenia y Filogenia, Facultad de Ciencias, Universidad de Chile.
- Interfaz visual: kit *Dinastía* (Dirección E Risografía).
- Tipografías [Baloo 2](https://fonts.google.com/specimen/Baloo+2) y [Nunito](https://fonts.google.com/specimen/Nunito) (SIL Open Font License), autoalojadas; textos OFL en `ui/fonts/`.
- [three.js](https://threejs.org) (MIT).
- Ilustración de *Chilesaurus diegosuarezi* en la tarjeta cameo: [Nobu Tamura](https://commons.wikimedia.org/wiki/File:Chilesaurus_NT_small.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (Wikimedia Commons). En el juego se usa una copia WebP redimensionada (sin recorte); detalle en `ui/cards/CREDITS.md`.

© 2026 Fabulaser SpA / Cristián Salinas. Ver [LICENSE](LICENSE).


## Créditos de audio: «om-nom-nom»
`audio/*/sfx_nom.*` es un sonido sintetizado desde cero con `tools/synth_nom.py` (original de Fabulaser, sin muestras de terceros; CC0). No se usa ningún clip de meme con derechos.
