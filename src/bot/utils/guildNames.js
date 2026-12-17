/** Nombre de cada servidor según Discord (para los textos por defecto cuando no se ha puesto uno propio). */
const names = new Map();
module.exports = {
  set(id, name) { if (id && name) names.set(String(id), String(name)); },
  get(id) { return (id && names.get(String(id))) || ''; },
};
