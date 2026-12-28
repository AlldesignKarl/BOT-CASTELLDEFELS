# CONTEXT · ASTRIX

Referencia principal del proyecto. Se actualiza al terminar cada trabajo y tras cada compactación (reglas en `CLAUDE.md`).
Repo público: aquí no van datos privados.

## CURRENT_STATE
**Fecha:** 2026-12-28 · **Último cambio de código publicado:** todas las páginas del panel rediseñadas por dentro (el commit que trae esta línea) · **Sin subir:** nada

**Funciona y está publicado:** todo lo de «Funcionalidades». Las pruebas son contra un Discord simulado; en Discord real lo confirma el usuario.

**Lo último**
- Páginas del panel por dentro (bloque «Páginas del panel por dentro», al final de `styles.css`): cabecera común (`heroBox`) con icono de línea, interruptor y botones dentro, y dibujo 3D en un anillo de rayas que gira con el color de la página; tarjetas de cristal; números con − y +; iconos de línea en vez de emojis en botones y tarjetas (`LINE`, `glyph`, `withIcon`); fila fija para saltar entre apartados en las páginas largas (`sectionNav`); ASTRIX Premium y Donaciones con el mismo estilo. En los botones el emoji ya no está en el texto: una prueba que busque «✅ Aceptar» no lo encuentra.
- Parte de arriba del Resumen en una sola pieza (`securityCenter` en `app.js`, clases `.hq*`): saludo y estado en grande, radar que gira con el logo 3D dentro y la nota en un anillo de rayas, y las 10 defensas como cápsulas que llevan a su página. Todo toma el color del estado. «Últimos avisos» va en su tarjeta, debajo. Ya no está el cartel del cohete.
- Menú del panel según la referencia del usuario: cápsula de cristal, un icono de línea distinto por página, la abierta en violeta con su barrita, y todo lo que se toca se enciende como un LED blanco (menú y botones). Se pliega a solo iconos (`astrix:menu` en el navegador) y no pierde la altura al cambiar de página. En el móvil, los mismos iconos en la barra de abajo.
- Arreglado: «Blacklist» (ajustes del servidor) y «Lista negra global» compartían dirección y los ajustes no se podían abrir. La global es ahora `#/g/<id>/lista-negra`; el módulo sigue en `/blacklist`.
- Resumen del panel, en tonos morados: bola del mundo con el punto donde está encendido el bot (se pone al día sola cada 30 s con `/api/node`, sin base de datos) y gráficas de miembros, entradas y salidas, canales, actividad, movimiento por día y hora, roles, antigüedad de las cuentas, sanciones por tipo, bots expulsados y lista negra. Botón «Actualizar». Todo con datos reales. Las salidas de miembros y los bots expulsados se cuentan desde el 2026-12-28; los miembros de días anteriores son una estimación (a trazos) con la fecha de entrada de quienes siguen. El usuario no quiere «Acciones rápidas» ni «Módulos» en el resumen: están en cada módulo y en el menú.
- Verificación: da varios roles a la vez (`verifiedRoles`, hasta 15). El antiguo `verifiedRole` pasa solo a la lista (`upgrade` en `config/index.js`). Para contar como verificado hacen falta todos los que existan; si alguno está por encima de ASTRIX, da los demás y dice cuál falla.
- Seguridad → «Borrar canales»: el dueño elige los roles altos que pueden borrar canales sin que el antinuke los frene (`channelRoles`; tope de 30 seguidos, `channelRolesMax`, por si roban una cuenta). El botón «Dar permiso para borrar canales» les pone «Gestionar canales» en Discord. Lo demás se les sigue vigilando.
- Botón «Eliminar todos los canales» (Plantillas): además del dueño, las personas de confianza y los roles de `channelRoles` que entren al panel. Si no es el dueño, al dueño le llega un privado (`tellOwner` en `wipe.js`). «Eliminar todos los roles» sigue siendo solo del dueño. El creador del bot no puede cambiar `trustedUsers` ni `channelRoles` en servidores donde no es dueño ni de confianza.
- Personas de confianza sin copiar IDs (`trust.js`): si el botón está apagado, sale un cuadro con «Pedir permiso al dueño» (`wipeWhy`); al dueño le llega un privado con Aceptar/Rechazar (uno cada 12 h por persona) y también lo ve en «Equipo del panel», donde cada persona tiene «Hacer de confianza». Solo deciden el dueño y sus personas de confianza.
- Buscar por ID: el panel decía «No hay ninguna cuenta con ese ID» también cuando Discord fallaba o tardaba. Ahora lo distingue (`personInfo`, `failed`), deja añadirla igualmente y explica si el ID es del servidor, de un canal o de un rol. Las listas de personas (`usersEditor`) buscan por nombre y añaden el ID al pegarlo o al salir de la casilla. Una pestaña abierta con el panel viejo se recarga sola al cambiar de página (cabecera `X-Panel`, una vez por versión, nunca con cambios sin guardar).
- Formularios (Premium, `forms.js`): solicitudes con preguntas propias (hasta 15, de 5 en 5 por el tope de Discord), que el equipo acepta o rechaza con botones; al aceptar da un rol y avisa por privado. Las respuestas se ven en el panel, en Registros. Sin Premium no entran nuevas, pero las pendientes se pueden contestar.
- Avisos de voz: ahora solo en Premium. Los servidores sin Premium conservan los ajustes, pero no se avisa.
- Seguridad nueva: el antinuke también frena silenciar en masa, renombrar canales y roles (los deja como estaban), borrar emojis y quitar reglas del AutoMod (las repone); raids lentos de cuentas hechas en serie; tokens y webhooks pegados en un chat; enlaces disfrazados; aviso si a ASTRIX le bajan el rol o le quitan permisos.
- Memoria del bot 24 h con 2.000 miembros, 60 entradas de golpe: pico de 373 MB a 266–282 MB (medido con el Discord simulado).
- Con 50.000 miembros (50 servidores de 1.000, 100 de 500 o uno solo; Discord simulado, funciones por defecto): bot 24 h con pico de 191 MB y 5 % de CPU a 200 mensajes/s. Web sola con 1.000 personas a la vez: pico de 265 MB, sin fallos, la más lenta 4,1 s.
- Web rehecha con la estructura que pasó el usuario en una grabación: barra flotante con menú, logo 3D en plata que gira y se arrastra, cifras reales, protecciones numeradas, tres pasos, antiestafas, planes y pie con el nombre gigante. El panel usa los mismos tonos. Anuncio con las novedades al entrar, una vez por navegador.
- Portada con 8 cifras reales (`/api/stats`). El servidor que entra el 1 de enero se anuncia aparte («+1», «+1943 el 1 de enero», `SOON` en `app.js`), sin sumarlo a las reales; se quita cuando el bot entra (las cifras suben solas) o al acabar ese día. Un canal o un servidor nuevo llega a la portada en medio minuto como mucho, más o menos (el bot avisa al momento, como mucho cada 15 s; la web guarda la respuesta 10 s y la página pregunta cada 20 s); los miembros, en el aviso de cada minuto. Fondo de web y panel casi negro (`#050506`).
- Tarjetas de planes de la portada: solo lo más importante, 8 líneas en el gratis y 9 en Premium (el usuario no quiere listas largas); en Premium, solo lo que es de Premium y al final «Todo lo del plan gratis». Debajo de las dos, «…y mucho más».
- Comprobación de seguridad al entrar en la web, una vez por navegador cada 30 días.
- Lista negra global: ya no se avisa a los servidores donde el bot nunca estuvo.
- Lista negra global: quién metió al bot atacante, quién le dio la orden (si Discord lo deja ver) y si sigue baneado donde atacó. Las fichas antiguas se completan solas con el bot 24 h.
- Plantilla «Negocio»: 18 categorías, 84 canales y 23 roles, con tipos de ticket propios (comprar, presupuesto, soporte, errores, pagos, alianzas, dirección) y un canal por tipo de registro.
- Plan gratis hasta 1.000 miembros por servidor (`memberLimit.js`).
- Plantillas: si Discord llega a su tope de roles (hasta 48 h), se monta el resto y los roles se ponen solos después.
- Plantilla de rol: 36 categorías, 178 canales y 88 roles, en el orden que eligió el usuario. Las oficinas se llaman todas «Oficina». Lo último (versión 7): economía, empresas, gobierno, justicia, canales de voz {IC} (solo staff), negociaciones, diseñadores y más canales de facciones ilegales. Un servidor ya montado lo recibe con «Añadir lo que falta»; si su registro caducó, se reconoce por la mitad de las categorías con las que nació la plantilla (`compare`), no de las de ahora.

**Por confirmar por el usuario**
- Que ya le deje «Eliminar todos los canales» en el servidor donde es persona de confianza (la causa exacta allí no se ha visto: no hay acceso a sus datos).
- Que «Seguir» le haya montado los canales tras el tope de roles, y que los roles pendientes aparezcan solos.
- Qué hacer con unas categorías viejas vacías de su servidor (quitarlas o recuperar los canales de la copia).
- Que la ficha antigua de su lista negra ya diga quién metió al bot.
- Prueba en Discord real de: eliminar canales/roles, recuperar copia, cierre de emergencia, lista negra global.

**Problemas conocidos**
- **Vercel paró la web del 2026-12-27 al 28** por pasarse de memoria reservada (387 de 360 GB-h; cuenta el tiempo encendida, a 2 GB). El usuario aceptó la reactivación el 2026-12-28 (~12:29 UTC): límites ×3 durante 30 días, **una sola vez**. Hay que mudarse antes del 27 de enero de 2027, o caber en 360; mirar la página de uso a los pocos días. Causa medida: tras cada consulta a la base de datos la función seguía encendida 59 s por el cierre lento de la conexión (`idleTimeoutMillis` + `attachDatabasePool`); ahora 3 s. No volver a subirlo en Vercel. Para gastar menos, lo que es igual para todos (diseño, letras, imágenes, GIF) sale con `Vercel-CDN-Cache-Control` y Vercel lo guarda hasta la próxima publicación (`SHARED` en `server.js`): comprobado en Vercel (`x-vercel-cache: HIT`).
- Discord limita la creación de roles por servidor (unos 250 en 48 h según la comunidad, no es oficial). No se puede saltar: no borrar y volver a montar la plantilla varias veces.
- Wispbyte gratis exige iniciar sesión cada 14 días. Si el bot 24 h se apaga, Vercel hace las revisiones cada minuto.
- Las pruebas no están en el repo: se pierden al cerrarse la sesión (ver «Pruebas»).

**Alojamiento: decidido, todo en Wispbyte** (bot y web en el mismo servidor, plan de pago, PayPal) con dominio propio y Cloudflare gratis; los datos siguen en Neon. No borrar el proyecto de Vercel. **Código hecho y probado** contra el Discord simulado, instalado como allí: con 50.000 miembros, 200 mensajes/s y 1.000 personas a la vez en la web, sin fallos; picos de 188 MB (bot) y 185 MB (web). Si la web se cae, el bot sigue. **Sin comprobar en real:** que Wispbyte deje entrar visitas por su puerto y que dé `SERVER_PORT` (se ve abriendo `http://IP:PUERTO`: contesta «Funciona» sin tocar nada), y Cloudflare delante. **Calendario:** el usuario compra el dominio y el plan (Tier de 8 GB, unos 7 €/mes, wispbyte.com/store; dominio en dash.cloudflare.com, unos 10 €/año) a partir del **1 de enero de 2027**, no antes. Hasta entonces, la web sigue en Vercel, ya reactivada. **Faltan, del usuario y en este orden:** esa prueba en el servidor gratis; `CLIENT_SECRET` en `astrix/astrix.env`; el dominio; Cloudflare (registro A, Origin Rule con el puerto, SSL «Full»); `/callback` en Discord; plan de pago (pasos en README). **Mío:** poner el dominio en `HOME` de `src/host.js`. Datos comprobados: Cloudflare vende dominios a precio de coste, sin devolución, y acepta PayPal (tira del saldo; si no llega, cobra del banco o tarjeta enlazados); cambiar el puerto entra en su plan gratis. Wispbyte: devolución en 48 h según su tienda; no se han podido leer sus condiciones de uso. Reserva si algo falla: EvenNode solo para la web (4,50 €/mes + IVA, PayPal, sin tarjeta) o Uberspace. Descartados DigitalOcean y alwaysdata (piden tarjeta) y Render gratis (no lo quiere).

**Próximos pasos:** terminar la mudanza a Wispbyte (arriba). Ideas ofrecidas y sin respuesta (no empezar sin un sí): botón en las alertas para denunciar un bot malicioso a Discord, animación del logo en la tarjeta de cada ticket, lista completa de servidores en «Creador», mensajes del bot en inglés, recordatorio para entrar en Wispbyte.

## Objetivos
Bot de Discord de seguridad y roleplay para muchos servidores, «el mejor bot de seguridad», con panel web, gratis de mantener y con un plan Premium que se vende con códigos. Lo usa Castelldefels RP (ER:LC), pero la marca es ASTRIX.

## Decisiones vigentes
- **Marca:** ASTRIX, sin «Castelldefels» en web ni bot. Web y panel en negro, blanco y gris con el logo en plata, como la web de referencia que eligió el usuario (sustituye al azul y a un color por tarjeta). Color solo en los objetos 3D de los módulos, las imágenes del bot, el oro de Premium y los avisos con significado (riesgo, alerta, activo). Blancos puros y grises que se lean. Letra Outfit, servida desde el repo. Letras siempre en color liso, sin degradado recortado: los móviles que fuerzan el modo oscuro lo vuelven negro. Animaciones, logo que se pixela y se recompone.
- **Alojamiento:** hasta ahora gratis con Vercel (panel, comandos, botones) + Wispbyte (bot 24 h) + Neon; la web pasa a Wispbyte, junto al bot. Descartados los que piden tarjeta. No gastar de más: la base de datos tiene que poder dormir, por eso el bot 24 h guarda en memoria y la web le avisa de los cambios (`link.js`).
- **Memoria del bot 24 h:** el alojamiento gratis tiene poca. Nada nuevo puede guardar listas sin límite ni dibujar varias imágenes a la vez (`bitmaps.js`, límites en `src/bot/index.js`).
- **La seguridad es gratis y no se para nunca.** Premium: plantillas, ER:LC, escudo antirraid e IA, economía, formularios, avisos de voz, PDA, perfil del bot y sin máximo de miembros.
- **Máximo del plan gratis:** 1.000 miembros. Al pasarse: aviso al dueño, 7 días seguidos y se paran solo bienvenida, despedida, cumpleaños, sorteos, encuestas y sugerencias. Sin máximo: Premium, servidores del creador, los que ya tenían ASTRIX el 2026-12-27 a las 12:00 UTC y los que él elija.
- **Acciones en masa** (montar, deshacer, borrar todo, recuperar): bloqueadas hasta que ASTRIX esté por encima de los bots que podrían banearlo (`botOrder.js`). Se hizo porque otro bot lo baneó en todas partes.
- **Plantillas:** solo añaden. Ningún rol lleva Administrador y nadie recibe roles. En un servidor ya montado se añade solo lo que falta; lo borrado a propósito no vuelve solo.
- **Cierre de emergencia:** solo ante algo muy grave, no por un enlace. Mientras dura, nadie edita, crea ni borra canales o categorías.
- **Canal trampa:** borrar y banear lo primero; no afecta al dueño ni a la administración.
- **Acceso al panel:** dueño, administradores y personas de confianza. Zona de creador: solo la cuenta creadora. Borrar todos los canales: el dueño, sus personas de confianza y los roles que elija (pedido por el usuario el 2026-12-28); borrar todos los roles: solo el dueño. Siempre escribiendo BORRAR y con copia antes. Borrar canales a mano: esos roles tienen un tope; un bot con ese rol no cuenta.
- **Cifras de la portada:** siempre reales; lo que no se sabe sale como «—». La base de datos se lee como mucho cada 30 min.
- **Comprobación de seguridad:** un pequeño cálculo del navegador (sin servicios externos ni base de datos). Obligatoria en `/login` y `/invite`; frena bots simples, no a un atacante hecho a medida.
- **Quién está detrás de un bot:** solo hechos. Quién lo metió sale del registro de auditoría (Discord lo guarda 45 días). Un comando escrito justo antes es «Pista», no prueba. Las personas solo las ven el creador y el servidor atacado.
- **Mensajes de la lista negra global:** solo en el servidor atacado y donde el bot estuviera dentro o intente entrar. A los demás no se les manda nada; el resto lo ve el creador en su panel.
- **Donaciones:** van al creador del bot; se aprueban a mano.

## Arquitectura
Node 22, CommonJS, discord.js 14, express 5, Postgres (Neon; PGlite en local y pruebas).

- **Vercel** (`api/index.js` → `src/web/server.js`): panel, API, `/interactions`, `/api/cron`, `/api/health`. Sin conexión permanente: `src/discord/client.js` da un cliente solo REST (`getRestClient`, `hydrateGuild`, `listBotGuilds`). Máximo 60 s por petición; lo largo va en tandas de ~4,5 s que pide el panel.
- **Bot 24 h** (`src/bot/index.js`): mismo código con gateway. Se actualiza solo desde GitHub en unos 10 min (`src/web/public/arranque.js`, `pairing.js`).
- **Enlace** (`link.js`): aviso cada minuto firmado con el token; mientras llega, Vercel no hace sus revisiones. `link.changed(gid)` hace que el bot recargue la configuración y el Premium.
- **Dónde corre** (`src/host.js`): `npm start` = solo la web, en otro hosting, `npm run companion` = bot 24 h, `npm run todo` = todo junto. En el modo web los comandos son siempre del bot 24 h (`link.ownsCommands`: quita la «Interactions Endpoint URL» y no la devuelve), la web sirve comprimido (`gzip.js`), coge la IP de `do-connecting-ip`, hace las revisiones si el bot se apaga (a los 3 min) y al reiniciarse hace que el bot relea la configuración. Un solo contenedor: el enlace va en su memoria.
- **Bot y web juntos** (`together.js`, `web/front.js`): el bot 24 h enciende la web en otro proceso si tiene `CLIENT_SECRET`; se hablan por `127.0.0.1` y los cambios del panel llegan al momento. `front.js` abre el puerto del hosting: HTTPS con certificado propio para la web, HTTP solo para pasar a https o decir «Funciona», y solo cree la IP de la visita si viene de Cloudflare.
- **Relevo** (`failover.js`): con dos avisos seguidos contestados con `x-vercel-error: DEPLOYMENT_DISABLED/PAUSED`, el bot 24 h quita la «Interactions Endpoint URL» y Discord le manda a él los comandos; al volver la web la repone. Mientras (`link.paused()`), la configuración dura 1 h en memoria y las imágenes van adjuntas. Un fallo normal de la web no lo activa.
- **Núcleo** (`src/bot/core.js`): comandos, botones (`customId` = `prefijo:acción:args`) y `runScheduledTasks`.
- **Configuración** (`src/config`): `schema.js` define los 39 módulos y el panel los pinta solo. `loadConfig/getConfig/setModule/patchModule`, `getState/setState`.
- **Base de datos** (`src/database`): `db.run/get/all`, `kvGet/kvSet(k, v, ttlMs)/kvDel`, `lock(k, ms)`.
- **Panel** (`src/web/public`): `app.js` (una sola página, crea el HTML con `h()`), `styles.css`, `i18n.js` + `i18n/en.json` (JSON en una línea; `{0}`, `{1}` para lo variable).

## Dónde está cada cosa (`src/bot/modules`)
- **Seguridad:** `guard` (antinuke, antirraid, permisos, avisos), `modWatch` (auditoría), `instant` + `botRaid` (al instante), `brain` (decide banear o cerrar), `lockdown` + `freeze` (cierre), `honeypot` + `trapWatch`, `shield` (Premium), `blacklist` (global), `origin` (quién metió al bot y quién dio la orden), `automod`, `backup`, `securityScan`, `secActions`, `secEvents`, `botOrder`, `leakGuard` (claves en el chat), `selfGuard` (ASTRIX se vigila a sí mismo; solo con el bot 24 h).
- **Plantillas:** `templatesData` (contenido, `VERSION`, `since` para novedades, `WAS` nombres antiguos), `templates` (montar, deshacer, lo que falta, `resumeLater`), `t.tickets` (tipos de ticket de una plantilla: solo se ponen si el servidor no tenía panel ni tipos propios; `job.tix` los recuerda para deshacer y para cuando lleguen los roles), `wipe` (borrar todo).
- **Comunidad:** `welcome`, `memberWatch`, `voiceWatch`, `birthdays`, `community` (sorteos, encuestas, eventos, estado), `suggestions`, `verification`, `rules`, `tickets`, `reports`, `requests`.
- **Staff y rol:** `moderation`, `staff`, `shifts`, `documents`, `economy`, `erlc`, `pda`.
- **IA:** `ai` (proveedor), `aiMod`, `aiStaff`. **Marca:** `botProfile`, `channelLook`. **Negocio:** `premium`, `memberLimit`, `donate`. **Web:** `liveStats` (cifras), `src/web/check.js` + `public/comprobar.js` (comprobación de seguridad).
- **Gráficas del resumen:** `insights` en `app.js`, dibujos en `public/graficas.js` (`AstrixCharts`: bola en canvas, resto en SVG, sin librerías; paleta morada `HUE`, comprobada para daltonismo: violeta, magenta e índigo). Datos: `GET /api/guilds/:id/insights` → `history.js` (tabla `guild_days`, la escribe el bot 24 h como mucho cada 30 min y solo si la base de datos ya está despierta; bots expulsados en kv `out:bots:<gid>`). Ubicación: `src/where.js`, de las cabeceras de Vercel del aviso del bot (nunca se enseña la IP). Ese registro puede fallar: si el centro de datos de Discord al que llega el bot (`pop` en `/api/health`) está a más de 1.200 km, vale el centro («cerca de…»); también si el bot y la web van juntos.
- **Menú del panel:** `renderGuild` en `app.js`; iconos en `public/iconos.js` (`AstrixIcon(clave)`, dibujos de Lucide, licencia ISC: conservar el aviso). Una página o módulo nuevo necesita su icono ahí con su misma clave (si falta, sale un círculo). Estilos al final de `styles.css`.
- **Portada:** `renderLanding` en `app.js`, `public/logo3d.js` (WebGL sin librerías; si el navegador no puede, sale la imagen). Anuncio: `NEWS` en `app.js`; para uno nuevo, cambiar `id`, `until` y la lista.
- **Imágenes:** `src/bot/utils` (`bitmaps`: fondos que se sueltan solos y cola para dibujar de una en una; `scene`, `premium`, tarjetas `*Card`), escenas y fuentes en `assets`.

## Detalles que cuesta redescubrir
- Canales en `templatesData`: `#` texto, `!` texto donde solo escribe el staff, `~` voz, `^` voz donde solo entra el staff; tras `|`, el tema y los roles que también escriben.
- Los nombres se comparan sin estilo (`namesOf`, `named`, `roleIn`): así no se repiten canales si cambia la decoración. Si renombras algo por defecto, añádelo a `WAS`.
- `templates.restFor(client)` no espera colas largas: lanza el error y `waitOf(err)` dice cuánto. Un `client.rest` normal se quedaría colgado horas si Discord bloquea los roles.
- Los motivos `REASON` de plantillas, borrado y copia hacen que el vigía no los tome por un ataque.
- Montar, deshacer, borrar y recuperar comparten cerrojo por servidor (`tpl:lock`).
- Permisos en Vercel: `getState` no usa caché; el Premium sí (5 min, o 1 h con enlace).
- Panel: campos con clase `.input`; escrituras limitadas a 60/min por usuario.
- El proyecto de Vercel de ASTRIX está en la misma cuenta que las herramientas, pero ellas no lo pueden abrir: se comprueba por el estado del commit en GitHub y `/api/health`.

## Funcionalidades
Seguridad completa con copia y recuperación, niveles y centro de control · lista negra global con apelaciones · tickets con transcripción · verificación · sanciones y baneos · registros · bienvenida, despedida y privado animado · avisos de voz (Premium) · cumpleaños · sorteos, encuestas, eventos y estado del servidor · sugerencias · formularios (Premium) · reportes · DNI, carnet y armas · turnos · economía · ER:LC en directo · IA (moderación, normativa, informes) · plantillas con editor · eliminar todos los canales o roles · perfil del bot por servidor · Premium con códigos · donaciones · panel en español e inglés · presentación en `/inicio` con cifras reales · comprobación de seguridad al entrar.

## Pruebas
- En el repo: `npm run check` (comandos y configuración).
- Las demás se crearon en la carpeta temporal de la sesión, no en el repo: un Discord simulado (`mock-discord.js`) y un archivo por tema: `tpltest` (`PART=a…n`), `limittest`, `sweep` (todos los comandos, `PART=0/4…3/4`), `cmdtest`, `sectest`, `newsec`, `segtest`, `fasttrap`, `crontest`, `voicetest`, `donatetest`, `bltest`, `v7test`, `checktest`, `origintest`, `plus` (seguridad nueva), `dotest` y `dotest2` (web aparte + bot 24 h, con Postgres), `ramtest` (memoria), `v8test` (portada y anuncio), `nuke24`, `botraid`, `bot24` (más de 5 min); en modo Vercel hace falta la cookie de la comprobación (`okcookie`); panel: `secui` y `langtest`; con Postgres real: `botraid`, `freeze24`, `nuke24`, `bot24` (tarda unos 7 min a propósito).
- Si ya no existen: levantar un servidor HTTP que imite la API de Discord, apuntar `DISCORD_API_URL` a él, `DATA_DIR=':memory:'` y usar `api/index.js`.

## Publicar
Subir a la rama principal (`claude/laughing-edison-x6j3hu`) → Vercel publica en unos 60 s y el bot 24 h se actualiza en unos 10 min.
Comprobar: `gh api repos/alldesignkarl/bot-castelldefels/commits/<sha>/statuses --jq '.[0].state'` y `https://astrix-bot.vercel.app/api/health` (`bot24h.version`). Panel: `/panel`.
Si a los 2 o 3 min el commit no tiene ningún estado, Vercel no lo ha recogido (lo normal son 3 s; pasó el 2026-12-27): el siguiente commit que se suba publica también lo anterior.
