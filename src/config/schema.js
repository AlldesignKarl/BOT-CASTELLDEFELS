/**
 * Esquema de configuración del bot.
 *
 * Es la ÚNICA fuente de verdad: de aquí salen los valores por defecto,
 * la validación de todo lo que llega desde la web y los formularios del panel.
 *
 * Tipos de campo:
 *  boolean, string, text, color, number, url, emoji, slug, select, tags,
 *  channel, channels, category, role, roles, list (lista de objetos con itemFields)
 */

const PRIORITIES = [
  { value: 'baja', label: 'Baja', emoji: '🟢' },
  { value: 'media', label: 'Media', emoji: '🟡' },
  { value: 'alta', label: 'Alta', emoji: '🟠' },
  { value: 'urgente', label: 'Urgente', emoji: '🔴' },
];

const DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
const DAY_LABELS = {
  lunes: 'Lunes', martes: 'Martes', miercoles: 'Miércoles', jueves: 'Jueves',
  viernes: 'Viernes', sabado: 'Sábado', domingo: 'Domingo',
};

const modules = [
  // ───────────────────────────── GENERAL ─────────────────────────────
  {
    key: 'general',
    name: 'General',
    icon: '⚙️',
    group: 'Configuración',
    description: 'Ajustes básicos del bot: roles de staff, colores y canal de registros.',
    fields: [
      { key: 'serverName', type: 'string', label: 'Nombre del servidor / roleplay', default: 'Castelldefels RP', max: 64 },
      { key: 'embedColor', type: 'color', label: 'Color principal de los mensajes', default: '#5865F2' },
      { key: 'footerText', type: 'string', label: 'Texto del pie de los mensajes', default: 'Castelldefels RP', max: 128 },
      { key: 'footerIcon', type: 'url', label: 'Icono del pie (URL de imagen)', default: '' },
      { key: 'timezone', type: 'string', label: 'Zona horaria', default: 'Europe/Madrid', max: 64, help: 'Ejemplo: Europe/Madrid, America/Mexico_City' },
      { key: 'fundacionRoles', type: 'roles', label: 'Roles de Fundación', default: [], help: 'Tienen acceso a TODO, incluidos los tickets de Fundación.' },
      { key: 'adminRoles', type: 'roles', label: 'Roles de Administración', default: [], help: 'Pueden usar los comandos de administración.' },
      { key: 'staffRoles', type: 'roles', label: 'Roles de Staff', default: [], help: 'Moderadores, soporte, etc.' },
      { key: 'dashboardRoles', type: 'roles', label: 'Roles con acceso al panel web', default: [], help: 'Además de quien tenga "Gestionar servidor".' },
      { key: 'logChannel', type: 'channel', label: 'Canal de registros general', default: null, help: 'Se usa cuando un módulo no tiene su propio canal de logs.' },
    ],
  },

  // ───────────────────────── CANALES DE COMANDOS ─────────────────────────
  {
    key: 'commands',
    name: 'Canales de comandos',
    icon: '💬',
    group: 'Configuración',
    description: 'Limita en qué canales se pueden usar los comandos.',
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Restringir comandos a ciertos canales', default: false },
      { key: 'channels', type: 'channels', label: 'Canales permitidos', default: [] },
      { key: 'staffBypass', type: 'boolean', label: 'El staff puede usar comandos en cualquier canal', default: true },
      { key: 'exemptCommands', type: 'tags', label: 'Comandos que se pueden usar en cualquier canal', default: ['ticket'], optionsFrom: 'commands', max: 50 },
      { key: 'blockedMessage', type: 'string', label: 'Mensaje cuando se usa en un canal no permitido', default: '❌ Los comandos solo se pueden usar en: {channels}', max: 256 },
    ],
  },

  // ───────────────────────── BIENVENIDA ─────────────────────────
  {
    key: 'welcome',
    name: 'Bienvenida',
    icon: '👋',
    group: 'Comunidad',
    description: 'Mensaje automático cuando alguien entra al servidor.',
    variables: ['{user}', '{user.name}', '{user.tag}', '{user.id}', '{server}', '{memberCount}', '{date}'],
    actions: [{ id: 'test-welcome', label: 'Enviar prueba al canal' }],
    preview: { title: 'title', description: 'message', color: 'color', image: 'image', thumbnail: 'thumbnail', card: 'mode' },
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Activado', default: true },
      { key: 'channel', type: 'channel', label: 'Canal de bienvenida', default: null },
      {
        key: 'mode', type: 'select', label: 'Formato', default: 'embed+card',
        options: [
          { value: 'embed', label: 'Solo embed' },
          { value: 'card', label: 'Solo imagen generada' },
          { value: 'embed+card', label: 'Embed con imagen generada' },
        ],
      },
      { key: 'mention', type: 'boolean', label: 'Mencionar al usuario', default: true },
      { key: 'title', type: 'string', label: 'Título', default: '¡Bienvenido/a a {server}!', max: 256 },
      { key: 'message', type: 'text', label: 'Mensaje', default: '👋 Hola {user}, ¡bienvenido/a a **{server}**!\n\n📜 Lee la normativa antes de nada.\n✅ Verifícate para acceder al resto de canales.\n\nAhora somos **{memberCount}** miembros.', max: 4000 },
      { key: 'color', type: 'color', label: 'Color', default: '#22C55E' },
      { key: 'thumbnail', type: 'boolean', label: 'Mostrar avatar en miniatura', default: true },
      { key: 'image', type: 'url', label: 'Imagen fija (sustituye a la imagen generada)', default: '' },
      { key: 'cardBackground', type: 'url', label: 'Fondo de la imagen generada', default: '' },
      { key: 'cardTitle', type: 'string', label: 'Título de la imagen generada', default: 'BIENVENIDO/A', max: 40 },
      { key: 'cardSubtitle', type: 'string', label: 'Subtítulo de la imagen generada', default: 'Eres el miembro #{memberCount}', max: 80 },
      { key: 'autoRoles', type: 'roles', label: 'Roles automáticos al entrar', default: [] },
      { key: 'dmEnabled', type: 'boolean', label: 'Enviar también un mensaje privado', default: false },
      { key: 'dmMessage', type: 'text', label: 'Mensaje privado', default: '¡Hola {user.name}! Gracias por unirte a **{server}**. No olvides leer la normativa y verificarte. 💙', max: 2000 },
    ],
  },

  // ───────────────────────── DESPEDIDA ─────────────────────────
  {
    key: 'goodbye',
    name: 'Despedida',
    icon: '🚪',
    group: 'Comunidad',
    description: 'Mensaje automático cuando alguien sale del servidor.',
    variables: ['{user}', '{user.name}', '{user.tag}', '{user.id}', '{server}', '{memberCount}', '{date}'],
    actions: [{ id: 'test-goodbye', label: 'Enviar prueba al canal' }],
    preview: { title: 'title', description: 'message', color: 'color', image: 'image', thumbnail: 'thumbnail', card: 'mode' },
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Activado', default: true },
      { key: 'channel', type: 'channel', label: 'Canal de despedida', default: null },
      {
        key: 'mode', type: 'select', label: 'Formato', default: 'embed+card',
        options: [
          { value: 'embed', label: 'Solo embed' },
          { value: 'card', label: 'Solo imagen generada' },
          { value: 'embed+card', label: 'Embed con imagen generada' },
        ],
      },
      { key: 'title', type: 'string', label: 'Título', default: '¡Hasta pronto!', max: 256 },
      { key: 'message', type: 'text', label: 'Mensaje', default: '😢 **{user.name}** ha abandonado **{server}**.\nEsperamos volver a verte pronto.\n\nAhora somos **{memberCount}** miembros.', max: 4000 },
      { key: 'color', type: 'color', label: 'Color', default: '#EF4444' },
      { key: 'thumbnail', type: 'boolean', label: 'Mostrar avatar en miniatura', default: true },
      { key: 'image', type: 'url', label: 'Imagen fija (sustituye a la imagen generada)', default: '' },
      { key: 'cardBackground', type: 'url', label: 'Fondo de la imagen generada', default: '' },
      { key: 'cardTitle', type: 'string', label: 'Título de la imagen generada', default: 'HASTA PRONTO', max: 40 },
      { key: 'cardSubtitle', type: 'string', label: 'Subtítulo de la imagen generada', default: 'Ahora somos {memberCount}', max: 80 },
    ],
  },

  // ───────────────────────── VERIFICACIÓN ─────────────────────────
  {
    key: 'verification',
    name: 'Verificación',
    icon: '🛡️',
    group: 'Comunidad',
    description: 'Verificación con captcha, o con preguntas por privado que el staff acepta o rechaza.',
    variables: ['{server}', '{user}'],
    actions: [{ id: 'publish-verification', label: 'Publicar panel de verificación' }],
    preview: { title: 'title', description: 'description', color: 'color', image: 'image', button: 'buttonLabel' },
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Activado', default: true },
      { key: 'channel', type: 'channel', label: 'Canal del panel de verificación', default: null },
      { key: 'verifiedRole', type: 'role', label: 'Rol que se da al verificarse', default: null },
      { key: 'unverifiedRole', type: 'role', label: 'Rol de "No verificado" (se da al entrar y se quita al verificarse)', default: null },
      {
        key: 'captcha', type: 'select', label: 'Tipo de verificación', default: 'image',
        options: [
          { value: 'image', label: 'Imagen con código (más seguro)' },
          { value: 'math', label: 'Operación matemática' },
          { value: 'button', label: 'Solo botón (menos seguro)' },
          { value: 'questions', label: 'Preguntas por privado + el staff acepta o rechaza' },
        ],
      },
      {
        key: 'questions', type: 'list', label: 'Preguntas (si el tipo es «Preguntas»)', max: 15, itemLabel: 'label',
        help: 'Se responden en formularios de 5 en 5 (máximo 15). El título de cada pregunta admite hasta 45 caracteres.',
        itemFields: [
          { key: 'label', type: 'string', label: 'Pregunta (máx. 45 caracteres)', default: 'Nueva pregunta', max: 45 },
          { key: 'placeholder', type: 'string', label: 'Texto de ayuda dentro de la casilla', default: '', max: 100 },
          { key: 'long', type: 'boolean', label: 'Respuesta larga (varias líneas)', default: false },
          { key: 'required', type: 'boolean', label: 'Obligatoria', default: true },
        ],
        default: [
          { label: 'Nombre y apellidos de tu personaje', placeholder: 'Ej: Marc Puig Ferrer', long: false, required: true },
          { label: '¿Cómo has conocido Castelldefels RP?', placeholder: 'Un amigo, TikTok, otro servidor...', long: false, required: true },
          { label: '¿Qué es el MetaGaming (MG)?', placeholder: 'Explícalo con tus palabras', long: true, required: true },
          { label: '¿Qué es el PowerGaming (PG)?', placeholder: 'Explícalo con tus palabras', long: true, required: true },
          { label: '¿Has leído y aceptas la normativa?', placeholder: 'Sí / No', long: false, required: true },
          { label: 'Cuéntanos la historia de tu personaje', placeholder: 'De dónde viene, a qué se dedica, qué busca en Castelldefels...', long: true, required: true },
        ],
      },
      { key: 'dmQuestions', type: 'boolean', label: 'Mandar las preguntas por privado', default: true, help: 'Si tiene los mensajes privados cerrados, puede responderlas en el propio servidor.' },
      { key: 'reviewChannel', type: 'channel', label: 'Canal donde llegan las respuestas (solo staff)', default: null },
      { key: 'reviewRoles', type: 'roles', label: 'Roles que pueden aceptar o rechazar (vacío = staff)', default: [] },
      { key: 'mentionReviewers', type: 'boolean', label: 'Mencionar a esos roles con cada solicitud nueva', default: false },
      { key: 'pendingRole', type: 'role', label: 'Rol mientras espera la revisión (opcional)', default: null },
      { key: 'acceptMessage', type: 'string', label: 'Mensaje privado al aceptar', default: '✅ ¡Tu solicitud en **{server}** ha sido **aceptada**! Ya tienes acceso. Bienvenido/a.', max: 500 },
      { key: 'rejectMessage', type: 'string', label: 'Mensaje privado al rechazar', default: '❌ Tu solicitud en **{server}** ha sido **rechazada**.', max: 500 },
      { key: 'retryHours', type: 'number', label: 'Horas de espera para volver a enviarla tras un rechazo', default: 12, min: 0, max: 720 },
      { key: 'minAccountAgeDays', type: 'number', label: 'Antigüedad mínima de la cuenta (días)', default: 3, min: 0, max: 365 },
      { key: 'maxAttempts', type: 'number', label: 'Intentos antes de bloquear 10 minutos', default: 3, min: 1, max: 10 },
      { key: 'title', type: 'string', label: 'Título del panel', default: '🛡️ Verificación de {server}', max: 256 },
      { key: 'description', type: 'text', label: 'Descripción del panel', default: 'Para acceder a **{server}** tienes que verificarte.\n\n**1.** Pulsa el botón **Verificarme**.\n**2.** Resuelve el captcha que te aparecerá.\n**3.** ¡Listo! Tendrás acceso al servidor.\n\n🔒 La verificación es privada: nadie más verá tus respuestas.', max: 4000 },
      { key: 'color', type: 'color', label: 'Color', default: '#3B82F6' },
      { key: 'image', type: 'url', label: 'Imagen del panel', default: '' },
      { key: 'buttonLabel', type: 'string', label: 'Texto del botón', default: 'Verificarme', max: 80 },
      { key: 'successMessage', type: 'string', label: 'Mensaje al verificarse', default: '✅ ¡Verificación completada! Bienvenido/a a **{server}**.', max: 500 },
      { key: 'logChannel', type: 'channel', label: 'Canal de logs de verificación', default: null },
    ],
  },

  // ───────────────────────── NORMATIVA ─────────────────────────
  {
    key: 'rules',
    name: 'Normativa',
    icon: '📜',
    group: 'Comunidad',
    description: 'Publica la normativa del servidor con texto, imagen y PDF.',
    variables: ['{server}'],
    actions: [{ id: 'publish-rules', label: 'Publicar normativa' }],
    preview: { title: 'title', description: 'content', color: 'color', image: 'image', button: 'fileLabel', toggleButtons: [['glossaryButton', 'glossaryLabel', '📖']] },
    fields: [
      { key: 'channel', type: 'channel', label: 'Canal de normativa', default: null },
      { key: 'title', type: 'string', label: 'Título', default: '📜 Normativa de {server}', max: 256 },
      { key: 'content', type: 'text', label: 'Contenido (se divide solo si es muy largo)', default: '**1. Respeto.** Trata a todos con respeto, dentro y fuera del rol.\n**2. Metagaming y powergaming** están prohibidos.\n**3. Nada de spam** ni publicidad.\n**4. Respeta las decisiones del staff.** Si no estás de acuerdo, abre un ticket.\n\nEl desconocimiento de la normativa no exime de su cumplimiento.', max: 16000 },
      { key: 'color', type: 'color', label: 'Color', default: '#F59E0B' },
      { key: 'image', type: 'url', label: 'Imagen / banner', default: '' },
      { key: 'fileUrl', type: 'url', label: 'Enlace al PDF / documento (opcional)', default: '' },
      { key: 'fileLabel', type: 'string', label: 'Texto del botón del PDF', default: 'Ver normativa completa (PDF)', max: 80 },
      { key: 'acceptButton', type: 'boolean', label: 'Añadir botón "He leído y acepto la normativa"', default: false },
      { key: 'acceptRole', type: 'role', label: 'Rol que se da al aceptar', default: null },
      { key: 'glossaryButton', type: 'boolean', label: 'Botón «Conceptos de rol» (MG, PG, BD…)', default: true, help: 'Al pulsarlo, a cada persona le sale la lista completa (solo la ve quien lo pulsa).' },
      { key: 'glossaryLabel', type: 'string', label: 'Texto del botón de conceptos', default: 'Conceptos de rol (MG, PG, BD…)', max: 80 },
      { key: 'glossaryTitle', type: 'string', label: 'Título de los conceptos', default: '📖 Conceptos de rol de {server}', max: 200 },
      { key: 'glossaryIntro', type: 'text', label: 'Texto antes de la lista', default: 'Estos son los conceptos básicos del rol en **ER:LC**. Todo lo que aparece aquí **está prohibido** en el servidor: saltártelo puede conllevar sanción.', max: 600 },
      { key: 'glossaryInChannel', type: 'boolean', label: 'Publicar también los conceptos debajo de la normativa', default: false },
      {
        key: 'glossary', type: 'list', label: 'Conceptos de rol', max: 30, itemLabel: 'term',
        itemFields: [
          { key: 'term', type: 'string', label: 'Sigla (MG, PG…)', default: 'MG', max: 30 },
          { key: 'name', type: 'string', label: 'Nombre', default: '', max: 60 },
          { key: 'meaning', type: 'text', label: 'Qué significa', default: '', max: 400 },
          { key: 'rule', type: 'text', label: 'Lo que no hay que hacer', default: '', max: 300 },
        ],
        default: [
          { term: 'MG', name: 'Metagaming', meaning: 'Usar dentro del rol información que has sacado fuera de él: Discord, directos, el chat OOC, lo que te cuenta un amigo por llamada o lo que ves en la pantalla de otro.', rule: 'No uses nada que tu personaje no haya visto u oído en el rol. Si te enteras por fuera, tu personaje no lo sabe.' },
          { term: 'PG', name: 'Powergaming', meaning: 'Hacer acciones imposibles o irreales, o forzar el rol de otra persona sin darle opción a responder (por ejemplo, esposar sin que pueda reaccionar o curarte solo después de un tiroteo).', rule: 'Rolea de forma realista y deja siempre que el otro pueda reaccionar a lo que haces.' },
          { term: 'BD', name: 'Bad Driving (conducción irreal)', meaning: 'Conducir sin ningún realismo: ir a toda velocidad por la ciudad sin motivo, circular por aceras o en dirección contraria, saltar con el coche o chocar a propósito.', rule: 'Conduce como en la vida real: respeta el tráfico salvo que haya un motivo de rol (persecución, emergencia…).' },
          { term: 'RDM', name: 'Random Deathmatch', meaning: 'Matar o herir a alguien sin motivo ni rol previo que lo justifique.', rule: 'No ataques a nadie sin un rol que lo justifique. Primero se rolea, luego se actúa.' },
          { term: 'VDM', name: 'Vehicle Deathmatch', meaning: 'Atropellar a alguien o usar el vehículo como arma sin motivo de rol.', rule: 'El coche no es un arma: nada de atropellar ni embestir a gente sin rol.' },
          { term: 'FRP', name: 'Fail RP', meaning: 'Romper el rol o hacer algo que nadie haría en la vida real: salirte del personaje, reírte del rol o actuar sin ningún sentido.', rule: 'Mantén tu personaje en todo momento y actúa como lo haría una persona real.' },
          { term: 'NVL', name: 'No valorar la vida', meaning: 'No tener miedo a morir: seguir resistiéndote cuando te apuntan varias armas o hacer locuras que te matarían en la vida real.', rule: 'Valora la vida de tu personaje. Si te apuntan y no tienes escapatoria, colabora.' },
          { term: 'LTAP', name: 'Leave To Avoid Punishment', meaning: 'Salirte del juego o del servidor para librarte de una detención, una multa o una sanción.', rule: 'No te desconectes en mitad de un rol. Si te tienes que ir, avisa al staff.' },
          { term: 'CL', name: 'Combat Logging', meaning: 'Desconectarte en mitad de un tiroteo, una persecución o un rol para no perder.', rule: 'Termina siempre el rol en el que estás, aunque vayas perdiendo.' },
          { term: 'RK', name: 'Revenge Kill', meaning: 'Volver a vengarte de quien te ha matado usando lo que recuerdas de esa vida.', rule: 'Cuando mueres, esa historia se acaba para tu personaje. Nada de venganzas.' },
          { term: 'NLR', name: 'New Life Rule (nueva vida)', meaning: 'Al morir, tu personaje olvida todo lo que pasó en ese rol y no puede volver a la zona donde murió durante un tiempo.', rule: 'No vuelvas al sitio donde moriste ni uses lo que pasó antes de morir.' },
          { term: 'OOC / IC', name: 'Fuera del personaje / Dentro del personaje', meaning: 'OOC es hablar como jugador (fuera del rol) e IC es hablar como tu personaje (dentro del rol).', rule: 'No mezcles: nada de hablar OOC en mitad del rol ni de llevar problemas del rol a lo personal.' },
          { term: 'Cop Baiting', name: 'Provocar a la policía', meaning: 'Buscar a la policía sin motivo para que te persiga (pitar, chocar a patrullas, hacer el tonto delante de ellos).', rule: 'No provoques a la policía solo para tener una persecución.' },
          { term: 'Team Abuse', name: 'Abuso de equipo', meaning: 'Usar las herramientas de tu equipo (policía, bomberos, sanitarios, DOT…) para beneficio propio, o cambiar de equipo para librarte de un rol.', rule: 'Usa tu equipo solo para lo que es y no cambies de equipo para escapar de un rol.' },
          { term: 'Zona segura', name: 'Safe Zone', meaning: 'Zonas donde no se pueden cometer delitos (por ejemplo, la comisaría, el hospital o los puntos de aparición).', rule: 'No robes, ataques ni empieces roles delictivos en zonas seguras.' },
          { term: 'Exploits', name: 'Fallos del juego', meaning: 'Aprovechar fallos (bugs) de ER:LC o del servidor para sacar ventaja.', rule: 'Si encuentras un fallo, avisa al staff con un ticket. No lo uses.' },
        ],
      },
    ],
  },

  // ───────────────────────── SANCIONES ─────────────────────────
  {
    key: 'sanctions',
    name: 'Sanciones',
    icon: '⚖️',
    group: 'Moderación',
    description: 'Sanciones normales y administrativas, con roles, aislamientos, duración y registro.',
    variables: ['{server}'],
    actions: [{ id: 'publish-sanctions-info', label: 'Publicar información de sanciones' }],
    preview: { title: 'infoTitle', description: 'infoContent', color: 'infoColor', image: 'infoImage' },
    fields: [
      { key: 'allowedRoles', type: 'roles', label: 'Roles que pueden sancionar (vacío = staff)', default: [] },
      { key: 'logChannel', type: 'channel', label: 'Canal de registro de sanciones', default: null },
      { key: 'publicChannel', type: 'channel', label: 'Canal público de sanciones (opcional)', default: null },
      { key: 'dmUser', type: 'boolean', label: 'Avisar al usuario por privado', default: true },
      { key: 'appealText', type: 'string', label: 'Texto para apelar', default: 'Si crees que es un error, abre un ticket de apelación.', max: 256 },
      {
        key: 'types', type: 'list', label: 'Tipos de sanción', max: 20, itemLabel: 'name',
        itemFields: [
          { key: 'key', type: 'slug', label: 'Identificador', default: '' },
          { key: 'name', type: 'string', label: 'Nombre', default: 'Nueva sanción', max: 60 },
          { key: 'emoji', type: 'emoji', label: 'Emoji', default: '⚠️' },
          { key: 'color', type: 'color', label: 'Color', default: '#F59E0B' },
          { key: 'category', type: 'select', label: 'Clase', default: 'normal', options: [{ value: 'normal', label: 'Sanción normal' }, { value: 'administrativa', label: 'Sanción administrativa' }] },
          {
            key: 'action', type: 'select', label: 'Acción', default: 'none',
            options: [
              { value: 'none', label: 'Solo registrar' },
              { value: 'role', label: 'Dar un rol de sancionado' },
              { value: 'timeout', label: 'Aislar (timeout)' },
              { value: 'kick', label: 'Expulsar del servidor' },
            ],
          },
          { key: 'roleId', type: 'role', label: 'Rol a dar (si la acción es "rol")', default: null },
          { key: 'defaultDuration', type: 'string', label: 'Duración por defecto (ej: 30m, 12h, 7d · vacío = permanente)', default: '', max: 20 },
          { key: 'description', type: 'string', label: 'Descripción', default: '', max: 200 },
        ],
        default: [
          { key: 'advertencia', name: 'Advertencia', emoji: '⚠️', color: '#FACC15', category: 'normal', action: 'none', roleId: null, defaultDuration: '', description: 'Aviso formal. Se acumula en el historial.' },
          { key: 'leve', name: 'Sanción leve', emoji: '🟡', color: '#F59E0B', category: 'normal', action: 'role', roleId: null, defaultDuration: '3d', description: 'Faltas leves de rol o comportamiento.' },
          { key: 'grave', name: 'Sanción grave', emoji: '🟠', color: '#EA580C', category: 'normal', action: 'role', roleId: null, defaultDuration: '7d', description: 'Faltas graves o reiteradas.' },
          { key: 'administrativa', name: 'Sanción administrativa', emoji: '🔴', color: '#DC2626', category: 'administrativa', action: 'role', roleId: null, defaultDuration: '', description: 'Impuesta por Administración. Solo la retira Administración.' },
          { key: 'aislamiento', name: 'Aislamiento', emoji: '🔇', color: '#64748B', category: 'normal', action: 'timeout', roleId: null, defaultDuration: '1h', description: 'Silencio temporal en todo el servidor.' },
          { key: 'expulsion', name: 'Expulsión', emoji: '👢', color: '#7C3AED', category: 'normal', action: 'kick', roleId: null, defaultDuration: '', description: 'Expulsión del servidor (puede volver a entrar).' },
        ],
      },
      { key: 'adminSanctionRoles', type: 'roles', label: 'Roles que pueden poner/quitar sanciones administrativas (vacío = Administración)', default: [] },
      { key: 'infoChannel', type: 'channel', label: 'Canal de información de sanciones', default: null },
      { key: 'infoTitle', type: 'string', label: 'Título de la información', default: '⚖️ Sistema de sanciones de {server}', max: 256 },
      { key: 'infoContent', type: 'text', label: 'Texto de la información', default: 'En **{server}** aplicamos un sistema de sanciones progresivo:\n\n⚠️ **Advertencia** — aviso formal que queda registrado.\n🟡 **Sanción leve** — rol de sancionado durante 3 días.\n🟠 **Sanción grave** — rol de sancionado durante 7 días.\n🔴 **Sanción administrativa** — impuesta por Administración.\n🔇 **Aislamiento** — silencio temporal.\n👢 **Expulsión** — expulsión del servidor.\n⛔ **Baneo** — expulsión permanente o temporal.\n\nPuedes consultar tus sanciones con `/sancion mias`.', max: 4000 },
      { key: 'infoColor', type: 'color', label: 'Color de la información', default: '#DC2626' },
      { key: 'infoImage', type: 'url', label: 'Imagen de la información', default: '' },
    ],
  },

  // ───────────────────────── BANEOS ─────────────────────────
  {
    key: 'bans',
    name: 'Baneos',
    icon: '⛔',
    group: 'Moderación',
    description: 'Baneos permanentes y temporales con registro.',
    fields: [
      { key: 'allowedRoles', type: 'roles', label: 'Roles que pueden banear (vacío = Administración)', default: [] },
      { key: 'logChannel', type: 'channel', label: 'Canal de registro de baneos', default: null },
      { key: 'dmUser', type: 'boolean', label: 'Avisar al usuario por privado antes de banear', default: true },
      { key: 'deleteMessagesDays', type: 'number', label: 'Días de mensajes a borrar por defecto', default: 0, min: 0, max: 7 },
      { key: 'appealText', type: 'string', label: 'Texto de apelación', default: 'Puedes apelar el baneo contactando con Administración.', max: 256 },
      { key: 'color', type: 'color', label: 'Color', default: '#B91C1C' },
    ],
  },

  // ───────────────────────── BLACKLIST ─────────────────────────
  {
    key: 'blacklist',
    name: 'Blacklist',
    icon: '🚫',
    group: 'Moderación',
    description: 'Lista negra: los usuarios incluidos no pueden estar en el servidor.',
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Activada', default: true },
      {
        key: 'action', type: 'select', label: 'Qué hacer si un usuario de la blacklist entra', default: 'ban',
        options: [
          { value: 'ban', label: 'Banear' },
          { value: 'kick', label: 'Expulsar' },
          { value: 'role', label: 'Darle un rol (aislarlo)' },
        ],
      },
      { key: 'role', type: 'role', label: 'Rol de blacklist (si la acción es "rol")', default: null },
      { key: 'applyOnAdd', type: 'boolean', label: 'Aplicar la acción al añadir (si ya está en el servidor)', default: true },
      { key: 'allowedRoles', type: 'roles', label: 'Roles que pueden gestionar la blacklist (vacío = Administración)', default: [] },
      { key: 'logChannel', type: 'channel', label: 'Canal de registro', default: null },
    ],
  },

  // ───────────────────────── SEGURIDAD ─────────────────────────
  {
    key: 'security',
    name: 'Seguridad',
    icon: '🔐',
    group: 'Moderación',
    description: 'Protege el servidor de gente que quiera destrozarlo: borrar canales o roles en masa, banear a todos, meter bots, darse administrador, raids de cuentas o abusar de los comandos. Solo el dueño y las personas de confianza pueden cambiar esta sección.',
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Activada', default: true },
      { key: 'alertChannel', type: 'channel', label: 'Canal de alertas de seguridad', default: null, section: '⚙️ General', help: 'Si no eliges ninguno, se usa el canal de moderación de Registros o el de la automoderación. Recomendado: un canal privado del staff.' },
      { key: 'alertRoles', type: 'roles', label: 'Roles a los que se menciona en cada alerta', default: [], section: '⚙️ General' },
      { key: 'trustedUsers', type: 'users', label: 'Personas de confianza', default: [], max: 25, section: '⚙️ General', help: 'El dueño del servidor siempre es de confianza. Estas personas no activan las protecciones y pueden cambiar esta sección. Pon su ID de Discord (clic derecho en el usuario → Copiar ID).' },

      { key: 'antinuke', type: 'boolean', label: 'Antinuke: frenar a quien destroza el servidor', default: true, section: '💣 Antinuke', help: 'Si alguien que no es de confianza hace muchas de estas cosas en poco tiempo, el bot le quita los permisos al momento y avisa.' },
      { key: 'nukeMinutes', type: 'number', label: 'En cuántos minutos se cuentan', default: 5, min: 1, max: 60, section: '💣 Antinuke' },
      { key: 'nukeChannelDelete', type: 'number', label: 'Canales borrados', default: 4, min: 1, max: 50, section: '💣 Antinuke' },
      { key: 'nukeRoleDelete', type: 'number', label: 'Roles borrados', default: 4, min: 1, max: 50, section: '💣 Antinuke' },
      { key: 'nukeBans', type: 'number', label: 'Baneos y expulsiones', default: 8, min: 1, max: 100, section: '💣 Antinuke' },
      { key: 'nukeChannelCreate', type: 'number', label: 'Canales creados', default: 10, min: 1, max: 100, section: '💣 Antinuke' },
      { key: 'nukeWebhooks', type: 'number', label: 'Webhooks creados', default: 5, min: 1, max: 50, section: '💣 Antinuke' },
      {
        key: 'nukeAction', type: 'select', label: 'Qué se le hace', default: 'roles', section: '💣 Antinuke',
        options: [
          { value: 'roles', label: '🧹 Quitarle todos los roles' },
          { value: 'kick', label: '👢 Expulsarle' },
          { value: 'ban', label: '⛔ Banearle' },
        ],
      },
      { key: 'nukeUndoBans', type: 'boolean', label: 'Desbanear a la gente que haya baneado', default: true, section: '💣 Antinuke' },

      { key: 'blockBots', type: 'boolean', label: 'Expulsar bots añadidos por alguien que no es de confianza', default: true, section: '🤖 Bots y permisos', help: 'Los bots maliciosos son la forma más común de destrozar un servidor.' },
      { key: 'adminGuard', type: 'boolean', label: 'Quitar el «Administrador» si lo da alguien que no es de confianza', default: true, section: '🤖 Bots y permisos', help: 'Si alguien da un rol con Administrador o le pone Administrador a un rol, el bot lo deshace y avisa. Dar roles de moderación normales sí se puede.' },

      { key: 'antiraid', type: 'boolean', label: 'Antirraid: frenar entradas masivas', default: true, section: '🚪 Antirraid' },
      { key: 'raidJoins', type: 'number', label: 'Entradas que cuentan como raid', default: 10, min: 3, max: 100, section: '🚪 Antirraid' },
      { key: 'raidSeconds', type: 'number', label: 'En cuántos segundos', default: 60, min: 10, max: 600, section: '🚪 Antirraid' },
      {
        key: 'raidAction', type: 'select', label: 'Qué se hace con quien entra durante el raid', default: 'kick', section: '🚪 Antirraid',
        options: [
          { value: 'kick', label: '👢 Expulsarles' },
          { value: 'timeout', label: '🔇 Aislarles 1 hora' },
          { value: 'alert', label: '📣 Solo avisar' },
        ],
      },
      { key: 'lockdownMinutes', type: 'number', label: 'Minutos que dura el cierre tras un raid', default: 10, min: 1, max: 1440, section: '🚪 Antirraid', help: 'Mientras dura, a quien entra se le aplica lo mismo.' },
      { key: 'minAccountAge', type: 'number', label: 'Edad mínima de la cuenta de Discord (días · 0 = no)', default: 0, min: 0, max: 365, section: '🚪 Antirraid', help: 'Las cuentas más nuevas se expulsan al entrar (se les avisa por privado). Frena multicuentas y trolls. Recomendado: 3 días.' },

      { key: 'cmdLimit', type: 'boolean', label: 'Límite de comandos por persona (antiabuso)', default: true, section: '⌨️ Comandos', help: 'El staff no tiene límite.' },
      { key: 'cmdMax', type: 'number', label: 'Comandos como máximo', default: 6, min: 2, max: 50, section: '⌨️ Comandos' },
      { key: 'cmdSeconds', type: 'number', label: 'Cada cuántos segundos', default: 15, min: 5, max: 300, section: '⌨️ Comandos' },

      { key: 'panelOwnerOnly', type: 'boolean', label: 'Panel web solo para el dueño y las personas de confianza', default: false, section: '🌐 Panel web', help: 'Si lo activas, ni los administradores ni los roles con acceso al panel pueden entrar. Cuidado: si no eres el dueño ni estás en la lista de confianza, te quedarás fuera.' },
    ],
  },

  // ───────────────────────── REGISTROS (LOGS) ─────────────────────────
  {
    key: 'logs',
    name: 'Registros',
    icon: '📋',
    group: 'Moderación',
    description: 'Todo lo que pasa en el servidor y quién lo ha hecho: baneos, expulsiones, roles, canales, mensajes borrados, entradas y salidas, comandos del bot y cambios del panel.',
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Activado', default: false },
      { key: 'channel', type: 'channel', label: 'Canal de registros', default: null, section: '📍 Dónde se publican', help: 'Aquí sale todo. Si lo dejas vacío se usa el canal de registros general (módulo General).' },
      { key: 'modChannel', type: 'channel', label: 'Canal para moderación y automoderación (opcional)', default: null, section: '📍 Dónde se publican', help: 'Baneos, expulsiones, aislamientos y mensajes bloqueados. Vacío = el canal de registros.' },
      { key: 'memberChannel', type: 'channel', label: 'Canal para entradas y salidas (opcional)', default: null, section: '📍 Dónde se publican', help: 'Vacío = el canal de registros.' },
      { key: 'logModeration', type: 'boolean', label: '🔨 Moderación: baneos, desbaneos, expulsiones y aislamientos', default: true, section: '🗂️ Qué se registra' },
      { key: 'logAutomod', type: 'boolean', label: '🛡️ Automoderación: mensajes bloqueados, spam y castigos', default: true, section: '🗂️ Qué se registra' },
      { key: 'logMembers', type: 'boolean', label: '👥 Miembros: entradas, salidas, apodos y roles dados o quitados', default: true, section: '🗂️ Qué se registra' },
      { key: 'logMessages', type: 'boolean', label: '🗑️ Mensajes: borrados por el staff, borrados masivos y fijados', default: true, section: '🗂️ Qué se registra' },
      { key: 'logServer', type: 'boolean', label: '🏗️ Servidor: canales, roles, permisos, invitaciones, bots y ajustes', default: true, section: '🗂️ Qué se registra' },
      { key: 'logVoice', type: 'boolean', label: '🔊 Voz: gente movida o desconectada de los canales de voz', default: true, section: '🗂️ Qué se registra' },
      { key: 'logCommands', type: 'boolean', label: '⌨️ Comandos del bot: quién usa cada comando y dónde', default: true, section: '🗂️ Qué se registra' },
      { key: 'logPanel', type: 'boolean', label: '🖥️ Panel web: quién cambia la configuración del bot', default: true, section: '🗂️ Qué se registra' },
      { key: 'ignoreChannels', type: 'channels', label: 'Canales que no se registran', default: [], section: '🙈 Excepciones', help: 'Lo que pase en estos canales (mensajes borrados, comandos) no sale en los registros.' },
      { key: 'ignoreRoles', type: 'roles', label: 'Roles cuyas acciones no se registran', default: [], section: '🙈 Excepciones', help: 'Útil para otros bots. Los baneos y expulsiones se registran siempre.' },
    ],
  },

  // ───────────────────────── AUTOMODERACIÓN ─────────────────────────
  {
    key: 'automod',
    name: 'Automoderación',
    icon: '🛡️',
    group: 'Moderación',
    description: 'Bloquea insultos, spam, flood e invitaciones al momento y castiga a quien insiste: advertencia, aislamiento, expulsión o baneo, como tú decidas.',
    actions: [{ id: 'sync-automod', label: 'Aplicar las reglas en Discord ahora' }],
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Activada', default: false },
      { key: 'alertChannel', type: 'channel', label: 'Canal de avisos de la automoderación', default: null, section: '⚙️ General', help: 'Discord publica aquí cada mensaje bloqueado con su texto y su autor. Recomendado: un canal solo para el staff.' },
      { key: 'exemptStaff', type: 'boolean', label: 'No aplicar al staff (roles de Fundación, Administración y Staff)', default: true, section: '⚙️ General' },
      { key: 'exemptRoles', type: 'roles', label: 'Otros roles que no se moderan', default: [], section: '⚙️ General', help: 'Discord admite como máximo 20 roles exentos en total.' },
      { key: 'exemptChannels', type: 'channels', label: 'Canales donde no se modera', default: [], section: '⚙️ General', help: 'Por ejemplo, un canal de memes o de rol sin filtro. Máximo 50.' },

      { key: 'insults', type: 'boolean', label: 'Bloquear insultos y palabras prohibidas', default: true, section: '🤬 Insultos y palabras' },
      {
        key: 'insultWords', type: 'tags', label: 'Insultos que se bloquean', max: 300, section: '🤬 Insultos y palabras',
        help: 'Se busca la palabra entera, sin importar mayúsculas. Usa * para partes de palabra: «tont*» bloquea tonto, tonta, tontería…',
        default: ['hijo de puta', 'hijos de puta', 'hija de puta', 'hdp', 'puta', 'putas', 'puto', 'gilipollas', 'subnormal', 'subnormales', 'retrasado', 'retrasada', 'retrasados', 'mongolo', 'mongola', 'mongolos', 'maricón', 'maricon', 'maricones', 'marica', 'zorra', 'zorras', 'cabrón', 'cabron', 'cabrones', 'malparido', 'malparida', 'imbécil', 'imbecil', 'imbéciles', 'idiota', 'idiotas', 'tu puta madre', 'tu madre es una puta', 'me cago en tu madre', 'me cago en tus muertos', 'pajero', 'negrata', 'sudaca', 'suicídate', 'suicidate', 'muérete', 'kys', 'kill yourself', 'fuck you', 'motherfucker', 'son of a bitch', 'bitch', 'whore', 'retard', 'faggot', 'nigger', 'nigga'],
      },
      { key: 'blockedWords', type: 'tags', label: 'Otras palabras o frases prohibidas', default: [], max: 200, section: '🤬 Insultos y palabras', help: 'Por ejemplo: hacks, cheats, nombres de otros servidores…' },
      { key: 'allowWords', type: 'tags', label: 'Palabras permitidas (nunca se bloquean)', default: [], max: 100, section: '🤬 Insultos y palabras', help: 'Si un mensaje contiene una de estas, no se bloquea.' },
      { key: 'presetSlurs', type: 'boolean', label: 'Lista de Discord: insultos graves y odio', default: true, section: '🤬 Insultos y palabras', help: 'Listas que mantiene Discord (sobre todo en inglés).' },
      { key: 'presetSexual', type: 'boolean', label: 'Lista de Discord: contenido sexual', default: true, section: '🤬 Insultos y palabras' },
      { key: 'presetProfanity', type: 'boolean', label: 'Lista de Discord: palabrotas', default: false, section: '🤬 Insultos y palabras' },
      { key: 'blockMessage', type: 'string', label: 'Mensaje que ve quien escribe algo bloqueado', default: '🚫 Ese mensaje no está permitido en {server}. Repetirlo tiene castigo.', max: 150, section: '🤬 Insultos y palabras' },
      { key: 'insultTimeout', type: 'number', label: 'Aislar al momento por un insulto (minutos · 0 = no)', default: 0, min: 0, max: 40320, section: '🤬 Insultos y palabras', help: 'Lo hace Discord en el mismo instante. Aparte cuentan los castigos por acumulación de abajo.' },

      { key: 'spam', type: 'boolean', label: 'Bloquear spam (detector de Discord)', default: true, section: '📢 Spam y flood' },
      { key: 'flood', type: 'boolean', label: 'Detectar flood (muchos mensajes seguidos o repetidos)', default: true, section: '📢 Spam y flood', help: 'Se revisa cada minuto con el aviso de cada minuto (el mismo de las bienvenidas).' },
      { key: 'floodMessages', type: 'number', label: 'Flood: mensajes seguidos', default: 6, min: 3, max: 30, section: '📢 Spam y flood' },
      { key: 'floodSeconds', type: 'number', label: 'Flood: en cuántos segundos', default: 8, min: 2, max: 60, section: '📢 Spam y flood' },
      { key: 'floodDuplicates', type: 'number', label: 'Flood: mismo mensaje repetido (veces)', default: 4, min: 2, max: 20, section: '📢 Spam y flood', help: 'Cuenta en cualquier canal. Necesita «Message Content Intent» activado en el portal de Discord.' },
      { key: 'floodDelete', type: 'boolean', label: 'Borrar los mensajes del flood', default: true, section: '📢 Spam y flood' },
      { key: 'mentionLimit', type: 'number', label: 'Máximo de menciones en un mensaje (0 = sin límite)', default: 5, min: 0, max: 50, section: '📢 Spam y flood' },
      { key: 'mentionRaid', type: 'boolean', label: 'Detectar raids de menciones', default: true, section: '📢 Spam y flood' },
      { key: 'mentionTimeout', type: 'number', label: 'Aislar al momento por spam de menciones (minutos · 0 = no)', default: 10, min: 0, max: 40320, section: '📢 Spam y flood' },

      { key: 'invites', type: 'boolean', label: 'Bloquear invitaciones a otros servidores de Discord', default: true, section: '🔗 Enlaces' },
      { key: 'links', type: 'boolean', label: 'Bloquear todos los enlaces', default: false, section: '🔗 Enlaces' },
      { key: 'allowedLinks', type: 'tags', label: 'Enlaces permitidos', default: ['roblox.com', 'youtube.com', 'youtu.be', 'tenor.com', 'medal.tv'], max: 100, section: '🔗 Enlaces', help: 'Si el mensaje contiene uno de estos, no se bloquea. Pon aquí la invitación de vuestro propio servidor (p. ej. discord.gg/castelldefels).' },

      { key: 'punish', type: 'boolean', label: 'Castigar a quien acumula infracciones', default: true, section: '⚖️ Castigos', help: 'Cada mensaje bloqueado o flood cuenta 1 infracción. Al llegar a cada número de abajo se aplica su castigo.' },
      { key: 'windowHours', type: 'number', label: 'Las infracciones cuentan durante (horas)', default: 24, min: 1, max: 720, section: '⚖️ Castigos' },
      { key: 'dmUser', type: 'boolean', label: 'Avisar por privado a quien se castiga', default: true, section: '⚖️ Castigos' },
      {
        key: 'steps', type: 'list', label: 'Castigos por acumulación', max: 10, itemLabel: 'label',
        help: 'Ejemplo: con 3 infracciones en 24 h, aislamiento de 10 minutos. Se aplica solo el castigo más alto alcanzado.',
        itemFields: [
          { key: 'label', type: 'string', label: 'Nombre', default: 'Castigo', max: 60 },
          { key: 'strikes', type: 'number', label: 'Infracciones', default: 3, min: 1, max: 100 },
          {
            key: 'action', type: 'select', label: 'Castigo', default: 'timeout',
            options: [
              { value: 'warn', label: '⚠️ Advertencia (queda en su historial)' },
              { value: 'timeout', label: '🔇 Aislar (timeout)' },
              { value: 'kick', label: '👢 Expulsar del servidor' },
              { value: 'ban', label: '⛔ Banear' },
            ],
          },
          { key: 'duration', type: 'string', label: 'Duración (aislamiento o baneo: 10m, 1h, 7d · vacío = permanente)', default: '10m', max: 20 },
        ],
        default: [
          { label: 'Advertencia', strikes: 2, action: 'warn', duration: '' },
          { label: 'Aislamiento 10 min', strikes: 3, action: 'timeout', duration: '10m' },
          { label: 'Aislamiento 1 hora', strikes: 4, action: 'timeout', duration: '1h' },
          { label: 'Aislamiento 1 día', strikes: 5, action: 'timeout', duration: '1d' },
          { label: 'Expulsión', strikes: 6, action: 'kick', duration: '' },
          { label: 'Baneo 7 días', strikes: 8, action: 'ban', duration: '7d' },
        ],
      },
    ],
  },

  // ───────────────────────── VALORACIONES STAFF ─────────────────────────
  {
    key: 'staffRatings',
    name: 'Valorar staff',
    icon: '⭐',
    group: 'Staff',
    description: 'Los usuarios pueden valorar la atención del staff de 1 a 5 estrellas.',
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Activado', default: true },
      { key: 'channel', type: 'channel', label: 'Canal donde se publican las valoraciones', default: null },
      { key: 'cooldownHours', type: 'number', label: 'Horas entre valoraciones al mismo staff', default: 24, min: 0, max: 720 },
      { key: 'requireStaffTarget', type: 'boolean', label: 'Solo se puede valorar a miembros del staff', default: true },
      { key: 'color', type: 'color', label: 'Color', default: '#F59E0B' },
    ],
  },

  // ───────────────────────── EQUIPOS STAFF ─────────────────────────
  {
    key: 'staffTeams',
    name: 'Equipos de staff',
    icon: '👥',
    group: 'Staff',
    description: 'Panel con todos los equipos del staff que se actualiza solo.',
    variables: ['{server}'],
    actions: [{ id: 'publish-staff-teams', label: 'Publicar / actualizar panel' }],
    preview: { title: 'title', description: 'description', color: 'color', image: 'image' },
    fields: [
      { key: 'channel', type: 'channel', label: 'Canal del panel', default: null },
      { key: 'title', type: 'string', label: 'Título', default: '👥 Equipo de staff de {server}', max: 256 },
      { key: 'description', type: 'text', label: 'Descripción', default: 'Estas son las personas que hacen posible el servidor. ¡Gracias por vuestro trabajo! 💙', max: 2000 },
      { key: 'color', type: 'color', label: 'Color', default: '#6366F1' },
      { key: 'image', type: 'url', label: 'Imagen', default: '' },
      { key: 'autoUpdate', type: 'boolean', label: 'Actualizar automáticamente cuando cambien los roles', default: true },
      {
        key: 'teams', type: 'list', label: 'Equipos (en orden)', max: 20, itemLabel: 'name',
        itemFields: [
          { key: 'name', type: 'string', label: 'Nombre del equipo', default: 'Equipo', max: 60 },
          { key: 'emoji', type: 'emoji', label: 'Emoji', default: '⭐' },
          { key: 'roleId', type: 'role', label: 'Rol', default: null },
          { key: 'description', type: 'string', label: 'Descripción (opcional)', default: '', max: 120 },
        ],
        default: [
          { name: 'Fundación', emoji: '👑', roleId: null, description: '' },
          { name: 'Dirección', emoji: '💼', roleId: null, description: '' },
          { name: 'Administración', emoji: '🛠️', roleId: null, description: '' },
          { name: 'Moderación', emoji: '🛡️', roleId: null, description: '' },
          { name: 'Soporte', emoji: '🎧', roleId: null, description: '' },
        ],
      },
    ],
  },

  // ───────────────────────── ASCENSOS / DESCENSOS ─────────────────────────
  {
    key: 'promotions',
    name: 'Ascensos y descensos',
    icon: '📈',
    group: 'Staff',
    description: 'Anuncia ascensos y descensos del staff y gestiona sus roles.',
    variables: ['{user}', '{user.name}', '{role}', '{oldRole}', '{reason}', '{moderator}', '{server}'],
    preview: { title: 'ascensoTitle', description: 'ascensoMessage', color: 'ascensoColor', image: 'ascensoImage' },
    fields: [
      { key: 'channel', type: 'channel', label: 'Canal de anuncios de ascensos/descensos', default: null },
      { key: 'allowedRoles', type: 'roles', label: 'Roles que pueden ascender/descender (vacío = Administración)', default: [] },
      { key: 'dmUser', type: 'boolean', label: 'Avisar por privado', default: true },
      { key: 'ascensoTitle', type: 'string', label: 'Título de ascenso', default: '📈 ¡Ascenso!', max: 256 },
      { key: 'ascensoMessage', type: 'text', label: 'Mensaje de ascenso', default: '¡Enhorabuena {user}! 🎉\nHas sido ascendido/a a **{role}**.\n\n📝 **Motivo:** {reason}', max: 2000 },
      { key: 'ascensoColor', type: 'color', label: 'Color de ascenso', default: '#22C55E' },
      { key: 'ascensoImage', type: 'url', label: 'Imagen de ascenso', default: '' },
      { key: 'descensoTitle', type: 'string', label: 'Título de descenso', default: '📉 Descenso', max: 256 },
      { key: 'descensoMessage', type: 'text', label: 'Mensaje de descenso', default: '{user} ha sido descendido/a de **{oldRole}**.\n\n📝 **Motivo:** {reason}', max: 2000 },
      { key: 'descensoColor', type: 'color', label: 'Color de descenso', default: '#EF4444' },
      { key: 'descensoImage', type: 'url', label: 'Imagen de descenso', default: '' },
    ],
  },

  // ───────────────────────── INACTIVIDAD ─────────────────────────
  {
    key: 'inactivity',
    name: 'Inactividad',
    icon: '💤',
    group: 'Staff',
    description: 'El staff solicita ausencias y la administración las aprueba o deniega.',
    fields: [
      { key: 'channel', type: 'channel', label: 'Canal de solicitudes de inactividad', default: null },
      { key: 'reviewRoles', type: 'roles', label: 'Roles que aprueban/deniegan (vacío = Administración)', default: [] },
      { key: 'onlyStaff', type: 'boolean', label: 'Solo el staff puede pedir inactividad', default: true },
      { key: 'inactiveRole', type: 'role', label: 'Rol de "Inactivo"', default: null },
      { key: 'maxDays', type: 'number', label: 'Máximo de días por solicitud', default: 30, min: 1, max: 365 },
      { key: 'autoApprove', type: 'boolean', label: 'Aprobar automáticamente', default: false },
      { key: 'color', type: 'color', label: 'Color', default: '#94A3B8' },
    ],
  },

  // ───────────────────────── TICKETS ─────────────────────────
  {
    key: 'tickets',
    name: 'Tickets',
    icon: '🎫',
    group: 'Soporte',
    description: 'Sistema de tickets con categorías, prioridades, reclamación y transcripciones.',
    variables: ['{user}', '{user.name}', '{server}', '{category}'],
    actions: [{ id: 'publish-tickets', label: 'Publicar panel de tickets' }],
    preview: { title: 'panelTitle', description: 'panelDescription', color: 'panelColor', image: 'panelImage', select: 'categories', layout: 'panelLayout' },
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Activado', default: true },
      { key: 'panelChannel', type: 'channel', label: 'Canal del panel de tickets', default: null },
      { key: 'panelTitle', type: 'string', label: 'Título del panel', default: '🎫 Centro de soporte de {server}', max: 256 },
      {
        key: 'panelLayout', type: 'select', label: 'Diseño del panel', default: 'modern',
        options: [{ value: 'modern', label: 'Moderno: como un mensaje fijado, con imagen grande' }, { value: 'classic', label: 'Clásico (embed)' }],
      },
      { key: 'panelDescription', type: 'text', label: 'Descripción del panel', default: '¿Necesitas ayuda? Selecciona en el menú de abajo la categoría de tu ticket y el equipo correspondiente te atenderá lo antes posible.', max: 4000 },
      { key: 'panelRules', type: 'text', label: 'Normas (se muestran como cita, una por línea)', default: 'Puedes tener como máximo **{max}** ticket(s) abierto(s) a la vez.\nExplica tu asunto con detalle desde el primer mensaje: agiliza la respuesta.\nUn miembro del staff **reclamará** tu ticket y será quien te atienda.\nAl cerrarse se guarda un **transcript** de toda la conversación.', max: 1200, help: '{max} = tickets abiertos máximos por usuario.' },
      { key: 'panelNotes', type: 'text', label: 'Avisos (texto pequeño al final, uno por línea)', default: '⏰ El staff atiende por orden de llegada, ten paciencia y no hagas spam.\n🚫 Abrir tickets sin motivo o troll puede conllevar sanción.\n🔒 Tu ticket solo lo veis tú y el equipo autorizado.', max: 800 },
      { key: 'panelColor', type: 'color', label: 'Color', default: '#5865F2' },
      { key: 'panelImage', type: 'url', label: 'Imagen del panel', default: '', help: 'Sube tu imagen o pega un enlace. Si lo dejas vacío, el bot genera una con el nombre y el logo del servidor.' },
      {
        key: 'panelImagePosition', type: 'select', label: 'Posición de la imagen (diseño moderno)', default: 'bottom',
        options: [{ value: 'bottom', label: 'Abajo, debajo del menú' }, { value: 'top', label: 'Arriba, como cabecera' }],
      },
      {
        key: 'panelStyle', type: 'select', label: 'Cómo se abre un ticket', default: 'select',
        options: [{ value: 'select', label: 'Menú desplegable' }, { value: 'buttons', label: 'Botones' }],
      },
      { key: 'panelPlaceholder', type: 'string', label: 'Texto del menú desplegable', default: '📩 Selecciona el tipo de ticket que deseas abrir...', max: 150 },
      { key: 'logChannel', type: 'channel', label: 'Canal de logs y transcripciones', default: null },
      { key: 'transcripts', type: 'boolean', label: 'Guardar transcripción al cerrar', default: true },
      { key: 'dmTranscript', type: 'boolean', label: 'Enviar la transcripción al usuario por privado', default: true },
      { key: 'maxOpenPerUser', type: 'number', label: 'Tickets abiertos máximos por usuario', default: 2, min: 1, max: 10 },
      { key: 'askReason', type: 'boolean', label: 'Pedir el motivo al abrir', default: true },
      { key: 'priorityInName', type: 'boolean', label: 'Mostrar la prioridad en el nombre del canal', default: true },
      { key: 'claimLocksOthers', type: 'boolean', label: 'Al reclamar, el resto del staff solo puede leer', default: false },
      {
        key: 'categories', type: 'list', label: 'Categorías de tickets', max: 25, itemLabel: 'name',
        itemFields: [
          { key: 'key', type: 'slug', label: 'Identificador', default: '' },
          { key: 'name', type: 'string', label: 'Nombre', default: 'Nueva categoría', max: 50 },
          { key: 'emoji', type: 'emoji', label: 'Emoji', default: '🎫' },
          { key: 'description', type: 'string', label: 'Descripción (en el menú)', default: '', max: 100 },
          { key: 'parentId', type: 'category', label: 'Categoría de Discord donde se crean', default: null },
          {
            key: 'access', type: 'select', label: 'Quién puede verlo', default: 'staff',
            options: [
              { value: 'staff', label: 'Todo el staff' },
              { value: 'custom', label: 'Solo los roles indicados (+ Fundación)' },
              { value: 'fundacion', label: 'Solo Fundación' },
            ],
          },
          { key: 'viewRoles', type: 'roles', label: 'Roles extra que pueden verlo', default: [] },
          { key: 'claimable', type: 'boolean', label: 'Se puede reclamar', default: true },
          { key: 'claimRoles', type: 'roles', label: 'Roles que pueden reclamar (vacío = los que lo ven)', default: [] },
          { key: 'mentionRoles', type: 'boolean', label: 'Mencionar a los roles al abrirse', default: true },
          { key: 'welcomeMessage', type: 'text', label: 'Mensaje de bienvenida del ticket', default: 'Hola {user}, gracias por contactar con nosotros. Explica tu caso con detalle y un miembro del equipo te atenderá pronto.', max: 1500 },
        ],
        default: [
          { key: 'soporte', name: 'Soporte general', emoji: '🛠️', description: 'Dudas, problemas y ayuda general', parentId: null, access: 'staff', viewRoles: [], claimable: true, claimRoles: [], mentionRoles: true, welcomeMessage: 'Hola {user}, gracias por contactar con soporte. Explica tu duda o problema con detalle y te atenderemos lo antes posible.' },
          { key: 'reportes', name: 'Reportes', emoji: '🚨', description: 'Reportar a un usuario o una situación', parentId: null, access: 'staff', viewRoles: [], claimable: true, claimRoles: [], mentionRoles: true, welcomeMessage: 'Hola {user}. Indica a quién reportas, qué ocurrió y adjunta pruebas (clips, capturas).' },
          { key: 'apelaciones', name: 'Apelaciones', emoji: '⚖️', description: 'Apelar una sanción o baneo', parentId: null, access: 'staff', viewRoles: [], claimable: true, claimRoles: [], mentionRoles: true, welcomeMessage: 'Hola {user}. Indica qué sanción apelas, el ID si lo tienes y por qué crees que debe retirarse.' },
          { key: 'legales', name: 'Legales', emoji: '📑', description: 'Empresas, facciones y trámites legales', parentId: null, access: 'custom', viewRoles: [], claimable: true, claimRoles: [], mentionRoles: true, welcomeMessage: 'Hola {user}. Explica el trámite legal que necesitas y el equipo de legales te atenderá.' },
          { key: 'donaciones', name: 'Donaciones', emoji: '💎', description: 'Dudas o problemas con donaciones', parentId: null, access: 'custom', viewRoles: [], claimable: true, claimRoles: [], mentionRoles: true, welcomeMessage: 'Hola {user}. Indica tu duda sobre donaciones e incluye el comprobante si lo tienes.' },
          { key: 'fundacion', name: 'Fundación', emoji: '👑', description: 'Contacto directo con Fundación', parentId: null, access: 'fundacion', viewRoles: [], claimable: true, claimRoles: [], mentionRoles: true, welcomeMessage: 'Hola {user}. Este ticket solo lo puede ver Fundación. Explica tu caso con detalle.' },
        ],
      },
    ],
  },

  // ───────────────────────── DOCUMENTOS ─────────────────────────
  {
    key: 'documents',
    name: 'Documentación (DNI, carnet, armas)',
    icon: '🪪',
    group: 'Roleplay',
    description: 'DNI, carnet de conducir y licencia de armas del roleplay, con tarjeta generada.',
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Activado', default: true },
      { key: 'logChannel', type: 'channel', label: 'Canal de registro de documentos', default: null },
      { key: 'issuerRoles', type: 'roles', label: 'Roles que pueden expedir, ver y retirar documentos de otros (Gobierno, Policía...)', default: [] },
      { key: 'watermarkUrl', type: 'url', label: 'Logo para la marca de agua del DNI y el carnet (URL de imagen PNG)', default: '', help: 'También puedes guardar el logo como assets/logo.png en el bot (tiene prioridad).' },
      { key: 'cardColor', type: 'color', label: 'Color principal de las tarjetas', default: '#1D4ED8' },
      { key: 'issuerName', type: 'string', label: 'Entidad emisora (aparece en las tarjetas)', default: 'Ayuntamiento de Castelldefels RP', max: 60 },
      { key: 'dniSelfCreate', type: 'boolean', label: 'Cada usuario puede crear su propio DNI', default: true },
      { key: 'dniValidityYears', type: 'number', label: 'Años de validez del DNI', default: 10, min: 1, max: 100 },
      { key: 'carnetSelfCreate', type: 'boolean', label: 'Cada usuario puede crearse su propio carnet de conducir', default: false },
      { key: 'carnetTypes', type: 'tags', label: 'Tipos de carnet de conducir', default: ['AM', 'A1', 'A2', 'A', 'B', 'C', 'D', 'E'], max: 20 },
      { key: 'carnetAuthority', type: 'string', label: 'Autoridad que expide el carnet (campo 4c)', default: 'DGT', max: 20 },
      { key: 'carnetValidityYears', type: 'number', label: 'Años de validez del carnet', default: 10, min: 1, max: 100 },
      { key: 'carnetPoints', type: 'number', label: 'Puntos iniciales del carnet', default: 12, min: 0, max: 100 },
      { key: 'armasSelfCreate', type: 'boolean', label: 'Cada usuario puede crearse su propia licencia de armas', default: false },
      { key: 'armasTypes', type: 'tags', label: 'Tipos de licencia de armas', default: ['Tipo B · Defensa personal', 'Tipo C · Seguridad privada', 'Tipo D · Caza mayor', 'Tipo E · Escopetas', 'Tipo F · Tiro deportivo'], max: 20 },
    ],
  },

  // ───────────────────────── PDA ─────────────────────────
  {
    key: 'pda',
    name: 'PDA (tablet)',
    icon: '📱',
    group: 'Roleplay',
    description: 'Conecta el bot con la PDA de Castelldefels RP: el DNI que alguien se hace con el bot le aparece en la PDA al entrar con Discord.',
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Conectada', default: false },
      { key: 'url', type: 'url', label: 'Dirección de la PDA', default: '', help: 'La dirección donde abres la PDA, por ejemplo https://tu-pda.vercel.app' },
      { key: 'key', type: 'secret', label: 'Clave del bot', default: '', max: 200, help: 'En la PDA: Administración → Discord → «Generar clave para el bot». Cópiala y pégala aquí.' },
      { key: 'sendOnCreate', type: 'boolean', label: 'Mandar a la PDA cada DNI nuevo al momento', default: true },
    ],
    actions: [
      { id: 'pda-test', label: '🔌 Probar conexión' },
      { id: 'pda-sync', label: '📤 Enviar todos los DNI a la PDA' },
    ],
  },

  // ───────────────────────── ECONOMÍA ─────────────────────────
  {
    key: 'economy',
    name: 'Economía',
    icon: '💰',
    group: 'Roleplay',
    description: 'Dinero en efectivo y banco, trabajos, sueldos por rol, tienda e inventario.',
    fields: [
      { key: 'enabled', type: 'boolean', label: 'Activada', default: true },
      { key: 'currency', type: 'string', label: 'Símbolo de la moneda', default: '€', max: 10 },
      { key: 'startCash', type: 'number', label: 'Efectivo inicial', default: 500, min: 0, max: 1000000000 },
      { key: 'startBank', type: 'number', label: 'Banco inicial', default: 2500, min: 0, max: 1000000000 },
      { key: 'dailyAmount', type: 'number', label: 'Recompensa diaria (/diario)', default: 250, min: 0, max: 100000000 },
      { key: 'workMin', type: 'number', label: 'Mínimo por trabajar', default: 100, min: 0, max: 100000000 },
      { key: 'workMax', type: 'number', label: 'Máximo por trabajar', default: 450, min: 0, max: 100000000 },
      { key: 'workCooldownMinutes', type: 'number', label: 'Minutos entre trabajos', default: 60, min: 0, max: 10080 },
      { key: 'workJobs', type: 'tags', label: 'Trabajos (aleatorios)', default: ['taxista', 'mecánico', 'repartidor', 'pescador', 'camionero', 'basurero', 'minero', 'leñador', 'barista', 'jardinero'], max: 50 },
      { key: 'transferTax', type: 'number', label: 'Comisión de transferencia bancaria (%)', default: 0, min: 0, max: 50 },
      { key: 'adminRoles', type: 'roles', label: 'Roles que administran la economía (vacío = Administración)', default: [] },
      { key: 'logChannel', type: 'channel', label: 'Canal de registro de economía', default: null },
      {
        key: 'salaries', type: 'list', label: 'Sueldos por rol (/sueldo)', max: 25, itemLabel: 'name',
        itemFields: [
          { key: 'name', type: 'string', label: 'Nombre', default: 'Sueldo', max: 50 },
          { key: 'roleId', type: 'role', label: 'Rol', default: null },
          { key: 'amount', type: 'number', label: 'Cantidad', default: 500, min: 0, max: 100000000 },
          { key: 'intervalHours', type: 'number', label: 'Cada cuántas horas', default: 24, min: 1, max: 720 },
        ],
        default: [],
      },
      {
        key: 'shop', type: 'list', label: 'Tienda', max: 50, itemLabel: 'name',
        itemFields: [
          { key: 'id', type: 'slug', label: 'Identificador', default: '' },
          { key: 'name', type: 'string', label: 'Nombre', default: 'Artículo', max: 60 },
          { key: 'emoji', type: 'emoji', label: 'Emoji', default: '📦' },
          { key: 'price', type: 'number', label: 'Precio', default: 100, min: 0, max: 1000000000 },
          { key: 'description', type: 'string', label: 'Descripción', default: '', max: 120 },
          { key: 'roleId', type: 'role', label: 'Rol que da al comprarlo (opcional)', default: null },
        ],
        default: [
          { id: 'telefono', name: 'Teléfono móvil', emoji: '📱', price: 300, description: 'Para estar siempre localizable.', roleId: null },
          { id: 'mochila', name: 'Mochila', emoji: '🎒', price: 150, description: 'Más espacio para tus cosas.', roleId: null },
          { id: 'kit-reparacion', name: 'Kit de reparación', emoji: '🧰', price: 450, description: 'Repara tu vehículo en apuros.', roleId: null },
        ],
      },
    ],
  },

  // ───────────────────────── SORTEOS ─────────────────────────
  {
    key: 'giveaways',
    name: 'Sorteos',
    icon: '🎉',
    group: 'Eventos',
    description: 'Sorteos con botón para participar, requisito de rol y reroll.',
    fields: [
      { key: 'managerRoles', type: 'roles', label: 'Roles que pueden crear sorteos (vacío = staff)', default: [] },
      { key: 'color', type: 'color', label: 'Color', default: '#EC4899' },
      { key: 'buttonLabel', type: 'string', label: 'Texto del botón', default: 'Participar', max: 60 },
      { key: 'pingRole', type: 'role', label: 'Rol a mencionar al crear un sorteo (opcional)', default: null },
    ],
  },

  // ───────────────────────── ENCUESTAS ─────────────────────────
  {
    key: 'polls',
    name: 'Encuestas',
    icon: '📊',
    group: 'Eventos',
    description: 'Encuestas con botones, barras de progreso y cierre automático.',
    fields: [
      { key: 'managerRoles', type: 'roles', label: 'Roles que pueden crear encuestas (vacío = staff)', default: [] },
      { key: 'color', type: 'color', label: 'Color', default: '#8B5CF6' },
      { key: 'pingRole', type: 'role', label: 'Rol a mencionar (opcional)', default: null },
    ],
  },

  // ───────────────────────── ANUNCIOS / EVENTOS ─────────────────────────
  {
    key: 'announcements',
    name: 'Anuncios y eventos',
    icon: '📢',
    group: 'Eventos',
    description: 'Anuncios con formato bonito y eventos con confirmación de asistencia.',
    fields: [
      { key: 'managerRoles', type: 'roles', label: 'Roles que pueden anunciar (vacío = staff)', default: [] },
      { key: 'channel', type: 'channel', label: 'Canal de anuncios por defecto', default: null },
      { key: 'color', type: 'color', label: 'Color de los anuncios', default: '#0EA5E9' },
      { key: 'eventsChannel', type: 'channel', label: 'Canal de eventos por defecto', default: null },
      { key: 'eventColor', type: 'color', label: 'Color de los eventos', default: '#F97316' },
    ],
  },

  // ───────────────────────── ESTADO DEL SERVIDOR ─────────────────────────
  {
    key: 'server',
    name: 'Apertura del servidor',
    icon: '🖥️',
    group: 'Eventos',
    description: 'Votación de apertura, servidor abierto, cerrado, reinicio y mantenimiento.',
    variables: ['{server}', '{required}', '{votes}', '{connect}'],
    actions: [
      { id: 'server-vote', label: 'Iniciar votación' },
      { id: 'server-open', label: 'Anunciar abierto' },
      { id: 'server-closed', label: 'Anunciar cerrado' },
      { id: 'server-restart', label: 'Anunciar reinicio' },
      { id: 'server-maintenance', label: 'Anunciar mantenimiento' },
    ],
    preview: { title: 'voteTitle', description: 'voteDescription', color: 'voteColor', image: 'voteImage', button: '✅ Votar' },
    fields: [
      { key: 'channel', type: 'channel', label: 'Canal de estado del servidor', default: null },
      { key: 'managerRoles', type: 'roles', label: 'Roles que pueden usarlo (vacío = staff)', default: [] },
      { key: 'mentionEveryone', type: 'boolean', label: 'Mencionar a @everyone', default: false },
      { key: 'mentionRole', type: 'role', label: 'Rol a mencionar', default: null },
      { key: 'connectInfo', type: 'string', label: 'Cómo conectarse (IP / código)', default: 'connect cfx.re/join/xxxxxx', max: 200 },
      { key: 'connectUrl', type: 'url', label: 'Enlace para conectarse (botón)', default: '' },
      { key: 'statusChannel', type: 'channel', label: 'Canal cuyo nombre muestra el estado (opcional)', default: null },
      { key: 'voteTitle', type: 'string', label: 'Votación · Título', default: '🗳️ ¿Abrimos el servidor?', max: 256 },
      { key: 'voteDescription', type: 'text', label: 'Votación · Descripción', default: '¡Vota si vas a entrar al servidor!\nSe necesitan **{required}** votos para abrir.\n\n✅ Votos actuales: **{votes}/{required}**', max: 2000 },
      { key: 'voteColor', type: 'color', label: 'Votación · Color', default: '#3B82F6' },
      { key: 'voteImage', type: 'url', label: 'Votación · Imagen', default: '' },
      { key: 'voteRequired', type: 'number', label: 'Votación · Votos necesarios', default: 10, min: 1, max: 1000 },
      { key: 'voteDurationMinutes', type: 'number', label: 'Votación · Duración (minutos)', default: 60, min: 1, max: 1440 },
      { key: 'voteAutoOpen', type: 'boolean', label: 'Anunciar "abierto" automáticamente al llegar a los votos', default: true },
      { key: 'openTitle', type: 'string', label: 'Abierto · Título', default: '🟢 ¡Servidor abierto!', max: 256 },
      { key: 'openDescription', type: 'text', label: 'Abierto · Descripción', default: '¡El servidor ya está **abierto**! Os esperamos dentro. 🚗💨\n\n🔌 **Conexión:** `{connect}`', max: 2000 },
      { key: 'openColor', type: 'color', label: 'Abierto · Color', default: '#22C55E' },
      { key: 'openImage', type: 'url', label: 'Abierto · Imagen', default: '' },
      { key: 'closedTitle', type: 'string', label: 'Cerrado · Título', default: '🔴 Servidor cerrado', max: 256 },
      { key: 'closedDescription', type: 'text', label: 'Cerrado · Descripción', default: 'El servidor se ha **cerrado** por hoy. ¡Gracias a todos por el rol! 💙', max: 2000 },
      { key: 'closedColor', type: 'color', label: 'Cerrado · Color', default: '#EF4444' },
      { key: 'closedImage', type: 'url', label: 'Cerrado · Imagen', default: '' },
      { key: 'restartTitle', type: 'string', label: 'Reinicio · Título', default: '🔄 Reinicio del servidor', max: 256 },
      { key: 'restartDescription', type: 'text', label: 'Reinicio · Descripción', default: 'El servidor se está **reiniciando**. Estará disponible en unos minutos.\n\n🔌 **Conexión:** `{connect}`', max: 2000 },
      { key: 'restartColor', type: 'color', label: 'Reinicio · Color', default: '#F59E0B' },
      { key: 'restartImage', type: 'url', label: 'Reinicio · Imagen', default: '' },
      { key: 'maintenanceTitle', type: 'string', label: 'Mantenimiento · Título', default: '🛠️ Servidor en mantenimiento', max: 256 },
      { key: 'maintenanceDescription', type: 'text', label: 'Mantenimiento · Descripción', default: 'Estamos realizando tareas de **mantenimiento**. Os avisaremos en cuanto esté disponible.', max: 2000 },
      { key: 'maintenanceColor', type: 'color', label: 'Mantenimiento · Color', default: '#64748B' },
      { key: 'maintenanceImage', type: 'url', label: 'Mantenimiento · Imagen', default: '' },
    ],
  },

  // ───────────────────────── SOLICITUD DE ROLES ─────────────────────────
  {
    key: 'roleRequests',
    name: 'Solicitud de roles',
    icon: '🎭',
    group: 'Soporte',
    description: 'Los usuarios solicitan (o piden quitar) roles y el staff lo aprueba.',
    fields: [
      { key: 'channel', type: 'channel', label: 'Canal donde llegan las solicitudes', default: null },
      { key: 'requestableRoles', type: 'roles', label: 'Roles que se pueden solicitar', default: [] },
      { key: 'reviewRoles', type: 'roles', label: 'Roles que aprueban (vacío = staff)', default: [] },
      { key: 'allowedRoles', type: 'roles', label: 'Roles que pueden dar/quitar roles con /rol (vacío = Administración)', default: [] },
      { key: 'dmUser', type: 'boolean', label: 'Avisar al usuario por privado', default: true },
      { key: 'logChannel', type: 'channel', label: 'Canal de registro', default: null },
    ],
  },

  // ───────────────────────── DONACIONES ─────────────────────────
  {
    key: 'donations',
    name: 'Donaciones',
    icon: '💎',
    group: 'Soporte',
    description: 'Panel de niveles de donación y registro de donadores.',
    variables: ['{user}', '{user.name}', '{tier}', '{server}'],
    actions: [{ id: 'publish-donations', label: 'Publicar panel de donaciones' }],
    preview: { title: 'title', description: 'description', color: 'color', image: 'image', button: 'paymentLabel' },
    fields: [
      { key: 'channel', type: 'channel', label: 'Canal del panel de donaciones', default: null },
      { key: 'announceChannel', type: 'channel', label: 'Canal de agradecimientos a donadores', default: null },
      { key: 'managerRoles', type: 'roles', label: 'Roles que gestionan donadores (vacío = Administración)', default: [] },
      { key: 'title', type: 'string', label: 'Título', default: '💎 Donaciones de {server}', max: 256 },
      { key: 'description', type: 'text', label: 'Descripción', default: 'Las donaciones nos ayudan a mantener el servidor vivo. 💙\nCada nivel tiene sus ventajas. Tras donar, abre un ticket de **Donaciones** con el comprobante.', max: 3000 },
      { key: 'color', type: 'color', label: 'Color', default: '#A855F7' },
      { key: 'image', type: 'url', label: 'Imagen', default: '' },
      { key: 'paymentLink', type: 'url', label: 'Enlace de pago (PayPal, Ko-fi, Tebex...)', default: '' },
      { key: 'paymentLabel', type: 'string', label: 'Texto del botón de pago', default: 'Donar ahora', max: 80 },
      { key: 'thanksMessage', type: 'text', label: 'Mensaje de agradecimiento', default: '💖 ¡Muchísimas gracias {user} por tu donación **{tier}**! Gracias a ti {server} sigue creciendo.', max: 1000 },
      {
        key: 'tiers', type: 'list', label: 'Niveles de donación', max: 20, itemLabel: 'name',
        itemFields: [
          { key: 'key', type: 'slug', label: 'Identificador', default: '' },
          { key: 'name', type: 'string', label: 'Nombre', default: 'Nivel', max: 50 },
          { key: 'emoji', type: 'emoji', label: 'Emoji', default: '💎' },
          { key: 'price', type: 'string', label: 'Precio', default: '5€', max: 30 },
          { key: 'benefits', type: 'text', label: 'Ventajas', default: '', max: 1000 },
          { key: 'roleId', type: 'role', label: 'Rol de donador', default: null },
        ],
        default: [
          { key: 'bronce', name: 'Bronce', emoji: '🥉', price: '5€', benefits: '• Rol de donador\n• Acceso a canal exclusivo', roleId: null },
          { key: 'plata', name: 'Plata', emoji: '🥈', price: '10€', benefits: '• Todo lo de Bronce\n• Prioridad en la cola', roleId: null },
          { key: 'oro', name: 'Oro', emoji: '🥇', price: '20€', benefits: '• Todo lo de Plata\n• 1 vehículo personalizado', roleId: null },
          { key: 'diamante', name: 'Diamante', emoji: '💎', price: '50€', benefits: '• Todo lo de Oro\n• Ropa / accesorio personalizado', roleId: null },
        ],
      },
    ],
  },

  // ───────────────────────── SOLICITUDES ACCESORIOS / TEXTURAS ─────────────────────────
  {
    key: 'requests',
    name: 'Accesorios y texturas',
    icon: '🎨',
    group: 'Soporte',
    description: 'Solicitudes de accesorios y texturas con estados (pendiente, en proceso, completada...).',
    fields: [
      { key: 'reviewRoles', type: 'roles', label: 'Roles que gestionan las solicitudes (vacío = staff)', default: [] },
      { key: 'dmUser', type: 'boolean', label: 'Avisar al usuario de cada cambio por privado', default: true },
      { key: 'accesorioEnabled', type: 'boolean', label: 'Solicitudes de accesorios activadas', default: true },
      { key: 'accesorioChannel', type: 'channel', label: 'Canal de solicitudes de accesorios', default: null },
      { key: 'accesorioColor', type: 'color', label: 'Color de accesorios', default: '#14B8A6' },
      { key: 'texturaEnabled', type: 'boolean', label: 'Solicitudes de texturas activadas', default: true },
      { key: 'texturaChannel', type: 'channel', label: 'Canal de solicitudes de texturas', default: null },
      { key: 'texturaColor', type: 'color', label: 'Color de texturas', default: '#E879F9' },
    ],
  },

  // ───────────────────────── HORARIOS ─────────────────────────
  {
    key: 'schedule',
    name: 'Horarios de apertura',
    icon: '🕒',
    group: 'Eventos',
    description: 'Publica los horarios de apertura del servidor.',
    variables: ['{server}'],
    actions: [{ id: 'publish-schedule', label: 'Publicar horarios' }],
    preview: { title: 'title', description: 'description', color: 'color', image: 'image', days: true },
    fields: [
      { key: 'channel', type: 'channel', label: 'Canal de horarios', default: null },
      { key: 'title', type: 'string', label: 'Título', default: '🕒 Horarios de apertura de {server}', max: 256 },
      { key: 'description', type: 'text', label: 'Descripción', default: 'Estos son nuestros horarios habituales de apertura:', max: 2000 },
      { key: 'color', type: 'color', label: 'Color', default: '#0EA5E9' },
      { key: 'image', type: 'url', label: 'Imagen', default: '' },
      ...DAYS.map((d) => ({
        key: d, type: 'string', label: DAY_LABELS[d], max: 100,
        default: ['viernes', 'sabado'].includes(d) ? '18:00 - 03:00' : d === 'domingo' ? '17:00 - 00:00' : '18:00 - 01:00',
      })),
      { key: 'timezoneLabel', type: 'string', label: 'Zona horaria (texto)', default: 'Hora peninsular española', max: 80 },
      { key: 'notes', type: 'text', label: 'Notas', default: '⚠️ Los horarios pueden variar en festivos o eventos especiales.', max: 1000 },
    ],
  },
];

module.exports = { modules, PRIORITIES, DAYS, DAY_LABELS };
