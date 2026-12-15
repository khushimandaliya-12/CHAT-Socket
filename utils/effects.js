// Message effect: mokalta "aakhi screen" animation (frontend: components/Chat/EffectOverlay.js)
const EFFECTS = ['confetti', 'hearts', 'fireworks', 'snow'];

// Browser e mokalelu effect: manyu hoy to e j, nahi to null
const cleanEffect = (effect) => (EFFECTS.includes(effect) ? effect : null);

module.exports = { EFFECTS, cleanEffect };
