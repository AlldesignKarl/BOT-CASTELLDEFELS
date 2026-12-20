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

module.exports = { BLACK, terminal, plain };
