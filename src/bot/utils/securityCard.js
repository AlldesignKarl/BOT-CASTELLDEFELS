/**
 * Banners de ASTRIX Security para los avisos de seguridad: canal trampa, amenazas del escudo, raid, cierre de
 * canales, sanciones y reportes. Cada uno usa su escena 3D con marco de centro de control. Cada banner se
 * dibuja una vez y se guarda en memoria.
 */
const { sceneBanner } = require('./scene');

const THEMES = {
  trap: { accent: '#F5C518', title: 'CANAL TRAMPA', sub: 'Zona restringida · No escribas aquí', pills: [['SENSOR ACTIVO', '#22C55E'], ['VIGILANCIA 24/7']], hazard: true },
  trapHit: { accent: '#F5A524', title: 'INTRUSO CAZADO', sub: 'Alguien ha escrito en el canal trampa', pills: [['SANCIONADO', '#EF4444'], ['AUTOMÁTICO']], hazard: true },
  threatHigh: { accent: '#EF4444', title: 'AMENAZA DETECTADA', sub: 'Escudo antirraid · respuesta inmediata', pills: [['NIVEL ALTO', '#EF4444'], ['NEUTRALIZADA', '#22C55E']] },
  threatMedium: { accent: '#F97316', title: 'AMENAZA DETECTADA', sub: 'Escudo antirraid · respuesta inmediata', pills: [['NIVEL MEDIO', '#F97316'], ['CONTROLADA', '#22C55E']] },
  threatLow: { accent: '#EAB308', title: 'ACTIVIDAD SOSPECHOSA', sub: 'Escudo antirraid · mensaje retirado', pills: [['NIVEL BAJO', '#EAB308']] },
  raid: { accent: '#EF4444', title: 'RAID DETECTADO', sub: 'Servidor cerrado automáticamente', pills: [['CIERRE TOTAL', '#EF4444'], ['STAFF AVISADO']], hazard: true },
  locked: { accent: '#EF4444', title: 'CANAL CERRADO', sub: 'Solo el staff puede escribir por ahora', pills: [['CIERRE DE EMERGENCIA', '#EF4444']], hazard: true },
  unlocked: { accent: '#22C55E', title: 'CANAL ABIERTO', sub: 'Ya podéis volver a escribir con normalidad', pills: [['TODO EN ORDEN', '#22C55E']] },
  sanction: { accent: '#F5C518', title: 'NUEVA SANCIÓN', sub: 'Registro público de sanciones', pills: [['REGISTRO PÚBLICO']] },
  ban: { accent: '#EF4444', title: 'BANEO', sub: 'Expulsado del servidor', pills: [['REGISTRO PÚBLICO']] },
  autoSanction: { accent: '#EF4444', title: 'SANCIÓN AUTOMÁTICA', sub: 'Aplicada por el sistema de seguridad', pills: [['SISTEMA DE SEGURIDAD', '#3B82F6']] },
  report: { accent: '#EF4444', title: 'NUEVO REPORTE', sub: 'Pendiente de revisión por el staff', pills: [['PRIVADO', '#3B82F6'], ['PENDIENTE', '#F5A524']] },
  reportsPanel: { accent: '#EF4444', title: 'REPORTES', sub: '¿Has visto algo que no está bien? Avísanos', pills: [['100% PRIVADO', '#22C55E'], ['RESPUESTA DEL STAFF']] },
  nuke: { accent: '#EF4444', title: 'ANTINUKE ACTIVADO', sub: 'Alguien intentaba destrozar el servidor', pills: [['NEUTRALIZADO', '#22C55E'], ['STAFF AVISADO']], hazard: true },
  botBlocked: { accent: '#EF4444', title: 'BOT NO AUTORIZADO', sub: 'Añadido por alguien que no es de confianza', pills: [['EXPULSADO', '#EF4444'], ['AUTOMÁTICO']] },
  blacklist: { accent: '#EF4444', title: 'LISTA NEGRA GLOBAL', sub: 'Quien ataca un servidor no entra en los demás', pills: [['BLOQUEADO', '#EF4444'], ['TODOS LOS SERVIDORES']], hazard: true },
  perm: { accent: '#F97316', title: 'PERMISOS BLOQUEADOS', sub: 'Permisos peligrosos dados sin autorización', pills: [['DESHECHO', '#22C55E'], ['AUTOMÁTICO']] },
  serverGuard: { accent: '#F97316', title: 'AJUSTES PROTEGIDOS', sub: 'Cambio en el servidor sin autorización', pills: [['RESTAURADO', '#22C55E'], ['AUTOMÁTICO']] },
  impostor: { accent: '#A855F7', title: 'SUPLANTACIÓN', sub: 'Alguien se hace pasar por el staff', pills: [['IDENTIDAD FALSA', '#A855F7'], ['NEUTRALIZADO', '#22C55E']] },
  newAccount: { accent: '#EAB308', title: 'CUENTA DEMASIADO NUEVA', sub: 'Posible multicuenta o troll', pills: [['EXPULSADA', '#EAB308'], ['AUTOMÁTICO']] },
  restored: { accent: '#22C55E', title: 'SERVIDOR RECUPERADO', sub: 'Canales y roles de vuelta en su sitio', pills: [['COPIA DE SEGURIDAD', '#22C55E'], ['AUTOMÁTICO']] },
  drill: { accent: '#22C55E', title: 'SIMULACRO DE ATAQUE', sub: '12 ataques contra tu servidor', pills: [['ASTRIX SECURITY']] },
  mind: { accent: '#A855F7', title: 'LA MENTE DE ASTRIX', sub: 'Lo ha visto, lo ha investigado y ha decidido', pills: [['PIENSA SOLA', '#A855F7'], ['SE PUEDE DESHACER']] },
  scan: { accent: '#22C55E', title: 'ESCÁNER DE SEGURIDAD', sub: 'Revisión completa del servidor', pills: [['ASTRIX SECURITY']] },
};

const cache = new Map();

/** Escena 3D de cada aviso. */
const SCENE = {
  trap: 'trap', trapHit: 'siren', threatHigh: 'threat', threatMedium: 'threat', threatLow: 'trap', raid: 'locked', locked: 'locked', unlocked: 'unlocked',
  sanction: 'scales', ban: 'ban', autoSanction: 'robot', report: 'siren', reportsPanel: 'siren', nuke: 'bomb', botBlocked: 'robot', blacklist: 'ban', perm: 'perm',
  serverGuard: 'gear', impostor: 'mask', newAccount: 'hourglass', scan: 'scan', mind: 'scan', drill: 'bomb', restored: 'unlocked',
};

function draw(kind, opts) {
  const theme = THEMES[kind] || THEMES.threatHigh;
  const t = { ...theme, ...opts };
  return sceneBanner({
    scene: SCENE[kind] || 'threat',
    title: t.title,
    subtitle: t.sub,
    label: t.label,
    eyebrow: t.code,
    accent: t.accent,
    pills: t.pills,
    hazard: t.hazard,
    security: true,
  });
}

/** Banner como Buffer JPEG (o null si no hay canvas). `opts` puede cambiar accent, title, sub o pills. */
async function securityCard(kind, opts = {}) {
  const key = `${kind}|${JSON.stringify(opts)}`;
  if (cache.has(key)) return cache.get(key);
  let buf = null;
  try { buf = await draw(kind, opts); } catch (err) { console.error('[securityCard]', err?.message); buf = null; }
  if (cache.size > (process.env.VERCEL ? 60 : 12)) cache.delete(cache.keys().next().value);
  cache.set(key, buf);
  return buf;
}

/**
 * Lo necesario para adjuntar el banner a un mensaje.
 * Devuelve { name, url, rest: {name,data}, file: {attachment,name} } o null.
 */
async function securityAttachment(kind, opts = {}) {
  const buf = await securityCard(kind, opts);
  if (!buf) return null;
  const name = `astrix-${kind.toLowerCase()}.jpg`;
  return { name, url: `attachment://${name}`, rest: { name, data: buf }, file: { attachment: buf, name } };
}

module.exports = { securityCard, securityAttachment, THEMES };
