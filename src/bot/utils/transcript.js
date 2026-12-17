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
    const user = guild.client?.users?.cache?.get(id);
    return `<span class="mention">@${esc(member?.displayName || user?.globalName || user?.username || 'usuario')}</span>`;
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

  const icon = guild.iconURL?.({ extension: 'png', size: 128 });
  const generated = new Date().toLocaleString('es-ES', { timeZone: info.timezone || 'Europe/Madrid' });
  const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Transcripción · #${esc(channel.name)}</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#060608;color:#d9dce1;font-family:"gg sans","Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.45}
.wrap{max-width:1060px;margin:0 auto;padding:0 20px 40px}
header{position:relative;overflow:hidden;background:radial-gradient(900px 300px at 10% -40%,rgba(255,106,31,.35),transparent 60%),radial-gradient(700px 260px at 100% 120%,rgba(56,189,248,.18),transparent 60%),#0b0b0f;border-bottom:1px solid #1f1f26}
header .in{max-width:1060px;margin:0 auto;padding:34px 20px 30px;display:flex;align-items:center;gap:20px}
.logo{width:76px;height:76px;border-radius:50%;padding:3px;background:linear-gradient(135deg,#FF6A1F,#FFB020 55%,#38BDF8);flex-shrink:0}
.logo img,.logo span{width:100%;height:100%;border-radius:50%;display:grid;place-items:center;background:#0b0b0f;object-fit:cover;font-size:30px}
.eyebrow{font-size:12px;font-weight:700;letter-spacing:.22em;color:#FFB020;text-transform:uppercase}
h1{margin:4px 0 4px;font-size:28px;color:#fff;line-height:1.15;word-break:break-word}
.sub{color:#9ca3af;font-size:14px}
.brand{height:4px;background:linear-gradient(90deg,#FF6A1F,#FFB020 45%,#38BDF8)}
.meta{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px;margin:24px 0}
.meta div{background:#101014;border:1px solid #1f1f26;border-radius:14px;padding:12px 14px}
.meta span{display:block;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#FF8A4C;margin-bottom:4px}
.meta b{color:#fff;font-weight:600;word-break:break-word}
.list{background:#0d0d11;border:1px solid #1f1f26;border-radius:18px;padding:10px}
.count{display:flex;justify-content:space-between;align-items:center;margin:0 4px 12px;color:#9ca3af;font-size:13px}
.msg{display:flex;gap:14px;padding:10px 12px;border-radius:12px}.msg:hover{background:#15151b}
.avatar{width:42px;height:42px;border-radius:50%;flex-shrink:0;background:#1f1f26}
.body{min-width:0;flex:1}
.head{display:flex;align-items:baseline;flex-wrap:wrap;gap:8px;margin-bottom:2px}.name{font-weight:700}.time{font-size:12px;color:#7b8190}
.bot{background:linear-gradient(135deg,#FF6A1F,#FFB020);color:#140800;font-size:10px;padding:1px 6px;border-radius:5px;font-weight:800;letter-spacing:.05em}
.content{word-wrap:break-word}.mention{background:rgba(255,138,76,.16);color:#FFC08F;border-radius:4px;padding:0 3px}
code{background:#1a1a21;padding:1px 5px;border-radius:5px;font-size:13px}pre{background:#1a1a21;padding:10px;border-radius:10px;white-space:pre-wrap;font-size:13px}
a{color:#7cc8ff}
.embed{background:#15151b;border:1px solid #23232b;border-left:4px solid;border-radius:10px;padding:12px 14px;margin-top:6px;max-width:540px}
.e-author{font-size:13px;font-weight:600}.e-title{font-weight:700;color:#fff;margin-bottom:4px}.e-desc{font-size:14px}
.e-field{margin-top:8px;font-size:14px}.e-field b{color:#fff}.e-img{max-width:100%;border-radius:8px;margin-top:10px;display:block}.e-footer{font-size:12px;color:#7b8190;margin-top:10px}
.att-img{max-width:min(380px,100%);max-height:320px;border-radius:10px;margin-top:6px;display:block}
.file{display:inline-block;margin-top:6px;background:#15151b;border:1px solid #23232b;padding:8px 12px;border-radius:10px;text-decoration:none}
.empty{padding:30px;text-align:center;color:#7b8190}
footer{padding:22px 4px 0;color:#7b8190;font-size:13px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}
@media (max-width:600px){header .in{padding:24px 16px 22px;gap:14px}.logo{width:58px;height:58px}h1{font-size:21px}.wrap{padding:0 12px 30px}.msg{padding:8px 6px;gap:10px}.avatar{width:36px;height:36px}}
</style></head><body>
<header><div class="in">
<div class="logo">${icon ? `<img src="${esc(icon)}" alt="">` : '<span>🎫</span>'}</div>
<div><div class="eyebrow">Transcripción de ticket</div><h1>#${esc(channel.name)}</h1><div class="sub">${esc(guild.name)}</div></div>
</div></header>
<div class="brand"></div>
<div class="wrap">
<div class="meta">${meta}</div>
<div class="count"><span>💬 ${messages.length} ${messages.length === 1 ? 'mensaje' : 'mensajes'}</span><span>🔒 Documento privado</span></div>
<div class="list">${rows || '<div class="empty">No hay mensajes.</div>'}</div>
<footer><span>Generado el ${esc(generated)}</span><span>${esc(guild.name)}</span></footer>
</div>
</body></html>`;

  return { buffer: Buffer.from(html, 'utf8'), count: messages.length };
}

module.exports = { createTranscript };
