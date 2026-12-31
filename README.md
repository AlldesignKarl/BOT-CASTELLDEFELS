# ✦ ASTRIX

**ASTRIX** es un bot de Discord todo en uno para servidores de rol (creado por Lafu), con panel web para configurarlo todo desde el móvil o la tablet: bienvenidas y despedidas, verificación con captcha, normativa en PDF, sanciones normales y administrativas, ban y blacklist, **registros (logs)** de todo lo que pasa y **automoderación** (insultos, spam, flood, invitaciones) con castigos por acumulación, **seguridad** (antinuke, bots no autorizados, administrador, antirraid, edad mínima de la cuenta, límite de comandos y panel solo para el dueño), staff (valoraciones, equipos, ascensos, inactividad), tickets con categorías/prioridad/reclamo (Fundación privada), DNI, carnet de conducir y licencia de armas (el DNI puede llegar solo a la **PDA** del servidor), economía completa, sorteos, encuestas, anuncios, eventos, apertura del servidor con votación, roles, donaciones, accesorios, texturas y horarios.

Cada servidor puede darle al bot **su propio nombre, foto, banner y biografía** desde el panel (módulo **Perfil del bot**): solo se ve en ese servidor.

Funciona de **dos formas** (podéis usar una o las dos):

| | Qué hace | Dónde |
|---|---|---|
| **Vercel** (recomendado) | Panel web, todos los comandos `/`, botones y formularios, **y bienvenidas/despedidas 24/7** (con el aviso de cada minuto, paso 9) | Gratis en Vercel, sin ordenador encendido |
| **Pieza 24/7** (opcional) | Lo mismo pero al instante, más autoroles, blacklist al entrar, sorteos y sanciones a su hora exacta | Cualquier sitio que esté encendido siempre |

> Solo con Vercel + el aviso de cada minuto, las bienvenidas y despedidas llegan en menos de un minuto. Los sorteos, encuestas y sanciones temporales se cierran como mínimo cada hora (y al momento cuando alguien usa el bot o el panel). Si además tenéis la pieza 24/7 encendida, el aviso se queda callado para no repetir mensajes.

---

## 🚀 Instalación en Vercel (paso a paso, se puede hacer desde la tablet)

### 1. Crear la aplicación del bot en Discord
1. Entra en https://discord.com/developers/applications → **New Application** → ponle nombre (p. ej. *Castelldefels RP*).
2. En **General Information** apunta el **Application ID** (→ `CLIENT_ID`) y la **Public Key** (→ `PUBLIC_KEY`).
3. En **Bot**: pulsa **Reset Token** y copia el token (→ `DISCORD_TOKEN`). ⚠️ No lo compartas con nadie.
4. En **Bot → Privileged Gateway Intents** activa **SERVER MEMBERS INTENT** (y **MESSAGE CONTENT INTENT** para que la automoderación pueda leer los mensajes).
5. En **OAuth2** copia el **Client Secret** (→ `CLIENT_SECRET`).

### 2. Crear el proyecto en Vercel
1. En https://vercel.com → **Add New → Project** → importa el repositorio del bot de GitHub.
2. Framework: **Other**. No hace falta tocar nada más → **Deploy**.
   (Es un proyecto **nuevo** y solo para el bot: no usa ni toca ningún otro proyecto vuestro.)

### 3. Conectar la base de datos (gratis)
En el proyecto de Vercel → **Storage → Create Database → Neon (Postgres) → Continue → Connect**.
Vercel añade solo la variable `DATABASE_URL`. Ahí se guarda la configuración, sanciones, DNI, economía, tickets…

### 4. Poner las claves
Proyecto → **Settings → Environment Variables** y añade (marca *Production*):

| Variable | Valor |
|---|---|
| `DISCORD_TOKEN` | El token del bot (paso 1.3) |
| `CLIENT_ID` | Application ID |
| `CLIENT_SECRET` | Client Secret |
| `PUBLIC_KEY` | Public Key |
| `CRON_SECRET` | *(opcional)* un texto largo inventado; protege las tareas automáticas |
| `GEMINI_API_KEY` | *(opcional, para la IA de ASTRIX)* clave gratis de https://aistudio.google.com/apikey (también vale `GROQ_API_KEY` o `MISTRAL_API_KEY` con pago por uso) |

Después: **Deployments → ⋯ (el último) → Redeploy**.

### 5. Decirle a Discord dónde está el bot
Abre `https://TU-PROYECTO.vercel.app`: la portada te muestra qué falta y las dos direcciones listas para copiar.
1. Portal de Discord → **General Information → Interactions Endpoint URL** → `https://TU-PROYECTO.vercel.app/interactions` → **Save** (Discord la comprueba al momento; si da error revisa `PUBLIC_KEY`).
2. **OAuth2 → Redirects → Add Redirect** → `https://TU-PROYECTO.vercel.app/callback` → **Save**.

### 6. Meter el bot en el servidor
En la portada del panel pulsa **➕ Añadir a Discord**, elige el servidor y autoriza (los permisos ya vienen marcados).
Después **Iniciar sesión con Discord** → abre el servidor: al entrar se registran solos los comandos `/`.

### 7. ⚠️ Subir el rol del bot
En Discord → Ajustes del servidor → **Roles**, arrastra el rol del bot **por encima** de los roles que tenga que dar o quitar (verificado, sanciones, autoroles, donadores…).

### 8. Configurar desde el panel
Cada módulo tiene vista previa en directo y botones para publicar los paneles (verificación, normativa, tickets…). En **Resumen** tienes una lista de *Puesta en marcha* con lo que falta.

### 9. 🕐 Bienvenidas y despedidas 24/7 (gratis, 5 minutos)
Discord no avisa a Vercel cuando alguien entra o sale, así que un servicio gratuito llama al bot **cada minuto** y él compara la lista de miembros.
1. **Discord Developer Portal** → tu aplicación → **Bot** → *Privileged Gateway Intents* → activa **SERVER MEMBERS INTENT** → **Save Changes**.
2. *(Recomendado)* **Vercel** → *Settings* → *Environment Variables* → añade `CRON_SECRET` con una contraseña larga que te inventes → **Save** → *Deployments* → **Redeploy**.
3. Crea una cuenta gratis en https://cron-job.org → **Create cronjob**:
   - **URL**: `https://TU-PROYECTO.vercel.app/api/cron?key=TU_CRON_SECRET` (sin `?key=…` si no pusiste `CRON_SECRET`).
   - **Execution schedule**: *Every 1 minute* → **Create**.
4. En el panel → **Bienvenida** y **Despedida** → elige el canal → **Guardar**. El recuadro de abajo pasa a **«Activas · se revisa cada minuto»** (puedes pulsar *Revisar ahora*).

> La revisión de cada minuto no toca la base de datos salvo cuando entra o sale alguien (y una vez por hora), así que no gasta las horas gratis de Neon.

---

## 🤝 Pieza 24/7 (al instante + autoroles) — opcional

### En un hosting de bots (Wispbyte, FadeHost, Pterodactyl…)
En el panel: **Creador · Premium → Bot encendido 24 horas → Crear código de instalación → Descargar index.js**. Se sube ese archivo a un servidor de Node.js (archivo de arranque `index.js`; si la versión es vieja, se descarga la 22 él solo) y se enciende. Descarga `src/web/public/arranque.js`, que instala el bot en `astrix/`, lo reinicia si se cae y lo pone al día cada 10 minutos (si una versión no conecta, vuelve a la anterior). Necesita unos 600 MB de disco y 512 MB de memoria (al instalar usa unos 300; encendido, unos 210).

### En un servidor Linux propio
El mismo botón da también un texto que se pega al crear el servidor («Initialization script» / cloud-init) o se ejecuta como root. Instala Node, descarga el bot, lo deja encendido y lo pone al día solo cada 10 minutos (si una versión falla, vuelve a la anterior). El código vale una vez y caduca en 3 horas; las claves quedan en `/etc/astrix.env`, solo para root.

Mientras el bot 24 h avise (cada minuto, `src/bot/modules/link.js`), Vercel no hace revisiones; si deja de avisar, las retoma solo en unos 3 minutos.

### A mano

Es el mismo código arrancado en modo compañero, conectado a la **misma base de datos**. Sirve cualquier equipo que esté siempre encendido (un PC, una Raspberry, un VPS o un hosting de bots de Discord que ejecute Node.js 20 o superior).

1. Descarga el código y entra en la carpeta.
2. Crea un archivo `.env` con:
   ```
   DISCORD_TOKEN=el mismo token
   DATABASE_URL=la misma de Vercel (Storage → tu base de datos → .env.local → copia DATABASE_URL)
   DASHBOARD_URL=https://TU-PROYECTO.vercel.app
   ```
3. Ejecuta:
   ```bash
   npm install
   ```
   ```bash
   npm run companion
   ```

Con `DASHBOARD_URL` además mantiene el panel "despierto" para que los comandos respondan más rápido. Los comandos los sigue atendiendo Vercel.

### Web y bot juntos en Wispbyte, con dominio propio (sin Vercel)
El bot 24 h enciende la web a su lado, en otro proceso (`src/together.js`), y las visitas entran por el puerto del servidor (`src/web/front.js`). Cloudflare (gratis) pone el candado y el dominio. Los comandos los atiende el bot.
1. En `astrix/astrix.env`, añade una línea `CLIENT_SECRET="…"` (portal de Discord → OAuth2) y reinicia el servidor. Sin ella, la dirección del servidor (`http://IP:PUERTO`) solo contesta «Funciona».
2. Cloudflare, con el dominio dentro: **DNS** → registro `A`, nombre `@`, la IP del servidor, nube naranja. **Rules → Origin Rules** → todas las peticiones → *Destination port* → el puerto del servidor. **SSL/TLS** → modo **Full**.
3. Portal de Discord → **OAuth2 → Redirects** → `https://TU-DOMINIO/callback`.
4. Pon la dirección en `HOME` de `src/host.js` (o `ASTRIX_HOME="https://TU-DOMINIO"` en `astrix.env`).

Si el hosting no dice su puerto (`SERVER_PORT`), se pone `ASTRIX_PORT` en `astrix.env`. Para pasar a otro servidor: se apaga el viejo, se copia su `astrix/astrix.env` y se sube con `wispbyte/index.js` al nuevo. Opcional: con un certificado de origen de Cloudflare en `astrix/certificado.pem` y `astrix/clave.pem` se puede usar *Full (strict)*.

### Web sola en otro hosting
`npm start` arranca solo la web (un contenedor, 512 MB), con las variables de `astrix/astrix.env` más `CLIENT_SECRET`. El bot 24 h sigue donde esté. Después, los pasos 3 y 4 de arriba.

### Todo en uno, en un PC o servidor propio
Rellena `.env` (mira `.env.example`), deja **vacío** el *Interactions Endpoint URL* del portal de Discord y ejecuta `npm run todo`. Arranca el bot conectado 24/7 y el panel en `http://localhost:3000` (sin `DATABASE_URL` guarda los datos en la carpeta `data/`).

---

## 📱 Conexión con la PDA

1. En la PDA: **Administración → Discord → Bot de Discord (DNI) → Generar clave**. Copia la dirección y la clave.
2. En el panel del bot: **PDA (tablet)** → pega la dirección y la clave, activa «Conectada» y guarda. Pulsa **Probar conexión**.
3. Pulsa **Enviar todos los DNI a la PDA** para mandar los que ya existían.

Desde ese momento, cada DNI que se haga con `/dni crear` aparece en la PDA con el mismo número. La persona entra en la PDA con Discord y ya lo tiene; allí solo le falta poner su usuario de Roblox (una vez). La PDA nunca cambia un DNI que la persona ya haya completado allí. La clave se guarda en el bot, pero el panel nunca la vuelve a mostrar.

## 🔒 Seguridad

- Cada petición de Discord se comprueba con su **firma Ed25519** (`PUBLIC_KEY`) y se rechazan las antiguas (más de 5 min).
- Panel: inicio de sesión con Discord, cookie de sesión `HttpOnly` + `Secure` + `SameSite`, protección CSRF, límites de peticiones y permisos comprobados en directo (dueño, Administrador, Gestionar servidor o roles con acceso al panel).
- El token de Discord del usuario se descarta tras iniciar sesión; solo se guarda su id, nombre y servidores.
- Cabeceras de seguridad (CSP estricta, HSTS, sin iframes) y validación de todo lo que se guarda.
- Las claves solo viven en las variables de entorno de Vercel; nunca se muestran en el panel.
- `/api/cron` exige `CRON_SECRET` si lo configuras.

---

## 🖼️ Poner el logo de Castelldefels RP en el DNI y el carnet

El DNI y el carnet de conducir llevan el logo del servidor **semitransparente de fondo** (marca de agua). Hay dos formas de ponerlo:

- **Opción A (recomendada):** guarda el logo como `logo.png` dentro de la carpeta `assets/` del bot (queda `assets/logo.png`) y vuelve a desplegar (en Vercel se hace solo al subirlo a GitHub; si no, **Deployments → ⋯ → Redeploy**). También se usará como icono del panel web.
  - Desde GitHub: entra en la carpeta `assets` → **Add file → Upload files** → sube la imagen llamada exactamente `logo.png`.
- **Opción B:** en el panel web → **Documentación** → *Logo para la marca de agua del DNI y el carnet*, pega el enlace directo de la imagen (por ejemplo, clic derecho sobre la imagen en Discord → *Copiar enlace*).

Mejor si es un PNG cuadrado (512×512 o más) con el fondo transparente.

---

## 📜 Comandos

Escribe `/ayuda` en Discord para ver la lista con explicaciones.

| Categoría | Comandos |
|---|---|
| **Comunidad** | `/bienvenida probar` · `/normativa publicar/ver` · `/verificacion panel` · `/horarios` · `/panel` · `/ayuda` |
| **Moderación** | `/sancion aplicar/quitar/historial/ver/mias/info` · `/ban` · `/desbanear` · `/blacklist agregar/quitar/ver/lista` |
| **Staff** | `/valorar-staff` · `/valoraciones ver/ranking` · `/equipo-staff` · `/ascenso` · `/descenso` · `/inactividad solicitar/finalizar/lista` |
| **Tickets** | `/ticket panel/cerrar/reclamar/liberar/transferir/prioridad/agregar/quitar/renombrar` |
| **Documentos** | `/dni crear/ver/eliminar` · `/carnet expedir/ver/puntos/retirar/eliminar` · `/licencia-armas expedir/ver/retirar/eliminar` |
| **Economía** | `/saldo` · `/trabajar` · `/diario` · `/sueldo` · `/depositar` · `/retirar` · `/pagar` · `/transferir` · `/tienda` · `/comprar` · `/inventario` · `/ranking` · `/eco dar/quitar/establecer/reiniciar` |
| **Eventos** | `/sorteo crear/terminar/reroll/cancelar/lista` · `/encuesta crear/terminar` · `/anuncio` · `/evento` |
| **Servidor** | `/servidor votacion/terminar-votacion/abierto/cerrado/reinicio/mantenimiento` |
| **Solicitudes** | `/rol solicitar/solicitar-quitar/dar/quitar/disponibles` · `/donaciones` · `/donador agregar/quitar/lista` · `/solicitar-accesorio` · `/solicitar-textura` |

---

## 🛠️ Problemas frecuentes

- **Discord no deja guardar la Interactions Endpoint URL** → la `PUBLIC_KEY` no coincide o no hiciste *Redeploy* tras ponerla.
- **«La aplicación no ha respondido»** → revisa en Vercel → *Logs*. Suele ser `DISCORD_TOKEN` mal copiado o la base de datos sin conectar.
- **No salen los comandos `/`** → entra al servidor desde el panel (los registra) y recarga Discord.
- **«No puedo dar ese rol»** → el rol del bot está por debajo (paso 7).
- **No puedo iniciar sesión en el panel** → revisa `CLIENT_SECRET` y que el Redirect sea exactamente `https://TU-PROYECTO.vercel.app/callback`.
- **Registros y automoderación** → el bot 24 h lee cada mensaje y borra al momento insultos, spam, flood, menciones e invitaciones (necesita *Gestionar mensajes* y **MESSAGE CONTENT INTENT**). Las reglas de AutoMod de Discord son un refuerzo opcional. Con el bot 24 h apagado, se revisa con el aviso de cada minuto. Los registros usan ese mismo aviso. El recuadro de cada módulo dice qué está funcionando y qué falta.
- **Seguridad** → necesita *Ver registro de auditoría*, *Expulsar*, *Banear*, *Gestionar roles* y *Aislar temporalmente* (o Administrador), y el **rol del bot arriba del todo** (Ajustes del servidor → Roles): a quien tenga un rol por encima del bot no lo puede frenar. Reacciona en la revisión de cada minuto. Solo el dueño y las personas de confianza pueden cambiar esta sección.
- **No llegan las bienvenidas** → mira el recuadro de *Bienvenida* en el panel: dice si falta el canal, el intent *SERVER MEMBERS* o el aviso de cada minuto (paso 9).

---

## 🧩 Para desarrolladores

- `npm run check` valida comandos y configuración.
- `api/index.js` (Vercel) → `src/web/server.js` (panel, `/interactions`, `/api/cron`).
- `src/discord/` modo sin conexión: cliente REST de discord.js y endpoint de interacciones firmado.
- `src/bot/core.js` comandos y tareas; `src/bot/index.js` modo 24/7 (gateway).
- `src/config/schema.js` todas las opciones del panel; `src/database` Postgres (`pg` con `DATABASE_URL`, PGlite en local).
- Variables extra: `DATA_DIR`, `DASHBOARD_URL`, `SESSION_SECRET` (si no, se deriva de forma segura de `DISCORD_TOKEN` + `CLIENT_SECRET`), `TRUST_PROXY=false`, `FORCE_REGISTER=true`.

Fuentes incluidas con licencia libre (SIL Open Font License / Apache 2.0) en `assets/fonts`.
