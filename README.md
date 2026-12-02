# Las aves son los últimos dinosaurios

Juego de navegador para **Chile Re-Descubre** (Congreso Futuro).

Controlas un dinosaurio a través de **4 etapas evolutivas**. Antes de cada
etapa aparece una tarjeta informativa. En cada etapa comes bichos más chicos
para sumar puntos, corres y arrancas de los depredadores más grandes. Con
suficientes puntos evolucionas a la siguiente forma. La última etapa es la
extinción: hay que esquivar lo que cae hasta que pase. Y al final... te
conviertes en pollo. 🐔

Una partida completa dura alrededor de 1 minuto.

> Los textos y especies son **provisorios** hasta tener la lista revisada
> científicamente (`data/stages.json`).

## Cómo se juega

| Acción | Teclado | Celular / tablet |
| --- | --- | --- |
| Moverse | WASD o flechas | Joystick (toca y arrastra en la mitad izquierda) |
| Correr (gasta energía) | Shift (o K) | Botón **Correr** |
| Seguir / cerrar tarjeta | Enter, Espacio o clic | Tocar la pantalla |

- Cómete los bichos más chicos para sumar puntos.
- Si un depredador te alcanza, pierdes una vida (♥) y un punto.
- Llega a la meta de puntos para evolucionar.
- En la extinción, esquiva los círculos rojos y aguanta hasta que se acabe el tiempo.

Arriba a la derecha puedes cambiar la **calidad** (Alta / Baja) y el **sonido**.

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
- `?stage=2`: parte directo en la etapa 2 (1 a 4).

## Estructura

```
index.html            entrada (importmap → vendor/three.module.js)
css/style.css         UI (tarjetas, HUD, controles táctiles)
data/stages.json      etapas: especie, escala, velocidad, presas, depredadores, textos
src/main.js           arranque, calidad, bucle
src/engine/           renderer, cámara, entrada (teclado + táctil), audio, sombras
src/game/             juego (etapas por datos), arena, bichos, UI
vendor/               three.js r156 (MIT) + GLTFLoader
models/               modelos GLB (Tripo3D), cuando estén
```

Las etapas se definen solo con datos. Para agregar o cambiar una, edita
`data/stages.json`. Cada modelo acepta `"glb": "models/archivo.glb"`, y si no
lo tiene usa una figura simple de respaldo.

## Créditos

- **Fabulaser SpA**: diseño, programación y arte. Motor derivado de Webgeons (Fabulaser).
- Modelos 3D creados con **Tripo3D**.
- [three.js](https://threejs.org) (MIT).

© 2026 Fabulaser SpA / Cristián Salinas. Ver [LICENSE](LICENSE).
