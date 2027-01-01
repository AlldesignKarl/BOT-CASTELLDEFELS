/**
 * Plantillas de servidor (ASTRIX Premium): qué roles, categorías y canales lleva cada una.
 *
 * Roles:    [clave, nombre, color, permisos (alta | mod | sop | null), separado en la lista, en qué versión llegó]
 *           Sin emoji (el nombre empieza por un espacio) son rayas para separar la lista de roles.
 * Canales:  '#' texto · '!' texto donde solo publica el staff · '~' voz · '^' voz donde solo entra el staff
 *           (a los demás los mueven ellos).  Con '|' va la descripción, o el máximo de gente si es de voz.
 *           En los de solo staff, tras otro '|', los roles que además pueden escribir.
 * Categoría con `see`: solo la ven esos roles (más el dueño y la administración).
 * `since`: en qué versión llegó; `add`: canales que ganó una categoría que ya existía.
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
/** Canal trampa: lo llevan todas las plantillas, arriba del todo y con el mismo nombre (así lo pidió el dueño del bot). */
const TRAP_NAME = '🍯 𝗛𝗢𝗡𝗘𝗬𝗣𝗢𝗧';
const trapCat = (since) => ({ since, name: '🍯 HONEYPOT', ch: [`#${TRAP_NAME}|⛔ Canal trampa: NO escribas aquí. Quien escriba será sancionado automáticamente.`] });
/** Zona para relajarse: dos de texto y cuatro de voz. */
const chill = (...extra) => ({ since: 2, name: '🌙 ZONA CHILL', ch: ['#🌙 chat-chill|Para hablar tranquilos, sin prisas', '#🎶 recomienda-música|Pasa lo que estás escuchando', ...extra, '~🌙 Chill 1', '~🌊 Chill 2', '~🎧 Lofi y música', '~🔥 Hoguera'] });
const USE = {
  'logs.channel': '🗂️ registros', 'security.alertChannel': '🚨 alertas-seguridad', 'welcome.channel': '🛬 bienvenidas', 'goodbye.channel': '🛫 despedidas',
  'suggestions.channel': '💡 sugerencias', 'tickets.panelChannel': '🎫✨ abrir-ticket', 'rules.channel': '📜 normas', 'verification.channel': '✅ verificación',
  'logs.modChannel': '🔨 registro-moderación', 'logs.memberChannel': '🚪 entradas-y-salidas', 'tickets.logChannel': '🎫 registro-tickets', 'voice.channel': '🔊 registro-voz',
  'exams.channel': '📊 notas-oposiciones',
  'honeypot.channel': TRAP_NAME, // canal trampa: se enciende solo al acabar de montar
};

/** Otros nombres del mismo canal. */
const ALSO = { '📜 normativa': 'rules.channel', '👀 logs': 'logs.channel' };
/** Cómo se llamaba antes: en un servidor ya montado no se vuelve a crear por haber cambiado de emoji o de nombre. */
const WAS = {
  [TRAP_NAME]: '🚫 no-escribir',
  '📜 normativa': '📜 normas', '👀 logs': '🗂️ registros', '🌆 ESCENAS': '🎬 ESCENAS', '👾 chat-chill': '🌙 chat-chill', '👾 Chill 1': '🌙 Chill 1', '👾 Chill 2': '🌊 Chill 2',
  '👾 Chill 3': '🎧 Lofi y música', '👾 Chill 4': '🔥 Hoguera', ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`🌆 Escena ${i + 1}`, `🎬 Escena ${i + 1}`])),
};

/** Además de moderación y soporte: quién es del equipo (entra en los canales del staff y ASTRIX lo trata como tal). */
const TEAM = { mod: ['mod', 'dirEje', 'dirAdm', 'modJefe'], sop: ['soporte', 'dirAdmP', 'encSoporte', 'soporteP'] };
const CORPS = [
  ['cnp', '🚓', 'CNP', '#3498DB'], ['pmm', '🚔', 'PMM', '#1ABC9C'], ['gc', '💂', 'GC', '#2ECC71'], ['summa', '🚑', 'SUMMA', '#95A5A6'],
  ['bomb', '🚒', 'bomberos', '#E74C3C'], ['pc', '🚚', 'protección civil', '#E67E22'], ['cons', '🛻', 'conservación', '#F1C40F'], ['fae', '🪖', 'FAE', '#65A30D'],
];
const corps = (...ks) => ks.flatMap((k) => [`j_${k}`, `m_${k}`]);
const line = (key, text) => [key, ` ───── ${text} ─────`, '#2B2D31', null, false, 5];
/** Roles de la plantilla de rol, del más alto al más bajo. Los que no llevan versión son los de siempre. */
const RP_ROLES = [
  ['fundador', '👑 Fundador', '#E6B422', 'alta', true, 5], ['cofundador', '🤝 Co-fundador', '#1E90FF', 'alta', true, 5], STAFF[0], ['codueno', '🌐 Co-dueño', '#9B7BFF', 'alta', true, 5],
  ['fundacion', '🏛️ Fundación', '#0E86D4', null, true, 5], ['manager', '♨️ Manager', '#C1121F', 'alta', true, 5], STAFF[1], ['dev', '🧪 Developer', '#2D9C5A', null, true, 5],
  line('l_staff', 'STAFF'),
  ['dirEje', '💼 Director ejecutivo', '#7B3F00', 'mod', true, 5], ['dirAdm', '💎 Director administrativo', '#0EA5E9', 'mod', true, 5], ['dirAdmP', '💎 Director administrativo en prácticas', '#38A3D9', 'sop', true, 5],
  ['modJefe', '🔧 Moderador jefe', '#71368A', 'mod', true, 5], STAFF[2], ['encSoporte', '🦺 Encargado de soporte', '#FF8C00', 'sop', true, 5], STAFF[3], ['soporteP', '🦺 Soporte en prácticas', '#FFB347', null, true, 5],
  ['equipo', '🛡️ Equipo administrativo', '#3498DB', null, false, 5], ['tickets', '🎫 Permiso tickets', '#F1C40F', null, false, 5],
  line('l_enc', 'ENCARGADOS'),
  ['encAper', '🚪 Encargado de aperturas', '#3498DB', null, true, 5], ['encLegal', '🚨 Encargado facciones legales', '#2ECC71', null, true, 5], ['eqLegal', '🚨 Equipo facciones legales', '#2ECC71', null, true, 5],
  ['encIlegal', '⛓️ Encargado facciones ilegales', '#992D22', null, true, 5], ['eqIlegal', '⛓️ Equipo facciones ilegales', '#992D22', null, true, 5],
  ['encDis', '🎨 Encargado de diseño', '#206694', null, true, 5], ['disen', '🎨 Diseñadores', '#206694', null, true, 5],
  ['encEco', '💰 Encargado de economía', '#D4A017', null, true, 7], ['encEmp', '🏢 Encargado de empresas', '#0F766E', null, true, 7], ['nego', '🕊️ Negociador', '#7DD3FC', null, true, 7],
  line('l_corp', 'CORPORACIONES'),
  ['jefe', '⭐ Jefe de facción', '#F59E0B', null, true],
  ...CORPS.flatMap(([k, e, n, c]) => [[`j_${k}`, `${e} Jefatura ${n}`, c, null, true, 5], [`m_${k}`, `${e} Miembro ${n}`, c, null, true, 5]]),
  ['policia', '🚓 Policía', '#2F6BFF', null, true], ['sheriff', '🤠 Sheriff', '#B45309', null, true], ['bomberos', '🚒 Bomberos', '#EF4444', null, true], ['ems', '🚑 Sanitarios', '#EC4899', null, true],
  ['obras', '🚧 Obras públicas', '#F97316', null, true], ['mecanico', '🔧 Mecánicos', '#94A3B8', null, true], ['banda', '🥷 Bandas', '#A855F7', null, true],
  ['jefeIl', '☠️ Jefe de facción ilegal', '#7F1D1D', null, true, 7], ['mafia', '🕴️ Mafia', '#B91C1C', null, true, 7], ['cartel', '💀 Cártel', '#CA8A04', null, true, 7], ['moteros', '🏍️ Moteros', '#78716C', null, true, 7],
  [...line('l_gob', 'GOBIERNO Y JUSTICIA').slice(0, 5), 7],
  ['presi', '🏛️ Presidente del Gobierno', '#1D4ED8', null, true, 7], ['ministro', '📜 Ministro', '#3B82F6', null, true, 7], ['func', '🗂️ Funcionario', '#93C5FD', null, true, 7],
  ['juez', '⚖️ Juez', '#7E22CE', null, true, 7], ['fiscal', '📕 Fiscal', '#BE185D', null, true, 7], ['abogado', '💼 Abogado', '#A16207', null, true, 7],
  ['empresa', '🏢 Empresario', '#0D9488', null, true, 7], ['empleado', '👷 Empleado', '#5EEAD4', null, true, 7],
  line('l_ciu', 'CIUDADANÍA'),
  ['verif', '✅ Verificado', '#22C55E', null, false, 5], ['whitelist', '🪪 Whitelist', '#14B8A6', null, false], ['civil', '🏙️ Ciudadano', '#CBD5E1', null, true], ['impuestos', '💶 Impuestos', '#3F6212', null, false, 5],
  ['pj1', '👱 PJ-1', '#71368A', null, false, 5], ['pj2', '👱 PJ-2', '#71368A', null, false, 5], ['pj3', '👱 PJ-3', '#71368A', null, false, 5], ['pj4', '🕵️ PJ-4 (solo staff)', '#992D22', null, false, 5],
  ['bots', '🤖 Bot', '#22D3EE', null, true, 5], ['noverif', '❌ No verificado', '#FF0000', null, false, 5],
  line('l_perm', 'PERMISOS Y LLAVES'),
  ['vElec', '🚙 Permiso vehículos eléctricos', '#F8FAFC', null, false, 5], ['vDep', '🏎️ Permiso vehículos deportivos', '#F8FAFC', null, false, 5], ['vQuad', '🚗 Permiso quads', '#F8FAFC', null, false, 5],
  ...[1, 2, 3, 4].map((n) => [`llave${n}`, `🔑 Llave oficina ${n}`, '#F1C40F', null, false, 5]),
  ['avisos', '🔔 Avisos de apertura', '#64748B', null, false],
];

/** Plantilla de negocio. «dirEje» es la clave de quien dirige al staff: así ASTRIX trata a gerencia como moderación (ver TEAM). */
const BIZ_ROLES = [
  STAFF[0], ['socio', '🤝 Socio', '#E6B422', 'alta', true], STAFF[1], ['dirEje', '💼 Gerente', '#7C3AED', 'mod', true],
  line('l_staff', 'EQUIPO'),
  STAFF[2], STAFF[3], ['soporteP', '🦺 Soporte en prácticas', '#FFB347', null, true],
  ['dev', '💻 Desarrollo', '#2D9C5A', null, true], ['disen', '🎨 Diseño', '#EC4899', null, true], ['ventas', '🛒 Ventas', '#F97316', null, true],
  ['factu', '💶 Facturación', '#65A30D', null, true], ['marketing', '📈 Marketing', '#0EA5E9', null, true],
  line('l_cli', 'CLIENTES'),
  ['vip', '💎 Cliente VIP', '#A855F7', null, true], ['cliente', '🛍️ Cliente', '#14B8A6', null, true], ['partner', '🌐 Partner', '#38BDF8', null, true], ['beta', '🧪 Beta tester', '#94A3B8', null, false],
  ['verif', '✅ Verificado', '#22C55E', null, false],
  line('l_avi', 'AVISOS'),
  ['avNov', '🔔 Novedades', '#CBD5E1', null, false], ['avOfe', '🔥 Ofertas', '#CBD5E1', null, false], ['avEst', '🟢 Estado del servicio', '#CBD5E1', null, false],
];
/** Tipos de ticket que se ponen al montarla, si el servidor aún tenía los de serie. [clave, emoji, nombre, descripción, roles que lo atienden, solo ellos, mensaje] */
const ALTA = ['dueno', 'socio', 'admin'];
const BIZ_TICKETS = [
  ['comprar', '🛒', 'Comprar o contratar', 'Quiero uno de vuestros servicios', ['ventas'], false, 'Hola {user}, gracias por tu interés. Dinos qué quieres comprar y te decimos el precio, el plazo y cómo pagar.'],
  ['presupuesto', '🧾', 'Presupuesto a medida', 'Algo especial, hecho para ti', ['ventas'], false, 'Hola {user}. Cuéntanos qué necesitas, para cuándo y tu presupuesto aproximado. Si tienes ejemplos, mándalos aquí.'],
  ['soporte', '🔨', 'Soporte técnico', 'Ayuda con algo que ya tienes', [], false, 'Hola {user}. Explica qué te pasa, desde cuándo, y adjunta una captura. No mandes nunca contraseñas ni claves.'],
  ['errores', '🐞', 'Reportar un error', 'Algo no funciona como debería', ['dev'], false, 'Hola {user}. Dinos qué hacías, qué esperabas y qué ha pasado. Una captura o un vídeo ayudan mucho.'],
  ['pagos', '💶', 'Pagos y facturas', 'Cobros, facturas y devoluciones', [...ALTA, 'factu'], true, 'Hola {user}. Dinos qué compraste, cuándo y cuál es el problema. No mandes nunca los datos de tu tarjeta.'],
  ['alianzas', '🤝', 'Alianzas y colaboraciones', 'Proponer algo juntos', ['marketing'], false, 'Hola {user}. Háblanos de tu proyecto, cuánta gente sois y qué propones.'],
  ['direccion', '👑', 'Hablar con dirección', 'Quejas y temas privados', ALTA, true, 'Hola {user}. Este ticket solo lo ve dirección. Cuéntanos con tranquilidad.'],
];

/** Plantilla para el servidor de soporte de una app o un bot. Mismas claves que negocio donde hacen lo mismo. */
const APP_ROLES = [
  STAFF[0], STAFF[1], ['dirEje', '🧭 Coordinación', '#7C3AED', 'mod', true],
  line('l_staff', 'EQUIPO'),
  STAFF[2], STAFF[3], ['soporteP', '🦺 Soporte en prácticas', '#FFB347', null, true],
  ['dev', '💻 Desarrollo', '#2D9C5A', null, true], ['disen', '🎨 Diseño', '#EC4899', null, true], ['trad', '🌐 Traducción', '#0EA5E9', null, true],
  line('l_com', 'COMUNIDAD'),
  ['premium', '💎 Premium', '#A855F7', null, true], ['partner', '🤝 Partner', '#38BDF8', null, true], ['duenoSv', '🏰 Dueño de servidor', '#F97316', null, true],
  ['beta', '🧪 Beta tester', '#14B8A6', null, true], ['cazabugs', '🐞 Cazabugs', '#EF4444', null, false], ['ayudante', '⭐ Ayudante', '#FFB020', null, false],
  ['verif', '✅ Verificado', '#22C55E', null, false],
  line('l_avi', 'AVISOS'),
  ['avNov', '🚀 Novedades', '#CBD5E1', null, false], ['avEst', '🟢 Estado del servicio', '#CBD5E1', null, false], ['avSor', '🎁 Sorteos', '#CBD5E1', null, false],
];
const APP_TICKETS = [
  ['soporte', '🎧', 'Ayuda con la app', 'No sé cómo se hace o no me funciona', [], false, 'Hola {user}. Cuéntanos qué quieres hacer, en qué servidor te pasa y manda una captura. No mandes nunca contraseñas ni claves.'],
  ['errores', '🐞', 'Reportar un error', 'Algo falla y no debería', ['dev'], false, 'Hola {user}. Dinos qué hacías, qué esperabas y qué ha pasado. Una captura o un vídeo ayudan mucho.'],
  ['apelar', '⚖️', 'Apelar una sanción', 'Creo que mi sanción es un error', ['dueno', 'admin', 'dirEje', 'mod'], true, 'Hola {user}. Dinos qué sanción apelas, cuándo te la pusieron y por qué crees que hay que quitarla. Si tienes pruebas, mándalas aquí.'],
  ['premium', '💎', 'Premium y pagos', 'Activarlo, renovarlo o un problema con un pago', ['dueno', 'admin'], true, 'Hola {user}. Dinos qué servidor es y qué necesitas. No mandes nunca los datos de tu tarjeta.'],
  ['reportar', '🚨', 'Reportar a alguien', 'Un usuario, un bot o una estafa', ['mod'], false, 'Hola {user}. Dinos a quién reportas (con su ID si lo tienes), qué ha hecho y adjunta capturas.'],
  ['alianzas', '🤝', 'Alianzas', 'Quiero colaborar con vosotros', ['dirEje'], false, 'Hola {user}. Háblanos de tu proyecto, cuánta gente sois y qué propones.'],
  ['direccion', '👑', 'Hablar con dirección', 'Quejas y temas privados', ['dueno', 'admin'], true, 'Hola {user}. Este ticket solo lo ve dirección. Cuéntanos con tranquilidad.'],
];

const TEMPLATES = [
  {
    id: 'rp', icon: '🚓', name: 'Roleplay', color: '#3B82F6', scene: 'siren',
    desc: 'Para servidores de rol (ER:LC, FiveM…): facciones legales e ilegales, gobierno, justicia, economía, empresas, whitelist y radio.',
    roles: RP_ROLES,
    style: { sep: '┃', frame: '{e}═══『{}』═══{e}' },
    // El orden y los nombres son los que eligió el dueño del bot: no cambiarlos por gusto
    cats: [
      trapCat(4),
      { name: '🛬 BIENVENIDAS', ch: ['!🛬 bienvenidas|¿Quién acaba de aterrizar?', '!🛫 despedidas|Buen viaje a quien se va'] },
      { name: '✅ VERIFICACIÓN', ch: ['#✅ verificación'] },
      { since: 6, name: '🔱 OFICINAS', ch: ['^👑 Oficina', '^👑 Oficina', '^🤝 Oficina', '^💎 Oficina', '^💎 Oficina'] },
      { name: '📢 INFORMACIÓN', ch: ['!📣 anuncios', '!🔗 enlaces'] },
      { name: '📜 NORMATIVA', ch: ['!📜 normativa|Las reglas del servidor. Léelas antes de empezar'] },
      { since: 3, name: '🔷 IMPORTANTE', ch: ['!🤫 spoilers|Un adelanto de lo que viene', '!🔨 actualizaciones|Lo que cambia en el servidor', '!📊 encuestas|Vota y decide', '!🏴‍☠️ black-list|Quién no puede entrar, y por qué', '#🟢 activity-check|Pasa por aquí cuando el staff lo pida'] },
      { since: 3, name: '💸 DONACIONES', ch: ['!👤 comprar-pj|Personajes extra y cómo conseguirlos', '!🚀 boosteos|Gracias a quien mejora el servidor'] },
      { name: '💬 COMUNIDAD', ch: ['#💬 general', '#📸 fotos-y-clips', '#🎭 buscar-rol|Encuentra gente para tus escenas', '#💡 sugerencias', '#🤖 comandos', '~🛋️ Sala de estar'] },
      { ...help('#📢 denuncias|Cuenta qué pasó y adjunta pruebas'), add: { since: 3, ch: ['^🔨 Soporte 3', '^🔨 Soporte 4', '^🔨 Soporte 5'] } },
      { since: 3, name: '⛔ MODERACIÓN', ch: ['!🔺 info-sanciones|Qué se sanciona y con cuánto', '!⛔ sanciones|Sanciones públicas'] },
      { since: 3, name: '🤝 ALIANZAS', ch: ['!📋 requisitos-alianzas', '!🤝 alianzas', '!📝 plantilla-alianzas|El mensaje que tiene que publicar el otro servidor'] },
      { since: 3, name: '🥳 EVENTOS', ch: ['!🎉 eventos|Qué hay y cuándo', '!🎁 sorteos', '~🎊 Escenario'] },
      { name: '🪪 TU PERSONAJE', ch: ['!🗝️ cómo-entrar', '#📝 whitelist|Solicita tu whitelist', '#🪪 documentación|DNI, carnet y licencias', '#📖 historias'] },
      { name: '🏙️ CIUDAD', ch: [], add: { since: 6, ch: ['#📱 pda|Tu PDA: DNI, multas y todo lo de tu personaje'] } },
      { since: 7, name: '💰 ECONOMÍA', ch: ['!📖 guía-economía|Cómo se gana y se gasta el dinero en la ciudad|encEco', '#🏦 banco|Usa /saldo, /depositar, /retirar y /transferir', '#⛏️ trabajar|Usa /trabajar, /diario y /sueldo', '#🛒 tienda|Usa /tienda, /comprar e /inventario', '#🏆 más-ricos|Usa /ranking', '#🔁 compra-venta|Vende y compra entre ciudadanos', '!💸 multas-e-impuestos|Qué se paga y cuánto|encEco,func'] },
      { since: 7, name: '🏢 EMPRESAS', ch: ['!📋 cómo-abrir-empresa|Requisitos y pasos|encEmp', '#📝 solicitar-empresa|Nombre, a qué se dedica y quién la lleva', '!🏢 empresas-registradas||encEmp', '!📣 publicidad|Anuncios de las empresas|empresa,encEmp', '#💼 ofertas-de-empleo', '#🙋 busco-trabajo', '#📑 contratos|Acuerdos entre empresas y empleados', '~🏢 Reunión de empresas', '^🚪 Despacho||empresa,encEmp'] },
      { since: 7, name: '🏛️ GOBIERNO', ch: ['!📣 comunicados-gobierno||presi,ministro', '!👥 miembros-del-gobierno||presi', '!📜 leyes|Las leyes de la ciudad|presi,ministro', '!📊 presupuestos||presi,ministro', '#📨 peticiones-al-gobierno|Pide algo o cuenta un problema de la ciudad', '#🗳️ elecciones|Candidaturas y debates', '#📄 trámites|Licencias y permisos', '~🏛️ Congreso', '^🤝 Consejo de ministros||presi,ministro'] },
      { since: 7, name: '⚖️ JUSTICIA', ch: ['!📣 avisos-justicia||juez,fiscal', '!📕 código-penal|Delitos y penas|juez', '#📁 demandas|Quién denuncia a quién, por qué y con qué pruebas', '!📅 juicios|Fecha, hora y acusado|juez,fiscal', '!🔨 sentencias||juez', '#🧑‍⚖️ buscar-abogado', '~⚖️ Sala de juicios 1', '~⚖️ Sala de juicios 2', '^🤫 Deliberación||juez', '^💼 Abogados||abogado,fiscal,juez'] },
      { name: '🟢 ESTADO DEL SERVIDOR', ch: ['!🟢 estado-servidor|Cuándo abrimos y cuándo cerramos|encAper'] },
      { since: 2, name: '🌆 ESCENAS', ch: Array.from({ length: 8 }, (_, i) => `~🌆 Escena ${i + 1}`) },
      { since: 7, name: '🎭 CANALES DE VOZ {IC}', see: [...TEAM.mod, ...TEAM.sop, 'equipo'], ch: ['!📠 avisos-sts||equipo,mod', '^🎤 STS', '^🧨 Equipo Administrativo', '^☎️ Llamadas Mod'] },
      { since: 2, name: '🌙 ZONA CHILL', ch: ['#👾 chat-chill|Para hablar tranquilos, sin prisas', '~👾 Chill 1', '~👾 Chill 2', '~👾 Chill 3', '~👾 Chill 4'] },
      { since: 3, name: '🚨 CORPORACIONES', ch: ['!📣 anuncios-corporaciones||encLegal,eqLegal', '#🏛️ asuntos-internos|Quejas sobre la actuación de una corporación', '!👮 policía-nacional||j_cnp', '!🛡️ guardia-civil||j_gc', '!🚨 policía-municipal||j_pmm', '!🚑 summa-112||j_summa', '!👩‍🚒 bomberos||j_bomb', '!🦺 protección-civil||j_pc', '!🛣️ conservación-de-carreteras||j_cons', '!🪖 fae||j_fae'], add: { since: 8, ch: ['!📊 notas-oposiciones|Aquí salen las notas de las oposiciones|encLegal,eqLegal'] } },
      { since: 3, name: '📻 RADIOS', see: ['policia', 'sheriff', 'bomberos', 'ems', 'obras', 'jefe', ...corps(...CORPS.map((c) => c[0])), 'encLegal', 'eqLegal'], ch: ['~🚨 Radio conjunta', '~🚓 Radio CNP', '~🚓 Radio GC', '~🚓 Radio PMM', '~👩‍🚒 Radio bomberos', '~🚑 Radio SUMMA', '~🛻 Radio conservación'] },
      { name: '🚓 POLICÍA', see: ['policia', 'jefe', ...corps('cnp', 'pmm', 'gc')], ch: ['!📌 órdenes-policía', '#👮 chat-policía', '#🗃️ informes', '#🔎 búsqueda-y-captura', '~📻 Radio patrulla', '~🚁 Radio operativo'] },
      { since: 6, name: '🙋 Guardia civil', see: ['sheriff', 'jefe', ...corps('gc')], ch: ['!⭐ órdenes-guardia-civil||j_gc', '#🙋 guardia-civil', '~📻 Radio Guardia civil'] },
      { name: '🚒 EMERGENCIAS', see: ['bomberos', 'ems', 'jefe', ...corps('summa', 'bomb', 'pc')], ch: ['!🆘 avisos-emergencias', '#🔥 bomberos', '#🩺 sanitarios', '~📻 Radio emergencias'] },
      { name: '🔧 SERVICIOS', see: ['mecanico', 'obras', 'jefe', ...corps('cons')], ch: ['#🔧 taller-mecánico', '#🚧 obras-públicas', '~📻 Radio servicios'] },
      { name: '🥷 BANDAS', see: ['banda', 'jefeIl', 'encIlegal', 'eqIlegal'], ch: ['#🥷 chat-bandas', '#🗺️ territorios', '~🤫 Reunión bandas'] },
      { since: 3, name: '☠️ FACCIONES ILEGALES', ch: ['!📜 servidor-facciones-ilegales|Cómo entrar en su servidor|encIlegal,eqIlegal', '!📣 anuncios-fi||encIlegal,eqIlegal', '#💰 robos|Avisa de un robo y organiza la escena', '!☠️ ck|Personajes que han muerto para siempre|encIlegal,eqIlegal'], add: { since: 7, ch: ['#📝 solicitar-facción|Nombre, historia y quién la forma', '!📋 facciones-activas||encIlegal,eqIlegal', '!🕴️ mafia||mafia', '!💀 cártel||cartel', '!🏍️ moteros||moteros', '!🥷 bandas||banda', '#🕶️ mercado-negro|Compra y venta fuera de la ley, siempre dentro del rol', '^📻 Radio ilegal||jefeIl,mafia,cartel,moteros,banda', '^🤫 Reunión de jefes||jefeIl,encIlegal,eqIlegal'] } },
      { since: 7, name: '🕊️ NEGOCIACIONES', ch: ['!📋 normas-negociación|Qué se puede pedir y qué no|nego', '#📞 pedir-negociación|Quién, con quién y por qué', '#🚨 rehenes-y-atracos|Peticiones durante una escena', '!📑 acuerdos|Tratos y treguas ya cerrados|nego,jefe,jefeIl', '~🪑 Espera negociación', ...[1, 2, 3].map((n) => `^🤝 Negociación ${n}||nego,jefe,jefeIl,encLegal,encIlegal`)] },
      { since: 3, name: '♨️ OTROS', ch: ['#💎 highlights|Las mejores jugadas y momentos', '!🗺️ mapa-erlc', '!♨️ horarios-de-apertura||encAper'] },
      { since: 7, name: '🎨 DISEÑADORES', see: ['disen', 'encDis'], ch: ['!📌 avisos-diseño||encDis', '#📋 encargos|Qué hay que diseñar, para quién y para cuándo', '#🎨 chat-diseñadores', '#👕 uniformes', '#🚘 vehículos|Rotulación de coches y camiones', '#🖼️ logos-y-banners', '#✅ trabajos-entregados', '#🔗 recursos|Plantillas, fuentes e ideas', '~🎨 Sala de diseño'] },
      { ...staffCat('#📋 revisar-whitelist'), see: [...TEAM.mod, ...TEAM.sop] },
      { name: '📡 REGISTROS', see: TEAM.mod, ch: ['!👀 logs|ASTRIX apunta aquí lo que pasa en el servidor', '!🚨 alertas-seguridad|Avisos de seguridad de ASTRIX'] },
    ],
  },
  {
    id: 'negocio', icon: '💼', name: 'Negocio', color: '#14B8A6', scene: 'robot',
    desc: 'Para vender un bot, una web o cualquier servicio: catálogo, tickets de compra y soporte, zona de clientes, oficinas, equipo y registros.',
    roles: BIZ_ROLES,
    style: { sep: '┃', frame: '{e}═══『{}』═══{e}' },
    tickets: BIZ_TICKETS,
    cats: [
      trapCat(1),
      { name: '🛬 BIENVENIDAS', ch: ['!🛬 bienvenidas|¿Quién acaba de aterrizar?', '!🛫 despedidas|Buen viaje a quien se va', '#✅ verificación'] },
      { name: '👑 OFICINAS', ch: ['^👑 Oficina', '^👑 Oficina', '^💼 Oficina', '^💼 Oficina', '~🪑 Espera oficinas'] },
      { name: '📢 INFORMACIÓN', ch: ['!📣 anuncios', '!📜 normas|Las reglas del servidor. Léelas antes de empezar', '!📄 términos-y-garantías|Condiciones, garantía y devoluciones', '!❓ preguntas-frecuentes', '!👥 nuestro-equipo|Quién es quién', '!🕐 horario-de-atención', '!🔗 enlaces|Web, redes y contacto'] },
      { name: '🛒 SERVICIOS', ch: ['!🛒 catálogo|Todo lo que ofrecemos', '!💰 precios', '!🔥 ofertas', '!🧭 cómo-comprar|El proceso, paso a paso', '!💳 métodos-de-pago', '!🖼️ trabajos-hechos|Lo que ya hemos entregado'] },
      { name: '🚀 PRODUCTO', ch: ['!🚀 novedades|Lo nuevo, y lo que viene', '!🔨 actualizaciones|Qué cambia en cada versión', '!🟢 estado-del-servicio|Si todo funciona o hay una avería', '!📖 guías|Cómo usarlo', '#🤖 pruébalo|Prueba aquí los comandos'] },
      { ...help('#🐞 reportar-errores|Qué ha pasado, cuándo, y una captura'), add: { since: 1, ch: ['^🔨 Soporte 3'] } },
      { name: '⭐ OPINIONES', ch: ['#⭐ opiniones|Cuenta qué tal tu experiencia', '#💡 sugerencias', '!📊 encuestas|Vota y decide', '!🎁 sorteos'] },
      { name: '💬 COMUNIDAD', ch: ['#💬 general', '#👋 preséntate', '#📸 fotos', '~🛋️ Sala de estar', '~🎧 Música'] },
      { name: '🤝 ALIANZAS', ch: ['!📋 requisitos-alianzas', '!🤝 alianzas', '!📝 plantilla-alianzas|El mensaje que tiene que publicar el otro servidor'] },
      { name: '🛍️ CLIENTES', see: ['cliente', 'vip', 'ventas', 'soporte'], ch: ['!📌 avisos-clientes||ventas', '#💬 chat-clientes', '!📥 descargas|Archivos y enlaces de tu compra|ventas', '~📞 Llamada con clientes'] },
      { name: '💎 CLIENTES VIP', see: ['vip', 'ventas'], ch: ['!💎 ventajas-vip||ventas', '#🥂 chat-vip', '~💎 Sala VIP'] },
      { name: '📦 VENTAS', see: ['ventas', 'factu'], ch: ['#📦 pedidos-pendientes', '#✅ pedidos-entregados', '#🧾 presupuestos', '#💼 chat-ventas', '~📞 Llamada de ventas'] },
      { name: '💻 DESARROLLO', see: ['dev', 'disen'], ch: ['#📋 tareas|Qué hay que hacer y quién lo lleva', '#💻 chat-desarrollo', '#🎨 diseño', '#🧪 pruebas', '#🐞 errores-por-arreglar', '~💻 Sala de desarrollo'] },
      { name: '📈 MARKETING', see: ['marketing', 'disen'], ch: ['#📅 publicaciones|Qué se publica y cuándo', '#🧠 ideas', '#🤝 colaboraciones'] },
      { name: '💶 DIRECCIÓN', see: ['factu'], ch: ['#💼 chat-dirección', '#💶 cuentas|Ingresos y gastos', '#📝 contratos', '~🤝 Junta'] },
      { ...staffCat('#🎓 formación|Guías para quien empieza'), see: ['dirEje', 'mod', 'soporte', 'soporteP'] },
      { name: '📡 REGISTROS', see: ['dirEje', 'mod'], ch: ['!🗂️ registros|ASTRIX apunta aquí lo que pasa en el servidor', '!🔨 registro-moderación|Baneos, expulsiones y mensajes bloqueados', '!🚪 entradas-y-salidas', '!🎫 registro-tickets|Tickets cerrados, con su conversación', '!🔊 registro-voz|Quién entra y sale de los canales de voz', '!🚨 alertas-seguridad|Avisos de seguridad de ASTRIX'] },
    ],
  },
  {
    id: 'app', icon: '🤖', name: 'Soporte de apps', color: '#8B5CF6', scene: 'help',
    desc: 'El servidor de soporte de tu bot, app o web: verificación, tickets, apelaciones, salas de voz con soporte, guías, estado y novedades.',
    roles: APP_ROLES,
    style: { sep: '・', frame: '{e}═══『{}』═══{e}' },
    tickets: APP_TICKETS,
    // El principio (trampa, bienvenidas, verificación, tickets, apelaciones y voz) va en el orden que pidió el dueño del bot
    cats: [
      trapCat(1),
      { name: '🛬 BIENVENIDAS', ch: ['!🛬 bienvenidas|¿Quién acaba de aterrizar?', '!🛫 despedidas|Buen viaje a quien se va'] },
      { name: '✅ VERIFICACIÓN', ch: ['#✅ verificación'] },
      { name: '🎫 TICKETS', ch: ['!🎫✨ abrir-ticket|Abre un ticket y te atiende el equipo', '!🧭 antes-de-abrir-ticket|Qué mirar antes y qué contar para que te ayuden rápido', '!⏰ horario-de-soporte'] },
      { name: '⚖️ APELACIONES', ch: ['!⚖️ apelar-sanción|¿Crees que tu sanción es un error? Abre un ticket de «Apelar una sanción»', '!📕 info-sanciones|Qué se sanciona y con cuánto', '!🕊️ apelaciones-resueltas'] },
      { name: '🎧 SOPORTE POR VOZ', ch: ['~🪑 Espera soporte', '^🎧 Soporte 1', '^🎧 Soporte 2', '^🎧 Soporte 3', '^💎 Soporte Premium', '^⚖️ Sala de apelaciones'] },
      { name: '📢 INFORMACIÓN', ch: ['!📣 anuncios', '!📜 normas|Las reglas del servidor. Léelas antes de empezar', '!🔏 términos-y-privacidad', '!👥 nuestro-equipo|Quién es quién', '!🔗 enlaces|Web, panel y cómo añadir la app'] },
      { name: '🤖 LA APP', ch: ['!🚀 novedades|Lo nuevo, y lo que viene', '!🛠️ actualizaciones|Qué cambia en cada versión', '!🟢 estado-del-servicio|Si todo funciona o hay una avería', '!🔮 próximamente', '#🕹️ prueba-los-comandos|Prueba aquí la app'] },
      { name: '📚 AYUDA', ch: ['!📖 guías|Cómo usarla, paso a paso', '!❓ preguntas-frecuentes', '#🙋 dudas|Pregunta lo que quieras', '#⚙️ ayuda-configuración|Dejarla a punto en tu servidor', '#🐞 reportar-errores|Qué ha pasado, cuándo, y una captura'] },
      { name: '⭐ OPINIONES', ch: ['#⭐ opiniones|Cuenta qué tal tu experiencia', '#💡 sugerencias', '!📊 encuestas|Vota y decide', '!🎁 sorteos'] },
      { name: '💬 COMUNIDAD', ch: ['#💬 general', '#👋 preséntate', '#🏰 enseña-tu-servidor', '#🌐 english-chat|For English speakers', '#😂 memes', '~🛋️ Sala de estar', '~🎵 Música', '~🎮 Jugando'] },
      { name: '🤝 ALIANZAS', ch: ['!📋 requisitos-alianzas', '!🤝 alianzas', '!📝 plantilla-alianzas|El mensaje que tiene que publicar el otro servidor'] },
      { name: '💎 ZONA PREMIUM', see: ['premium', 'soporte'], ch: ['!💎 ventajas-premium', '#🥂 chat-premium', '~💎 Sala Premium'] },
      { name: '🧪 BETA TESTERS', see: ['beta', 'dev'], ch: ['!📌 qué-probar||dev', '#🧪 pruebas', '#🐛 fallos-encontrados', '~🧪 Sala de pruebas'] },
      { name: '💻 DESARROLLO', see: ['dev', 'disen', 'trad'], ch: ['#📋 tareas|Qué hay que hacer y quién lo lleva', '#💻 chat-desarrollo', '#🔥 errores-por-arreglar', '#🎨 diseño', '#🌐 traducciones', '~💻 Sala de desarrollo'] },
      { ...staffCat('#🕊️ revisar-apelaciones', '#💬 respuestas-rápidas|Textos listos para contestar', '#🎓 formación|Guías para quien empieza'), see: ['dirEje', 'mod', 'soporte', 'soporteP'] },
      { name: '📡 REGISTROS', see: ['dirEje', 'mod'], ch: ['!🗂️ registros|ASTRIX apunta aquí lo que pasa en el servidor', '!🔨 registro-moderación|Baneos, expulsiones y mensajes bloqueados', '!🚪 entradas-y-salidas', '!🎫 registro-tickets|Tickets cerrados, con su conversación', '!🔊 registro-voz|Quién entra y sale de los canales de voz', '!🚨 alertas-seguridad|Avisos de seguridad de ASTRIX'] },
    ],
  },
  {
    id: 'comunidad', icon: '🌍', name: 'Comunidad', color: '#22C55E', scene: 'announce',
    desc: 'Un servidor completo para charlar y conocer gente: presentaciones, eventos, sorteos y salas de voz.',
    roles: [...STAFF, ['vip', '💎 VIP', '#A855F7', null, true], ['activo', '🔥 Activo', '#F97316', null, true], ['eventos', '🎉 Eventos', '#EC4899', null, false], ['miembro', '🌍 Miembro', '#CBD5E1', null, true]],
    cats: [
      trapCat(9),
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
      trapCat(9),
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
      trapCat(9),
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
      trapCat(9),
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
      trapCat(9),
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
      trapCat(9),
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
      trapCat(9),
      info(),
      { name: '💬 CHAT', ch: ['#💬 general', '#📸 fotos', '#🤖 comandos'] },
      { name: '🔊 VOZ', ch: ['~🛋️ Sala de estar', '~🎮 Jugando', '~🪑 Espera soporte'] },
      { name: '🔒 STAFF', see: ['mod'], ch: ['#🔨 chat-moderación', '!🗂️ registros', '!🚨 alertas-seguridad'] },
    ],
  },
];

// ───────── Nombres: el emoji y el texto van por separado para poder cambiarlos en el panel ─────────
const SEPS = ['┃', '・', '│', '»', '-', '', '┊〔{}〕'];
const FRAMES = ['━━ {} ━━', '╭・{}', '【 {} 】', '▬▬ {} ▬▬', '{}', '{e}═══『{}』═══{e}'];
/** Sube al añadir categorías o canales a las plantillas (con `since`): así se ofrecen a quien ya había personalizado la suya. */
const VERSION = 9;
const STYLE = { sep: '┃', frame: '━━ {} ━━' };
/** Con `{}` en el separador, el emoji va dentro; con `{e}` en el marco, el emoji va a los lados. */
const join = (x, sep) => (!x.emoji ? x.label : sep.includes('{}') ? sep.replace('{}', () => x.emoji) + x.label : `${x.emoji}${sep}${x.label}`);
const title = (x, frame) => frame.replace(/\{e?\}/g, (m) => (m === '{e}' ? x.emoji || '' : frame.includes('{e}') ? x.label : join(x, ' '))).slice(0, 100);
/** El canal trampa se separa siempre con «・», sea cual sea el estilo: se llama igual en todas partes. */
const chan = (x, sep) => join(x, x.use === 'honeypot.channel' ? '・' : sep).slice(0, 100);
/** En las plantillas personalizadas antes del cambio, el de serie pasa a llamarse como ahora. */
const renew = (x) => (x.use === 'honeypot.channel' && x.label === 'no-escribir' ? { ...x, ...cut(TRAP_NAME) } : x);
/** Todos los nombres que puede tener según el estilo: sirve para reconocerlo en un servidor montado con otro. */
const namesOf = (x, cat = false) => {
  const was = WAS[`${x.emoji} ${x.label}`];
  return [x, ...(was ? [cut(was)] : [])].flatMap((y) => (cat ? FRAMES.map((f) => title(y, f)) : SEPS.map((s) => join(y, s).slice(0, 100))));
};

/** Rellena `name` en roles, categorías y canales según el estilo. */
function assemble({ roles, cats, style = STYLE }) {
  return {
    style,
    roles: roles.map((r) => ({ ...r, name: join(r, style.sep) })),
    cats: cats.map((c) => ({ ...c, name: title(c, style.frame), ch: c.ch.map(renew).map((x) => ({ ...x, name: chan(x, style.sep) })) })),
  };
}

/** '🛬 bienvenidas' → { emoji, label } */
const cut = (s) => { const i = s.indexOf(' '); return { emoji: s.slice(0, i), label: s.slice(i + 1) }; };
const useOf = { ...ALSO, ...Object.fromEntries(Object.entries(USE).map(([path, name]) => [name, path])) };
/** '!📜 normas|texto' → { emoji, label, type, ro, topic, max, use } */
function channel(raw) {
  const [name, extra, write] = raw.slice(1).split('|');
  const voice = '~^'.includes(raw[0]);
  return { ...cut(name), type: voice ? 2 : 0, ro: '!^'.includes(raw[0]), topic: voice ? null : extra || null, max: voice ? Number(extra) || 0 : 0, use: useOf[name] || null, w: write ? write.split(',') : [] };
}
for (const t of TEMPLATES) {
  Object.assign(t, assemble({
    style: t.style,
    roles: t.roles.map(([key, name, color, perms, hoist, since]) => ({ key, ...cut(name), color, perms, hoist, since: since || 1 })),
    cats: t.cats.map((c) => ({ ...cut(c.name), since: c.since || 1, see: c.see || null, ch: [...c.ch.map(channel), ...(c.add?.ch || []).map((x) => ({ ...channel(x), since: c.add.since }))] })),
  }));
}

module.exports = { TEAM, namesOf, VERSION, TEMPLATES, USE, SEPS, FRAMES, STYLE, assemble };
