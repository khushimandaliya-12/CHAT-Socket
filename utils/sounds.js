// Sound na naam (frontend/src/utils/tones.js sathe sarkha rakho). 'none' = awaaj nahi.
const MESSAGE_TONES = ['none', 'ding', 'pop', 'drop', 'chime', 'bell', 'knock', 'sparkle', 'bubble'];
const RING_TONES = ['none', 'classic', 'melody', 'digital', 'marimba', 'bells', 'soft', 'retro'];
const ALLOWED = { message_sound: MESSAGE_TONES, voice_sound: RING_TONES, video_sound: RING_TONES };
const SOUND_FIELDS = Object.keys(ALLOWED);

// Body ma aavela sound: { changes: { message_sound: 'pop' | null, ... } } athva { error }. null = default
function readSounds(body = {}) {
  const changes = {};
  for (const field of SOUND_FIELDS) {
    if (!(field in body)) continue;
    const value = body[field];
    if (value !== null && !ALLOWED[field].includes(value)) return { error: 'Pick a sound from the list' };
    changes[field] = value;
  }
  return { changes };
}

// Row mathi fakt sound vala field
const pickSounds = (row) => Object.fromEntries(SOUND_FIELDS.map((f) => [f, row?.[f] ?? null]));

module.exports = { SOUND_FIELDS, readSounds, pickSounds };
