import type { Game } from './engine';
import { T_SHALLOW } from './types';

export interface PathOpt { breach: number; cross: boolean }
export interface Goal { x: number; y: number; r: number; rect?: { x: number; y: number; w: number; h: number } }

/** Returns movement cost multiplier for a cell for a given team, or -1 if blocked. */
export function cellCost(g: Game, team: number, i: number, opt: PathOpt): number {
  const v = g.grid[i];
  if (v === 0) return g.terrain[i] === T_SHALLOW ? 1.5 : 1;
  if (v < 4) return -1;
  const b = g.buildings.get(g.occ[i]);
  if (!b) return 1;
  const own = b.team === team;
  if (v === 5 && b.built) {
    if (b.gate === 'open') return 1;
    if (b.gate === 'auto' && own) return 1;
    if (b.gate === 'closed' && own) return -1;
  }
  if (own) return -1;
  if (opt.cross) return 3;
  return opt.breach > 0 ? opt.breach : -1;
}

let gS = new Float32Array(0), par = new Int32Array(0), stamp = new Uint32Array(0), closed = new Uint32Array(0), cur = 0;
let heapI: number[] = [], heapF: number[] = [];
function push(i: number, f: number) { let k = heapI.length; heapI.push(i); heapF.push(f); while (k > 0) { const p = (k - 1) >> 1; if (heapF[p] <= f) break; heapI[k] = heapI[p]; heapF[k] = heapF[p]; k = p; } heapI[k] = i; heapF[k] = f; }
function pop() {
  const top = heapI[0], li = heapI.pop()!, lf = heapF.pop()!, n = heapI.length;
  if (n > 0) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= lf) break; heapI[k] = heapI[c]; heapF[k] = heapF[c]; k = c; } heapI[k] = li; heapF[k] = lf; }
  return top;
}
const rectDist = (px: number, py: number, r: { x: number; y: number; w: number; h: number }) => { const dx = Math.max(r.x - px, 0, px - (r.x + r.w)), dy = Math.max(r.y - py, 0, py - (r.y + r.h)); return Math.hypot(dx, dy); };

export function findPath(g: Game, team: number, sx: number, sy: number, goal: Goal, opt: PathOpt, maxExp = 3000): number[] | null {
  const w = g.w, h = g.h, N = w * h;
  if (gS.length !== N) { gS = new Float32Array(N); par = new Int32Array(N); stamp = new Uint32Array(N); closed = new Uint32Array(N); cur = 0; }
  cur++;
  const six = Math.max(0, Math.min(w - 1, Math.floor(sx))), siy = Math.max(0, Math.min(h - 1, Math.floor(sy)));
  const start = siy * w + six;
  const dist = (cx: number, cy: number) => goal.rect ? rectDist(cx + 0.5, cy + 0.5, goal.rect) : Math.hypot(cx + 0.5 - goal.x, cy + 0.5 - goal.y);
  heapI = []; heapF = [];
  stamp[start] = cur; gS[start] = 0; par[start] = -1; push(start, dist(six, siy));
  let best = start, bestH = dist(six, siy), exp = 0, found = -1;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (heapI.length) {
    const c = pop();
    if (closed[c] === cur) continue;
    closed[c] = cur;
    const cx = c % w, cy = (c / w) | 0, hd = dist(cx, cy);
    if (hd <= goal.r) { found = c; break; }
    if (hd < bestH) { bestH = hd; best = c; }
    if (++exp > maxExp) break;
    for (let d = 0; d < 8; d++) {
      const nx = cx + dirs[d][0], ny = cy + dirs[d][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (closed[ni] === cur) continue;
      const cc = cellCost(g, team, ni, opt);
      if (cc < 0) continue;
      if (d >= 4) {
        const a = cellCost(g, team, cy * w + nx, opt), b = cellCost(g, team, ny * w + cx, opt);
        if (a < 0 || b < 0 || a > 2 || b > 2) continue;
      }
      const ng = gS[c] + (d >= 4 ? 1.414 : 1) * (cc > 4 ? 1 : cc) + (cc > 4 ? cc : 0);
      if (stamp[ni] !== cur || ng < gS[ni]) { stamp[ni] = cur; gS[ni] = ng; par[ni] = c; push(ni, ng + dist(nx, ny) * 1.05); }
    }
  }
  const end = found >= 0 ? found : best;
  if (end === start) return found >= 0 ? [] : null;
  const out: number[] = [];
  for (let c = end; c !== start && c >= 0; c = par[c]) out.push((c % w) + 0.5, ((c / w) | 0) + 0.5);
  // out is reversed pairs (x,y) from end to start; flip
  const res: number[] = [];
  for (let k = out.length - 2; k >= 0; k -= 2) res.push(out[k], out[k + 1]);
  return res;
}

export function lineClear(g: Game, team: number, x0: number, y0: number, x1: number, y1: number, opt: PathOpt) {
  const d = Math.hypot(x1 - x0, y1 - y0), steps = Math.ceil(d / 0.35);
  for (let s = 1; s <= steps; s++) {
    const t = s / steps, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    const ix = Math.floor(x), iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= g.w || iy >= g.h) return false;
    const c = cellCost(g, team, iy * g.w + ix, opt);
    if (c < 0 || c > 1.6) return false;
  }
  return true;
}
