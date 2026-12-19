import { ATTACH, BUILDINGS, UNITS } from './data';
import type { Game } from './engine';
import type { Building, Unit } from './types';
import { T_DEEP, T_HILL, T_MOUNT, T_ROCK, T_SAND, T_SHALLOW } from './types';
import { brect } from './combat';

const CH = 8, LV = 9;
const PAL: Record<string, number[][]> = {
  temperate: [[38, 92, 140], [76, 150, 178], [216, 198, 144], [98, 152, 66], [64, 114, 54], [132, 152, 80], [130, 124, 114], [76, 162, 82], [98, 94, 92]],
  autumn: [[38, 92, 140], [76, 150, 178], [216, 190, 130], [150, 148, 62], [112, 100, 44], [166, 140, 76], [136, 120, 104], [122, 160, 60], [100, 92, 88]],
  highland: [[40, 86, 130], [78, 140, 168], [200, 190, 150], [96, 128, 90], [64, 98, 70], [120, 134, 98], [140, 138, 132], [84, 140, 96], [120, 120, 126]],
};
const hs = (x: number, y: number, s = 0) => { let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 7, 668265263) ^ Math.imul(s + 3, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const rgb = (c: number[], k = 1, a = 1) => `rgba(${Math.max(0, Math.min(255, c[0] * k)) | 0},${Math.max(0, Math.min(255, c[1] * k)) | 0},${Math.max(0, Math.min(255, c[2] * k)) | 0},${a})`;
const hex = (h: string): number[] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mkc = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

interface Chunk { c: HTMLCanvasElement; ox: number; oy: number; water: number[] }
interface Spr { c: HTMLCanvasElement; ax: number; ay: number }
export interface Ghost { type: string; x: number; y: number; ok: boolean }
export interface UIState { sel: number[]; ghost: Ghost | null; line: { x: number; y: number; ok: boolean }[] | null; markers: { x: number; y: number; t: number; kind: string }[]; pending?: string }

const VIS: Record<string, { w: string; r: string; h: number; rh: number; s: string }> = {
  townCenter: { w: '#cdb99a', r: '#a8442f', h: 30, rh: 22, s: 'tc' }, house: { w: '#dccaa6', r: '#9c5a3c', h: 13, rh: 12, s: 'gable' }, warehouse: { w: '#9a7549', r: '#6b4a2e', h: 15, rh: 11, s: 'gable' },
  lumberMill: { w: '#8a6a40', r: '#5c7a3a', h: 14, rh: 10, s: 'gable' }, quarry: { w: '#9a9a96', r: '#6a6a68', h: 12, rh: 8, s: 'gable' }, goldMine: { w: '#8e7a52', r: '#c9a227', h: 13, rh: 9, s: 'gable' },
  mill: { w: '#d8cdb8', r: '#7a4a32', h: 26, rh: 14, s: 'mill' }, market: { w: '#c9a56a', r: '#b5483a', h: 12, rh: 10, s: 'tent' }, motivation: { w: '#d9c08a', r: '#c8892a', h: 14, rh: 16, s: 'tent' },
  barracks: { w: '#a89b86', r: '#7a3a2a', h: 18, rh: 14, s: 'gable' }, archery: { w: '#9b8467', r: '#3f6b3a', h: 14, rh: 12, s: 'gable' }, stable: { w: '#a37c52', r: '#5a3e28', h: 14, rh: 13, s: 'gable' },
  siegeWorkshop: { w: '#8a7456', r: '#4a4a4e', h: 20, rh: 12, s: 'gable' }, blacksmith: { w: '#8a8680', r: '#3a3a3e', h: 16, rh: 12, s: 'gable' }, healing: { w: '#ece6da', r: '#c04a4a', h: 14, rh: 12, s: 'hip' },
  university: { w: '#d2cabb', r: '#3e5a8a', h: 24, rh: 22, s: 'dome' }, generalsHall: { w: '#c4b8a0', r: '#c9a227', h: 24, rh: 18, s: 'hip' },
  watchtower: { w: '#8a6a44', r: '#5a3e28', h: 44, rh: 12, s: 'tower' }, guardTower: { w: '#a6a39b', r: '#6a6a70', h: 38, rh: 0, s: 'stower' }, archerTower: { w: '#9a7549', r: '#5c7a3a', h: 36, rh: 12, s: 'tower' },
  cannonTower: { w: '#8c8a86', r: '#3a3a3e', h: 28, rh: 0, s: 'stower' }, beaconTower: { w: '#8a8780', r: '#e07a20', h: 48, rh: 0, s: 'beacon' }, keep: { w: '#aaa69a', r: '#6a6a70', h: 44, rh: 0, s: 'keep' },
};

export class Renderer {
  ctx: CanvasRenderingContext2D; cam = { x: 0, y: 0, z: 1 }; W = 800; H = 600; dpr = 1;
  chunks = new Map<string, Chunk>(); spr: Record<string, Spr[]> = {}; bspr = new Map<string, Spr>();
  fogC: HTMLCanvasElement; fogCtx: CanvasRenderingContext2D; fogT = 0; miniBase: HTMLCanvasElement; miniFog: HTMLCanvasElement;
  pal: number[][]; time = 0;
  constructor(public canvas: HTMLCanvasElement, public g: Game) {
    this.ctx = canvas.getContext('2d')!;
    this.pal = PAL[g.map.biome] || PAL.temperate;
    this.fogC = mkc(g.w, g.h); this.fogCtx = this.fogC.getContext('2d')!;
    this.miniFog = mkc(g.w, g.h);
    this.miniBase = this.buildMini();
    this.buildSprites();
    this.cam.z = 0.9;
  }
  resize(w: number, h: number, dpr: number) { this.W = w; this.H = h; this.dpr = dpr; this.canvas.width = Math.floor(w * dpr); this.canvas.height = Math.floor(h * dpr); }
  lift(i: number) { const t = this.g.terrain[i]; return t === T_DEEP || t === T_SHALLOW ? -3 : this.g.level[i] * LV; }
  heightAt(x: number, y: number) {
    const g = this.g, fx = Math.max(0, Math.min(g.w - 1.001, x - 0.5)), fy = Math.max(0, Math.min(g.h - 1.001, y - 0.5)), ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy;
    const L = (a: number, b: number) => this.lift(Math.min(g.h - 1, b) * g.w + Math.min(g.w - 1, a));
    return (L(ix, iy) * (1 - ax) + L(ix + 1, iy) * ax) * (1 - ay) + (L(ix, iy + 1) * (1 - ax) + L(ix + 1, iy + 1) * ax) * ay;
  }
  sp(x: number, y: number): [number, number] { return [(x - y) * 32, (x + y) * 16 - this.heightAt(x, y)]; }
  s2w(sx: number, sy: number): [number, number] { return [(sx - this.W / 2) / this.cam.z + this.cam.x, (sy - this.H / 2) / this.cam.z + this.cam.y]; }
  w2s(wx: number, wy: number): [number, number] { return [(wx - this.cam.x) * this.cam.z + this.W / 2, (wy - this.cam.y) * this.cam.z + this.H / 2]; }
  s2t(sx: number, sy: number, lift = 0): [number, number] { const [wx, wy0] = this.s2w(sx, sy); const wy = wy0 + lift; return [(wy / 16 + wx / 32) / 2, (wy / 16 - wx / 32) / 2]; }
  groundAt(sx: number, sy: number): [number, number] {
    let [x, y] = this.s2t(sx, sy, 0);
    for (let k = 0; k < 3; k++) { const h = this.heightAt(Math.max(0, Math.min(this.g.w - 0.01, x)), Math.max(0, Math.min(this.g.h - 0.01, y))); [x, y] = this.s2t(sx, sy, h); }
    return [x, y];
  }
  centerOn(x: number, y: number) { const [sx, sy] = this.sp(x, y); this.cam.x = sx; this.cam.y = sy; this.clamp(); }
  clamp() {
    const g = this.g, c = this.cam; c.z = Math.max(0.4, Math.min(1.8, c.z));
    c.x = Math.max(-g.h * 32, Math.min(g.w * 32, c.x)); c.y = Math.max(-40, Math.min((g.w + g.h) * 16 + 20, c.y));
  }

  // ---------- terrain ----------
  chunk(cx: number, cy: number): Chunk {
    const key = cx + ',' + cy; let ch = this.chunks.get(key); if (ch) return ch;
    const g = this.g, x0 = cx * CH, y0 = cy * CH, x1 = Math.min(g.w, x0 + CH), y1 = Math.min(g.h, y0 + CH);
    const ox = (x0 - (y0 + CH)) * 32 - 48, oy = (x0 + y0) * 16 - 70, c = mkc(CH * 64 + 96, CH * 32 + 150), ctx = c.getContext('2d')!;
    const water: number[] = [];
    const T = (x: number, y: number) => (x < 0 || y < 0 || x >= g.w || y >= g.h) ? -1 : g.terrain[y * g.w + x];
    const Lf = (x: number, y: number) => (x < 0 || y < 0 || x >= g.w || y >= g.h) ? -40 : this.lift(y * g.w + x);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * g.w + x, t = g.terrain[i], L = this.lift(i), sx = (x - y) * 32 - ox, sy = (x + y) * 16 - oy - L;
      const col = this.pal[t], k = 0.93 + hs(x, y) * 0.14;
      // faces
      const face = (a: number, bb: number, cc: number, d: number, e: number, f: number, g2: number, h: number, shade: number) => {
        ctx.fillStyle = (t === T_DEEP || t === T_SHALLOW) ? rgb(this.pal[T_SAND], shade * 0.8) : (L > 0 || Lf(x + 1, y) < L - 4 ? rgb(t === T_ROCK || t === T_MOUNT ? [120, 112, 104] : [118, 96, 66], shade) : rgb(this.pal[T_SAND], shade * 0.85));
        ctx.beginPath(); ctx.moveTo(a, bb); ctx.lineTo(cc, d); ctx.lineTo(e, f); ctx.lineTo(g2, h); ctx.closePath(); ctx.fill();
      };
      const Lr = Lf(x + 1, y), Ld = Lf(x, y + 1);
      if (Lr < L) face(sx + 32, sy + 16, sx, sy + 32, sx, sy + 32 + (L - Lr), sx + 32, sy + 16 + (L - Lr), 0.78);
      if (Ld < L) face(sx, sy + 32, sx - 32, sy + 16, sx - 32, sy + 16 + (L - Ld), sx, sy + 32 + (L - Ld), 0.62);
      // top
      ctx.fillStyle = rgb(col, k); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 32, sy + 16); ctx.lineTo(sx, sy + 32); ctx.lineTo(sx - 32, sy + 16); ctx.closePath(); ctx.fill();
      // blends
      const dirs: [number, number, number, number, number, number, number][] = [[0, -1, sx, sy, sx + 32, sy + 16, 0], [1, 0, sx + 32, sy + 16, sx, sy + 32, 0], [0, 1, sx, sy + 32, sx - 32, sy + 16, 0], [-1, 0, sx - 32, sy + 16, sx, sy, 0]];
      for (const [dx, dy, ax, ay, bx, by] of dirs) {
        const t2 = T(x + dx, y + dy); if (t2 < 0 || t2 === t) continue;
        const water2 = t2 === T_DEEP || t2 === T_SHALLOW, water1 = t === T_DEEP || t === T_SHALLOW;
        if (water2 && !water1) continue;
        if (Math.abs(Lf(x + dx, y + dy) - L) > 4 && !water1) continue;
        const mx = (ax + bx) / 2, my = (ay + by) / 2, gr = ctx.createLinearGradient(mx, my, sx, sy + 16);
        const c2 = this.pal[t2]; gr.addColorStop(0, rgb(c2, 1, water1 ? 0.8 : 0.6)); gr.addColorStop(1, rgb(c2, 1, 0));
        ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(sx, sy + 16); ctx.closePath(); ctx.fill();
        if (water1 && !water2) { ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
      }
      if (t === T_DEEP || t === T_SHALLOW) { if (hs(x, y, 5) < 0.4) water.push(x, y); }
      if ((t === T_HILL || t === T_ROCK || t === T_MOUNT) && hs(x, y, 9) < 0.5) { ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 32, sy + 16); ctx.lineTo(sx, sy + 16); ctx.closePath(); ctx.fill(); }
      // map border walls
      if (x === g.w - 1) { ctx.fillStyle = rgb([70, 56, 40], 0.9); ctx.beginPath(); ctx.moveTo(sx + 32, sy + 16); ctx.lineTo(sx, sy + 32); ctx.lineTo(sx, sy + 70); ctx.lineTo(sx + 32, sy + 54); ctx.fill(); }
      if (y === g.h - 1) { ctx.fillStyle = rgb([58, 46, 34], 0.9); ctx.beginPath(); ctx.moveTo(sx, sy + 32); ctx.lineTo(sx - 32, sy + 16); ctx.lineTo(sx - 32, sy + 54); ctx.lineTo(sx, sy + 70); ctx.fill(); }
    }
    for (const d of g.map.decor) {
      if (d.x < x0 || d.x >= x1 || d.y < y0 || d.y >= y1) continue;
      const L = this.lift(Math.floor(d.y) * g.w + Math.floor(d.x)), sx = (d.x - d.y) * 32 - ox, sy = (d.x + d.y) * 16 - oy - L;
      if (d.kind === 'flower') { ctx.fillStyle = ['#f7e26b', '#f08fb0', '#ffffff', '#a98bf0'][d.v]; ctx.fillRect(sx - 1, sy - 2, 2, 2); ctx.fillStyle = '#3d7a30'; ctx.fillRect(sx, sy, 1, 2); }
      else if (d.kind === 'tuft') { ctx.strokeStyle = 'rgba(40,90,30,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx - 2, sy); ctx.lineTo(sx - 3, sy - 4); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 5); ctx.moveTo(sx + 2, sy); ctx.lineTo(sx + 3, sy - 4); ctx.stroke(); }
      else if (d.kind === 'reed') { ctx.strokeStyle = '#6b8a3a'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 1, sy - 9); ctx.moveTo(sx + 2, sy); ctx.lineTo(sx + 3, sy - 7); ctx.stroke(); ctx.fillStyle = '#6a4a2a'; ctx.fillRect(sx - 2, sy - 11, 2, 4); }
      else if (d.kind === 'pebble') { ctx.fillStyle = 'rgba(120,115,105,0.9)'; ctx.beginPath(); ctx.ellipse(sx, sy, 2.2, 1.2, 0, 0, 7); ctx.fill(); }
      else if (d.kind === 'mushroom') { ctx.fillStyle = '#d8d0c0'; ctx.fillRect(sx, sy - 2, 1.5, 2); ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.ellipse(sx + 0.7, sy - 2.5, 2.5, 1.6, 0, 0, 7); ctx.fill(); }
      else if (d.kind === 'lily') { ctx.fillStyle = 'rgba(60,140,70,0.85)'; ctx.beginPath(); ctx.ellipse(sx, sy, 4, 2, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#f4b6d0'; ctx.fillRect(sx - 1, sy - 2, 2, 2); }
    }
    ch = { c, ox, oy, water }; this.chunks.set(key, ch); return ch;
  }
  buildMini() {
    const g = this.g, c = mkc(g.w, g.h), ctx = c.getContext('2d')!, im = ctx.createImageData(g.w, g.h);
    for (let i = 0; i < g.w * g.h; i++) { const col = this.pal[g.terrain[i]], k = 0.85 + g.level[i] * 0.08; im.data[i * 4] = col[0] * k; im.data[i * 4 + 1] = col[1] * k; im.data[i * 4 + 2] = col[2] * k; im.data[i * 4 + 3] = 255; }
    ctx.putImageData(im, 0, 0);
    for (const t of g.map.trees) { ctx.fillStyle = 'rgba(30,80,30,0.9)'; ctx.fillRect(t.x, t.y, 1, 1); }
    return c;
  }

  // ---------- sprites ----------
  buildSprites() {
    const aut = this.g.map.biome === 'autumn';
    const mk = (n: number, w: number, h: number, fn: (ctx: CanvasRenderingContext2D, v: number) => void) => Array.from({ length: n }, (_, v) => { const c = mkc(w, h); fn(c.getContext('2d')!, v); return { c, ax: w / 2, ay: h - 6 }; });
    const blob = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c1: string, c2: string) => { ctx.fillStyle = c1; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.35, r * 0.6, 0, 7); ctx.fill(); };
    this.spr.oak = mk(3, 56, 76, (ctx, v) => {
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(28, 68, 15, 6, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#6a4a2a'; ctx.fillRect(25, 44, 7, 24); ctx.fillStyle = '#563b20'; ctx.fillRect(29, 44, 3, 24);
      const c1 = aut ? ['#c9751f', '#e09a2c', '#a85a1a'][v] : ['#3f8a3a', '#4a9a40', '#35782f'][v], c2 = aut ? '#f0b040' : '#6cbf5a';
      blob(ctx, 18, 44, 13, c1, c2); blob(ctx, 38, 44, 13, c1, c2); blob(ctx, 28, 32, 17, c1, c2); blob(ctx, 28, 20, 12, c1, c2);
    });
    this.spr.pine = mk(3, 48, 80, (ctx, v) => {
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(24, 72, 12, 5, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#5a3f24'; ctx.fillRect(21, 56, 6, 16);
      for (let k = 0; k < 4; k++) { const y = 56 - k * 14, w = 20 - k * 4 + v; ctx.fillStyle = ['#2e6b3a', '#2a6034', '#337542'][v]; ctx.beginPath(); ctx.moveTo(24, y - 22); ctx.lineTo(24 + w, y); ctx.lineTo(24 - w, y); ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.beginPath(); ctx.moveTo(24, y - 22); ctx.lineTo(24 + w, y); ctx.lineTo(24, y); ctx.closePath(); ctx.fill(); }
    });
    this.spr.bush = mk(1, 40, 32, ctx => { ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.ellipse(20, 26, 14, 5, 0, 0, 7); ctx.fill(); blob(ctx, 13, 19, 9, '#2f7a36', '#4aa04a'); blob(ctx, 27, 19, 9, '#2f7a36', '#4aa04a'); blob(ctx, 20, 14, 10, '#368a3c', '#58b058'); ctx.fillStyle = '#d6303a'; for (const [x, y] of [[12, 16], [24, 12], [28, 20], [18, 20], [20, 9], [9, 22]]) { ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill(); } });
    this.spr.gold = mk(1, 48, 44, ctx => { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(24, 36, 17, 6, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#6e6a62'; ctx.beginPath(); ctx.moveTo(6, 36); ctx.lineTo(12, 14); ctx.lineTo(26, 8); ctx.lineTo(40, 18); ctx.lineTo(42, 36); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#8a857b'; ctx.beginPath(); ctx.moveTo(12, 14); ctx.lineTo(26, 8); ctx.lineTo(24, 24); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#f5c518'; for (const [x, y, r] of [[16, 26, 4], [28, 20, 5], [34, 30, 3.5], [22, 32, 3]]) { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r * 0.8); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill(); } ctx.fillStyle = '#fff6b0'; ctx.fillRect(27, 17, 2, 2); });
    this.spr.stone = mk(1, 48, 40, ctx => { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(24, 33, 17, 6, 0, 0, 7); ctx.fill(); for (const [x, y, r, c] of [[16, 26, 11, '#9d9a94'], [32, 25, 10, '#8a8780'], [24, 17, 11, '#b3b0a8']] as [number, number, number, string][]) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - r, y + 6); ctx.lineTo(x - r * 0.7, y - r * 0.6); ctx.lineTo(x + r * 0.3, y - r); ctx.lineTo(x + r, y - 2); ctx.lineTo(x + r * 0.8, y + 6); ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.moveTo(x - r * 0.7, y - r * 0.6); ctx.lineTo(x + r * 0.3, y - r); ctx.lineTo(x, y); ctx.closePath(); ctx.fill(); } });
    this.spr.boulder = mk(3, 44, 36, (ctx, v) => { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(22, 29, 15, 5, 0, 0, 7); ctx.fill(); const r = 12 + v * 2; ctx.fillStyle = ['#85817a', '#78746d', '#928e86'][v]; ctx.beginPath(); ctx.moveTo(22 - r, 28); ctx.lineTo(22 - r * 0.8, 14); ctx.lineTo(22, 8 - v); ctx.lineTo(22 + r * 0.9, 16); ctx.lineTo(22 + r, 28); ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.beginPath(); ctx.moveTo(22 - r * 0.8, 14); ctx.lineTo(22, 8 - v); ctx.lineTo(22, 20); ctx.closePath(); ctx.fill(); });
    this.spr.pillar = mk(3, 36, 76, (ctx, v) => { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(18, 68, 13, 5, 0, 0, 7); ctx.fill(); const h = 52 - v * 10; ctx.fillStyle = '#c8c0ae'; ctx.fillRect(10, 66 - h, 16, h); ctx.fillStyle = '#a9a18f'; ctx.fillRect(18, 66 - h, 8, h); ctx.fillStyle = '#d8d0be'; ctx.fillRect(7, 62, 22, 6); ctx.fillRect(8, 64 - h, 20, 5); ctx.fillStyle = '#6b8a50'; ctx.fillRect(10, 56, 5, 3); });
    this.spr.ruinwall = mk(3, 52, 52, (ctx, v) => { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(26, 44, 20, 6, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#b4ac9a'; ctx.beginPath(); ctx.moveTo(4, 44); ctx.lineTo(4, 24 - v * 3); ctx.lineTo(16, 20); ctx.lineTo(22, 28); ctx.lineTo(34, 16 - v * 2); ctx.lineTo(48, 24); ctx.lineTo(48, 44); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#968e7c'; ctx.beginPath(); ctx.moveTo(26, 44); ctx.lineTo(26, 26); ctx.lineTo(34, 16 - v * 2); ctx.lineTo(48, 24); ctx.lineTo(48, 44); ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.moveTo(4, 34); ctx.lineTo(48, 34); ctx.moveTo(14, 44); ctx.lineTo(14, 34); ctx.moveTo(30, 34); ctx.lineTo(30, 24); ctx.stroke(); ctx.fillStyle = '#5f8a48'; ctx.fillRect(6, 22 - v * 3, 8, 3); });
    this.spr.monolith = mk(1, 40, 96, ctx => { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(20, 88, 15, 5, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#4a4c58'; ctx.beginPath(); ctx.moveTo(8, 88); ctx.lineTo(12, 14); ctx.lineTo(22, 4); ctx.lineTo(30, 16); ctx.lineTo(32, 88); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#5d606e'; ctx.beginPath(); ctx.moveTo(12, 14); ctx.lineTo(22, 4); ctx.lineTo(20, 88); ctx.lineTo(8, 88); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#7fe3ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(18, 24); ctx.lineTo(24, 30); ctx.lineTo(18, 38); ctx.moveTo(18, 50); ctx.lineTo(25, 56); ctx.moveTo(16, 66); ctx.lineTo(24, 70); ctx.stroke(); });
    this.spr.bigoak = mk(1, 120, 130, ctx => { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(60, 118, 40, 10, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#5a3f24'; ctx.beginPath(); ctx.moveTo(48, 118); ctx.lineTo(52, 60); ctx.lineTo(68, 60); ctx.lineTo(74, 118); ctx.fill(); const c1 = aut ? '#d08a24' : '#3a8a38', c2 = aut ? '#f2b84a' : '#68bd58'; for (const [x, y, r] of [[30, 62, 24], [90, 62, 24], [60, 44, 34], [40, 36, 22], [82, 34, 22], [60, 20, 22]]) blob(ctx, x, y, r, c1, c2); });
    // team-independent icons
  }

  // ---------- building sprites ----------
  bsprite(b: Building, color: string): Spr {
    const gate = b.attach === 'gate' ? b.gate : '', att = b.attach || '';
    const mask = b.type === 'wall' ? this.wallMask(b) : 0;
    const key = `${b.type}|${color}|${att}|${gate}|${mask}|${b.level >= 3 ? 1 : 0}`;
    let s = this.bspr.get(key); if (s) return s;
    s = b.type === 'wall' ? this.makeWall(b, color, mask) : this.makeBuilding(b.type, b.w, color);
    this.bspr.set(key, s); return s;
  }
  wallMask(b: Building) {
    let m = 0; const g = this.g;
    const isW = (x: number, y: number) => { if (x < 0 || y < 0 || x >= g.w || y >= g.h) return false; const o = g.buildings.get(g.occ[y * g.w + x]); return !!o && o.type === 'wall'; };
    if (isW(b.x, b.y - 1)) m |= 1; if (isW(b.x + 1, b.y)) m |= 2; if (isW(b.x, b.y + 1)) m |= 4; if (isW(b.x - 1, b.y)) m |= 8;
    return m;
  }
  prism(ctx: CanvasRenderingContext2D, ox: number, oy: number, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, top: string, lc: string, rc: string) {
    const P = (x: number, y: number, z: number): [number, number] => [ox + (x - y) * 32, oy + (x + y) * 16 - z];
    const poly = (pts: [number, number][], c: string) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); ctx.fill(); };
    poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], lc);
    poly([P(x1, y1, z0), P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1)], rc);
    poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], top);
  }
  shadeC(h: string, k: number) { return rgb(hex(h), k); }
  makeWall(b: Building, color: string, mask: number): Spr {
    const c = mkc(124, 190), ctx = c.getContext('2d')!, ox = 62, oy = 140, H = 26;
    const top = '#bdb6a6', lc = '#8f897d', rc = '#a39d90', t = 0.2;
    const arm = (m: number, x0: number, y0: number, x1: number, y1: number) => { if (mask & m) this.prism(ctx, ox, oy, x0, y0, x1, y1, 0, H, top, lc, rc); };
    arm(1, 0.5 - t, 0, 0.5 + t, 0.5); arm(8, 0, 0.5 - t, 0.5, 0.5 + t);
    if (b.attach === 'gate') {
      const axisX = !(mask & 5) || (mask & 10); const open = b.gate !== 'closed';
      if (axisX) {
        this.prism(ctx, ox, oy, 0, 0.3, 0.22, 0.7, 0, 36, top, lc, rc); this.prism(ctx, ox, oy, 0.78, 0.3, 1, 0.7, 0, 36, top, lc, rc);
        // door on left face (plane y=0.7)
        const P = (x: number, z: number): [number, number] => [ox + (x - 0.7) * 32, oy + (x + 0.7) * 16 - z];
        ctx.fillStyle = open ? '#1a1410' : '#7a5230'; ctx.beginPath(); const a = [P(0.22, 0), P(0.78, 0), P(0.78, 26), P(0.22, 26)]; ctx.moveTo(a[0][0], a[0][1]); a.slice(1).forEach(p => ctx.lineTo(p[0], p[1])); ctx.fill();
        this.prism(ctx, ox, oy, 0.2, 0.3, 0.8, 0.7, 26, 36, top, lc, rc);
        if (!open) { ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 1.5; for (let k = 1; k < 5; k++) { const p0 = P(0.22 + k * 0.112, 0), p1 = P(0.22 + k * 0.112, 26); ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke(); } ctx.fillStyle = '#555'; const m = P(0.5, 12); ctx.fillRect(m[0] - 2, m[1] - 1, 4, 3); }
      } else {
        this.prism(ctx, ox, oy, 0.3, 0, 0.7, 0.22, 0, 36, top, lc, rc); this.prism(ctx, ox, oy, 0.3, 0.78, 0.7, 1, 0, 36, top, lc, rc);
        const P = (y: number, z: number): [number, number] => [ox + (0.7 - y) * 32, oy + (0.7 + y) * 16 - z];
        ctx.fillStyle = open ? '#1a1410' : '#6a4626'; ctx.beginPath(); const a = [P(0.22, 0), P(0.78, 0), P(0.78, 26), P(0.22, 26)]; ctx.moveTo(a[0][0], a[0][1]); a.slice(1).forEach(p => ctx.lineTo(p[0], p[1])); ctx.fill();
        this.prism(ctx, ox, oy, 0.3, 0.2, 0.7, 0.8, 26, 36, top, lc, rc);
        if (!open) { ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 1.5; for (let k = 1; k < 5; k++) { const p0 = P(0.22 + k * 0.112, 0), p1 = P(0.22 + k * 0.112, 26); ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke(); } }
      }
    } else this.prism(ctx, ox, oy, 0.5 - t, 0.5 - t, 0.5 + t, 0.5 + t, 0, H + 2, top, lc, rc);
    arm(2, 0.5, 0.5 - t, 1, 0.5 + t); arm(4, 0.5 - t, 0.5, 0.5 + t, 1);
    if (b.attach !== 'gate') { // crenel dots on top
      ctx.fillStyle = '#d2ccbd'; const P = (x: number, y: number): [number, number] => [ox + (x - y) * 32, oy + (x + y) * 16 - H - 2]; for (const [x, y] of [[0.4, 0.4], [0.6, 0.6]]) { const p = P(x, y); ctx.fillRect(p[0] - 2, p[1] - 3, 4, 3); }
    }
    const P = (x: number, y: number, z: number): [number, number] => [ox + (x - y) * 32, oy + (x + y) * 16 - z];
    const poly = (pts: [number, number][], col: string) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(p => ctx.lineTo(p[0], p[1])); ctx.closePath(); ctx.fill(); };
    if (b.attach === 'slit') { for (const [x0, x1] of [[0.4, 0.46], [0.54, 0.6]]) { poly([P(x0, 0.7, 10), P(x1, 0.7, 10), P(x1, 0.7, 20), P(x0, 0.7, 20)], '#16120e'); } poly([P(0.7, 0.4, 10), P(0.7, 0.46, 10), P(0.7, 0.46, 20), P(0.7, 0.4, 20)], '#16120e'); }
    if (b.attach === 'walkway') {
      this.prism(ctx, ox, oy, 0.08, 0.08, 0.92, 0.92, H, H + 4, '#a37a45', '#6e4f2c', '#85603a');
      ctx.strokeStyle = '#4a3320'; ctx.lineWidth = 1.5; for (const [x, y] of [[0.1, 0.9], [0.9, 0.9], [0.9, 0.1]]) { const a = P(x, y, H + 4), bb = P(x, y, H + 14); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(bb[0], bb[1]); ctx.stroke(); }
      const a = P(0.1, 0.9, H + 12), bb = P(0.9, 0.9, H + 12), cc = P(0.9, 0.1, H + 12); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(bb[0], bb[1]); ctx.lineTo(cc[0], cc[1]); ctx.stroke();
    }
    if (b.attach === 'ballista') {
      this.prism(ctx, ox, oy, 0.25, 0.25, 0.75, 0.75, H, H + 5, '#7a5a38', '#4e3822', '#614629');
      const c0 = P(0.5, 0.5, H + 8); ctx.strokeStyle = '#2c2218'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(c0[0] - 14, c0[1] - 6); ctx.quadraticCurveTo(c0[0] + 3, c0[1] - 10, c0[0] + 12, c0[1] + 6); ctx.stroke();
      ctx.strokeStyle = '#d8d0b0'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(c0[0] - 14, c0[1] - 6); ctx.lineTo(c0[0] + 12, c0[1] + 6); ctx.stroke();
      ctx.strokeStyle = '#8a8a90'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(c0[0] - 8, c0[1] - 3); ctx.lineTo(c0[0] + 14, c0[1] + 4); ctx.stroke();
    }
    if (b.attach === 'oil') {
      const c0 = P(0.5, 0.5, H + 8);
      this.prism(ctx, ox, oy, 0.3, 0.3, 0.7, 0.7, H, H + 3, '#6a6458', '#4a463e', '#58534a');
      ctx.fillStyle = '#1a1a1c'; ctx.beginPath(); ctx.ellipse(c0[0], c0[1], 11, 7, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#ff8a20'; ctx.beginPath(); ctx.ellipse(c0[0], c0[1] - 3, 8, 4, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#ffd060'; ctx.beginPath(); ctx.ellipse(c0[0] - 1, c0[1] - 3, 4, 2, 0, 0, 7); ctx.fill();
    }
    // team marker
    if (b.attach !== 'gate') { ctx.fillStyle = color; const p = P(0.5, 0.5, H + (b.attach ? 20 : 2)); ctx.fillRect(p[0] - 1, p[1] - 10, 2, 10); ctx.beginPath(); ctx.moveTo(p[0] + 1, p[1] - 10); ctx.lineTo(p[0] + 9, p[1] - 7); ctx.lineTo(p[0] + 1, p[1] - 4); ctx.fill(); }
    return { c, ax: ox, ay: oy };
  }
  makeBuilding(type: string, size: number, color: string): Spr {
    const W = size * 64 + 60, Hh = size * 32 + 170, c = mkc(W, Hh), ctx = c.getContext('2d')!, ox = size * 32 + 30, oy = 150;
    const v = VIS[type] || { w: '#aaa', r: '#755', h: 14, rh: 10, s: 'gable' }, wc = hex(v.w), rc = hex(v.r);
    const P = (x: number, y: number, z: number): [number, number] => [ox + (x - y) * 32, oy + (x + y) * 16 - z];
    const poly = (pts: [number, number][], col: string) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(p => ctx.lineTo(p[0], p[1])); ctx.closePath(); ctx.fill(); };
    const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, base: number[], k = 1) => this.prism(ctx, ox, oy, x0, y0, x1, y1, z0, z1, rgb(base, 1.08 * k), rgb(base, 0.78 * k), rgb(base, 0.92 * k));
    const hip = (x0: number, y0: number, x1: number, y1: number, z: number, rh: number, col: number[]) => { const a = P((x0 + x1) / 2, (y0 + y1) / 2, z + rh); poly([P(x0, y1, z), P(x1, y1, z), a], rgb(col, 0.78)); poly([P(x1, y1, z), P(x1, y0, z), a], rgb(col, 0.95)); };
    const gable = (x0: number, y0: number, x1: number, y1: number, z: number, rh: number, col: number[]) => { const ym = (y0 + y1) / 2; const r0 = P(x0 - 0.05, ym, z + rh), r1 = P(x1 + 0.05, ym, z + rh); poly([P(x0 - 0.05, y1 + 0.08, z - 1), P(x1 + 0.05, y1 + 0.08, z - 1), r1, r0], rgb(col, 0.8)); poly([P(x1 + 0.05, y1 + 0.08, z - 1), P(x1 + 0.05, y0 - 0.08, z - 1), r1], rgb(col, 1.0)); ctx.strokeStyle = rgb(col, 0.55); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(r0[0], r0[1]); ctx.lineTo(r1[0], r1[1]); ctx.stroke(); };
    const crenel = (x0: number, y0: number, x1: number, y1: number, z: number, col: number[]) => { const n = Math.max(3, Math.round((x1 - x0) * 5)); for (let i = 0; i < n; i += 2) { const a = x0 + (x1 - x0) * i / n, bb = x0 + (x1 - x0) * (i + 1) / n; box(a, y1 - 0.06, bb, y1, z, z + 5, col); } for (let i = 0; i < n; i += 2) { const a = y0 + (y1 - y0) * i / n, bb = y0 + (y1 - y0) * (i + 1) / n; box(x1 - 0.06, a, x1, bb, z, z + 5, col); } };
    const flag = (x: number, y: number, z: number) => { const p = P(x, y, z); ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], p[1] - 20); ctx.stroke(); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(p[0], p[1] - 20); ctx.lineTo(p[0] + 13, p[1] - 15); ctx.lineTo(p[0], p[1] - 10); ctx.fill(); };
    const m = size > 2 ? 0.22 : 0.14, s = size;
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); const sp = P(s / 2, s / 2, 0); ctx.ellipse(sp[0], sp[1] + 3, s * 33, s * 17, 0, 0, 7); ctx.fill();
    if (type === 'farm') {
      poly([P(0, 0, 0), P(s, 0, 0), P(s, s, 0), P(0, s, 0)], '#7a5a34');
      for (let i = 0; i < 6; i++) { const t = 0.1 + i * (s - 0.2) / 5; ctx.strokeStyle = i % 2 ? '#c9a73a' : '#8aa63a'; ctx.lineWidth = 3; const a = P(0.12, t, 1), bb = P(s - 0.12, t, 1); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(bb[0], bb[1]); ctx.stroke(); }
      ctx.strokeStyle = '#5a3e28'; ctx.lineWidth = 1.5; poly([P(0, 0, 0), P(s, 0, 0), P(s, s, 0), P(0, s, 0)], 'rgba(0,0,0,0)'); ctx.beginPath(); for (const [x, y] of [[0, 0], [s, 0], [s, s], [0, s], [0, 0]]) { const p = P(x, y, 0); ctx.lineTo(p[0], p[1]); } ctx.stroke();
      return { c, ax: ox, ay: oy };
    }
    if (v.s === 'tc') {
      box(m, m, s - m, s - m, 0, v.h, wc); hip(m - 0.05, m - 0.05, s - m + 0.05, s - m + 0.05, v.h, 10, rc);
      box(s / 2 - 0.5, s / 2 - 0.5, s / 2 + 0.5, s / 2 + 0.5, v.h + 6, v.h + 32, wc); hip(s / 2 - 0.6, s / 2 - 0.6, s / 2 + 0.6, s / 2 + 0.6, v.h + 32, 16, rc);
      for (const [x, y] of [[0.05, 0.05], [s - 0.55, 0.05], [0.05, s - 0.55], [s - 0.55, s - 0.55]]) { box(x, y, x + 0.5, y + 0.5, 0, v.h + 8, wc, 0.95); hip(x - 0.05, y - 0.05, x + 0.55, y + 0.55, v.h + 8, 10, rc); }
      flag(s / 2, s / 2, v.h + 48);
      const d = P(s - m, s / 2, 0); poly([[d[0] - 3, d[1] - 1], [d[0] + 3, d[1] - 4], [d[0] + 3, d[1] - 16], [d[0] - 3, d[1] - 13]], '#3a2a18');
    } else if (v.s === 'keep') {
      box(0.25, 0.25, s - 0.25, s - 0.25, 0, v.h, wc); crenel(0.25, 0.25, s - 0.25, s - 0.25, v.h, wc);
      box(s / 2 - 0.45, s / 2 - 0.45, s / 2 + 0.45, s / 2 + 0.45, v.h, v.h + 18, wc); crenel(s / 2 - 0.45, s / 2 - 0.45, s / 2 + 0.45, s / 2 + 0.45, v.h + 18, wc);
      for (const [x, y] of [[0.05, 0.05], [s - 0.65, 0.05], [0.05, s - 0.65], [s - 0.65, s - 0.65]]) { box(x, y, x + 0.6, y + 0.6, 0, v.h + 12, wc, 0.92); hip(x - 0.04, y - 0.04, x + 0.64, y + 0.64, v.h + 12, 12, rc.map(q => q) as number[]); }
      flag(s / 2, s / 2, v.h + 22);
      const d = P(s - 0.25, s / 2, 0); poly([[d[0] - 4, d[1] - 1], [d[0] + 4, d[1] - 5], [d[0] + 4, d[1] - 22], [d[0] - 4, d[1] - 18]], '#2a1e12');
    } else if (v.s === 'tower' || v.s === 'stower' || v.s === 'beacon') {
      const tw = s === 1 ? 0.3 : 0.6, cx0 = s / 2 - tw, cx1 = s / 2 + tw;
      if (v.s === 'tower') { for (const [x, y] of [[cx0, cx0], [cx1 - 0.1, cx0], [cx0, cx1 - 0.1], [cx1 - 0.1, cx1 - 0.1]]) box(x, y, x + 0.1, y + 0.1, 0, v.h - 8, wc, 0.9); box(cx0 - 0.1, cx0 - 0.1, cx1 + 0.1, cx1 + 0.1, v.h - 8, v.h, wc); hip(cx0 - 0.15, cx0 - 0.15, cx1 + 0.15, cx1 + 0.15, v.h, v.rh, rc); }
      else { box(cx0, cx0, cx1, cx1, 0, v.h, wc); box(cx0 - 0.1, cx0 - 0.1, cx1 + 0.1, cx1 + 0.1, v.h - 4, v.h + 2, wc, 1.05); crenel(cx0 - 0.1, cx0 - 0.1, cx1 + 0.1, cx1 + 0.1, v.h + 2, wc);
        const f = P(cx1, s / 2, v.h * 0.4); ctx.fillStyle = '#16120e'; ctx.fillRect(f[0] - 2, f[1] - 5, 4, 9); }
      if (type === 'cannonTower') { const p = P(s / 2, s / 2, v.h + 5); ctx.fillStyle = '#222'; ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(0.45); ctx.fillRect(0, -3, 20, 6); ctx.restore(); ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, 7); ctx.fill(); }
      if (v.s === 'beacon') { const p = P(s / 2, s / 2, v.h + 6); const gr = ctx.createRadialGradient(p[0], p[1] - 4, 1, p[0], p[1] - 4, 14); gr.addColorStop(0, '#fff3b0'); gr.addColorStop(0.5, '#ff9a20'); gr.addColorStop(1, 'rgba(255,80,0,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p[0], p[1] - 4, 14, 0, 7); ctx.fill(); }
      flag(s / 2, s / 2, v.h + v.rh + (v.s === 'tower' ? 0 : 0) + (v.s === 'beacon' ? 14 : 0) + (v.s === 'stower' ? 6 : 0));
    } else {
      const k = type === 'university' || type === 'generalsHall' ? 0.2 : m;
      box(k, k, s - k, s - k, 0, v.h, wc);
      if (v.s === 'gable') gable(k, k, s - k, s - k, v.h, v.rh, rc);
      else if (v.s === 'hip' || v.s === 'tent') hip(k - 0.05, k - 0.05, s - k + 0.05, s - k + 0.05, v.h, v.rh, rc);
      else if (v.s === 'dome') { hip(k - 0.05, k - 0.05, s - k + 0.05, s - k + 0.05, v.h, 8, rc); box(s / 2 - 0.5, s / 2 - 0.5, s / 2 + 0.5, s / 2 + 0.5, v.h + 4, v.h + 16, wc); const p = P(s / 2, s / 2, v.h + 16); ctx.fillStyle = rgb(rc, 1); ctx.beginPath(); ctx.ellipse(p[0], p[1], 20, 13, 0, Math.PI, 0); ctx.fill(); ctx.fillStyle = rgb(rc, 0.7); ctx.beginPath(); ctx.ellipse(p[0] + 4, p[1], 16, 11, 0, Math.PI, 0); ctx.fill(); }
      else if (v.s === 'mill') { hip(k - 0.05, k - 0.05, s - k + 0.05, s - k + 0.05, v.h, v.rh, rc); const p = P(s - k, s / 2, v.h - 4); ctx.strokeStyle = '#d8c9a8'; ctx.lineWidth = 3; for (let a = 0; a < 4; a++) { const an = a * Math.PI / 2 + 0.4; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + Math.cos(an) * 20 * 0.9, p[1] + Math.sin(an) * 20); ctx.stroke(); } ctx.fillStyle = '#5a3e28'; ctx.beginPath(); ctx.arc(p[0], p[1], 3, 0, 7); ctx.fill(); }
      if (v.s === 'tent') { for (let i = 0; i < 3; i++) { const t = 0.3 + i * 0.7 / 2 * (s - 0.6) / 1.5; const a = P(t, s - k, v.h - 2), bb = P(t + 0.35, s - k, v.h - 2); poly([a, bb, [bb[0], bb[1] + 9], [a[0], a[1] + 9]], i % 2 ? '#efe3c0' : '#c94a3a'); } }
      if (type === 'stable') { ctx.strokeStyle = '#5a3e28'; ctx.lineWidth = 1.5; for (let i = 0; i <= 4; i++) { const a = P(0.05 + i * (s - 0.1) / 4, s - 0.02, 0), bb = P(0.05 + i * (s - 0.1) / 4, s - 0.02, 8); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(bb[0], bb[1]); ctx.stroke(); } }
      if (type === 'blacksmith') { box(0.35, 0.3, 0.6, 0.55, v.h, v.h + 16, [90, 86, 82]); }
      if (type === 'generalsHall') { for (let i = 0; i < 4; i++) { const t = 0.35 + i * (s - 0.7) / 3; box(t, s - 0.12, t + 0.1, s - 0.02, 0, v.h - 2, [226, 218, 200]); } }
      if (type === 'healing') { const p = P(s - k, s / 2, v.h * 0.5); ctx.fillStyle = '#c0392b'; ctx.fillRect(p[0] - 1.5, p[1] - 7, 3, 12); ctx.fillRect(p[0] - 6, p[1] - 2, 12, 3); }
      if (type === 'archery') { const p = P(s / 2, s - k, 0); ctx.fillStyle = '#f0e6c8'; ctx.beginPath(); ctx.arc(p[0] + 10, p[1] - 12, 8, 0, 7); ctx.fill(); ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(p[0] + 10, p[1] - 12, 5, 0, 7); ctx.fill(); ctx.fillStyle = '#f0e6c8'; ctx.beginPath(); ctx.arc(p[0] + 10, p[1] - 12, 2.5, 0, 7); ctx.fill(); }
      if (type === 'goldMine') { const p = P(s - k, s / 2, 4); ctx.fillStyle = '#f5c518'; ctx.fillRect(p[0] - 3, p[1] - 3, 6, 5); }
      if (type === 'siegeWorkshop') { const p = P(s / 2, s - k, 8); ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p[0] + 8, p[1] - 4, 7, 0, 7); ctx.stroke(); }
      if (type === 'house' || type === 'warehouse' || type === 'lumberMill' || type === 'quarry') { const p = P(s - k, s / 2 + 0.1, 0); poly([[p[0] - 3, p[1] - 1], [p[0] + 3, p[1] - 4], [p[0] + 3, p[1] - 11], [p[0] - 3, p[1] - 8]], '#4a3220'); }
      flag(s - k, k, v.h + 2);
    }
    // icon
    const ic = P(s / 2, s / 2, v.h + v.rh + (s > 2 ? 30 : 18));
    ctx.font = '16px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.arc(ic[0], ic[1], 11, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(BUILDINGS[type].icon, ic[0], ic[1] + 1);
    return { c, ax: ox, ay: oy };
  }

  // ---------- units ----------
  drawUnit(ctx: CanvasRenderingContext2D, u: Unit, color: string, sel: boolean) {
    const d = UNITS[u.type], [sx, sy] = this.sp(u.x, u.y), g = this.g;
    const big = d.cls === 'siege' || d.cls === 'general';
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(sx, sy, big ? 14 : 8, big ? 6 : 4, 0, 0, 7); ctx.fill();
    if (sel) { ctx.strokeStyle = u.team === g.players[g.me].team ? '#4ade80' : '#f87171'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(sx, sy, big ? 17 : 11, big ? 8 : 6, 0, 0, 7); ctx.stroke(); }
    if (sel || u.isRouting) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(sx - 10, sy - (big ? 54 : 37), 20, 3);
      ctx.fillStyle = u.isRouting ? '#ef4444' : u.morale < 45 ? '#f59e0b' : '#38bdf8'; ctx.fillRect(sx - 10, sy - (big ? 54 : 37), 20 * Math.max(0, Math.min(1, u.morale / u.maxMorale)), 3);
      if (u.formation !== 'none' && sel) { ctx.strokeStyle = u.formation === 'shield_wall' ? '#93c5fd' : u.formation === 'wedge' ? '#fbbf24' : '#c4b5fd'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sx, sy - 12); ctx.lineTo(sx + Math.cos(u.facingAngle) * 12, sy - 12 + Math.sin(u.facingAngle) * 12); ctx.stroke(); }
    }
    ctx.save(); ctx.translate(sx, sy);
    const flip = Math.cos(u.face) - Math.sin(u.face) < 0 ? -1 : 1; ctx.scale(flip, 1);
    if (u.flash > 0) ctx.globalAlpha = 0.65;
    const rl = d.reload, sw = u.cd > rl - 0.3 ? 1 - (rl - u.cd) / 0.3 : 0, bob = u.moving ? Math.abs(Math.sin(u.anim)) * 1.6 : 0, leg = u.moving ? Math.sin(u.anim) * 3 : 0;
    const skin = '#f0c8a0', metal = '#d0d4da', col = color;
    const fill = (c: string) => { ctx.fillStyle = c; };
    const body = (y: number, w: number, h: number, c: string) => { fill(c); ctx.fillRect(-w / 2, -y - h, w, h); };
    const head = (y: number, helm: string | null) => { fill(skin); ctx.beginPath(); ctx.arc(0, -y, 3.6, 0, 7); ctx.fill(); if (helm) { fill(helm); ctx.beginPath(); ctx.arc(0, -y - 0.8, 3.9, Math.PI, 0); ctx.fill(); } };
    const line = (x0: number, y0: number, x1: number, y1: number, c: string, w: number) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
    const horse = (coat: string, y: number) => {
      fill(coat); ctx.beginPath(); ctx.ellipse(0, -y - 5, 11, 5.5, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(8, -y - 6); ctx.lineTo(14, -y - 14); ctx.lineTo(17, -y - 11); ctx.lineTo(11, -y - 3); ctx.fill(); fill('#2a1a10'); ctx.fillRect(13, -y - 14, 4, 2);
      for (const [x, ph] of [[-8, 0], [-5, 2], [5, 1], [8, 3]] as [number, number][]) line(x, -y, x + Math.sin(u.anim + ph) * (u.moving ? 3 : 0), 0, coat, 2);
      line(-10, -y - 6, -15, -y - 2 + leg * 0.3, '#2a1a10', 2);
    };
    const id = d.id, cls = d.cls;
    const base = cls === 'general' ? (d.tags.includes('cavalry') ? 'cavalry' : d.tags.includes('ranged') ? 'archer' : 'infantry') : id;
    if (cls === 'siege') {
      if (id === 'catapult') { fill('#6a4a2a'); ctx.fillRect(-12, -10, 24, 5); fill('#7a5a34'); ctx.fillRect(-10, -14, 20, 4); for (const x of [-9, 9]) { fill('#2a1a10'); ctx.beginPath(); ctx.arc(x, -4, 5, 0, 7); ctx.fill(); fill('#8a6a3a'); ctx.beginPath(); ctx.arc(x, -4, 2, 0, 7); ctx.fill(); } const a = -0.9 + sw * 1.8; line(0, -14, Math.cos(a) * 15 + 2, -14 + Math.sin(a) * 15, '#4a3018', 3); fill('#555'); ctx.beginPath(); ctx.arc(Math.cos(a) * 15 + 2, -14 + Math.sin(a) * 15, 3.5, 0, 7); ctx.fill(); }
      else if (id === 'ram') { fill('#5a3e28'); ctx.beginPath(); ctx.moveTo(-14, -10); ctx.lineTo(-8, -20); ctx.lineTo(8, -20); ctx.lineTo(14, -10); ctx.lineTo(14, -4); ctx.lineTo(-14, -4); ctx.closePath(); ctx.fill(); fill('#7a5a38'); ctx.fillRect(-10, -19, 20, 4); fill(col); ctx.fillRect(-6, -14, 12, 3); const ex = 14 + sw * -5; fill('#3a2a1a'); ctx.fillRect(2, -9, ex + 4, 4); fill('#aaa'); ctx.fillRect(ex + 14, -10, 4, 6); for (const x of [-10, 0, 10]) { fill('#2a1a10'); ctx.beginPath(); ctx.arc(x, -3, 3.5, 0, 7); ctx.fill(); } }
      else { fill('#6a4a2a'); ctx.fillRect(-9, -42, 18, 38); fill('#7a5a34'); ctx.fillRect(-9, -42, 9, 38); line(-9, -28, 9, -28, '#3a2a18', 1.5); line(-9, -16, 9, -16, '#3a2a18', 1.5); fill('#4a3018'); ctx.fillRect(-11, -46, 22, 5); for (let k = 0; k < 4; k++) ctx.fillRect(-11 + k * 6, -50, 3, 4); fill(col); ctx.fillRect(-3, -36, 6, 6); for (const x of [-7, 7]) { fill('#2a1a10'); ctx.beginPath(); ctx.arc(x, -3, 4.5, 0, 7); ctx.fill(); } if (u.garrison.length) { fill('#fff'); ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(String(u.garrison.length), 0, -22); } }
    } else if (base === 'cavalry' || base === 'lightCav' || base === 'heavyCav' || base === 'scout') {
      const heavy = base === 'heavyCav' || (cls === 'general' && d.hp > 300);
      horse(heavy ? '#3a2e2a' : base === 'scout' ? '#c9a070' : base === 'lightCav' ? '#8a6a48' : '#6a4a30', 5);
      if (heavy) { fill(col); ctx.fillRect(-9, -14, 18, 4); }
      body(15 + bob * 0.3, 7, 10, heavy ? '#8a8e96' : col); head(30 - 5 + bob * 0.3 + 0, heavy ? metal : base === 'scout' ? '#b08040' : metal);
      if (base === 'scout') line(4, -22, 4, -30, '#d8c8a0', 1); else line(5, -16 - sw * 6, 24 + sw * 6, -20 - sw * 3, '#8a6a40', 1.6);
      if (heavy) { fill(metal); ctx.beginPath(); ctx.moveTo(24 + sw * 6, -20 - sw * 3); ctx.lineTo(30 + sw * 6, -20 - sw * 3); ctx.lineTo(24 + sw * 6, -22 - sw * 3); ctx.fill(); }
    } else if (id === 'archer' || id === 'crossbow' || base === 'archer') {
      line(-2, 0, -2 - leg * 0.5, -7, '#5a4a38', 2); line(2, 0, 2 + leg * 0.5, -7, '#5a4a38', 2); body(7 + bob, 8, 10, col); head(21 + bob, id === 'crossbow' ? metal : '#3f7a3a');
      if (id === 'crossbow') { line(2, -14 - bob, 11, -14 - bob, '#5a3e28', 2); line(8, -19 - bob, 8, -9 - bob, '#444', 1.5); } else { ctx.strokeStyle = '#6a4a28'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(8, -13 - bob, 8, -1.2 + sw * 0.3, 1.2 - sw * 0.3); ctx.stroke(); line(8 + Math.cos(1.2) * 8, -13 - bob + Math.sin(1.2) * 8, 8 + Math.cos(-1.2) * 8, -13 - bob + Math.sin(-1.2) * 8, '#ddd', 0.7); }
    } else if (id === 'medic') {
      body(2, 10, 15 + bob * 0.3, '#f4f1e8'); fill('#c0392b'); ctx.fillRect(-1, -14, 2, 7); ctx.fillRect(-3.5, -11.5, 7, 2); head(21 + bob, '#f4f1e8'); fill('#2f6fed'); ctx.fillRect(-4, -9, 8, 2); line(5, -2, 5, -16, '#7a5a38', 1.5);
    } else if (id === 'worker') {
      line(-2, 0, -2 - leg * 0.5, -7, '#5a4a38', 2); line(2, 0, 2 + leg * 0.5, -7, '#5a4a38', 2); body(7 + bob, 8, 10, '#a98a5a'); fill(col); ctx.fillRect(-4, -13 - bob, 8, 2); head(21 + bob, '#d8c080');
      const sw2 = u.order.t === 'gather' && !u.moving || u.order.t === 'build' && !u.moving ? Math.sin(u.anim) * 0.8 : 0;
      line(4, -14 - bob, 9 + sw2 * 4, -20 - bob + sw2 * 3, '#6a4a2a', 1.5); fill('#aaa'); ctx.fillRect(7 + sw2 * 4, -22 - bob + sw2 * 3, 5, 3);
      if (u.carry > 1) { fill(({ food: '#e8c04a', wood: '#7a5230', stone: '#aaa', gold: '#f5c518' } as Record<string, string>)[u.carryRes || 'wood']); ctx.fillRect(-9, -16 - bob, 5, 6); }
    } else {
      line(-2, 0, -2 - leg * 0.5, -7, '#4a3a2a', 2); line(2, 0, 2 + leg * 0.5, -7, '#4a3a2a', 2);
      const heavy = id === 'heavyInf' || id === 'shieldBearer' || (cls === 'general');
      body(7 + bob, 9, 11, heavy ? '#8a8e96' : col); if (heavy) { fill(col); ctx.fillRect(-4.5, -13 - bob, 9, 3); }
      head(22 + bob, heavy ? metal : id === 'spearman' ? '#9a7a4a' : '#8a6a4a');
      if (id === 'spearman') { line(4, -3, 5 + sw * 8, -29 - sw * 3, '#7a5a38', 1.6); fill(metal); ctx.beginPath(); ctx.moveTo(5 + sw * 8, -29 - sw * 3); ctx.lineTo(7 + sw * 8, -34 - sw * 3); ctx.lineTo(3 + sw * 8, -32 - sw * 3); ctx.fill(); }
      else if (id === 'shieldBearer') { fill('#6a4a2a'); ctx.fillRect(2, -24 - bob, 10, 18); fill(col); ctx.fillRect(4, -22 - bob, 6, 14); fill('#ddd'); ctx.fillRect(6.5, -17 - bob, 1.5, 4); line(-4, -14, -8, -18 - sw * 4, metal, 1.5); }
      else { line(5, -12 - bob, 12 + sw * 6, -20 - bob + sw * 4, metal, 2); line(5, -12 - bob, 3, -12 - bob, '#555', 3); if (id === 'heavyInf') { fill('#7a2a2a'); ctx.fillRect(-9, -17 - bob, 4, 9); } }
    }
    if (cls === 'general') { fill('#f5c518'); ctx.beginPath(); ctx.moveTo(-4, -35); ctx.lineTo(-4, -39); ctx.lineTo(-2, -37); ctx.lineTo(0, -41); ctx.lineTo(2, -37); ctx.lineTo(4, -39); ctx.lineTo(4, -35); ctx.fill(); }
    ctx.restore();
    if (cls === 'general') { ctx.font = '12px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; ctx.textAlign = 'center'; ctx.fillText(d.icon, sx, sy - 52); }
    if (u.burn > 0) { ctx.fillStyle = 'rgba(255,120,20,0.8)'; ctx.beginPath(); ctx.arc(sx + Math.sin(this.time * 12) * 3, sy - 14 - Math.abs(Math.sin(this.time * 9)) * 6, 3, 0, 7); ctx.fill(); }
    if (u.stun > 0) { ctx.fillStyle = '#ffe14a'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('★ ★', sx, sy - 32 + Math.sin(this.time * 8) * 2); }
    const ab = Object.keys(u.buffs).some(k => k.startsWith('ab_') && u.buffs[k] > this.g.time);
    if (ab) { ctx.strokeStyle = 'rgba(255,220,80,0.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(sx, sy, 14, 7, 0, 0, 7); ctx.stroke(); }
  }

  bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, r: number, c = '#4ade80') {
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 5); ctx.fillStyle = r > 0.5 ? c : r > 0.25 ? '#facc15' : '#ef4444'; ctx.fillRect(x - w / 2, y, w * Math.max(0, r), 3);
  }

  // ---------- main draw ----------
  draw(ui: UIState, dt: number) {
    this.time += dt;
    const g = this.g, ctx = this.ctx, z = this.cam.z, d = this.dpr, me = g.players[g.me], team = me.team;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0a0e14'; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(z * d, 0, 0, z * d, (this.W / 2 - this.cam.x * z) * d, (this.H / 2 - this.cam.y * z) * d);
    const vx0 = this.cam.x - this.W / 2 / z - 80, vx1 = this.cam.x + this.W / 2 / z + 80, vy0 = this.cam.y - this.H / 2 / z - 100, vy1 = this.cam.y + this.H / 2 / z + 140;
    // chunks
    const need: [number, number][] = [];
    for (let cy = 0; cy < Math.ceil(g.h / CH); cy++) for (let cx = 0; cx < Math.ceil(g.w / CH); cx++) {
      const ox = (cx * CH - (cy * CH + CH)) * 32 - 48, oy = (cx * CH + cy * CH) * 16 - 70;
      if (ox > vx1 || ox + CH * 64 + 96 < vx0 || oy > vy1 || oy + CH * 32 + 150 < vy0) continue; need.push([cx, cy]);
    }
    need.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    for (const [cx, cy] of need) { const c = this.chunk(cx, cy); ctx.drawImage(c.c, c.ox, c.oy); }
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (const [cx, cy] of need) { const c = this.chunk(cx, cy); for (let k = 0; k < c.water.length && k < 60; k += 2) { const x = c.water[k], y = c.water[k + 1], ph = this.time * 1.5 + x * 1.7 + y * 2.3, a = Math.sin(ph); if (a < 0.3) continue; ctx.globalAlpha = (a - 0.3) * 0.7; const sx = (x - y) * 32 + 6 * Math.sin(ph * 0.5), sy = (x + y) * 16 + 14 + 3 * Math.cos(ph * 0.5) + 3; ctx.fillRect(sx - 5, sy, 10, 1.2); } }
    ctx.globalAlpha = 1;
    const onScreen = (sx: number, sy: number, m = 60) => sx > vx0 - m && sx < vx1 + m && sy > vy0 - m && sy < vy1 + m;
    const dia = (x: number, y: number, w: number, h: number, fill: string | null, stroke: string | null, lw = 2) => {
      const L = this.heightAt(x + w / 2, y + h / 2), p = (a: number, b: number): [number, number] => [(a - b) * 32, (a + b) * 16 - L];
      ctx.beginPath(); const pts = [p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h)]; ctx.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(q => ctx.lineTo(q[0], q[1])); ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
    };
    // ground overlays: zones, traps
    for (const zn of g.zones) {
      const [sx, sy] = this.sp(zn.x, zn.y); if (!onScreen(sx, sy, 150)) continue;
      const own = zn.owner === team ? '#4ade80' : zn.owner >= 0 ? '#f87171' : '#e2e8f0';
      ctx.strokeStyle = own; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.ellipse(sx, sy, zn.r * 45, zn.r * 22, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = zn.owner === team ? 'rgba(74,222,128,0.12)' : 'rgba(255,255,255,0.08)'; ctx.fill();
      if (zn.prog > 0) { ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(sx, sy, zn.r * 45, zn.r * 22, 0, -Math.PI / 2, -Math.PI / 2 + (zn.prog / 10) * Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = own; ctx.fillRect(sx - 1, sy - 34, 2, 34); ctx.beginPath(); ctx.moveTo(sx + 1, sy - 34); ctx.lineTo(sx + 17, sy - 28); ctx.lineTo(sx + 1, sy - 22); ctx.fill();
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 3; ctx.strokeText(zn.name, sx, sy - 40); ctx.fillText(zn.name, sx, sy - 40);
    }
    for (const t of g.traps) if (t.revealed || t.team === team) { if (t.done) continue; const [sx, sy] = this.sp(t.x, t.y); ctx.fillStyle = 'rgba(180,30,30,0.5)'; ctx.beginPath(); ctx.ellipse(sx, sy, 10, 5, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#ddd'; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(sx + k * 5 - 2, sy); ctx.lineTo(sx + k * 5, sy - 8); ctx.lineTo(sx + k * 5 + 2, sy); ctx.fill(); } }
    // selection footprints & rally
    for (const id of ui.sel) {
      const b = g.buildings.get(id); if (!b) continue;
      dia(b.x - 0.05, b.y - 0.05, b.w + 0.1, b.h + 0.1, 'rgba(74,222,128,0.18)', b.team === team ? '#4ade80' : '#f87171', 2.5);
      if (b.rally && b.team === team) { const [a0, a1] = this.sp(b.x + b.w / 2, b.y + b.h / 2), [r0, r1] = this.sp(b.rally.x, b.rally.y); ctx.setLineDash([5, 5]); ctx.strokeStyle = '#fde047'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(a0, a1); ctx.lineTo(r0, r1); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#fde047'; ctx.fillRect(r0 - 1, r1 - 18, 2, 18); ctx.fillRect(r0 + 1, r1 - 18, 9, 6); }
      if (b.team === team) { const def = BUILDINGS[b.type]; if (def.atk) { const r = def.atk.range + mod0(me.mods.towerRng); const [sx, sy] = this.sp(b.x + b.w / 2, b.y + b.h / 2); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.setLineDash([4, 6]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(sx, sy, r * 45.25, r * 22.6, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); } if (b.type === 'wall' && b.attach && ATTACH[b.attach].range) { const r = ATTACH[b.attach].range; const [sx, sy] = this.sp(b.x + 0.5, b.y + 0.5); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.ellipse(sx, sy, r * 45.25, r * 22.6, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); } }
    }
    for (const m of ui.markers) { const [sx, sy] = this.sp(m.x, m.y), k = m.t; ctx.strokeStyle = m.kind === 'attack' ? `rgba(248,113,113,${1 - k})` : `rgba(74,222,128,${1 - k})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(sx, sy, 6 + k * 16, 3 + k * 8, 0, 0, 7); ctx.stroke(); }
    if (g.ping && g.time - g.ping.t < 4) { const [sx, sy] = this.sp(g.ping.x, g.ping.y), k = (g.time - g.ping.t) % 1; ctx.strokeStyle = `rgba(239,68,68,${1 - k})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(sx, sy, 10 + k * 40, 5 + k * 20, 0, 0, 7); ctx.stroke(); }
    // ghosts
    if (ui.ghost) { const gh = ui.ghost, df = BUILDINGS[gh.type]; dia(gh.x, gh.y, df.size, df.size, gh.ok ? 'rgba(74,222,128,0.35)' : 'rgba(248,113,113,0.4)', gh.ok ? '#4ade80' : '#f87171'); }
    if (ui.line) for (const c of ui.line) dia(c.x, c.y, 1, 1, c.ok ? 'rgba(74,222,128,0.45)' : 'rgba(248,113,113,0.45)', null);
    // entities
    interface Item { d: number; t: number; o: unknown }
    const items: Item[] = [];
    const vis = (x: number, y: number) => g.vis[team][Math.floor(y) * g.w + Math.floor(x)];
    for (const n of g.nodes.values()) { if (vis(n.x, n.y) < 1) continue; const [sx, sy] = this.sp(n.x + 0.5, n.y + 0.5); if (onScreen(sx, sy)) items.push({ d: n.x + n.y + 1, t: 0, o: n }); }
    for (const p of g.props) { const [sx, sy] = this.sp(p.x + 0.5, p.y + 0.5); if (onScreen(sx, sy) && vis(p.x, p.y) >= 1) items.push({ d: p.x + p.y + 1, t: 1, o: p }); }
    for (const b of g.buildings.values()) { if (b.team !== team && vis(b.x + b.w / 2, b.y + b.h / 2) < 1 && vis(b.x, b.y) < 1) continue; const [sx, sy] = this.sp(b.x + b.w / 2, b.y + b.h / 2); if (onScreen(sx, sy, 120)) items.push({ d: b.x + b.y + b.w + (b.w > 1 ? 0.2 : 0.6), t: 2, o: b }); }
    for (const u of g.units.values()) { if (u.inside) continue; if (u.team !== team && vis(u.x, u.y) < 2) continue; const [sx, sy] = this.sp(u.x, u.y); if (onScreen(sx, sy)) items.push({ d: u.x + u.y + 0.5, t: 3, o: u }); }
    items.sort((a, b) => a.d - b.d);
    const selSet = new Set(ui.sel);
    const bars: [number, number, number, number][] = [];
    for (const it of items) {
      if (it.t === 0) {
        const n = it.o as import('./types').ResNode, [sx, sy] = this.sp(n.x + 0.5, n.y + 0.5);
        const set = n.kind === 'tree' ? (n.v ? this.spr.pine : this.spr.oak) : n.kind === 'berries' ? this.spr.bush : this.spr[n.kind];
        const s = set[Math.floor(hs(n.x, n.y, 3) * set.length)], sc = n.kind === 'tree' ? 1 : 0.6 + 0.4 * Math.min(1, n.amount / n.max);
        ctx.drawImage(s.c, sx - s.ax * sc, sy - s.ay * sc + 4, s.c.width * sc, s.c.height * sc);
        if (selSet.has(n.id)) { ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(sx, sy, 16, 8, 0, 0, 7); ctx.stroke(); }
      } else if (it.t === 1) {
        const p = it.o as import('./types').Prop, [sx, sy] = this.sp(p.x + 0.5, p.y + 0.5), set = this.spr[p.kind], s = set[p.v % set.length];
        ctx.drawImage(s.c, sx - s.ax, sy - s.ay + 4);
      } else if (it.t === 2) {
        const b = it.o as Building, owner = g.players[b.owner], [ox, oy] = this.sp(b.x, b.y);
        const lf = this.heightAt(b.x + b.w / 2, b.y + b.h / 2), s = this.bsprite(b, owner.color);
        const x = (b.x - b.y) * 32, y = (b.x + b.y) * 16 - lf;
        void ox; void oy;
        if (!b.built) {
          ctx.globalAlpha = 0.9; dia(b.x, b.y, b.w, b.h, 'rgba(120,90,50,0.6)', '#6a4a2a', 1);
          const p = Math.max(0.05, b.progress); ctx.globalAlpha = 0.85;
          ctx.drawImage(s.c, 0, s.c.height * (1 - p), s.c.width, s.c.height * p, x - s.ax, y - s.ay + s.c.height * (1 - p), s.c.width, s.c.height * p);
          ctx.globalAlpha = 1; ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 1.5;
          for (let k = 0; k < b.w * 2; k++) { const px = x - b.w * 16 + k * 16, py = y + b.w * 8 - Math.abs(k - b.w) * 8 * 0; ctx.beginPath(); ctx.moveTo(px, py + (k % 2) * 4); ctx.lineTo(px, py - 24 - 20 * p); ctx.stroke(); }
        } else {
          if (b.flash > 0) ctx.globalAlpha = 0.75;
          ctx.drawImage(s.c, x - s.ax, y - s.ay);
          ctx.globalAlpha = 1;
          if (b.attachBuild) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 14, y - 40, 28, 6); ctx.fillStyle = '#facc15'; ctx.fillRect(x - 13, y - 39, 26 * (1 - b.attachBuild.left / b.attachBuild.total), 4); }
          if (b.level > 1) { ctx.fillStyle = '#fde047'; for (let k = 0; k < b.level - 1; k++) { ctx.beginPath(); ctx.arc(x - 8 + k * 8, y + b.h * 16 + 8, 3, 0, 7); ctx.fill(); } }
          if (b.queue.length && b.team === team) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 15, y + b.h * 16 + 14, 30, 5); ctx.fillStyle = '#60a5fa'; ctx.fillRect(x - 14, y + b.h * 16 + 15, 28 * (1 - b.queue[0].left / b.queue[0].total), 3); }
          const r = b.hp / b.maxHp;
          if (r < 0.6) { const n = Math.ceil((1 - r) * b.w * 3); for (let k = 0; k < n; k++) { const fx = x + (hs(b.id, k, 1) - 0.5) * b.w * 36, fy = y + b.w * 6 + (hs(b.id, k, 2) - 0.5) * b.w * 12 - 6, ph = this.time * 8 + k * 2; ctx.fillStyle = `rgba(255,${100 + Math.sin(ph) * 50 | 0},20,0.85)`; ctx.beginPath(); ctx.ellipse(fx, fy - 6 - Math.abs(Math.sin(ph)) * 5, 3.5, 7 + Math.sin(ph) * 2, 0, 0, 7); ctx.fill(); ctx.fillStyle = `rgba(60,60,60,${0.35})`; ctx.beginPath(); ctx.arc(fx + Math.sin(ph * 0.3) * 5, fy - 20 - ((this.time * 12 + k * 9) % 20), 5, 0, 7); ctx.fill(); } }
          if (b.type === 'beaconTower' && b.lit > 0) { ctx.fillStyle = 'rgba(255,140,40,0.2)'; ctx.beginPath(); ctx.arc(x, y - 40, 40 + Math.sin(this.time * 6) * 4, 0, 7); ctx.fill(); }
        }
        if (selSet.has(b.id) || b.hp < b.maxHp * 0.999 || !b.built) bars.push([x, y - (b.type === 'wall' ? 36 : 22 + b.h * 13 + (VIS[b.type]?.h || 0) * 0.3 + (VIS[b.type]?.rh || 0) * 0.5), b.type === 'wall' ? 26 : 20 + b.w * 8, b.hp / b.maxHp]);
        if (b.team !== team && selSet.has(b.id)) { /* enemy sel */ }
        if (b.tag && (b.tag === 'borderkeep' || b.tag === 'keep' || b.tag === 'citadel' || b.tag === 'outpost' || b.tag === 'camp') && b.team !== team) { ctx.fillStyle = '#fbbf24'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🎯', x, y - 80 - (VIS[b.type]?.h || 0)); }
      } else {
        const u = it.o as Unit; this.drawUnit(ctx, u, g.players[u.owner].color, selSet.has(u.id));
        if (selSet.has(u.id) || u.hp < u.maxHp * 0.999) { const [sx, sy] = this.sp(u.x, u.y); bars.push([sx, sy - (UNITS[u.type].cls === 'siege' ? 52 : UNITS[u.type].cls === 'general' ? 46 : 32), UNITS[u.type].cls === 'siege' ? 26 : 18, u.hp / u.maxHp]); }
      }
    }
    for (const [x, y, w, r] of bars) this.bar(ctx, x, y, w, r);
    // projectiles
    for (const p of g.projs) {
      if (p.team !== team && vis(p.x, p.y) < 2 && vis(p.sx, p.sy) < 2) continue;
      const k = Math.min(1, p.t / p.dur), dist = Math.hypot(p.tx - p.sx, p.ty - p.sy), arc = p.kind === 'ballista' ? 0.12 : p.arc, zp = arc * Math.sin(Math.PI * k) * dist * 4 + (p.fromB ? 22 * (1 - k) : 8 * (1 - k));
      const [sx, sy] = this.sp(p.x, p.y), px = sx, py = sy - zp;
      const nx = p.x + (p.tx - p.sx) * 0.04, ny = p.y + (p.ty - p.sy) * 0.04, [sx2, sy2] = this.sp(nx, ny);
      const dk = Math.min(1, (p.t + 0.04 * p.dur) / p.dur), zp2 = arc * Math.sin(Math.PI * dk) * dist * 4 + (p.fromB ? 22 * (1 - dk) : 8 * (1 - dk));
      if (p.kind === 'stone' || p.kind === 'cannon') { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(sx, sy, 5, 2.5, 0, 0, 7); ctx.fill(); ctx.fillStyle = p.kind === 'cannon' ? '#222' : '#8a857b'; ctx.beginPath(); ctx.arc(px, py, p.kind === 'cannon' ? 4 : 5.5, 0, 7); ctx.fill(); }
      else if (p.kind === 'oil') { ctx.fillStyle = '#ff9a20'; ctx.beginPath(); ctx.arc(px, py, 4, 0, 7); ctx.fill(); ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(px, py + 3, 3, 0, 7); ctx.fill(); }
      else { ctx.strokeStyle = p.kind === 'ballista' ? '#5a3e28' : p.kind === 'bolt' ? '#d8d0b0' : '#e8dcc0'; ctx.lineWidth = p.kind === 'ballista' ? 3 : 1.4; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + (sx2 - sx) * (p.kind === 'ballista' ? -2 : -1.2) * 4 * -1, py + (sy2 - zp2 - sy + zp) * 4); ctx.stroke(); if (p.kind === 'ballista') { ctx.strokeStyle = '#9a9aa0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + (sx2 - sx) * 3, py + (sy2 - sy - zp2 + zp) * 3); ctx.stroke(); } }
    }
    // fx
    for (const f of g.fx) {
      const [sx, sy] = this.sp(f.x, f.y), k = f.t / f.dur;
      if (f.kind === 'hit') { ctx.fillStyle = `rgba(255,230,150,${1 - k})`; ctx.beginPath(); ctx.arc(sx, sy - 10, 3 + k * 4, 0, 7); ctx.fill(); }
      else if (f.kind === 'boom') { ctx.fillStyle = `rgba(255,${160 - k * 100 | 0},40,${0.8 * (1 - k)})`; ctx.beginPath(); ctx.ellipse(sx, sy - 4, (f.r || 1) * 40 * (0.3 + k), (f.r || 1) * 20 * (0.3 + k), 0, 0, 7); ctx.fill(); ctx.fillStyle = `rgba(60,50,40,${0.5 * (1 - k)})`; ctx.beginPath(); ctx.arc(sx, sy - 10 - k * 25, 10 + k * 14, 0, 7); ctx.fill(); }
      else if (f.kind === 'oilsplash') { ctx.fillStyle = `rgba(255,140,30,${0.7 * (1 - k)})`; ctx.beginPath(); ctx.ellipse(sx, sy, (f.r || 1.5) * 38, (f.r || 1.5) * 19, 0, 0, 7); ctx.fill(); ctx.fillStyle = `rgba(255,220,100,${0.6 * (1 - k)})`; ctx.beginPath(); ctx.ellipse(sx, sy - k * 14, 14, 8, 0, 0, 7); ctx.fill(); }
      else if (f.kind === 'collapse') { for (let j = 0; j < 8; j++) { ctx.fillStyle = `rgba(${130 + j * 8},${115 + j * 6},100,${0.7 * (1 - k)})`; ctx.beginPath(); ctx.arc(sx + (hs(j, 1) - 0.5) * (f.r || 2) * 44, sy - 6 - k * 24 * hs(j, 2) - 4, 10 + k * 18, 0, 7); ctx.fill(); } }
      else if (f.kind === 'dmg') { ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = `rgba(0,0,0,${1 - k})`; ctx.fillText(f.text || '', sx + 1, sy - 28 - k * 18 + 1); ctx.globalAlpha = 1 - k; ctx.fillStyle = f.color || '#fff'; ctx.fillText(f.text || '', sx, sy - 28 - k * 18); ctx.globalAlpha = 1; }
      else if (f.kind === 'coin') { ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.globalAlpha = 1 - k; ctx.fillStyle = '#fde047'; ctx.fillText(f.text || '', sx, sy - 30 - k * 20); ctx.globalAlpha = 1; }
      else if (f.kind === 'heal') { ctx.globalAlpha = 1 - k; ctx.fillStyle = '#4ade80'; ctx.fillRect(sx - 1, sy - 34 - k * 14, 2, 7); ctx.fillRect(sx - 3.5, sy - 31.5 - k * 14, 7, 2); ctx.globalAlpha = 1; }
      else if (f.kind === 'death') { ctx.globalAlpha = 1 - k; ctx.fillStyle = f.color || '#999'; ctx.beginPath(); ctx.ellipse(sx, sy - 6 - k * 10, 6 * (1 - k * 0.5), 9 * (1 - k), 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
      else if (f.kind === 'shock') { ctx.strokeStyle = f.color || '#fde047'; ctx.globalAlpha = 1 - k; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(sx, sy, (f.r || 6) * 45 * k, (f.r || 6) * 22 * k, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
      else if (f.kind === 'bolt') { ctx.strokeStyle = `rgba(190,220,255,${1 - k})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx, sy - 160); ctx.lineTo(sx - 10, sy - 110); ctx.lineTo(sx + 8, sy - 80); ctx.lineTo(sx - 6, sy - 40); ctx.lineTo(sx, sy); ctx.stroke(); ctx.fillStyle = `rgba(200,230,255,${0.5 * (1 - k)})`; ctx.beginPath(); ctx.ellipse(sx, sy, 24, 12, 0, 0, 7); ctx.fill(); }
      else if (f.kind === 'ping') { ctx.strokeStyle = `rgba(253,224,71,${1 - k})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(sx, sy, 10 + k * 30, 5 + k * 15, 0, 0, 7); ctx.stroke(); }
    }
    // fog
    this.fogT -= dt;
    if (this.fogT <= 0) { this.fogT = 0.2; this.updateFog(); }
    if (!g.noFog) { ctx.imageSmoothingEnabled = true; ctx.save(); ctx.transform(32, 16, -32, 16, 0, 0); ctx.drawImage(this.fogC, 0, 0); ctx.restore(); }
  }
  updateFog() {
    const g = this.g, v = g.vis[g.players[g.me].team], im = this.fogCtx.createImageData(g.w, g.h);
    for (let i = 0; i < v.length; i++) { const s = v[i]; im.data[i * 4 + 3] = g.noFog ? 0 : s === 2 ? 0 : s === 1 ? 105 : 245; im.data[i * 4] = 8; im.data[i * 4 + 1] = 10; im.data[i * 4 + 2] = 18; }
    this.fogCtx.putImageData(im, 0, 0);
    const mi = this.miniFog.getContext('2d')!, im2 = mi.createImageData(g.w, g.h);
    for (let i = 0; i < v.length; i++) { im2.data[i * 4 + 3] = g.noFog ? 0 : v[i] === 2 ? 0 : v[i] === 1 ? 90 : 235; im2.data[i * 4] = 6; im2.data[i * 4 + 1] = 8; im2.data[i * 4 + 2] = 14; }
    mi.putImageData(im2, 0, 0);
  }

  // ---------- picking ----------
  pick(sx: number, sy: number): { kind: 'unit' | 'building' | 'node' | 'ground'; id: number; x: number; y: number } {
    const g = this.g, team = g.players[g.me].team, [wx, wy] = this.s2w(sx, sy);
    const [gx, gy] = this.groundAt(sx, sy);
    let best: Unit | null = null, bd = 1e9;
    for (const u of g.units.values()) {
      if (u.inside) continue; if (u.team !== team && g.vis[team][Math.floor(u.y) * g.w + Math.floor(u.x)] < 2) continue;
      const [ux, uy] = this.sp(u.x, u.y), big = UNITS[u.type].cls === 'siege' ? 16 : 13, dd = Math.hypot(ux - wx, uy - 10 - wy);
      if (dd < big + 4 / this.cam.z && dd < bd) { bd = dd; best = u; }
    }
    if (best) return { kind: 'unit', id: best.id, x: best.x, y: best.y };
    let bb: Building | null = null, bs = -1;
    for (const b of g.buildings.values()) {
      if (b.team !== team && g.vis[team][Math.floor(b.y + b.h / 2) * g.w + Math.floor(b.x + b.w / 2)] < 1 && g.vis[team][b.y * g.w + b.x] < 1) continue;
      const hh = b.type === 'wall' ? 26 : (VIS[b.type]?.h || 20) + (VIS[b.type]?.rh || 0) * 0.5;
      for (const f of [0, 0.5, 1]) {
        const [tx, ty] = this.s2t(sx, sy, this.heightAt(b.x + b.w / 2, b.y + b.h / 2) + hh * f);
        if (tx >= b.x - 0.1 && tx <= b.x + b.w + 0.1 && ty >= b.y - 0.1 && ty <= b.y + b.h + 0.1) { const s = b.x + b.y; if (s > bs) { bs = s; bb = b; } break; }
      }
    }
    if (bb) return { kind: 'building', id: bb.id, x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 };
    for (const dy of [0, 1, 2]) for (const dx of [0, 1, 2]) {
      if (dx + dy > 2) continue;
      const [tx, ty] = this.s2t(sx, sy, 22 - dx * 10); // tall objects: check tile behind
      const ix = Math.floor(tx), iy = Math.floor(ty);
      if (ix >= 0 && iy >= 0 && ix < g.w && iy < g.h) { const n = g.nodes.get(g.occ[iy * g.w + ix]); if (n && g.vis[team][iy * g.w + ix] >= 1 && Math.hypot(tx - ix - 0.5, ty - iy - 0.5) < 1.1) return { kind: 'node', id: n.id, x: n.x + 0.5, y: n.y + 0.5 }; }
    }
    return { kind: 'ground', id: 0, x: Math.max(0.5, Math.min(g.w - 0.5, gx)), y: Math.max(0.5, Math.min(g.h - 0.5, gy)) };
  }
  unitsInBox(x0: number, y0: number, x1: number, y1: number): number[] {
    const g = this.g, out: number[] = [], team = g.players[g.me].team;
    const [ax, ay] = this.s2w(Math.min(x0, x1), Math.min(y0, y1)), [bx, by] = this.s2w(Math.max(x0, x1), Math.max(y0, y1));
    for (const u of g.units.values()) { if (u.inside || u.owner !== g.me && u.team !== team) continue; if (u.owner !== g.me) continue; const [ux, uy] = this.sp(u.x, u.y); if (ux >= ax && ux <= bx && uy - 8 >= ay && uy - 8 <= by) out.push(u.id); }
    return out;
  }
  visibleUnitsOfType(type: string, owner: number): number[] {
    const g = this.g, out: number[] = [];
    for (const u of g.units.values()) { if (u.owner !== owner || u.type !== type || u.inside) continue; const [ux, uy] = this.sp(u.x, u.y), [sx, sy] = this.w2s(ux, uy); if (sx >= -10 && sx <= this.W + 10 && sy >= -10 && sy <= this.H + 10) out.push(u.id); }
    return out;
  }

  // ---------- minimap ----------
  drawMinimap(c: HTMLCanvasElement) {
    const g = this.g, ctx = c.getContext('2d')!, W = c.width, Hh = c.height, n = g.w, team = g.players[g.me].team;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, Hh);
    const kx = W / (2 * n), ky = Hh / (2 * n);
    ctx.save(); ctx.transform(kx, ky, -kx, ky, W / 2, 0); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.miniBase, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(this.miniFog, 0, 0);
    for (const b of g.buildings.values()) { if (b.team !== team && g.vis[team][b.y * g.w + b.x] < 1) continue; ctx.fillStyle = g.players[b.owner].color; ctx.fillRect(b.x, b.y, Math.max(1.2, b.w), Math.max(1.2, b.h)); }
    for (const u of g.units.values()) { if (u.inside) continue; if (u.team !== team && g.vis[team][Math.floor(u.y) * g.w + Math.floor(u.x)] < 2) continue; ctx.fillStyle = g.players[u.owner].color; ctx.fillRect(u.x - 0.7, u.y - 0.7, 1.6, 1.6); }
    for (const z of g.zones) { ctx.strokeStyle = z.owner === team ? '#4ade80' : '#fff'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(z.x, z.y, 2.2, 0, 7); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.beginPath();
    const corners: [number, number][] = [[0, 0], [this.W, 0], [this.W, this.H], [0, this.H]];
    corners.forEach(([sx, sy], i) => { const [tx, ty] = this.s2t(sx, sy, 0), px = W / 2 + (tx - ty) * kx, py = (tx + ty) * ky; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
    ctx.closePath(); ctx.stroke();
  }
  miniToTile(px: number, py: number, c: HTMLCanvasElement): [number, number] {
    const n = this.g.w, kx = c.width / (2 * n), ky = c.height / (2 * n), u = (px - c.width / 2) / kx, v = py / ky;
    return [Math.max(0, Math.min(n, (u + v) / 2)), Math.max(0, Math.min(n, (v - u) / 2))];
  }
  bounds(b: Building) { return brect(b); }
}
const mod0 = (v: number | undefined) => v || 0;
