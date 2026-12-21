/**
 * Eggverse: WebGL1 fallback switch. Set once, before the renderer is made, when the browser
 * has no WebGL2 (old Safari, old GPUs). Shaders that need WebGL2-only features read it and
 * use a WebGL1 path instead (2D atlases instead of texture arrays, no float render targets).
 */
export const GL1 = { on: false };
export function detectWebGL1Only(): boolean {
  if (typeof document === 'undefined') return false;
  const forced = /[?&]gl=1\b/.test(location.search);
  if (forced) return true;
  try { return !document.createElement('canvas').getContext('webgl2'); } catch { return true; }
}
