/* The player's Eggo colors from their Eggverse profile (window.EggStore from the site's /js/store.js). */
export function playerColors(): Record<string, number> {
  const st = (globalThis as { EggStore?: { get(): { avatar?: { colors?: Record<string, string> } } } }).EggStore;
  let c: Record<string, string> | undefined;
  try { c = st?.get().avatar?.colors; } catch { c = undefined; }
  if (!c) return {};
  const out: Record<string, number> = {};
  const map: Record<string, string> = { head: 'shell', torso: 'torso', leftArm: 'larm', rightArm: 'rarm', leftLeg: 'lleg', rightLeg: 'rleg' };
  for (const [k, v] of Object.entries(map)) { const h = c[v]; if (h && /^#[0-9a-f]{6}$/i.test(h)) out[k] = parseInt(h.slice(1), 16); }
  return out;
}
