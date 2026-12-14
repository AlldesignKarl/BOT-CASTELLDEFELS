# 🏰 Bot de Castelldefels RP

Bot de Discord **gratuito y de código abierto** para el servidor de rol **Castelldefels RP**, con un **panel web** para configurarlo todo sin tocar código.

Incluye: bienvenidas y despedidas, canales de comandos, normativa (con PDF), verificación con captcha, sanciones normales y administrativas, baneos, blacklist, información de sanciones, valoraciones de staff, equipos de staff, ascensos, descensos, inactividades, tickets con categorías/prioridad/reclamos (los de Fundación solo los ve y reclama Fundación), DNI, carnet de conducir y licencia de armas con el diseño de la PDA, economía completa, sorteos, encuestas, anuncios y eventos, votación de apertura del servidor, servidor abierto/cerrado/reinicio/mantenimiento, solicitar y quitar roles, donaciones y donadores, solicitar accesorios y texturas, y horarios de apertura.

---

## 📋 Qué necesitas

- **Node.js 20 o superior** → descárgalo en <https://nodejs.org> (versión LTS).
- Una cuenta de Discord con permiso de **Administrador** en vuestro servidor.
- Un sitio donde dejar el bot encendido (tu PC o un hosting gratuito, mira más abajo).

---

## 🚀 Conectar el bot a vuestro servidor de Discord (paso a paso)

### 1. Crear la aplicación del bot
1. Entra en <https://discord.com/developers/applications> e inicia sesión.
2. Pulsa **New Application**, ponle de nombre `Castelldefels RP` (o el que queráis) y acepta.
3. En **General Information** puedes subir el logo del servidor como icono del bot.

### 2. Obtener el token y activar los permisos especiales
1. Ve a la pestaña **Bot**.
2. Pulsa **Reset Token** → **Copy**. Ese es tu `DISCORD_TOKEN`. **No se lo pases a nadie**: quien lo tenga controla el bot.
3. Más abajo, en **Privileged Gateway Intents**, activa:
   - ✅ **SERVER MEMBERS INTENT**
   - ✅ **MESSAGE CONTENT INTENT**
4. Guarda los cambios (**Save Changes**).

### 3. Configurar el inicio de sesión del panel web
1. Ve a la pestaña **OAuth2**.
2. Copia el **Client Secret** (pulsa *Reset Secret* si no aparece). Ese es tu `CLIENT_SECRET`.
3. En **Redirects** añade: `http://localhost:3000/callback`
   (si lo subes a un hosting, añade también `https://tu-dominio/callback`).
4. Guarda.

### 4. Descargar e instalar el bot
Descarga el código (en GitHub: **Code → Download ZIP** y descomprímelo) o con git:
```bash
git clone https://github.com/AlldesignKarl/BOT-CASTELLDEFELS.git
```
```bash
cd BOT-CASTELLDEFELS
```
Y dentro de la carpeta del bot instala las dependencias:
```bash
npm install
```

### 5. Rellenar el archivo `.env`
Copia `.env.example` como `.env` (en Windows: copiar y pegar el archivo y cambiarle el nombre) y rellena:

```env
DISCORD_TOKEN=el_token_del_paso_2
CLIENT_SECRET=el_secreto_del_paso_3
DASHBOARD_URL=http://localhost:3000
```

### 6. Encender el bot
```bash
npm start
```
En la consola verás algo así:

```
✅ Conectado como Castelldefels RP#1234 en 0 servidor(es)
🔗 Enlace para meter el bot en vuestro servidor:
   https://discord.com/oauth2/authorize?client_id=...
🌐 Panel web en http://localhost:3000
```

### 7. Meter el bot en vuestro servidor
- Abre el **enlace que sale en la consola** (o entra en <http://localhost:3000> y pulsa **«Añadir el bot a Discord»**).
- Elige vuestro servidor y pulsa **Autorizar**. El bot ya trae marcados los permisos que necesita.
- Los comandos `/` se registran solos en unos segundos.

### 8. ⚠️ Importante: subir el rol del bot
En Discord → **Ajustes del servidor → Roles**, arrastra el rol del bot **por encima** de todos los roles que tenga que dar o quitar (Verificado, roles de sanción, rangos de staff, donadores…). Discord no deja a un bot gestionar roles que estén por encima del suyo.

### 9. Configurarlo desde el panel web
Entra en <http://localhost:3000>, pulsa **Iniciar sesión con Discord**, elige vuestro servidor y ve módulo por módulo. Pueden entrar los que tengan *Administrar servidor* o los roles que pongáis en **General → Roles con acceso al panel**.

Orden recomendado:
1. **General** → roles de Fundación, administración y staff + canal de registros.
2. **Verificación** y **Normativa** → configura y pulsa *Publicar*.
3. **Tickets** → crea en Discord las categorías (por ejemplo *TICKETS FUNDACIÓN*), asígnalas y *Publicar panel*.
4. **Sanciones**, **Economía**, **Documentación**, **Apertura del servidor**, etc.

En cada módulo tienes una **vista previa** de cómo quedará el mensaje en Discord. Los cambios se guardan con la barra que aparece abajo.

---

## 🖼️ Poner el logo de Castelldefels RP en el DNI y el carnet

El DNI y el carnet de conducir llevan el logo del servidor **semitransparente de fondo** (marca de agua). Hay dos formas de ponerlo:

- **Opción A (recomendada):** guarda el logo como `logo.png` dentro de la carpeta `assets/` del bot (queda `assets/logo.png`) y reinicia el bot. También se usará como icono del panel web.
  - Desde GitHub: entra en la carpeta `assets` → **Add file → Upload files** → sube la imagen llamada exactamente `logo.png`.
- **Opción B:** en el panel web → **Documentación** → *Logo para la marca de agua del DNI y el carnet*, pega el enlace directo de la imagen (por ejemplo, clic derecho sobre la imagen en Discord → *Copiar enlace*).

Mejor si es un PNG cuadrado (512×512 o más) con el fondo transparente.

---

## 💸 Dónde tenerlo encendido gratis

| Opción | Gratis | Notas |
|---|---|---|
| **Tu PC** | ✅ | Solo funciona mientras el PC está encendido. Perfecto para probar. |
| **Oracle Cloud – Always Free** | ✅ | Un servidor Linux gratis para siempre (pide tarjeta para verificar, no cobra). El mejor para 24/7. |
| **Hostings de bots gratuitos** (tipo *bot-hosting.net* o paneles Pterodactyl) | ✅ | Subes los archivos, pones el `.env` y el comando `npm start`. Comprueba que permitan Node 20+. |
| Render / Railway (plan gratis) | ⚠️ | Se apagan o borran el disco: perderíais la base de datos. No recomendado. |

En un servidor Linux puedes dejarlo siempre encendido con **pm2**:
```bash
npm install -g pm2
```
```bash
pm2 start src/index.js --name castelldefels-bot
```
```bash
pm2 save
```

Para el panel en un hosting: pon en `.env` `DASHBOARD_URL=https://tu-dominio` y añade `https://tu-dominio/callback` en *OAuth2 → Redirects*.

> 💾 Todos los datos (configuración, sanciones, DNI, economía…) se guardan en `data/bot.sqlite`. Haz copia de esa carpeta de vez en cuando.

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

- **«Used disallowed intents»** → no activaste los *Privileged Gateway Intents* (paso 2).
- **«An invalid token was provided»** → el `DISCORD_TOKEN` está mal copiado o lo reseteaste. Vuelve a copiarlo.
- **No salen los comandos `/`** → espera unos segundos, recarga Discord con `Ctrl+R` o reinicia el bot. Comprueba que el enlace de invitación incluía `applications.commands`.
- **«No puedo dar ese rol»** → el rol del bot está por debajo de ese rol (paso 8).
- **No puedo iniciar sesión en el panel** → revisa `CLIENT_SECRET` y que la URL de *Redirects* sea exactamente `DASHBOARD_URL` + `/callback`.
- **El bot no ve un canal** → dale permiso de *Ver canal* y *Enviar mensajes* en ese canal.

---

## 🧩 Para desarrolladores

- `npm run check` valida todos los comandos y la configuración.
- Estructura: `src/bot` (comandos y módulos), `src/web` (panel), `src/config/schema.js` (todas las opciones del panel; añadir una opción ahí la hace aparecer en el panel automáticamente), `src/database` (SQLite).
- Variables extra: `DATA_DIR` (carpeta de datos), `TRUST_PROXY=false`, `FORCE_REGISTER=true` (fuerza volver a registrar los comandos).

Fuentes incluidas con licencia libre (SIL Open Font License / Apache 2.0) en `assets/fonts`.
