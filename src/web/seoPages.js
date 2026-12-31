/**
 * Textos de las páginas públicas (las que leen Google y las personas que llegan desde un buscador).
 * Solo cosas que ASTRIX hace de verdad: sin cifras infladas ni tiempos inventados. Cada página va en español e inglés.
 * Bloques: { h: título, p: [párrafos], ul: [lista], ol: [pasos] }. `faq`: [pregunta, respuesta].
 */
const ART = { security: 'verify', raid: 'siren', nuke: 'bomb', tickets: 'tickets', verify: 'idcard', rp: 'shifts', now: 'threat', check: 'scan', legal: 'rules', commands: 'help' };

const PAGES = [
  {
    id: 'security', shot: 'antinuke',
    es: {
      slug: 'bot-seguridad-discord', menu: 'Bot de seguridad', title: 'Bot de seguridad para Discord gratis',
      desc: 'ASTRIX protege tu servidor de Discord: antiraid, antinuke, canal trampa, lista negra global y copia de seguridad. Gratis y en español.',
      h1: 'El bot de seguridad para tu servidor de Discord',
      lead: 'ASTRIX vigila tu servidor las 24 horas. Si alguien entra a destruirlo, lo frena, deshace lo que ha roto y te cuenta qué ha pasado.',
      blocks: [
        { h: 'Qué protege', ul: ['Raids: entradas masivas de cuentas y bots de spam.', 'Nukes: canales y roles borrados, baneos y expulsiones en masa, permisos peligrosos.', 'Robos: tokens y webhooks pegados en un chat, y webhooks usados para atacar.', 'Suplantaciones: cuentas que copian el nombre del staff, del dueño o del bot.', 'Bots maliciosos: una lista negra que comparten todos los servidores con ASTRIX.'] },
        { h: 'Piensa antes de actuar', p: ['La mayoría de bots solo cuentan: «si pasa esto cinco veces, banea». ASTRIX además aprende cómo trabaja cada persona de tu staff, se fija en lo que no encaja y lo investiga: qué ha hecho, quién le dio el poder y qué dice el resto del registro.', 'De serie solo toma medidas que se pueden deshacer con un botón, y nunca castiga al dueño ni a su gente de confianza.'] },
        { h: 'Compruébalo tú', p: ['No hace falta que te lo creas. El panel tiene un simulacro que lanza 12 ataques contra tus ajustes sin tocar nada, y una prueba de verdad con canales de mentira que borras tú mismo.'] },
        { h: 'Qué cuesta', p: ['La seguridad es gratis: antinuke, antiraid, canal trampa, cierre de emergencia, copia de canales y roles y lista negra global. El plan gratis llega a 1.000 miembros por servidor.'] },
      ],
      faq: [
        ['¿ASTRIX puede cerrar mi servidor por error?', 'El cierre de emergencia es solo para ataques serios. Un enlace o un mensaje suelto nunca cierra el servidor: se actúa contra esa persona y ya está.'],
        ['¿Qué permisos necesita?', 'Los que hacen falta para proteger: ver el registro de auditoría, gestionar canales y roles, expulsar y banear. Su rol tiene que estar por encima de los que deba frenar.'],
        ['¿Sirve si ya tengo otro bot de seguridad?', 'Sí. Marca al otro bot como de confianza en el panel para que no se estorben.'],
      ],
    },
    en: {
      slug: 'discord-security-bot', menu: 'Security bot', title: 'Free Discord security bot',
      desc: 'ASTRIX protects your Discord server: anti-raid, anti-nuke, trap channel, global blacklist and backups. Free, with a web dashboard.',
      h1: 'The security bot for your Discord server',
      lead: 'ASTRIX watches your server around the clock. If someone comes to destroy it, ASTRIX stops them, undoes the damage and tells you what happened.',
      blocks: [
        { h: 'What it protects', ul: ['Raids: waves of accounts and spam bots.', 'Nukes: deleted channels and roles, mass bans and kicks, dangerous permissions.', 'Leaks: tokens and webhooks pasted in chat, and webhooks used to attack.', 'Impersonation: accounts copying the name of your staff, the owner or the bot.', 'Malicious bots: a blacklist shared by every server with ASTRIX.'] },
        { h: 'It thinks before acting', p: ['Most bots only count: “if this happens five times, ban”. ASTRIX also learns how each staff member works, notices what does not fit and looks into it: what they did, who gave them the power and what the rest of the log says.', 'By default it only takes actions you can undo with one button, and it never punishes the owner or the people they trust.'] },
        { h: 'See for yourself', p: ['You do not have to take our word for it. The dashboard has a drill that launches 12 attacks against your settings without touching anything, and a real test with dummy channels you delete yourself.'] },
        { h: 'What it costs', p: ['Security is free: anti-nuke, anti-raid, trap channel, emergency lockdown, channel and role backups and the global blacklist. The free plan covers up to 1,000 members per server.'] },
      ],
      faq: [
        ['Can ASTRIX lock my server by mistake?', 'The emergency lockdown is only for serious attacks. A single link or message never locks the server: ASTRIX acts on that person and that is it.'],
        ['What permissions does it need?', 'The ones needed to protect you: view the audit log, manage channels and roles, kick and ban. Its role must sit above the roles it has to stop.'],
        ['Does it work alongside another security bot?', 'Yes. Mark the other bot as trusted in the dashboard so they do not get in each other’s way.'],
      ],
    },
  },
  {
    id: 'raid', shot: 'raid',
    es: {
      slug: 'antiraid-discord', menu: 'Antiraid', title: 'Bot antiraid para Discord',
      desc: 'Frena raids en Discord: detecta entradas masivas, cuentas hechas en serie y bots de spam, los echa y cierra el servidor si hace falta. Gratis.',
      h1: 'Antiraid para Discord',
      lead: 'Un raid es una oleada de cuentas que entra a la vez para llenar los canales de spam. ASTRIX la reconoce, la echa y deja el servidor como estaba.',
      blocks: [
        { h: 'Cómo reconoce un raid', ul: ['Muchas entradas en muy poco tiempo.', 'Cuentas recién creadas o con nombres casi iguales.', 'Raids lentos: cuentas hechas en serie que entran poco a poco para no llamar la atención.', 'Bots que mandan el mismo mensaje en varios canales o mencionan a todo el mundo.'] },
        { h: 'Qué hace cuando pasa', ol: ['Echa a las cuentas que forman parte de la oleada.', 'Cierra la entrada mientras dura el ataque, si es serio.', 'Borra lo que hayan escrito.', 'Avisa al staff con la lista de cuentas y lo que ha hecho con cada una.'] },
        { h: 'El canal trampa', p: ['Es un canal en el que nadie debe escribir. Las personas lo ven y pasan de largo; los bots de spam escriben en todos los canales y caen al primer mensaje. ASTRIX lo crea con un botón.'] },
      ],
      faq: [
        ['¿Y si entra mucha gente de verdad?', 'Puedes subir los límites en el panel antes de un evento o un directo. También se fija en cómo son las cuentas, no solo en cuántas entran.'],
        ['¿Es gratis?', 'Sí, el antiraid y el canal trampa son gratis.'],
      ],
    },
    en: {
      slug: 'discord-anti-raid-bot', menu: 'Anti-raid', title: 'Anti-raid bot for Discord',
      desc: 'Stop Discord raids: ASTRIX detects mass joins, batch-made accounts and spam bots, removes them and locks the server if needed. Free.',
      h1: 'Anti-raid for Discord',
      lead: 'A raid is a wave of accounts joining at once to flood your channels with spam. ASTRIX recognises it, removes it and leaves the server as it was.',
      blocks: [
        { h: 'How it recognises a raid', ul: ['Many joins in a very short time.', 'Brand-new accounts, or nearly identical names.', 'Slow raids: batch-made accounts that trickle in to go unnoticed.', 'Bots posting the same message in several channels or mentioning everyone.'] },
        { h: 'What it does', ol: ['Removes the accounts that belong to the wave.', 'Closes the door while the attack lasts, if it is serious.', 'Deletes what they posted.', 'Tells your staff which accounts joined and what it did with each one.'] },
        { h: 'The trap channel', p: ['It is a channel nobody should write in. People see it and move on; spam bots post in every channel and get caught on their first message. ASTRIX creates it with one button.'] },
      ],
      faq: [
        ['What if many real people join?', 'You can raise the limits in the dashboard before an event or a stream. ASTRIX also looks at what the accounts are like, not just how many join.'],
        ['Is it free?', 'Yes, anti-raid and the trap channel are free.'],
      ],
    },
  },
  {
    id: 'nuke', shot: 'antinuke',
    es: {
      slug: 'antinuke-discord', menu: 'Antinuke', title: 'Bot antinuke para Discord',
      desc: 'Antinuke gratis para Discord: frena a quien borra canales, roles o banea en masa, le quita los permisos y recupera lo borrado.',
      h1: 'Antinuke para Discord',
      lead: 'Un nuke es cuando alguien con permisos, o un bot, destruye el servidor desde dentro. ASTRIX le corta el poder y recupera lo que ha roto.',
      blocks: [
        { h: 'Qué vigila', ul: ['Canales y roles borrados, creados o renombrados en masa.', 'Baneos, expulsiones y silencios en masa.', 'Roles que reciben permisos de administrador.', 'Canales privados que se abren a todo el mundo.', 'Webhooks, emojis y reglas de AutoMod.', 'Daños distintos que, sumados, forman un ataque aunque ninguno pase su límite.'] },
        { h: 'Qué hace', ol: ['Quita los permisos a quien ataca, y lo banea si toca.', 'Deshace los baneos que haya hecho.', 'Recupera los canales y roles borrados desde la copia.', 'Guarda el ataque golpe a golpe para que puedas volver a verlo.'] },
        { h: 'Lo que ningún bot puede hacer', p: ['Un bot no puede frenar al dueño del servidor ni a quien tenga un rol por encima del suyo: es una norma de Discord. Por eso ASTRIX te avisa si hay bots o roles por encima y te dice cómo colocarlos.', 'Los mensajes de un canal borrado tampoco se pueden recuperar: vuelven el canal, su sitio y sus permisos.'] },
      ],
      faq: [
        ['¿Y si roban la cuenta de un administrador?', 'Es el caso más habitual. ASTRIX no mira quién es, mira lo que hace: si empieza a destruir, le quita los permisos.'],
        ['¿Me va a frenar a mí?', 'No. El dueño y las personas de confianza nunca reciben un castigo. Si una persona de confianza borra en masa, el dueño recibe un aviso.'],
      ],
    },
    en: {
      slug: 'discord-anti-nuke-bot', menu: 'Anti-nuke', title: 'Anti-nuke bot for Discord',
      desc: 'Free Discord anti-nuke: stops anyone mass-deleting channels and roles or mass-banning, removes their permissions and restores what was deleted.',
      h1: 'Anti-nuke for Discord',
      lead: 'A nuke is when someone with permissions, or a bot, destroys the server from the inside. ASTRIX cuts their power and restores what they broke.',
      blocks: [
        { h: 'What it watches', ul: ['Channels and roles deleted, created or renamed in bulk.', 'Mass bans, kicks and timeouts.', 'Roles being given administrator permissions.', 'Private channels being opened to everyone.', 'Webhooks, emojis and AutoMod rules.', 'Different kinds of damage that add up to an attack even if none passes its own limit.'] },
        { h: 'What it does', ol: ['Removes the attacker’s permissions, and bans them when needed.', 'Reverts the bans they made.', 'Restores deleted channels and roles from the backup.', 'Records the attack step by step so you can watch it again.'] },
        { h: 'What no bot can do', p: ['No bot can stop the server owner or anyone whose role sits above its own: that is a Discord rule. ASTRIX warns you about bots or roles above it and tells you how to move them.', 'Messages from a deleted channel cannot be recovered either: the channel, its position and its permissions come back.'] },
      ],
      faq: [
        ['What if an admin account is stolen?', 'That is the most common case. ASTRIX does not look at who they are but at what they do: if they start destroying, they lose their permissions.'],
        ['Will it stop me?', 'No. The owner and trusted people are never punished. If a trusted person deletes in bulk, the owner gets a warning.'],
      ],
    },
  },
  {
    id: 'now', shot: 'amenaza',
    es: {
      slug: 'que-hacer-raid-discord', menu: 'Qué hacer en un raid', title: 'Qué hacer si están raideando tu servidor de Discord',
      desc: 'Pasos para parar un raid o un nuke en Discord ahora mismo, recuperar el servidor y que no vuelva a pasar.',
      h1: 'Te están raideando: qué hacer ahora',
      lead: 'Ve en este orden. Los primeros pasos no necesitan ningún bot.',
      blocks: [
        { h: 'Ahora mismo', ol: ['Pausa las invitaciones: Ajustes del servidor → Invitaciones → Pausar invitaciones.', 'Si ataca un bot, expúlsalo. Si no te deja, quítale el rol con permisos o bájalo de sitio.', 'Si ataca una persona del staff, quítale todos los roles con permisos. Luego ya hablaréis.', 'Quita «Mencionar @everyone» y «Enviar mensajes» al rol @everyone mientras dura.', 'Mira Ajustes del servidor → Registro de auditoría: ahí sale quién ha hecho cada cosa.'] },
        { h: 'Cuando haya parado', ol: ['Banea a las cuentas que han participado.', 'Borra los webhooks que no reconozcas (Ajustes → Integraciones).', 'Revisa qué bots y qué roles tienen «Administrador» y quítaselo a los que no lo necesiten.', 'Si han robado una cuenta, que cambie la contraseña y active la verificación en dos pasos: así se cierran las sesiones abiertas.', 'Denuncia a las cuentas a Discord con el enlace de sus mensajes.'] },
        { h: 'Para que no vuelva a pasar', ul: ['Pide verificación al entrar.', 'Exige la verificación en dos pasos al staff (Ajustes → Seguridad).', 'No des «Administrador» a los bots: marca solo los permisos que usan.', 'Ten un bot de seguridad con su rol arriba del todo y una copia de canales y roles hecha antes del ataque.'] },
      ],
      faq: [
        ['¿Se pueden recuperar los canales borrados?', 'Discord no los recupera. Un bot con copia de seguridad, como ASTRIX, puede volver a crearlos con sus permisos, pero no los mensajes que tenían, y la copia tiene que existir antes del ataque.'],
        ['¿Puedo saber quién metió al bot que atacó?', 'Sí, en el registro de auditoría de Discord, que guarda 45 días.'],
      ],
    },
    en: {
      slug: 'what-to-do-discord-raid', menu: 'What to do in a raid', title: 'What to do if your Discord server is being raided',
      desc: 'Steps to stop a Discord raid or nuke right now, recover your server and keep it from happening again.',
      h1: 'You are being raided: what to do now',
      lead: 'Follow this order. The first steps need no bot at all.',
      blocks: [
        { h: 'Right now', ol: ['Pause invites: Server Settings → Invites → Pause Invites.', 'If a bot is attacking, kick it. If you cannot, remove the role that gives it permissions or move it down.', 'If a staff member is attacking, remove every role with permissions. Talk later.', 'Turn off “Mention @everyone” and “Send Messages” for the @everyone role while it lasts.', 'Check Server Settings → Audit Log: it shows who did what.'] },
        { h: 'Once it has stopped', ol: ['Ban the accounts that took part.', 'Delete webhooks you do not recognise (Settings → Integrations).', 'Check which bots and roles have “Administrator” and remove it where it is not needed.', 'If an account was stolen, its owner should change the password and turn on two-factor authentication: that closes open sessions.', 'Report the accounts to Discord with links to their messages.'] },
        { h: 'So it does not happen again', ul: ['Ask for verification on join.', 'Require two-factor authentication for staff (Settings → Safety).', 'Do not give bots “Administrator”: tick only the permissions they use.', 'Keep a security bot with its role at the top, and a backup of channels and roles made before the attack.'] },
      ],
      faq: [
        ['Can deleted channels be recovered?', 'Discord does not restore them. A bot with backups, like ASTRIX, can create them again with their permissions, but not the messages they held, and the backup must exist before the attack.'],
        ['Can I find out who added the bot that attacked?', 'Yes, in Discord’s audit log, which goes back 45 days.'],
      ],
    },
  },
  {
    id: 'tickets', banner: 'tickets',
    es: {
      slug: 'bot-tickets-discord', menu: 'Bot de tickets', title: 'Bot de tickets para Discord gratis',
      desc: 'Bot de tickets en español para Discord: categorías, prioridades, reclamos, transcripciones y panel web. Gratis con ASTRIX.',
      h1: 'Tickets para Discord',
      lead: 'La gente abre un ticket con un botón, tu equipo lo atiende en un canal privado y todo queda guardado.',
      blocks: [
        { h: 'Qué incluye', ul: ['Panel con botones o menú, con tus categorías y tus emojis.', 'Prioridad y reclamo: se ve quién lo lleva.', 'Transcripción al cerrar, para consultarla después.', 'Valoraciones del staff, con estrellas.', 'Categorías privadas que solo ve dirección.'] },
        { h: 'Se monta desde la web', ol: ['Añade ASTRIX a tu servidor.', 'Entra en el panel y elige las categorías y los roles que atienden.', 'Mira la vista previa y pulsa «Publicar».'] },
      ],
      faq: [
        ['¿Hay un límite de tickets?', 'Tú decides cuántos puede tener abiertos cada persona. El tope de canales lo pone Discord.'],
        ['¿También protege el servidor?', 'Sí. ASTRIX es sobre todo un bot de seguridad; los tickets vienen en el mismo bot.'],
      ],
    },
    en: {
      slug: 'discord-ticket-bot', menu: 'Ticket bot', title: 'Free ticket bot for Discord',
      desc: 'Discord ticket bot with categories, priorities, claims, transcripts and a web dashboard. Free with ASTRIX.',
      h1: 'Tickets for Discord',
      lead: 'People open a ticket with a button, your team answers in a private channel and everything is kept.',
      blocks: [
        { h: 'What you get', ul: ['A panel with buttons or a menu, with your own categories and emojis.', 'Priority and claims: you can see who is handling it.', 'A transcript when it closes, to check later.', 'Star ratings for your staff.', 'Private categories only management can see.'] },
        { h: 'Set it up from the web', ol: ['Add ASTRIX to your server.', 'Open the dashboard and choose the categories and the roles that answer.', 'Check the preview and press “Publish”.'] },
      ],
      faq: [
        ['Is there a ticket limit?', 'You decide how many each person can have open. The channel limit is set by Discord.'],
        ['Does it protect the server too?', 'Yes. ASTRIX is a security bot first; tickets come in the same bot.'],
      ],
    },
  },
  {
    id: 'verify', shot: 'suplantacion',
    es: {
      slug: 'bot-verificacion-discord', menu: 'Verificación', title: 'Bot de verificación para Discord con captcha',
      desc: 'Verificación para Discord con captcha de imagen, filtro de cuentas nuevas y varios roles a la vez. Gratis y desde la web.',
      h1: 'Verificación con captcha para Discord',
      lead: 'Quien entra demuestra que es una persona antes de ver tus canales. Los bots se quedan en la puerta.',
      blocks: [
        { h: 'Cómo funciona', ol: ['La persona entra y solo ve el canal de verificación.', 'Pulsa el botón y resuelve el captcha.', 'ASTRIX le da los roles que hayas elegido, hasta 15 a la vez.'] },
        { h: 'Además', ul: ['Filtro de cuentas demasiado nuevas.', 'Avisa si alguien se hace pasar por tu staff.', 'Mensaje privado de bienvenida al verificarse, si lo activas.', 'Preguntas propias que revisa tu staff; con Premium, también la IA.'] },
      ],
      faq: [
        ['¿Hay que salir de Discord para verificarse?', 'No. Todo pasa dentro de Discord.'],
        ['¿Y si alguien no puede leer la imagen?', 'Puede pedir otra, y el staff siempre puede dar los roles a mano.'],
      ],
    },
    en: {
      slug: 'discord-verification-bot', menu: 'Verification', title: 'Discord verification bot with captcha',
      desc: 'Discord verification with an image captcha, a new-account filter and several roles at once. Free, set up from the web.',
      h1: 'Captcha verification for Discord',
      lead: 'New members prove they are human before they see your channels. Bots stay at the door.',
      blocks: [
        { h: 'How it works', ol: ['The person joins and only sees the verification channel.', 'They press the button and solve the captcha.', 'ASTRIX gives them the roles you picked, up to 15 at once.'] },
        { h: 'Also', ul: ['A filter for accounts that are too new.', 'A warning when someone impersonates your staff.', 'A private welcome message after verifying, if you turn it on.', 'Your own questions, reviewed by your staff; with Premium, by AI too.'] },
      ],
      faq: [
        ['Do people have to leave Discord to verify?', 'No. Everything happens inside Discord.'],
        ['What if someone cannot read the image?', 'They can ask for another one, and staff can always give the roles by hand.'],
      ],
    },
  },
  {
    id: 'rp', banner: 'turnos',
    es: {
      slug: 'bot-roleplay-discord', menu: 'Roleplay y ER:LC', title: 'Bot de Discord para servidores de roleplay y ER:LC',
      desc: 'Bot en español para servidores de roleplay: DNI, turnos, sanciones, oposiciones, tickets, economía y ER:LC en directo.',
      h1: 'Un bot para servidores de roleplay',
      lead: 'DNI, turnos, sanciones, oposiciones y tickets en un solo bot, en español y pensado para comunidades de rol como las de ER:LC.',
      blocks: [
        { h: 'Para el día a día del rol', ul: ['DNI y carnets con el logo de tu servidor.', 'Turnos de servicio: fichar con botones, horas y ranking.', 'Sanciones normales y administrativas, con registro público si quieres.', 'Notas de oposiciones con rol al aprobar.', 'Votaciones de apertura y avisos de servidor abierto o cerrado.', 'Sorteos, eventos, encuestas y sugerencias.'] },
        { h: 'Con Premium', ul: ['ER:LC en directo: jugadores, cola, registros y comandos del juego.', 'Economía con trabajos, sueldos, banco y tienda.', 'Plantilla de servidor de rol con sus categorías, canales y roles.'], p: ['Puedes ganar hasta 14 días de Premium gratis trayendo otros servidores.'] },
        { h: 'Y seguridad', p: ['Los servidores de rol tienen mucho staff, y por eso reciben muchos nukes desde dentro. ASTRIX vigila eso gratis: antinuke, antiraid y copia de canales y roles.'] },
      ],
      faq: [
        ['¿ASTRIX es de Roblox o de ER:LC?', 'No. Es un bot independiente. Para ver tu servidor en directo usa la clave de API que te da ER:LC.'],
        ['¿Vale para FiveM u otros juegos?', 'Sí. Todo menos la parte de ER:LC en directo funciona con cualquier comunidad.'],
      ],
    },
    en: {
      slug: 'erlc-roleplay-discord-bot', menu: 'Roleplay & ER:LC', title: 'Discord bot for roleplay servers and ER:LC',
      desc: 'Discord bot for roleplay servers: ID cards, shifts, moderation cases, exams, tickets, economy and ER:LC live.',
      h1: 'A bot for roleplay servers',
      lead: 'ID cards, shifts, moderation cases, exams and tickets in one bot, made for roleplay communities like the ones around ER:LC.',
      blocks: [
        { h: 'For everyday roleplay', ul: ['ID cards and licences with your server logo.', 'Duty shifts: clock in with buttons, hours and a ranking.', 'Regular and administrative sanctions, with a public log if you want.', 'Exam results that give a role on passing.', 'Server start-up votes and open or closed announcements.', 'Giveaways, events, polls and suggestions.'] },
        { h: 'With Premium', ul: ['ER:LC live: players, queue, logs and in-game commands.', 'Economy with jobs, wages, a bank and a shop.', 'A roleplay server template with its categories, channels and roles.'], p: ['You can earn up to 14 days of Premium for free by bringing other servers.'] },
        { h: 'And security', p: ['Roleplay servers have large staff teams, so many of them get nuked from the inside. ASTRIX covers that for free: anti-nuke, anti-raid and channel and role backups.', 'The bot’s messages are in Spanish; the dashboard is in Spanish and English.'] },
      ],
      faq: [
        ['Is ASTRIX made by Roblox or ER:LC?', 'No. It is an independent bot. To show your server live it uses the API key ER:LC gives you.'],
        ['Does it work for FiveM or other games?', 'Yes. Everything except the ER:LC live part works with any community.'],
      ],
    },
  },
  {
    id: 'check', shot: 'escaner',
    es: {
      slug: 'proteger-servidor-discord', menu: 'Proteger tu servidor', title: 'Cómo proteger un servidor de Discord: lista paso a paso',
      desc: 'Lista para proteger tu servidor de Discord: permisos, roles, bots, webhooks, verificación y copia de seguridad, explicado sin tecnicismos.',
      h1: 'Cómo proteger tu servidor de Discord',
      lead: 'Diez cosas que puedes revisar hoy. La mayoría no necesitan ningún bot.',
      blocks: [
        { h: 'La lista', ol: ['Activa la verificación en dos pasos en tu cuenta y exígela al staff.', 'Deja «Administrador» solo a quien de verdad lo necesite. Mejor nadie más que tú.', 'Quita a @everyone los permisos de mencionar a todos y crear hilos sin control.', 'Pon el nivel de verificación del servidor en Medio o Alto.', 'Revisa los bots: expulsa los que no uses y quita «Administrador» a los demás.', 'Borra webhooks antiguos. Quien tenga su enlace puede escribir en tu canal.', 'Ordena los roles: el bot de seguridad, arriba del todo.', 'Activa el filtro de contenido y las reglas de AutoMod de Discord.', 'Pon una verificación con captcha a quien entra.', 'Ten una copia de canales y roles, y haz una nueva cuando cambies algo grande.'] },
        { h: 'Cómo te ayuda ASTRIX', p: ['Su escáner revisa casi todo esto por ti: permisos, roles, bots, webhooks y ajustes. Te da una nota de 0 a 100, dice qué falla y arregla lo básico con un botón. Es gratis.'] },
      ],
      faq: [
        ['¿Cada cuánto hay que revisarlo?', 'Cada vez que entre gente nueva al staff o añadas un bot, y si no, una vez al mes.'],
        ['¿Es peligroso dar «Administrador» a un bot?', 'Si roban el token de ese bot, sí: pueden hacer cualquier cosa en tu servidor. Dale solo los permisos que use.'],
      ],
    },
    en: {
      slug: 'how-to-protect-discord-server', menu: 'Protect your server', title: 'How to protect a Discord server: a step-by-step checklist',
      desc: 'A checklist to protect your Discord server: permissions, roles, bots, webhooks, verification and backups, in plain language.',
      h1: 'How to protect your Discord server',
      lead: 'Ten things you can check today. Most of them need no bot.',
      blocks: [
        { h: 'The checklist', ol: ['Turn on two-factor authentication on your account and require it for staff.', 'Give “Administrator” only to those who truly need it. Ideally nobody but you.', 'Remove mass mentions and unrestricted thread creation from @everyone.', 'Set the server verification level to Medium or High.', 'Review your bots: kick the ones you do not use and remove “Administrator” from the rest.', 'Delete old webhooks. Anyone with the link can post in your channel.', 'Order your roles: the security bot goes at the top.', 'Turn on Discord’s content filter and AutoMod rules.', 'Add captcha verification for new members.', 'Keep a backup of channels and roles, and make a new one after big changes.'] },
        { h: 'How ASTRIX helps', p: ['Its scanner checks almost all of this for you: permissions, roles, bots, webhooks and settings. It gives you a score from 0 to 100, tells you what is wrong and fixes the basics with one button. It is free.'] },
      ],
      faq: [
        ['How often should I check?', 'Whenever someone joins your staff or you add a bot, and otherwise once a month.'],
        ['Is it dangerous to give a bot “Administrator”?', 'If that bot’s token is stolen, yes: they can do anything in your server. Give it only the permissions it uses.'],
      ],
    },
  },
  {
    id: 'privacy', legal: true,
    es: {
      slug: 'privacidad', menu: 'Privacidad', title: 'Política de privacidad', desc: 'Qué datos guarda ASTRIX, para qué, cuánto tiempo y cómo pedir que se borren.',
      h1: 'Política de privacidad', lead: 'Qué guarda ASTRIX, para qué y cómo pedir que se borre. Última actualización: 31 de diciembre de 2026.',
      blocks: [
        { h: 'Quién lo lleva', p: ['ASTRIX es un bot de Discord independiente creado por Lafu. No es de Discord, ni de Roblox, ni de ER:LC.'] },
        { h: 'Qué guarda', ul: ['Al entrar en la web con Discord: tu ID, tu nombre, tu foto y la lista de tus servidores, para enseñarte los que puedes administrar. ASTRIX no pide ni recibe tu correo.', 'De cada servidor: los ajustes, y una copia de sus canales, roles y permisos.', 'Lo que se usa en cada función: sanciones, tickets y sus transcripciones, turnos, sugerencias, formularios, notas, documentos de rol, economía, sorteos y cumpleaños.', 'Para la seguridad: quién hizo cada cambio, entradas y salidas, y una lista negra de cuentas y bots que han atacado servidores, compartida entre los servidores con ASTRIX.', 'Para detectar lo raro, un resumen de qué hace el staff y a qué horas.', 'Publicaciones públicas de internet en las que alguien pide un bot, para poder contestarle. Solo las ve el creador.'] },
        { h: 'Los mensajes', p: ['Las protecciones leen los mensajes en el momento para detectar spam, estafas e insultos. No se guarda el chat entero: solo lo que hace falta, como la transcripción de un ticket, la respuesta de un formulario o el mensaje que ha hecho saltar un aviso.', 'Si un servidor activa las funciones de inteligencia artificial, los textos que necesitan se envían a Google (Gemini) o a Mistral para analizarlos.'] },
        { h: 'Cuánto tiempo', ul: ['La sesión de la web, hasta 30 días sin usarla.', 'Las copias automáticas, 90 días; las que hace el staff a mano, un año.', 'Los ataques grabados, 90 días. El resumen del staff, 120 días.', 'Los ajustes, las sanciones y los demás datos del servidor, mientras los use el servidor o hasta que se pida borrarlos.', 'La lista negra, mientras haga falta para proteger a los servidores. Se puede apelar desde la web.'] },
        { h: 'Con quién se comparte', p: ['No se venden datos ni se usan para publicidad. Para funcionar, los datos pasan por los servicios donde están alojados el bot, la web y la base de datos (Wispbyte, Vercel y Neon) y por Discord.'] },
        { h: 'Cookies', p: ['Solo las necesarias: la de tu sesión, la de la comprobación de seguridad y, si llegas con el enlace de otro servidor, una que lo recuerda. No hay cookies de publicidad ni de seguimiento.'] },
        { h: 'Tus derechos', p: ['Puedes pedir una copia de tus datos, corregirlos o borrarlos. Los datos de un servidor los puede pedir su dueño. Quizá se conserve lo mínimo para proteger a los demás servidores de una cuenta que los ha atacado.'], contact: true },
      ],
    },
    en: {
      slug: 'privacy', menu: 'Privacy', title: 'Privacy policy', desc: 'What data ASTRIX stores, why, for how long and how to ask for its deletion.',
      h1: 'Privacy policy', lead: 'What ASTRIX stores, why, and how to ask for its deletion. Last updated: 31 December 2026.',
      blocks: [
        { h: 'Who runs it', p: ['ASTRIX is an independent Discord bot created by Lafu. It is not made by Discord, Roblox or ER:LC.'] },
        { h: 'What it stores', ul: ['When you log in with Discord: your ID, name, avatar and server list, to show you the ones you can manage. ASTRIX does not ask for or receive your email.', 'For each server: its settings, and a backup of its channels, roles and permissions.', 'What each feature needs: sanctions, tickets and their transcripts, shifts, suggestions, forms, exam results, roleplay documents, economy, giveaways and birthdays.', 'For security: who made each change, joins and leaves, and a blacklist of accounts and bots that have attacked servers, shared between servers with ASTRIX.', 'To notice unusual activity, a summary of what staff do and at what times.', 'Public posts on the internet where someone asks for a bot, so we can answer. Only the creator sees them.'] },
        { h: 'Messages', p: ['Protections read messages as they arrive to detect spam, scams and insults. The full chat is not stored: only what is needed, such as a ticket transcript, a form answer or the message that triggered an alert.', 'If a server turns on the artificial intelligence features, the texts they need are sent to Google (Gemini) or Mistral for analysis.'] },
        { h: 'For how long', ul: ['The web session, up to 30 days without use.', 'Automatic backups, 90 days; backups made by staff, one year.', 'Recorded attacks, 90 days. The staff summary, 120 days.', 'Settings, sanctions and other server data, while the server uses them or until deletion is requested.', 'The blacklist, for as long as it is needed to protect servers. You can appeal on the website.'] },
        { h: 'Who it is shared with', p: ['Data is not sold or used for advertising. To work, it passes through the services that host the bot, the website and the database (Wispbyte, Vercel and Neon) and through Discord.'] },
        { h: 'Cookies', p: ['Only necessary ones: your session, the security check and, if you arrive through another server’s link, one that remembers it. There are no advertising or tracking cookies.'] },
        { h: 'Your rights', p: ['You can ask for a copy of your data, or to have it corrected or deleted. A server’s data can be requested by its owner. The minimum needed to protect other servers from an account that attacked them may be kept.'], contact: true },
      ],
    },
  },
  {
    id: 'terms', legal: true,
    es: {
      slug: 'condiciones', menu: 'Condiciones', title: 'Condiciones de uso', desc: 'Las condiciones para usar ASTRIX en tu servidor de Discord.',
      h1: 'Condiciones de uso', lead: 'Al añadir ASTRIX a un servidor o usar esta web aceptas esto. Última actualización: 31 de diciembre de 2026.',
      blocks: [
        { h: 'Qué puedes hacer', p: ['Puedes añadir ASTRIX a los servidores que administras y usar sus funciones respetando las normas de Discord.'] },
        { h: 'Qué no', ul: ['Usarlo para atacar, acosar, engañar o hacer spam.', 'Intentar saltarse sus límites, entrar en servidores ajenos o tumbar el servicio.', 'Hacerse pasar por ASTRIX o por su creador.', 'Pedir por formularios o tickets contraseñas, datos de pago u otros datos sensibles.'] },
        { h: 'La seguridad tiene límites', p: ['ASTRIX reduce mucho el riesgo, pero ningún bot puede garantizar que un servidor no sufra daños. Depende de los permisos que le des, de su puesto en la lista de roles y de que Discord funcione. El servicio se ofrece tal como está.', 'Quien administra el servidor decide qué protecciones enciende y responde de cómo se usan.'] },
        { h: 'Lista negra', p: ['Las cuentas y los bots que atacan servidores pueden entrar en una lista compartida. Si crees que es un error, puedes apelar desde la web.'] },
        { h: 'Premium y donaciones', p: ['Premium se activa con un código para un servidor y durante el tiempo que se indique. Las donaciones son voluntarias y ayudan a mantener el bot.'] },
        { h: 'Cambios y cierre', p: ['ASTRIX puede cambiar, parar por mantenimiento o dejar de atender a quien incumpla estas condiciones. Puedes dejar de usarlo cuando quieras: basta con expulsar al bot.'], contact: true },
      ],
    },
    en: {
      slug: 'terms', menu: 'Terms', title: 'Terms of service', desc: 'The terms for using ASTRIX in your Discord server.',
      h1: 'Terms of service', lead: 'By adding ASTRIX to a server or using this website you accept these terms. Last updated: 31 December 2026.',
      blocks: [
        { h: 'What you can do', p: ['You may add ASTRIX to servers you manage and use its features while following Discord’s rules.'] },
        { h: 'What you cannot do', ul: ['Use it to attack, harass, deceive or spam.', 'Try to bypass its limits, access other people’s servers or take the service down.', 'Impersonate ASTRIX or its creator.', 'Use forms or tickets to ask for passwords, payment details or other sensitive data.'] },
        { h: 'Security has limits', p: ['ASTRIX greatly reduces risk, but no bot can guarantee that a server will never be harmed. It depends on the permissions you give it, on its position in the role list and on Discord working. The service is provided as is.', 'Whoever manages the server decides which protections are on and is responsible for how they are used.'] },
        { h: 'Blacklist', p: ['Accounts and bots that attack servers may be added to a shared list. If you think it is a mistake, you can appeal on the website.'] },
        { h: 'Premium and donations', p: ['Premium is activated with a code for one server and for the time stated. Donations are voluntary and help keep the bot running.'] },
        { h: 'Changes and termination', p: ['ASTRIX may change, stop for maintenance or stop serving anyone who breaks these terms. You can stop using it at any time: just kick the bot.'], contact: true },
      ],
    },
  },
];

module.exports = { PAGES, ART };
