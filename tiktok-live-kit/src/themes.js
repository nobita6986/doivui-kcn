// Load a theme from themes/<id>/: theme.json (content, rules, voice...) + scene.json (scene layout).

import fs from 'node:fs';
import path from 'node:path';

const readJson = (f, fallback = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };

/** Themes in one or more folders (the first folder wins on duplicate names). Each theme carries the `dir` that contains it. */
export function listThemes(dirs) {
  const seen = new Map();
  for (const dir of [].concat(dirs)) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const d of entries) {
      if (!d.isDirectory() || d.name.startsWith('_') || d.name.startsWith('.') || seen.has(d.name)) continue;
      const t = readJson(path.join(dir, d.name, 'theme.json'));
      if (t) seen.set(d.name, { id: d.name, name: t.name || d.name, description: t.description || '', dir: path.join(dir, d.name) });
    }
  }
  return [...seen.values()];
}

// Kit settings added to every theme (if a theme declares the same id, the theme's version is used)
const STANDARD_SETTINGS = [
  { id: 'voiceEnabled', label: 'Giọng đọc xướng tên', type: 'toggle', default: true },
  { id: 'voiceVolume', label: 'Âm lượng giọng đọc', type: 'range', min: 0, max: 100, default: 90 },
  { id: 'musicVolume', label: 'Âm lượng nhạc nền (assets/music)', type: 'range', min: 0, max: 100, default: 30 },
  { id: 'sfxVolume', label: 'Âm lượng tiếng hiệu ứng (assets/sfx)', type: 'range', min: 0, max: 100, default: 60 },
  { id: 'ambientFx', label: 'Hiệu ứng môi trường (khói, hạt rơi, tia sáng)', type: 'toggle', default: true },
  { id: 'cameraFx', label: 'Camera zoom vào người tặng quà lớn', type: 'toggle', default: true },
  { id: 'chroma', label: 'Nền xanh để ghép trong OBS (chroma key)', type: 'toggle', default: false },
  { id: 'periodicEnabled', label: 'Nội dung định kỳ khi chat vắng', type: 'toggle', default: true },
];

export function loadTheme(dirs, id) {
  const all = listThemes(dirs);
  const found = all.find((t) => t.id === id) || all[0];
  if (!found) throw new Error(`Không có theme nào trong ${[].concat(dirs).join(', ')}`);
  if (found.id !== id) console.warn(`[theme] không thấy "${id}", dùng "${found.id}"`);
  const pick = found.id, dir = found.dir;
  const t = readJson(path.join(dir, 'theme.json'), {});
  const own = Array.isArray(t.settings) ? t.settings : [];
  return {
    id: pick,
    dir,
    name: t.name || pick,
    width: t.width || 1080,
    height: t.height || 1920,
    actions: Array.isArray(t.actions) && t.actions.length ? t.actions : [{ id: 'default', label: 'Mặc định' }],
    titles: t.titles || [],
    goals: t.goals || [],
    rules: t.rules || {},
    text: t.text || {},
    settings: [...own, ...STANDARD_SETTINGS.filter((s) => !own.some((o) => o.id === s.id))],
    voice: t.voice || {},
    periodic: t.periodic || {},
    prompts: t.prompts || {},
    prompts: t.prompts || {},
    draws: t.draws || {},
    // overlay-only fields, passed through unchanged by the server
    characters: t.characters || [],
    animations: t.animations || {},
    npcs: t.npcs || [],
    hud: t.hud || {},
    colors: t.colors || {},
    sounds: t.sounds || {},
    bigGift: t.bigGift || {},
    reactions: t.reactions || {},
    workshop: t.workshop || null,
    quiz: t.quiz || null,
    quizSeedFile: path.join(dir, 'questions.json'),
    scene: readJson(path.join(dir, 'scene.json'), {}),
  };
}

/** Theme setting values: defaults from theme.json, overridden by saved values (only declared keys are accepted). */
export function settingValues(theme, saved = {}) {
  const out = {};
  for (const f of theme.settings) {
    let v = saved[f.id] ?? f.default;
    if (f.type === 'range') v = Math.min(f.max ?? 100, Math.max(f.min ?? 0, Number(v) || 0));
    else if (f.type === 'toggle') v = Boolean(v);
    else if (f.type === 'select') v = (f.options || []).some((o) => o.value === v) ? v : f.default;
    else v = String(v ?? '').slice(0, 500);
    out[f.id] = v;
  }
  return out;
}
