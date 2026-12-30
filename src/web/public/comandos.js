/* Los comandos /creador: tarjeta del Centro de mando. Qué hacen, en qué servidores salen y el aviso de entradas y salidas. */
(() => {
  'use strict';
  window.AstrixComandos = function comandos(ctx) {
    const { h, api, toast, tile } = ctx;
    const box = h('section.cmd2', h('div.card', h('div.loader', h('div.spinner'), 'Cargando…')));
    let d; let all = false;

    const load = async () => {
      try { d = await api('GET', '/creator/commands'); draw(); } catch (e) {
        box.replaceChildren(h('div.card', h('div.callout.danger', h('div.callout-icon', '⚠️'), h('div.grow', h('b', 'No se han podido cargar tus comandos'), h('p', e.message)), h('button.btn.small', { type: 'button', onclick: load }, 'Probar otra vez'))));
      }
    };
    /** Interruptor que guarda al momento y vuelve atrás si no se puede. */
    function toggle(label, help, on, body, own) {
      const input = h('input', { type: 'checkbox', 'aria-label': label });
      input.checked = on;
      input.addEventListener('change', async () => {
        input.disabled = true;
        try { d = await api('POST', '/creator/commands', body(input.checked)); toast('Guardado'); draw(); } catch (e) { input.checked = !input.checked; input.disabled = false; toast(e.message, 'error'); }
      });
      return h('label.toggle-field', h('div', h('div.lbl', own ? { translate: 'no' } : {}, label), help ? h('div.help', help) : null), h('span.switch', input, h('span')));
    }
    function draw() {
      const list = all ? d.servers : d.servers.slice(0, 6);
      box.replaceChildren(
        h('div.card',
          h('div.card-head', tile('⌨️', 'Configuración'), h('div.grow', h('h3', 'Tus comandos'), h('p', 'Se usan en Discord y solo te hacen caso a ti. Las respuestas solo las ves tú.'))),
          h('ul.cmd2-list', d.commands.map((c) => h('li', h('code', { translate: 'no' }, `/creador ${c.name}`), h('span', c.text))))),
        h('div.card',
          h('div.card-head', tile('🏰', 'Configuración'), h('div.grow', h('h3', 'Dónde salen'), h('p', 'De serie, solo en tus servidores.'))),
          h('div.cmd2-on', list.map((g) => toggle(g.name, g.own ? 'Es tuyo' : null, g.on, (on) => ({ guildId: g.id, on }), true))),
          d.servers.length > list.length ? h('button.btn.small', { type: 'button', onclick: () => { all = true; draw(); } }, `Ver los ${d.servers.length}`) : null,
          h('p.help', 'Donde esté encendido, los administradores pueden ver el nombre del comando en su lista, pero no les funciona.'),
          h('hr'),
          toggle('Avisarme por privado', 'Cuando ASTRIX entre en un servidor o salga de él.', d.notify, (on) => ({ notify: on }))));
    }
    load();
    return box;
  };
})();
