import { BUILDABLE, MapData, MapSpec, T_DEEP, T_FOREST, T_GRASS, T_HILL, T_MOUNT, T_ROCK, T_SAND, T_SHALLOW, T_VALLEY } from './types';

export function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (x: number, y: number, s: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const sm = (t: number) => t * t * (3 - 2 * t);
function vnoise(x: number, y: number, s: number) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = sm(x - x0), fy = sm(y - y0);
  const a = hash(x0, y0, s), b = hash(x0 + 1, y0, s), c = hash(x0, y0 + 1, s), d = hash(x0 + 1, y0 + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fbm = (x: number, y: number, s: number) => (vnoise(x, y, s) * 0.55 + vnoise(x * 2, y * 2, s + 7) * 0.28 + vnoise(x * 4, y * 4, s + 13) * 0.17);

export function generateMap(spec: MapSpec): MapData {
  const n = spec.size, rnd = mulberry32(spec.seed), S = spec.seed;
  const N = n * n;
  const terrain = new Uint8Array(N).fill(T_GRASS), level = new Uint8Array(N);
  const E = new Float32Array(N), F = new Float32Array(N), M = new Float32Array(N);
  const ds = (x: number, y: number) => { let d = 999; for (const s of spec.starts) d = Math.min(d, Math.hypot(x - s.x, y - s.y)); return d; };
  const D = new Float32Array(N);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, d = ds(x, y); D[i] = d;
    const flat = Math.max(0, Math.min(1, (15 - d) / 5));
    const e = fbm(x / 15, y / 15, S + 1);
    E[i] = e + (0.5 - e) * flat; F[i] = fbm(x / 7, y / 7, S + 3); M[i] = fbm(x / 11, y / 11, S + 5);
  }
  const sorted = Array.from(E).sort((a, b) => a - b);
  const Q = (p: number) => sorted[Math.max(0, Math.min(N - 1, Math.floor(p * N)))];
  const wf = spec.water * 0.16, hf = spec.hills * 0.28;
  const fs = Array.from(F).sort((a, b) => a - b);
  const fThr = fs[Math.floor((1 - spec.forest * 0.42) * N)];
  for (let i = 0; i < N; i++) {
    const e = E[i];
    let t = T_GRASS, l = 0;
    if (wf > 0 && e < Q(wf * 0.65)) t = T_DEEP;
    else if (wf > 0 && e < Q(wf)) t = T_SHALLOW;
    else if (wf > 0 && e < Q(wf + 0.03)) t = T_SAND;
    else if (hf > 0 && e > Q(1 - hf * 0.07)) { t = T_MOUNT; l = 3; }
    else if (hf > 0 && e > Q(1 - hf * 0.18)) { t = T_ROCK; l = 2; }
    else if (hf > 0 && e > Q(1 - hf)) { t = T_HILL; l = e > Q(1 - hf * 0.5) ? 2 : 1; }
    else if (M[i] > 0.58 && e < Q(wf + 0.2)) t = T_VALLEY;
    else if (F[i] > fThr) t = T_FOREST;
    terrain[i] = t; level[i] = l;
  }
  // rivers
  const riverPaths: { x: number; y: number }[][] = [];
  for (let r = 0; r < spec.river; r++) {
    const vert = rnd() < 0.5, base = n * (0.3 + rnd() * 0.4), amp = 3 + rnd() * 5, ph = rnd() * 6, path: { x: number; y: number }[] = [];
    for (let t = 0; t < n; t++) {
      const off = base + Math.sin(t / 8 + ph) * amp + Math.sin(t / 3.7 + ph * 2) * 1.2;
      path.push(vert ? { x: off, y: t } : { x: t, y: off });
    }
    riverPaths.push(path);
    for (const p of path) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = Math.round(p.x + dx), y = Math.round(p.y + dy);
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const i = y * n + x; if (D[i] < 8) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < 1.4) { terrain[i] = T_DEEP; level[i] = 0; }
      else if (d < 2.2 && terrain[i] !== T_DEEP) { terrain[i] = T_SHALLOW; level[i] = 0; }
      else if (d < 3.2 && terrain[i] !== T_DEEP && terrain[i] !== T_SHALLOW && level[i] === 0) terrain[i] = T_SAND;
    }
    const fordCount = 3;
    for (let k = 0; k < fordCount; k++) {
      const p = path[Math.floor(n * (k + 0.5 + (rnd() - 0.5) * 0.4) / fordCount)];
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = Math.round(p.x + dx), y = Math.round(p.y + dy);
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        const i = y * n + x;
        if (Math.hypot(dx, dy) < 3.2 && terrain[i] === T_DEEP) { terrain[i] = T_SHALLOW; }
      }
    }
  }
  // start flattening
  for (let i = 0; i < N; i++) if (D[i] < 9) { terrain[i] = T_GRASS; level[i] = 0; }
  // smooth levels (max 1 diff)
  for (let pass = 0; pass < 4; pass++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x; let mn = level[i];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < n && yy < n) mn = Math.min(mn, level[yy * n + xx] + 1); }
    if (mn < level[i]) { level[i] = mn; if (terrain[i] === T_MOUNT || terrain[i] === T_ROCK) terrain[i] = T_HILL; }
  }
  for (let i = 0; i < N; i++) if ((terrain[i] === T_DEEP || terrain[i] === T_SHALLOW) ) level[i] = 0;

  const used = new Uint8Array(N);
  const at = (x: number, y: number) => y * n + x;
  const inb = (x: number, y: number) => x >= 1 && y >= 1 && x < n - 1 && y < n - 1;
  const okCell = (x: number, y: number) => inb(x, y) && !used[at(x, y)] && BUILDABLE[terrain[at(x, y)]];
  const trees: MapData['trees'] = [], deposits: MapData['deposits'] = [], props: MapData['props'] = [], decor: MapData['decor'] = [], landmarks: MapData['landmarks'] = [];
  const richness = spec.richness ?? 1;
  const cluster = (kind: 'gold' | 'stone' | 'berries', cx: number, cy: number, count: number, spread: number) => {
    let placed = 0;
    for (let k = 0; k < 120 && placed < count; k++) {
      const x = Math.round(cx + (rnd() - 0.5) * spread * 2), y = Math.round(cy + (rnd() - 0.5) * spread * 2);
      if (!okCell(x, y)) continue;
      used[at(x, y)] = 1; placed++;
      deposits.push({ kind, x, y, amount: Math.round((kind === 'gold' ? 400 : kind === 'stone' ? 300 : 120) * richness) });
    }
  };
  const cxm = n / 2;
  for (const s of spec.starts) {
    const ang = Math.atan2(cxm - s.y, cxm - s.x);
    const pol = (a: number, r: number) => ({ x: s.x + Math.cos(ang + a) * r, y: s.y + Math.sin(ang + a) * r });
    let p = pol(2.3, 8); cluster('berries', p.x, p.y, 6, 1.8);
    p = pol(-2.2, 12); cluster('gold', p.x, p.y, 6, 2);
    p = pol(3.4, 12); cluster('stone', p.x, p.y, 5, 2);
    for (const [a, r] of [[1.0, 13], [-0.9, 13]] as [number, number][]) {
      p = pol(a, r);
      for (let k = 0; k < 70; k++) { const x = Math.round(p.x + (rnd() - 0.5) * 7), y = Math.round(p.y + (rnd() - 0.5) * 7); if (okCell(x, y) && Math.hypot(x - p.x, y - p.y) < 3.6 && rnd() < 0.8) { used[at(x, y)] = 1; trees.push({ x, y, v: rnd() < 0.5 ? 0 : 1 }); } }
    }
  }
  const far = (x: number, y: number, d: number) => ds(x, y) > d;
  const nClust = Math.max(3, Math.round(n / 10));
  for (const kind of ['gold', 'stone', 'berries'] as const) {
    for (let c = 0, tries = 0; c < nClust && tries < 300; tries++) {
      const x = 4 + Math.floor(rnd() * (n - 8)), y = 4 + Math.floor(rnd() * (n - 8));
      if (!okCell(x, y) || !far(x, y, 16)) continue;
      cluster(kind, x, y, kind === 'berries' ? 5 : 4 + Math.floor(rnd() * 3), 2); c++;
    }
  }
  // forests & scatter
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const i = at(x, y); const t = terrain[i];
    if (used[i] || D[i] < 8) continue;
    let p = 0;
    if (t === T_FOREST) p = 0.78; else if (t === T_GRASS || t === T_VALLEY) p = 0.018; else if (t === T_HILL) p = 0.08; else if (t === T_SAND) p = 0.004;
    if (rnd() < p) { used[i] = 1; trees.push({ x, y, v: t === T_HILL || (t === T_FOREST && rnd() < 0.4) ? 1 : 0 }); }
  }
  // rocks & landmarks
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const i = at(x, y);
    if (used[i]) continue;
    const t = terrain[i];
    if (t === T_ROCK && rnd() < 0.22) { used[i] = 1; props.push({ kind: 'boulder', x, y, v: Math.floor(rnd() * 3) }); }
    else if (t === T_HILL && D[i] > 10 && rnd() < 0.012 * (1 + spec.rocks * 3)) { used[i] = 1; props.push({ kind: 'boulder', x, y, v: Math.floor(rnd() * 3) }); }
    else if ((t === T_GRASS || t === T_FOREST) && D[i] > 10 && rnd() < 0.006 * spec.rocks) { used[i] = 1; props.push({ kind: 'boulder', x, y, v: Math.floor(rnd() * 3) }); }
  }
  const names = ['Ancient Ruins', 'Fallen Citadel', 'Forgotten Temple', 'Old Watch Ruins'];
  for (let k = 0, tries = 0; k < (spec.ruins ?? 3) && tries < 200; tries++) {
    const x = 6 + Math.floor(rnd() * (n - 12)), y = 6 + Math.floor(rnd() * (n - 12));
    if (!far(x, y, 18) || terrain[at(x, y)] !== T_GRASS || level[at(x, y)] !== 0) continue;
    for (const [dx, dy, kd] of [[-2, -2, 'pillar'], [2, -2, 'pillar'], [-2, 2, 'pillar'], [2, 2, 'ruinwall'], [0, -2, 'ruinwall'], [-2, 0, 'ruinwall']] as [number, number, string][])
      if (okCell(x + dx, y + dy)) { used[at(x + dx, y + dy)] = 1; props.push({ kind: kd, x: x + dx, y: y + dy, v: Math.floor(rnd() * 3) }); }
    landmarks.push({ x, y, name: names[k % names.length] }); k++;
  }
  for (const [kd, nm, cnt] of [['monolith', 'Standing Stone', 2], ['bigoak', 'The Great Oak', 2]] as [string, string, number][]) {
    for (let k = 0, tries = 0; k < cnt && tries < 200; tries++) {
      const x = 5 + Math.floor(rnd() * (n - 10)), y = 5 + Math.floor(rnd() * (n - 10));
      if (!okCell(x, y) || !far(x, y, 14) || terrain[at(x, y)] === T_SAND) continue;
      used[at(x, y)] = 1; props.push({ kind: kd, x, y, v: 0 }); landmarks.push({ x, y, name: nm }); k++;
    }
  }
  // decor
  const nearWater = (x: number, y: number) => { for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = terrain[at(Math.max(0, Math.min(n - 1, x + dx)), Math.max(0, Math.min(n - 1, y + dy)))]; if (t === T_DEEP || t === T_SHALLOW) return true; } return false; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const t = terrain[at(x, y)], r = rnd();
    if (t === T_GRASS || t === T_VALLEY) { if (r < 0.07) decor.push({ kind: 'flower', x: x + rnd(), y: y + rnd(), v: Math.floor(rnd() * 4) }); else if (r < 0.2) decor.push({ kind: 'tuft', x: x + rnd(), y: y + rnd(), v: 0 }); }
    else if (t === T_SAND) { if (nearWater(x, y) && r < 0.35) decor.push({ kind: 'reed', x: x + rnd(), y: y + rnd(), v: 0 }); else if (r < 0.1) decor.push({ kind: 'pebble', x: x + rnd(), y: y + rnd(), v: 0 }); }
    else if (t === T_ROCK || t === T_HILL) { if (r < 0.1) decor.push({ kind: 'pebble', x: x + rnd(), y: y + rnd(), v: 0 }); else if (r < 0.15) decor.push({ kind: 'tuft', x: x + rnd(), y: y + rnd(), v: 0 }); }
    else if (t === T_FOREST && r < 0.06) decor.push({ kind: 'mushroom', x: x + rnd(), y: y + rnd(), v: 0 });
    else if (t === T_SHALLOW && r < 0.08) decor.push({ kind: 'lily', x: x + rnd(), y: y + rnd(), v: 0 });
  }
  return { w: n, h: n, terrain, level, decor, trees, deposits, props, starts: spec.starts, biome: spec.biome || 'temperate', landmarks };
}
