/**
 * Ayuda de la IA para el staff (módulo «IA de ASTRIX» → «Ayuda para el staff»):
 *  - Reportes: resumen del caso y sanción sugerida según la normativa del servidor.
 *  - Entrevistas de verificación: aceptar o rechazar, con el motivo.
 * Siempre es una sugerencia: los botones siguen siendo del staff. Se responde debajo del mensaje del staff,
 * en segundo plano (el jugador no espera a la IA).
 */
const { Routes } = require('discord.js');
const brand = require('../../brand');
const ai = require('./ai');

const clip = (t, n) => (String(t || '').length > n ? `${String(t).slice(0, n - 1)}…` : String(t || ''));
const BLACK = 0x010101;

async function post(client, channelId, messageId, embed) {
  return client.rest.post(Routes.channelMessages(channelId), {
    body: { embeds: [embed], message_reference: messageId ? { message_id: messageId, fail_if_not_exists: false } : undefined, allowed_mentions: { parse: [] } },
  }).catch(() => null);
}

/** Resumen y sanción sugerida para un reporte nuevo. */
async function reportAdvice(client, gid, cfg, r) {
  if (cfg.ai?.reportHelp === false || !r?.channel_id || !(await ai.usable(gid, cfg))) return null;
  const rules = String(cfg.rules?.content || '').slice(0, 6000);
  const data = await ai.chat({
    gid, cfg, json: true, maxTokens: 450, temperature: 0.2,
    system: 'Ayudas al staff de un servidor de rol de Discord a revisar reportes. Lee el reporte y la normativa. Responde SOLO con JSON: {"resumen": "2 frases", "norma": "norma que se incumpliría o «ninguna clara»", "gravedad": "baja|media|alta", "sancion": "sanción sugerida (aviso, aislamiento X, expulsión, baneo…) o «revisar pruebas»", "falta": "qué pruebas o datos faltan, o «nada»"}. No des por cierto lo que no se puede comprobar.',
    user: `NORMATIVA:\n${rules || '(no hay normativa en el panel)'}\n\nREPORTE:\nReportado: ${r.target}\nQué ha pasado: ${r.reason}\nDónde/cuándo: ${r.place || 'no consta'}\nPruebas: ${r.evidence || 'ninguna'}`,
  }).catch(() => null);
  if (!data?.resumen) return null;
  const sev = { baja: '🟢 Baja', media: '🟠 Media', alta: '🔴 Alta' }[String(data.gravedad).toLowerCase()] || '⚪ Sin valorar';
  return post(client, r.channel_id, r.message_id, {
    title: `🤖 Opinión de la IA · Reporte #${r.number}`,
    description: clip(data.resumen, 600),
    color: BLACK,
    fields: [
      { name: '📜 Norma', value: clip(data.norma, 300) || '—', inline: true },
      { name: '🚦 Gravedad', value: sev, inline: true },
      { name: '⚖️ Sanción sugerida', value: clip(data.sancion, 300) || '—', inline: true },
      { name: '🔎 Falta comprobar', value: clip(data.falta, 500) || 'nada' },
    ],
    footer: { text: `🤖 ${brand.name} IA · Solo es una sugerencia: decide el staff` },
  });
}

/** Opinión sobre una entrevista de verificación. */
async function interviewAdvice(client, gid, cfg, app) {
  if (cfg.ai?.interviewHelp === false || !app?.channelId || !(await ai.usable(gid, cfg))) return null;
  const qa = app.questions.map((q, i) => `P${i + 1}: ${q}\nR: ${String(app.answers[i] || '(sin respuesta)').slice(0, 1200)}`).join('\n\n');
  const data = await ai.chat({
    gid, cfg, json: true, maxTokens: 450, temperature: 0.2,
    system: 'Ayudas al staff de un servidor de rol de Discord a revisar entrevistas de entrada. Valora si las respuestas son serias, coherentes, con esfuerzo y si demuestran entender el rol y la normativa. Señala si parecen copiadas, generadas por IA o hechas sin ganas. Responde SOLO con JSON: {"decision": "aceptar|rechazar|dudosa", "nota": número de 0 a 10, "motivo": "1-2 frases", "puntos": ["detalle 1", "detalle 2"]}.',
    user: `NORMATIVA (resumen):\n${String(cfg.rules?.content || '').slice(0, 3000) || '(no hay)'}\n\nENTREVISTA:\n${qa.slice(0, 9000)}`,
  }).catch(() => null);
  if (!data?.decision) return null;
  const dec = { aceptar: '✅ Aceptar', rechazar: '❌ Rechazar', dudosa: '🤔 Dudosa: revisadla con calma' }[String(data.decision).toLowerCase()] || '🤔 Dudosa';
  const nota = Math.max(0, Math.min(10, Math.round(Number(data.nota) || 0)));
  return post(client, app.channelId, app.messageId, {
    title: '🤖 Opinión de la IA sobre la entrevista',
    description: `**${dec}** · Nota: **${nota}/10**\n${clip(data.motivo, 500)}`,
    color: BLACK,
    fields: Array.isArray(data.puntos) && data.puntos.length ? [{ name: '🔎 Detalles', value: clip(data.puntos.slice(0, 5).map((p) => `› ${clip(p, 180)}`).join('\n'), 1024) }] : [],
    footer: { text: `🤖 ${brand.name} IA · Solo es una sugerencia: los botones de arriba siguen siendo vuestros` },
  });
}

/** Lo lanza en segundo plano (Vercel espera a que termine aunque ya se haya respondido al jugador). */
function later(promise) {
  return require('../../web/keepalive')(promise);
}

module.exports = { reportAdvice, interviewAdvice, later };
