/** Genera una transcripción HTML de un canal (para tickets). */

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function formatContent(text, guild) {
  let s = esc(text);
  // Menciones
  s = s.replace(/&lt;@!?(\d+)&gt;/g, (m, id) => {
    const member = guild.members.cache.get(id);
    return `<span class="mention">@${esc(member?.displayName || id)}</span>`;
  });
  s = s.replace(/&lt;@&amp;(\d+)&gt;/g, (m, id) => `<span class="mention">@${esc(guild.roles.cache.get(id)?.name || id)}</span>`);
  s = s.replace(/&lt;#(\d+)&gt;/g, (m, id) => `<span class="mention">#${esc(guild.channels.cache.get(id)?.name || id)}</span>`);
  s = s.replace(/&lt;t:(\d+)(?::\w)?&gt;/g, (m, t) => new Date(Number(t) * 1000).toLocaleString('es-ES'));
  // Markdown básico
  s = s.replace(/```([\s\S]*?)```/g, '<pre>$1</pre>');
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/__([^_]+)__/g, '<u>$1</u>');
  s = s.replace(/\*([^*\n]+)\*/g, '<i>$1</i>');
  s = s.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  s = s.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  return s.replace(/\n/g, '<br>');
}

async function fetchAllMessages(channel, limit = 3000) {
  const all = [];
  let before;
  while (all.length < limit) {
    const batch = await channel.messages.fetch({ limit: 100, before }).catch(() => null);
    if (!batch || !batch.size) break;
    all.push(...batch.values());
    before = batch.last().id;
    if (batch.size < 100) break;
  }
  return all.reverse();
}

async function createTranscript(channel, info = {}) {
  const guild = channel.guild;
  const messages = await fetchAllMessages(channel);
  const rows = messages.map((m) => {
    const avatar = m.author.displayAvatarURL({ extension: 'png', size: 64 });
    const name = m.member?.displayName || m.author.globalName || m.author.username;
    const color = m.member?.displayHexColor && m.member.displayHexColor !== '#000000' ? m.member.displayHexColor : '#e2e8f0';
    const time = m.createdAt.toLocaleString('es-ES', { timeZone: info.timezone || 'Europe/Madrid' });
    const content = m.content ? `<div class="content">${formatContent(m.content, guild)}</div>` : '';
    const embeds = m.embeds.map((e) => `
      <div class="embed" style="border-color:${e.hexColor || '#5865f2'}">
        ${e.author?.name ? `<div class="e-author">${esc(e.author.name)}</div>` : ''}
        ${e.title ? `<div class="e-title">${esc(e.title)}</div>` : ''}
        ${e.description ? `<div class="e-desc">${formatContent(e.description, guild)}</div>` : ''}
        ${(e.fields || []).map((f) => `<div class="e-field"><b>${esc(f.name)}</b><div>${formatContent(f.value, guild)}</div></div>`).join('')}
        ${e.image?.url ? `<img class="e-img" src="${esc(e.image.url)}" alt="">` : ''}
        ${e.footer?.text ? `<div class="e-footer">${esc(e.footer.text)}</div>` : ''}
      </div>`).join('');
    const files = [...m.attachments.values()].map((a) => (a.contentType?.startsWith('image/')
      ? `<a href="${esc(a.url)}" target="_blank" rel="noopener"><img class="att-img" src="${esc(a.url)}" alt="${esc(a.name)}"></a>`
      : `<a class="file" href="${esc(a.url)}" target="_blank" rel="noopener">📎 ${esc(a.name)}</a>`)).join('');
    return `
    <div class="msg">
      <img class="avatar" src="${esc(avatar)}" alt="">
      <div class="body">
        <div class="head"><span class="name" style="color:${esc(color)}">${esc(name)}</span>${m.author.bot ? '<span class="bot">BOT</span>' : ''}<span class="time">${esc(time)}</span></div>
        ${content}${embeds}${files}
      </div>
    </div>`;
  }).join('');

  const meta = Object.entries(info.meta || {}).map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');

  const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Transcripción · #${esc(channel.name)}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#1e1f22;color:#dbdee1;font-family:"gg sans","Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-size:15px}
header{background:linear-gradient(135deg,#5865f2,#3b3f99);padding:28px 32px;color:#fff}
header h1{margin:0 0 6px;font-size:24px}header p{margin:0;opacity:.85}
.meta{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px;padding:16px 32px;background:#2b2d31;border-bottom:1px solid #3f4147}
.meta div{background:#313338;border-radius:8px;padding:10px 12px}.meta span{display:block;font-size:11px;text-transform:uppercase;color:#949ba4;margin-bottom:2px}
.list{padding:16px 24px;max-width:1100px}
.msg{display:flex;gap:14px;padding:8px 8px;border-radius:6px}.msg:hover{background:#2e3035}
.avatar{width:40px;height:40px;border-radius:50%;flex-shrink:0}
.head{display:flex;align-items:baseline;gap:8px;margin-bottom:2px}.name{font-weight:600}.time{font-size:12px;color:#949ba4}
.bot{background:#5865f2;color:#fff;font-size:10px;padding:1px 5px;border-radius:4px;font-weight:700}
.content{line-height:1.45;word-wrap:break-word}.mention{background:rgba(88,101,242,.3);color:#c9cdfb;border-radius:3px;padding:0 2px}
code{background:#2b2d31;padding:1px 4px;border-radius:4px}pre{background:#2b2d31;padding:8px;border-radius:6px;white-space:pre-wrap}
a{color:#00a8fc}.embed{background:#2b2d31;border-left:4px solid;border-radius:4px;padding:10px 14px;margin-top:6px;max-width:520px}
.e-author{font-size:13px;font-weight:600}.e-title{font-weight:700;color:#fff;margin-bottom:4px}.e-desc{font-size:14px;line-height:1.4}
.e-field{margin-top:6px;font-size:14px}.e-img{max-width:100%;border-radius:4px;margin-top:8px}.e-footer{font-size:12px;color:#949ba4;margin-top:8px}
.att-img{max-width:360px;max-height:300px;border-radius:6px;margin-top:6px;display:block}.file{display:inline-block;margin-top:6px;background:#2b2d31;padding:8px 12px;border-radius:6px}
footer{padding:20px 32px;color:#949ba4;font-size:13px}
</style></head><body>
<header><h1>🎫 Transcripción de #${esc(channel.name)}</h1><p>${esc(guild.name)} · ${messages.length} mensajes</p></header>
<div class="meta">${meta}</div>
<div class="list">${rows || '<p>No hay mensajes.</p>'}</div>
<footer>Generado el ${esc(new Date().toLocaleString('es-ES', { timeZone: info.timezone || 'Europe/Madrid' }))}</footer>
</body></html>`;

  return { buffer: Buffer.from(html, 'utf8'), count: messages.length };
}

module.exports = { createTranscript };
