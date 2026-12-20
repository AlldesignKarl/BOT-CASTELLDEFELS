/**
 * Comprobación rápida sin conectarse a Discord:
 *  - carga todos los comandos y valida su estructura
 *  - comprueba que la configuración por defecto es válida
 * Uso: npm run check
 */
process.env.DATA_DIR = ':memory:';
delete process.env.DATABASE_URL;
const { commands, commandsJson } = require('../src/bot/core');
const { modules, sanitizeModule, getConfig } = require('../src/config');

let errors = 0;
const fail = (msg) => {
  errors += 1;
  console.error(`❌ ${msg}`);
};

// Comandos
const json = commandsJson();
const names = new Set();
for (const c of json) {
  if (names.has(c.name)) fail(`Comando duplicado: /${c.name}`);
  names.add(c.name);
  // Los del menú de clic derecho (tipo 2 y 3) pueden tener mayúsculas y espacios
  const menu = c.type === 2 || c.type === 3;
  if (menu ? !/^.{1,32}$/u.test(c.name) : !/^[-_\p{Ll}\p{N}]{1,32}$/u.test(c.name)) fail(`Nombre no válido: ${c.name}`);
  const walk = (opts = [], where) => {
    for (const o of opts) {
      if (!/^[-_\p{Ll}\p{N}]{1,32}$/u.test(o.name)) fail(`Opción no válida en ${where}: ${o.name}`);
      if (!o.description || o.description.length > 100) fail(`Descripción no válida en ${where} → ${o.name}`);
      if (o.options) walk(o.options, `${where} ${o.name}`);
    }
  };
  walk(c.options, `/${c.name}`);
  const size = JSON.stringify(c).length;
  if (size > 8000) fail(`/${c.name} es demasiado grande (${size})`);
}
if (json.length > 100) fail(`Demasiados comandos: ${json.length}`);
console.log(`✅ ${json.length} comandos: ${json.map((c) => `/${c.name}`).join(' ')}`);
for (const c of commands) if (typeof c.execute !== 'function') fail(`/${c.data.name} no tiene execute()`);

// Configuración
const cfg = getConfig('000000000000000000');
for (const m of modules) {
  const clean = sanitizeModule(m.key, cfg[m.key]);
  if (JSON.stringify(clean) !== JSON.stringify(cfg[m.key])) {
    for (const k of Object.keys(clean)) if (JSON.stringify(clean[k]) !== JSON.stringify(cfg[m.key][k])) fail(`Valor por defecto no válido: ${m.key}.${k} → ${JSON.stringify(cfg[m.key][k])} ≠ ${JSON.stringify(clean[k])}`);
  }
}
console.log(`✅ ${modules.length} módulos de configuración`);

if (errors) {
  console.error(`\n${errors} error(es)`);
  process.exit(1);
}
console.log('\nTodo correcto ✨');
process.exit(0);
