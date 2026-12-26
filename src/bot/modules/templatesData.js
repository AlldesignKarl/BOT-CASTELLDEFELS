/**
 * Plantillas de servidor (ASTRIX Premium): qué roles, categorías y canales lleva cada una.
 *
 * Roles:    [clave, nombre, color, permisos (alta | mod | sop | null), separado en la lista]
 * Canales:  '#' texto · '!' texto donde solo publica el staff · '~' voz · '^' voz donde solo entra el staff
 *           (a los demás los mueven ellos).  Con '|' va la descripción, o el máximo de gente si es de voz.
 * Categoría con `see`: solo la ven esos roles (más el dueño y la administración).
 * `USE`: qué ajuste de ASTRIX se rellena con cada canal, si estaba vacío.
 *
 * Los adornos (┃ y ━━) se ponen solos al final del archivo; cada servidor puede cambiarlo todo en el panel. En los nombres de canal Discord no admite emojis
 * propios, y no hay ningún emoji de ticket dorado: por eso va 🎫✨.
 */
const STAFF = [
  ['dueno', '👑 Dueño', '#FFB020', 'alta', true],
  ['admin', '🔱 Administración', '#FF3B5C', 'alta', true],
  ['mod', '🛡️ Moderación', '#38BDF8', 'mod', true],
  ['soporte', '🔨 Soporte', '#22C55E', 'sop', true],
];
const info = (...extra) => ({ name: '📢 INFORMACIÓN', ch: ['!🛬 bienvenidas|¿Quién acaba de aterrizar?', '!🛫 despedidas|Buen viaje a quien se va', '!📜 normas|Las reglas del servidor. Léelas antes de empezar', '!📣 anuncios', ...extra] });
const help = (...extra) => ({
  name: '🔨 SOPORTE',
  ch: ['!🎫✨ abrir-ticket|Abre un ticket y te atiende el staff', '#🙋 dudas|Pregunta lo que quieras', ...extra, '~🪑 Espera soporte', '^🔨 Soporte 1', '^🔨 Soporte 2'],
});
const staffCat = (...extra) => ({
  name: '🔒 STAFF', see: ['mod', 'soporte'],
  ch: ['!📌 avisos-staff|Avisos de la administración para el equipo', '#🔨 chat-moderación', '#🔨 chat-soporte', '#⚖️ sanciones|Qué se ha sancionado y por qué', ...extra, '~🎙️ Reunión staff', '~☕ Descanso staff'],
});
const logsCat = { name: '📡 REGISTROS', see: ['mod'], ch: ['!🗂️ registros|ASTRIX apunta aquí lo que pasa en el servidor', '!🚨 alertas-seguridad|Avisos de seguridad de ASTRIX'] };
/** Zona para relajarse: dos de texto y cuatro de voz. */
const chill = (...extra) => ({ since: 2, name: '🌙 ZONA CHILL', ch: ['#🌙 chat-chill|Para hablar tranquilos, sin prisas', '#🎶 recomienda-música|Pasa lo que estás escuchando', ...extra, '~🌙 Chill 1', '~🌊 Chill 2', '~🎧 Lofi y música', '~🔥 Hoguera'] });
const USE = {
  'logs.channel': '🗂️ registros', 'security.alertChannel': '🚨 alertas-seguridad', 'welcome.channel': '🛬 bienvenidas', 'goodbye.channel': '🛫 despedidas',
  'suggestions.channel': '💡 sugerencias', 'tickets.panelChannel': '🎫✨ abrir-ticket', 'rules.channel': '📜 normas', 'verification.channel': '✅ verificación',
};

const TEMPLATES = [
  {
    id: 'rp', icon: '🚓', name: 'Roleplay', color: '#3B82F6', scene: 'siren',
    desc: 'Para servidores de rol (ER:LC, FiveM…): facciones con sus canales privados, whitelist, denuncias y radio.',
    roles: [...STAFF,
      ['jefe', '⭐ Jefe de facción', '#F59E0B', null, true], ['policia', '🚓 Policía', '#2F6BFF', null, true], ['sheriff', '🤠 Sheriff', '#B45309', null, true],
      ['bomberos', '🚒 Bomberos', '#EF4444', null, true], ['ems', '🚑 Sanitarios', '#EC4899', null, true], ['obras', '🚧 Obras públicas', '#F97316', null, true],
      ['mecanico', '🔧 Mecánicos', '#94A3B8', null, true], ['banda', '🥷 Bandas', '#A855F7', null, true], ['whitelist', '🪪 Whitelist', '#14B8A6', null, false],
      ['civil', '🏙️ Ciudadano', '#CBD5E1', null, true], ['avisos', '🔔 Avisos de apertura', '#64748B', null, false]],
    cats: [
      info('!🟢 estado-servidor|Cuándo abrimos y cuándo cerramos', '!🔗 enlaces', '#✅ verificación'),
      { name: '💬 COMUNIDAD', ch: ['#💬 general', '#📸 fotos-y-clips', '#🎭 buscar-rol|Encuentra gente para tus escenas', '#💡 sugerencias', '#🤖 comandos', '~🛋️ Sala de estar', '~🎧 Música'] },
      { name: '🪪 TU PERSONAJE', ch: ['!🗝️ cómo-entrar', '#📝 whitelist|Solicita tu whitelist', '#🪪 documentación|DNI, carnet y licencias', '#📖 historias'] },
      { name: '🏙️ CIUDAD', ch: ['#📰 noticias', '#🚗 compraventa|Coches, casas y objetos', '#💼 ofertas-de-trabajo', '#📱 redes-sociales', '~🌆 Rol centro', '~🌴 Rol afueras', '~🏁 Rol carretera'] },
      { since: 2, name: '🎬 ESCENAS', ch: Array.from({ length: 8 }, (_, i) => `~🎬 Escena ${i + 1}`) },
      chill(),
      { name: '🚓 POLICÍA', see: ['policia', 'jefe'], ch: ['!📌 órdenes-policía', '#👮 chat-policía', '#🗃️ informes', '#🔎 búsqueda-y-captura', '~📻 Radio patrulla', '~🚁 Radio operativo'] },
      { name: '🤠 SHERIFF', see: ['sheriff', 'jefe'], ch: ['!⭐ órdenes-sheriff', '#🤠 chat-sheriff', '~📻 Radio sheriff'] },
      { name: '🚒 EMERGENCIAS', see: ['bomberos', 'ems', 'jefe'], ch: ['!🆘 avisos-emergencias', '#🔥 bomberos', '#🩺 sanitarios', '~📻 Radio emergencias'] },
      { name: '🔧 SERVICIOS', see: ['mecanico', 'obras', 'jefe'], ch: ['#🔧 taller-mecánico', '#🚧 obras-públicas', '~📻 Radio servicios'] },
      { name: '🥷 BANDAS', see: ['banda'], ch: ['#🥷 chat-bandas', '#🗺️ territorios', '~🤫 Reunión bandas'] },
      help('#📢 denuncias|Cuenta qué pasó y adjunta pruebas'),
      staffCat('#📋 revisar-whitelist'), logsCat,
    ],
  },
  {
    id: 'comunidad', icon: '🌍', name: 'Comunidad', color: '#22C55E', scene: 'announce',
    desc: 'Un servidor completo para charlar y conocer gente: presentaciones, eventos, sorteos y salas de voz.',
    roles: [...STAFF, ['vip', '💎 VIP', '#A855F7', null, true], ['activo', '🔥 Activo', '#F97316', null, true], ['eventos', '🎉 Eventos', '#EC4899', null, false], ['miembro', '🌍 Miembro', '#CBD5E1', null, true]],
    cats: [
      info('!🎨 roles', '#✅ verificación'),
      { name: '💬 CHARLA', ch: ['#💬 general', '#👋 presentaciones|Cuéntanos quién eres', '#😂 memes', '#📸 fotos', '#🐾 mascotas', '#🤖 comandos'] },
      { name: '🎯 INTERESES', ch: ['#🎮 juegos', '#🎵 música', '#🍿 series-y-pelis', '#⚽ deportes', '#🍕 comida', '#💻 tecnología'] },
      { name: '🎉 EVENTOS', ch: ['!📅 próximos-eventos', '!🎁 sorteos', '#📊 encuestas', '#💡 sugerencias'] },
      { name: '🔊 VOZ', ch: ['~🛋️ Sala de estar', '~🎮 Jugando', '~🎧 Música', '~🌙 Tranquilos', '~👯 Dúo|2', '~🍻 Grupo|5'] },
      chill(),
      { name: '💎 ZONA VIP', see: ['vip'], ch: ['#💎 chat-vip', '~🥂 Sala VIP'] },
      help(), staffCat(), logsCat,
    ],
  },
  {
    id: 'gaming', icon: '🎮', name: 'Gaming', color: '#A855F7', scene: 'trophy',
    desc: 'Para jugar en grupo: buscar equipo, clips, torneos y salas con límite de gente.',
    roles: [...STAFF, ['mvp', '🏆 MVP', '#FFB020', null, true], ['torneos', '⚔️ Torneos', '#EF4444', null, false], ['pc', '🖥️ PC', '#38BDF8', null, false], ['consola', '🎮 Consola', '#2F6BFF', null, false], ['movil', '📱 Móvil', '#22C55E', null, false], ['jugador', '👾 Jugador', '#CBD5E1', null, true]],
    cats: [
      info('!🎁 sorteos'),
      { name: '💬 GENERAL', ch: ['#💬 general', '#🎬 clips|Tus mejores jugadas', '#😂 memes', '#💡 sugerencias', '#🤖 comandos'] },
      { name: '🎯 BUSCAR EQUIPO', ch: ['#🔫 shooters', '#⛏️ minecraft', '#🧱 roblox', '#⚽ deportivos', '#🏎️ carreras', '#🎲 otros-juegos'] },
      { name: '🏆 TORNEOS', ch: ['!📅 calendario', '#✍️ inscripciones', '#🥇 resultados'] },
      { name: '🔊 SALAS', ch: ['~🚪 Lobby', '~✌️ Dúo 1|2', '~✌️ Dúo 2|2', '~🔺 Trío|3', '~🍀 Escuadra 1|4', '~🍀 Escuadra 2|4', '~🖐️ Equipo|5'] },
      chill(),
      help(), staffCat(), logsCat,
    ],
  },
  {
    id: 'clan', icon: '⚔️', name: 'Clan o equipo', color: '#EF4444', scene: 'staff',
    desc: 'Para clanes, bandas y equipos: reclutamiento abierto y una zona privada solo para miembros.',
    roles: [...STAFF, ['capitan', '⚔️ Capitán', '#EF4444', 'sop', true], ['veterano', '🎖️ Veterano', '#F59E0B', null, true], ['miembro', '🐺 Miembro del clan', '#38BDF8', null, true], ['prueba', '⏳ En prueba', '#94A3B8', null, true], ['aliado', '🤝 Aliado', '#22C55E', null, true]],
    cats: [
      info(),
      { name: '🔥 RECLUTAMIENTO', ch: ['!📋 requisitos', '#✍️ solicitudes|Cuéntanos por qué quieres entrar', '~🎤 Entrevistas'] },
      { name: '💬 PÚBLICO', ch: ['#💬 general', '#🎬 clips', '#💡 sugerencias', '~🛋️ Sala de estar'] },
      { name: '🐺 CLAN', see: ['capitan', 'veterano', 'miembro', 'prueba'], ch: ['!📌 avisos-clan', '#🐺 chat-clan', '#🗺️ estrategias', '#🎯 entrenamientos', '#🏆 logros', '~🏰 Base', '~⚔️ Partida 1', '~⚔️ Partida 2'] },
      { name: '🎖️ MANDOS', see: ['capitan', 'veterano'], ch: ['#🎖️ chat-mandos', '#🔍 decidir-solicitudes', '~👑 Sala de mandos'] },
      { name: '🤝 ALIANZAS', see: ['aliado', 'capitan'], ch: ['#🤝 aliados', '~🍻 Sala aliados'] },
      help(), staffCat(), logsCat,
    ],
  },
  {
    id: 'tienda', icon: '🛒', name: 'Tienda', color: '#FFB020', scene: 'coins',
    desc: 'Para vender con orden: catálogo, precios, pedidos por ticket y opiniones de clientes.',
    roles: [...STAFF, ['vendedor', '🛒 Vendedor', '#FFB020', 'sop', true], ['premium', '💎 Cliente premium', '#A855F7', null, true], ['cliente', '🛍️ Cliente', '#22C55E', null, true], ['ofertas', '🔔 Ofertas', '#EC4899', null, false]],
    cats: [
      info('!🧭 cómo-comprar'),
      { name: '🛍️ TIENDA', ch: ['!🛒 catálogo', '!💰 precios', '!🔥 ofertas', '!✨ novedades', '!💳 métodos-de-pago', '!🚚 entregas'] },
      { name: '⭐ CLIENTES', ch: ['#⭐ opiniones|Cuenta qué tal tu compra', '#💬 general', '#💡 sugerencias', '!🎁 sorteos', '~🛋️ Sala de clientes'] },
      { name: '💎 PREMIUM', see: ['premium', 'vendedor'], ch: ['!💎 ofertas-premium', '#🥂 chat-premium'] },
      { name: '📦 EQUIPO DE VENTAS', see: ['vendedor'], ch: ['#📦 pedidos-pendientes', '#✅ pedidos-entregados', '#💼 chat-ventas'] },
      help(), staffCat(), logsCat,
    ],
  },
  {
    id: 'creador', icon: '🎬', name: 'Creador de contenido', color: '#EC4899', scene: 'star',
    desc: 'Para streamers y youtubers: avisos de directo, clips, ideas de la gente y zona de suscriptores.',
    roles: [...STAFF, ['colab', '🎥 Colaborador', '#38BDF8', null, true], ['sub', '💜 Suscriptor', '#A855F7', null, true], ['directos', '🔴 Avisos de directo', '#EF4444', null, false], ['videos', '🎬 Avisos de vídeo', '#F97316', null, false], ['fan', '⭐ Fan', '#CBD5E1', null, true]],
    cats: [
      info('!🔗 mis-redes'),
      { name: '🎬 CONTENIDO', ch: ['!🔴 directos', '!🎬 vídeos-nuevos', '!📅 horario', '#🎞️ clips', '#🧠 ideas-de-contenido'] },
      { name: '💬 COMUNIDAD', ch: ['#💬 general', '#😂 memes', '#🎨 fanart', '#💡 sugerencias', '!🎁 sorteos', '#🤖 comandos'] },
      { name: '💜 SUSCRIPTORES', see: ['sub', 'colab'], ch: ['#💜 chat-subs', '!👀 adelantos', '~🥂 Sala subs'] },
      { name: '🔊 VOZ', ch: ['~🛋️ Sala de estar', '~🎮 Jugar con la comunidad', '~🔴 En directo'] },
      { name: '🎥 EQUIPO', see: ['colab'], ch: ['#📋 guiones', '#✂️ edición', '#🖼️ miniaturas'] },
      help(), staffCat(), logsCat,
    ],
  },
  {
    id: 'estudio', icon: '📚', name: 'Clase o estudio', color: '#38BDF8', scene: 'schedule',
    desc: 'Para clases y grupos de estudio: apuntes por asignatura, deberes, exámenes y salas de silencio.',
    roles: [...STAFF, ['profe', '🍎 Profesorado', '#FFB020', 'sop', true], ['delegado', '📌 Delegado', '#A855F7', null, true], ['alumno', '🎓 Alumnado', '#CBD5E1', null, true]],
    cats: [
      info('!📅 exámenes-y-entregas'),
      { name: '🎒 CLASE', ch: ['#💬 general', '#✏️ deberes', '#🔗 recursos', '#💡 sugerencias'] },
      { name: '📚 ASIGNATURAS', ch: ['#🧮 matemáticas', '#📖 lengua', '#🌍 idiomas', '#🔬 ciencias', '#🏛️ historia', '#💻 informática'] },
      { name: '🔊 SALAS', ch: ['~🍎 Clase', '~🤫 Silencio', '~👥 Grupo 1|6', '~👥 Grupo 2|6', '~☕ Descanso'] },
      { name: '🍎 PROFESORADO', see: ['profe'], ch: ['#☕ sala-de-profes', '#💯 notas'] },
      help(), staffCat(), logsCat,
    ],
  },
  {
    id: 'minimo', icon: '✨', name: 'Básico', color: '#94A3B8', scene: 'rocket',
    desc: 'Lo justo para empezar: normas, chat, voz y staff. Ideal para un grupo de amigos.',
    roles: [STAFF[1], STAFF[2], ['miembro', '✨ Miembro', '#CBD5E1', null, true]],
    cats: [
      info(),
      { name: '💬 CHAT', ch: ['#💬 general', '#📸 fotos', '#🤖 comandos'] },
      { name: '🔊 VOZ', ch: ['~🛋️ Sala de estar', '~🎮 Jugando', '~🪑 Espera soporte'] },
      { name: '🔒 STAFF', see: ['mod'], ch: ['#🔨 chat-moderación', '!🗂️ registros', '!🚨 alertas-seguridad'] },
    ],
  },
];

// ───────── Nombres: el emoji y el texto van por separado para poder cambiarlos en el panel ─────────
const SEPS = ['┃', '・', '│', '»', '-', ''];
const FRAMES = ['━━ {} ━━', '╭・{}', '【 {} 】', '▬▬ {} ▬▬', '{}'];
/** Sube al añadir categorías a las plantillas (con `since`): así se ofrecen a quien ya había personalizado la suya. */
const VERSION = 2;
const STYLE = { sep: '┃', frame: '━━ {} ━━' };
const join = (x, sep) => (x.emoji ? `${x.emoji}${sep}${x.label}` : x.label);

/** Rellena `name` en roles, categorías y canales según el estilo. */
function assemble({ roles, cats, style = STYLE }) {
  return {
    style,
    roles: roles.map((r) => ({ ...r, name: join(r, style.sep) })),
    cats: cats.map((c) => ({ ...c, name: style.frame.replace('{}', () => join(c, ' ')).slice(0, 100), ch: c.ch.map((x) => ({ ...x, name: join(x, style.sep).slice(0, 100) })) })),
  };
}

/** '🛬 bienvenidas' → { emoji, label } */
const cut = (s) => { const i = s.indexOf(' '); return { emoji: s.slice(0, i), label: s.slice(i + 1) }; };
const useOf = Object.fromEntries(Object.entries(USE).map(([path, name]) => [name, path]));
/** '!📜 normas|texto' → { emoji, label, type, ro, topic, max, use } */
function channel(raw) {
  const [name, extra] = raw.slice(1).split('|');
  const voice = '~^'.includes(raw[0]);
  return { ...cut(name), type: voice ? 2 : 0, ro: '!^'.includes(raw[0]), topic: voice ? null : extra || null, max: voice ? Number(extra) || 0 : 0, use: useOf[name] || null };
}
for (const t of TEMPLATES) {
  Object.assign(t, assemble({
    roles: t.roles.map(([key, name, color, perms, hoist]) => ({ key, ...cut(name), color, perms, hoist })),
    cats: t.cats.map((c) => ({ ...cut(c.name), since: c.since || 1, see: c.see || null, ch: c.ch.map(channel) })),
  }));
}

module.exports = { VERSION, TEMPLATES, USE, SEPS, FRAMES, STYLE, assemble };
