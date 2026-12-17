/** Documentación de roleplay: DNI, carnet de conducir y licencia de armas. */
const crypto = require('crypto');
const { AttachmentBuilder, MessageFlags } = require('discord.js');
const db = require('../../database');
const { getConfig } = require('../../config');
const { makeEmbed, reply } = require('../utils/embeds');
const { sendLog, buildModal, getModalValue } = require('../utils/helpers');
const { canUse } = require('../utils/permissions');
const { parseDate, isoToEs, todayIn, addDaysIso } = require('../utils/time');
const { documentCard } = require('../utils/images');
const { dniCard, carnetCard } = require('../utils/rpCards');

const DNI_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';
const TYPE_NAMES = { dni: 'DNI', carnet: 'Carnet de conducir', armas: 'Licencia de armas' };
const NATIONALITIES = {
  espanola: 'ESP', espanol: 'ESP', espana: 'ESP', esp: 'ESP', francesa: 'FRA', frances: 'FRA', italiana: 'ITA', italiano: 'ITA',
  portuguesa: 'PRT', portugues: 'PRT', alemana: 'DEU', aleman: 'DEU', britanica: 'GBR', britanico: 'GBR', inglesa: 'GBR', ingles: 'GBR',
  marroqui: 'MAR', argentina: 'ARG', argentino: 'ARG', mexicana: 'MEX', mexicano: 'MEX', colombiana: 'COL', colombiano: 'COL',
  venezolana: 'VEN', venezolano: 'VEN', chilena: 'CHL', chileno: 'CHL', peruana: 'PER', peruano: 'PER', ecuatoriana: 'ECU', ecuatoriano: 'ECU',
  rumana: 'ROU', rumano: 'ROU', estadounidense: 'USA', americana: 'USA', americano: 'USA', rusa: 'RUS', ruso: 'RUS', china: 'CHN', chino: 'CHN',
};

function nationalityCode(input) {
  const k = String(input || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (NATIONALITIES[k]) return NATIONALITIES[k];
  return k.replace(/[^a-z]/g, '').slice(0, 3).toUpperCase() || 'ESP';
}

async function getDoc(guildId, userId, type) {
  const r = (await db.get('SELECT * FROM documents WHERE guild_id = ? AND user_id = ? AND type = ?', guildId, userId, type));
  if (!r) return null;
  return { ...r, data: JSON.parse(r.data) };
}

async function saveDoc(guildId, userId, type, number, data, issuedBy, status = 'valido') {
  const now = Date.now();
  (await db.run(`INSERT INTO documents (guild_id, user_id, type, number, data, status, issued_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id, type) DO UPDATE SET number = excluded.number, data = excluded.data, status = excluded.status, issued_by = excluded.issued_by, updated_at = excluded.updated_at`, guildId, userId, type, number, JSON.stringify(data), status, issuedBy, now, now));
  return await getDoc(guildId, userId, type);
}

async function updateDoc(guildId, userId, type, patch) {
  const doc = await getDoc(guildId, userId, type);
  if (!doc) return null;
  const data = { ...doc.data, ...(patch.data || {}) };
  (await db.run('UPDATE documents SET data = ?, status = ?, updated_at = ? WHERE guild_id = ? AND user_id = ? AND type = ?', JSON.stringify(data), patch.status || doc.status, Date.now(), guildId, userId, type));
  return await getDoc(guildId, userId, type);
}

async function deleteDoc(guildId, userId, type) {
  return (await db.run('DELETE FROM documents WHERE guild_id = ? AND user_id = ? AND type = ?', guildId, userId, type)).changes > 0;
}

async function listDocs(guildId, type) {
  return (await db.all(`SELECT * FROM documents WHERE guild_id = ? ${type ? 'AND type = ?' : ''} ORDER BY updated_at DESC`, ...(type ? [guildId, type] : [guildId])))
    .map((r) => ({ ...r, data: JSON.parse(r.data) }));
}

async function uniqueDniNumber(guildId) {
  for (let i = 0; i < 50; i++) {
    const n = crypto.randomInt(10_000_000, 99_999_999);
    const num = `${n}${DNI_LETTERS[n % 23]}`;
    if (!(await db.get("SELECT 1 FROM documents WHERE guild_id = ? AND type = 'dni' AND number = ?", guildId, num))) return num;
  }
  return `${Date.now()}`.slice(-8) + 'X';
}

const randLetters = (n) => Array.from({ length: n }, () => 'ABCDEFGHJKLMNPRSTUVWXYZ'[crypto.randomInt(23)]).join('');
const randDigits = (n) => Array.from({ length: n }, () => crypto.randomInt(10)).join('');

function isIssuer(member, cfg) {
  return canUse(member, cfg, cfg.documents.issuerRoles, 'admin');
}

function signatureOf(d) {
  const first = String(d.nombre || '').trim().charAt(0).toUpperCase();
  const surname = String(d.apellidos || '').trim().split(/\s+/)[0] || '';
  return `${first ? `${first}. ` : ''}${surname.charAt(0).toUpperCase()}${surname.slice(1).toLowerCase()}`;
}

// ───────────────────────── RENDER ─────────────────────────
async function renderDoc(guild, member, doc) {
  const cfg = getConfig(guild.id);
  const c = cfg.documents;
  const d = doc.data;
  const user = member?.user || await guild.client.users.fetch(doc.user_id).catch(() => null);
  const photoUrl = user?.displayAvatarURL({ extension: 'png', size: 512 });
  const serverName = cfg.general.serverName || guild.name;
  let buffer = null;

  try {
    if (doc.type === 'dni') {
      const [s1, ...rest] = String(d.apellidos || '').trim().split(/\s+/);
      buffer = await dniCard({
        watermarkUrl: c.watermarkUrl, serverName, number: doc.number, surname1: s1 || '', surname2: rest.join(' '), name: d.nombre,
        sex: d.sexo, nationality: d.nacionalidad, birth: d.nacimiento, support: d.soporte, expiry: d.validez, can: d.can,
        signature: signatureOf(d), photoUrl, status: doc.status,
      });
    } else if (doc.type === 'carnet') {
      buffer = await carnetCard({
        watermarkUrl: c.watermarkUrl, serverName, city: serverName.replace(/\s+RP$/i, '').split(/\s+/)[0], surnames: d.apellidos, name: d.nombre,
        birth: d.nacimiento, issued: d.expedicion, expiry: d.validez, authority: d.autoridad || c.carnetAuthority, number: doc.number,
        categories: d.categorias || [], points: d.puntos, signature: signatureOf(d), photoUrl, status: doc.status,
      });
    } else {
      buffer = await documentCard({
        kind: 'armas', accent: c.cardColor, title: 'Licencia de armas', subtitle: `${serverName} · Roleplay`, issuer: c.issuerName || `Ayuntamiento de ${serverName}`, emblem: serverName,
        number: doc.number, signature: signatureOf(d), photoUrl, status: doc.status, badge: d.tipo,
        fields: [
          { label: 'Apellidos', value: d.apellidos, wide: true },
          { label: 'Nombre', value: d.nombre, wide: true },
          { label: 'Tipo de licencia', value: d.tipo, wide: true },
          { label: 'DNI', value: d.dni, mono: true },
          { label: 'Nº de licencia', value: doc.number, mono: true },
          { label: 'Expedición', value: isoToEs(d.expedicion) },
          { label: 'Válida hasta', value: isoToEs(d.validez) },
        ],
        mrz: [`WL${doc.number.replace(/[^A-Z0-9]/gi, '')}<<${String(d.dni || '').replace(/[^A-Z0-9]/gi, '')}`.padEnd(40, '<')],
      });
    }
  } catch (err) {
    console.error('[documentos] render', err?.message);
  }

  const statusTxt = doc.status === 'valido' ? '🟢 Válido' : doc.status === 'suspendido' ? '🟠 Suspendido' : '🔴 Retirado';
  const fields = doc.type === 'dni'
    ? [
      { name: 'Nombre', value: `${d.nombre} ${d.apellidos}`, inline: true },
      { name: 'Nº DNI', value: `\`${doc.number}\``, inline: true },
      { name: 'Nacimiento', value: isoToEs(d.nacimiento), inline: true },
      { name: 'Sexo', value: d.sexo, inline: true },
      { name: 'Nacionalidad', value: d.nacionalidad, inline: true },
      { name: 'Validez', value: isoToEs(d.validez), inline: true },
    ]
    : doc.type === 'carnet'
      ? [
        { name: 'Titular', value: `${d.nombre} ${d.apellidos}`, inline: true },
        { name: 'Categorías', value: (d.categorias || []).join(', ') || '—', inline: true },
        { name: 'Puntos', value: `${d.puntos}`, inline: true },
        { name: 'Estado', value: statusTxt, inline: true },
      ]
      : [
        { name: 'Titular', value: `${d.nombre} ${d.apellidos}`, inline: true },
        { name: 'Tipo', value: d.tipo, inline: true },
        { name: 'Nº licencia', value: `\`${doc.number}\``, inline: true },
        { name: 'Estado', value: statusTxt, inline: true },
      ];
  const embed = makeEmbed(cfg, {
    title: `🪪 ${TYPE_NAMES[doc.type]} de ${d.nombre} ${d.apellidos}`,
    color: doc.type === 'carnet' ? '#BE185D' : doc.type === 'armas' ? '#166534' : c.cardColor,
    image: buffer ? 'attachment://documento.png' : null,
    fields: buffer ? [] : fields,
    description: buffer ? `Titular: <@${doc.user_id}> · Estado: ${statusTxt}` : undefined,
  });
  return { embeds: [embed], files: buffer ? [new AttachmentBuilder(buffer, { name: 'documento.png' })] : [] };
}

async function logDoc(guild, text, color) {
  const cfg = getConfig(guild.id);
  await sendLog(guild, cfg.documents.logChannel, { embeds: [makeEmbed(cfg, { title: '🪪 Documentación', description: text, color })] });
}

// ───────────────────────── DNI ─────────────────────────
function dniModal(targetId) {
  return buildModal(`doc:dni:${targetId}`, 'Crear DNI', [
    { id: 'discordId', label: 'ID de Discord', description: 'De quién es el DNI (ya viene puesta la tuya)', placeholder: '123456789012345678', min: 17, max: 25, value: targetId },
    { id: 'nombreCompleto', label: 'Nombre y apellidos del personaje', placeholder: 'Ej: Lafu Rockstar Rollies', min: 5, max: 60 },
    { id: 'edad', label: 'Edad', placeholder: 'Ej: 24', min: 1, max: 3 },
    { id: 'nacionalidad', label: 'Nacionalidad', placeholder: 'Española', max: 30, value: 'Española' },
    {
      id: 'sexo', label: 'Sexo', type: 'select', options: [
        { label: 'Masculino', value: 'M' }, { label: 'Femenino', value: 'F' }, { label: 'Otro', value: 'X' },
      ],
    },
  ]);
}

/** Fecha de nacimiento para una edad: siempre da esa edad exacta hoy (día al azar dentro del año). */
function ageOn(today, birth) {
  const [ty, tm, td] = today.split('-').map(Number);
  const [by, bm, bd] = birth.split('-').map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

function birthForAge(today, age) {
  const [y, m, d] = today.split('-').map(Number);
  const back = `${y - age}-${String(m).padStart(2, '0')}-${String(m === 2 && d === 29 ? 28 : d).padStart(2, '0')}`;
  return addDaysIso(back, -(1 + crypto.randomInt(364)));
}

/** Formulario del DNI enviado (el de la ventana emergente). */
async function handleDniModal(interaction, legacyTargetId) {
  const rawId = getModalValue(interaction, 'discordId');
  const full = getModalValue(interaction, 'nombreCompleto').replace(/\s+/g, ' ').trim();
  if (full) {
    const words = full.split(' ');
    if (words.length < 2) return reply.error(interaction, 'Pon el **nombre y al menos un apellido** del personaje (ej: *Lafu Rockstar*).');
    const edadTxt = getModalValue(interaction, 'edad');
    return issueDni(interaction, {
      targetRaw: rawId || legacyTargetId,
      nombre: words[0],
      apellidos: words.slice(1).join(' '),
      edad: /^\s*\d{1,3}\s*(años)?\s*$/i.test(edadTxt) ? Number(edadTxt.replace(/\D/g, '')) : NaN,
      sexo: getModalValue(interaction, 'sexo'),
      nacionalidad: getModalValue(interaction, 'nacionalidad'),
    });
  }
  // Formulario antiguo (por si alguien lo tenía abierto al actualizar el bot)
  return issueDni(interaction, {
    targetRaw: legacyTargetId,
    nombre: getModalValue(interaction, 'nombre'),
    apellidos: getModalValue(interaction, 'apellidos'),
    fecha: getModalValue(interaction, 'nacimiento'),
    sexo: getModalValue(interaction, 'sexo'),
    nacionalidad: getModalValue(interaction, 'nacionalidad'),
  });
}

/**
 * Crea un DNI (desde /dni crear con sus opciones o desde el formulario).
 * f: { targetRaw (ID o mención; vacío = quien lo pide), nombre, apellidos, edad?, fecha? (dd/mm/aaaa), sexo, nacionalidad }
 */
async function issueDni(interaction, f) {
  const cfg = getConfig(interaction.guildId);
  if (!cfg.documents.enabled) return reply.error(interaction, 'La documentación está desactivada en este servidor. Un administrador la puede activar en el panel del bot: **Documentación → Activado**.');
  const raw = String(f.targetRaw || interaction.user.id);
  const targetId = raw.match(/\d{17,21}/)?.[0] || '';
  if (!/^\d{17,21}$/.test(targetId)) return reply.error(interaction, 'La **ID de Discord** no es válida. Es un número de 17-20 cifras (clic derecho en el usuario → Copiar ID).');
  const self = targetId === interaction.user.id;
  const issuer = isIssuer(interaction.member, cfg);
  if (!self && !issuer) return reply.error(interaction, 'Solo puedes crear **tu** DNI. Las autoridades pueden crear el de otros.');
  if (self && !cfg.documents.dniSelfCreate && !issuer) return reply.error(interaction, 'El DNI lo tiene que expedir una autoridad. Abre un ticket o acude al ayuntamiento en rol.');
  if (!self) {
    const member = await interaction.guild.members.fetch(targetId).catch(() => null);
    if (!member) return reply.error(interaction, 'Esa ID de Discord no es de nadie de este servidor.');
    if (member.user.bot) return reply.error(interaction, 'Los bots no tienen DNI. 🤖');
  }
  if (await getDoc(interaction.guildId, targetId, 'dni')) return reply.error(interaction, self ? 'Ya tienes DNI. Míralo con `/dni ver`.' : `<@${targetId}> ya tiene DNI.`);

  const nombre = String(f.nombre || '').replace(/\s+/g, ' ').trim();
  const apellidos = String(f.apellidos || '').replace(/\s+/g, ' ').trim();
  if (!/^[\p{L}' -]{2,30}$/u.test(nombre) || !/^[\p{L}' -]{2,40}$/u.test(apellidos)) return reply.error(interaction, 'El nombre y los apellidos solo pueden tener letras (nombre de 2 a 30 y apellidos de 2 a 40).');
  const today = todayIn(cfg.general.timezone);
  const hasAge = f.edad !== undefined && f.edad !== null;
  if (hasAge && (!Number.isInteger(f.edad) || f.edad < 14 || f.edad > 99)) return reply.error(interaction, 'La **edad** tiene que ser un número entre 14 y 99.');
  let nacimiento;
  if (f.fecha) {
    nacimiento = parseDate(f.fecha);
    if (!nacimiento || nacimiento >= today || nacimiento < '1900-01-01') return reply.error(interaction, 'La **fecha de nacimiento** no es válida. Usa el formato **dd/mm/aaaa** (ej: 10/03/2002).');
    const real = ageOn(today, nacimiento);
    if (hasAge && real !== f.edad) return reply.error(interaction, `La fecha de nacimiento (${isoToEs(nacimiento)}) da **${real} años**, pero has puesto **${f.edad}**. Corrige una de las dos (o deja la fecha vacía).`);
    if (real < 14) return reply.error(interaction, 'El personaje tiene que tener al menos 14 años.');
  } else if (hasAge) nacimiento = birthForAge(today, f.edad);
  else return reply.error(interaction, 'Pon la **edad** del personaje.');
  const sexo = ['M', 'F', 'X'].includes(f.sexo) ? f.sexo : 'M';
  const nacionalidad = nationalityCode(f.nacionalidad || 'Española');

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const number = await uniqueDniNumber(interaction.guildId);
  const data = {
    nombre, apellidos, nacimiento, sexo, nacionalidad,
    soporte: `${randLetters(3)}${randDigits(6)}`,
    can: randDigits(6),
    expedicion: today,
    validez: addDaysIso(today, Math.round(cfg.documents.dniValidityYears * 365.25)),
  };
  const doc = await saveDoc(interaction.guildId, targetId, 'dni', number, data, interaction.user.id);
  await logDoc(interaction.guild, `🆕 DNI \`${number}\` creado para <@${targetId}> (${nombre} ${apellidos}) por <@${interaction.user.id}>.`, '#22C55E');
  // A la PDA (si está conectada): al entrar allí con Discord ya lo tiene, con el mismo número
  const target = targetId === interaction.user.id ? interaction.user : await interaction.client.users.fetch(targetId).catch(() => null);
  const sent = await require('./pda').sendDni(interaction.guildId, doc, target);
  const pdaLine = !sent ? ''
    : sent.status === 'creado' || sent.status === 'actualizado' ? `\n📱 También está en la **PDA** (DNI \`${sent.dni}\`): ${self ? 'entra' : 'que entre'} con Discord y ya lo ${self ? 'tienes' : 'tiene'}.`
      : sent.status === 'ya-tenia' ? `\n📱 En la **PDA** ya ${self ? 'tenías' : 'tenía'} un DNI completo (\`${sent.dni}\`): no se ha cambiado.`
        : sent.status === 'bloqueado' ? '' : '\n⚠️ No se pudo mandar a la PDA ahora; se puede reenviar desde el panel (PDA → Enviar todos los DNI).';
  const payload = await renderDoc(interaction.guild, null, doc);
  return interaction.editReply({ content: `✅ ¡DNI creado! Puedes enseñarlo con \`/dni ver publico:True\`.${pdaLine}`, ...payload });
}

// ───────────────────────── CARNET / ARMAS ─────────────────────────
async function issueCarnet({ guild, issuer, targetId, categories }) {
  const cfg = getConfig(guild.id);
  const dni = await getDoc(guild.id, targetId, 'dni');
  if (!dni) throw new Error('Esa persona no tiene DNI. Primero debe crearlo con `/dni crear`.');
  const today = todayIn(cfg.general.timezone);
  const existing = await getDoc(guild.id, targetId, 'carnet');
  const cats = existing ? [...new Set([...(existing.data.categorias || []), ...categories])] : categories;
  const order = cfg.documents.carnetTypes;
  cats.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const data = {
    nombre: dni.data.nombre, apellidos: dni.data.apellidos, nacimiento: dni.data.nacimiento, dni: dni.number,
    categorias: cats,
    puntos: existing && existing.status === 'valido' ? existing.data.puntos : cfg.documents.carnetPoints,
    expedicion: existing?.data.expedicion && existing.status === 'valido' ? existing.data.expedicion : today,
    validez: addDaysIso(today, Math.round(cfg.documents.carnetValidityYears * 365.25)),
    autoridad: cfg.documents.carnetAuthority,
  };
  const doc = await saveDoc(guild.id, targetId, 'carnet', dni.number, data, issuer.id, 'valido');
  await logDoc(guild, `🚗 Carnet de conducir (${cats.join(', ')}) expedido a <@${targetId}> por <@${issuer.id}>.`, '#BE185D');
  return doc;
}

async function issueArmas({ guild, issuer, targetId, tipo }) {
  const cfg = getConfig(guild.id);
  const dni = await getDoc(guild.id, targetId, 'dni');
  if (!dni) throw new Error('Esa persona no tiene DNI. Primero debe crearlo con `/dni crear`.');
  const today = todayIn(cfg.general.timezone);
  const number = `LA-${randDigits(6)}`;
  const data = {
    nombre: dni.data.nombre, apellidos: dni.data.apellidos, nacimiento: dni.data.nacimiento, dni: dni.number,
    tipo, expedicion: today, validez: addDaysIso(today, 5 * 365),
  };
  const doc = await saveDoc(guild.id, targetId, 'armas', number, data, issuer.id, 'valido');
  await logDoc(guild, `🔫 Licencia de armas (${tipo}) expedida a <@${targetId}> por <@${issuer.id}>.`, '#166534');
  return doc;
}

async function handle(interaction, action, args) {
  if (action === 'dni') return handleDniModal(interaction, args[0]);
  return null;
}

module.exports = {
  TYPE_NAMES,
  getDoc,
  saveDoc,
  updateDoc,
  deleteDoc,
  listDocs,
  renderDoc,
  logDoc,
  isIssuer,
  dniModal,
  issueDni,
  issueCarnet,
  issueArmas,
  components: { doc: handle },
};
