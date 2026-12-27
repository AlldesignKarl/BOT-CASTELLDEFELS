# ASTRIX · forma de trabajar

`CONTEXT.md` es la referencia principal del proyecto. Este archivo solo tiene las reglas.

## Contexto (práctica permanente)
- Al empezar: lee **solo** `CURRENT_STATE` de `CONTEXT.md` (`sed -n '/^## CURRENT_STATE/,/^## /p' CONTEXT.md`). Las demás secciones, cuando la tarea las necesite.
- Antes de trabajar, decide qué información hace falta. Busca con grep y lee el trozo; no leas archivos enteros ni el historial. `app.js`, `server.js`, `schema.js` y `guard.js` son muy largos; `i18n/en.json` es una sola línea: se edita con un script.
- Recorta las salidas de los comandos (`tail`, `cut -c`, `grep`). Guarda las largas en un archivo y mira solo los fallos.
- La compactación salta sola antes de 300.000 tokens (`.claude/settings.json`); qué se conserva está en `.claude/compactar.md`.
- Actualiza `CONTEXT.md` al terminar un trabajo que cambie el estado, una decisión o la estructura, y después de cada compactación. Va en el mismo commit. Corrige lo que haya quedado viejo en vez de ir añadiendo; no quites decisiones vigentes. Máximo orientativo: 200 líneas.
- `CONTEXT.md` manda sobre recuerdos antiguos, y el código manda sobre `CONTEXT.md`.

## El repo es público
Nada de claves, correos, nombres reales, ID de personas, pagos ni datos de otros proyectos, tampoco en `CONTEXT.md`, commits o pruebas.

## Con el usuario
- Habla en español, corto y sin tecnicismos. Es quien manda en el bot; no programa.
- No digas que algo está arreglado sin haberlo comprobado, ni causas a ojo: primero se mira.
- Resuélvelo tú; pregunta solo lo que de verdad tenga que decidir.
- Manda capturas cuando cambie algo que se ve. Nunca le pidas claves ni códigos por el chat.
- La PDA (tablet) es otro proyecto: no se toca.

## Antes de subir
1. `npm run check` y las pruebas de lo que has tocado (ver «Pruebas» en `CONTEXT.md`), en paralelo.
2. Todo texto nuevo del panel lleva su inglés en `src/web/public/i18n/en.json`; los nombres propios, `translate="no"`.
3. `git add` con rutas concretas. Se publica solo al subir la rama principal.
4. Comprueba que Vercel ha terminado bien, que la web tiene el cambio y, si toca al bot 24 h, su versión en `/api/health`.
