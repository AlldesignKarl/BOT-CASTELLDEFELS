/**
 * Estilo «ASTRIX Security»: barra negra en los avisos y cabeceras tipo terminal (bloque ANSI negro con
 * letras de colores). En el móvil de Discord los colores ANSI no se ven, pero el texto sí.
 */
const BLACK = 0x010101;
const COLORS = { gris: 30, rojo: 31, verde: 32, amarillo: 33, azul: 34, rosa: 35, cian: 36, blanco: 37 };

/** lines: [[color, texto], …] → bloque ```ansi``` */
function terminal(lines) {
  const body = lines.filter(Boolean).map(([color, text]) => `\u001b[1;${COLORS[color] || 37}m${String(text).replace(/`/g, "'")}\u001b[0m`).join('\n');
  return `\`\`\`ansi\n${body}\n\`\`\``;
}

/** Quita los emojis del principio de un texto (para meterlo en el bloque de terminal). */
function plain(text) {
  return String(text || '').replace(/^[^\p{L}\p{N}(]+/u, '').replace(/[`*]/g, '').trim();
}

/**
 * Aplica a un aviso el estilo elegido en Seguridad → «Estilo de los avisos»: color, cabecera, pie e imagen
 * (la de cada aviso, la animación del logo, una propia o ninguna). Devuelve los archivos que hay que adjuntar.
 */
function dress(cfg, embed, banner = null) {
  const s = cfg?.security || {};
  if (/^#[0-9a-f]{6}$/i.test(s.alertColor || '')) embed.color = parseInt(s.alertColor.slice(1), 16) || BLACK;
  if (s.alertTerminal === false && embed.description) embed.description = embed.description.replace(/^```ansi\n[\s\S]*?\n```\n?/, '') || undefined;
  if (String(s.alertFooter || '').trim()) embed.footer = { text: s.alertFooter.trim().slice(0, 200) };
  const style = s.alertImage || 'escena';
  delete embed.image;
  if (style === 'ninguna') return undefined;
  if (style === 'propia' && /^https?:\/\//.test(s.alertImageUrl || '')) { embed.image = { url: s.alertImageUrl }; return undefined; }
  if (style === 'astrix') {
    const anim = require('../modules/welcome').animationImage();
    if (anim) {
      embed.image = { url: anim.url };
      return anim.file ? [{ name: 'astrix.gif', data: anim.file.attachment }] : undefined;
    }
  }
  if (!banner) return undefined;
  embed.image = { url: banner.url };
  return [banner.rest];
}

module.exports = { BLACK, terminal, plain, dress };
