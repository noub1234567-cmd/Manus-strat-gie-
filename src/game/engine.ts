import { ATTACH, BUILDINGS, GENERALS, UNITS } from './data';
import { generateMap } from './mapgen';
import { updateAI } from './ai';
import { updateUnit, unstick } from './units';
import { updateBuilding, updateProjectiles, destroyBuilding } from './combat';
import { recalcPop, maxHpOfBuilding, maxHpOfUnit, newPlayerMods, applyTechEffects } from './economy';
import {
  Building, Fx, MapData, MapSpec, Player, PlayerSetup, Proj, Prop, ResNode, Res, Trap, Unit, WALKABLE, BUILDABLE, Zone, RES,
} from './types';

export const TEAMS = 4;
export const ckeyOf = (id: string): string => {
  const d = UNITS[id];
  if (d.tags.includes('worker')) return 'worker';
  if (d.tags.includes('ranged')) return 'ranged';
  if (d.tags.includes('cavalry')) return 'cavalry';
  if (d.tags.includes('siege')) return 'siege';
  return 'infantry';
};

export interface Objective { id: string; text: string; optional: boolean; done: boolean; failed: boolean; progress: number; goal: number; hidden?: boolean }
export interface Scenario {
  objectives: Objective[]; update: (g: Game, dt: number) => void; failText?: string; timer?: number; timerLabel?: string;
  flags: Record<string, number>;
}
export interface GameOpts { map: MapSpec; players: PlayerSetup[]; mode: 'skirmish' | 'campaign'; difficulty: 0 | 1 | 2; defaultStart: boolean; label?: string; historicalFlags?: Record<string, number> }

export class Game {
  w: number; h: number; map: MapData; terrain: Uint8Array; level: Uint8Array;
  grid: Uint8Array; occ: Int32Array;
  players: Player[] = []; units = new Map<number, Unit>(); buildings = new Map<number, Building>(); nodes = new Map<number, ResNode>();
  props: Prop[] = []; projs: Proj[] = []; fx: Fx[] = []; traps: Trap[] = []; zones: Zone[] = [];
  time = 0; nextId = 1; sel: number[] = []; vis: Uint8Array[] = [];
  msgs: { t: number; text: string; kind: string }[] = [];
  mode: 'skirmish' | 'campaign'; difficulty: 0 | 1 | 2; result: 'victory' | 'defeat' | null = null; paused = false; speed = 1;
  hashW: number; hash: Unit[][] = []; generals: Unit[] = []; litBeacons: Building[] = []; motiv: Building[] = [];
  alerts: { x: number; y: number; until: number; stamp: number }[] = [];
  scenario: Scenario | null = null; events: { t: number; fn: (g: Game) => void; done: boolean }[] = [];
  historicalFlags: Record<string, number>;
  historicalResolved = new Set<string>();
  me = 0; label = ''; popT = 0; visT = 0; winT = 0; trapT = 0; zoneT = 0; auraT = 0; revealT: { x: number; y: number; r: number; until: number }[] = [];
  ping: { x: number; y: number; t: number } | null = null; stamp = 1; killsByMe = 0; tick = 0; pathBudget = 0; noFog = false;

  constructor(o: GameOpts) {
    this.map = generateMap(o.map);
    this.w = this.map.w; this.h = this.map.h; this.terrain = this.map.terrain; this.level = this.map.level;
    this.mode = o.mode; this.difficulty = o.difficulty; this.label = o.label || '';
    this.historicalFlags = { ...(o.historicalFlags || {}) };
    this.grid = new Uint8Array(this.w * this.h); this.occ = new Int32Array(this.w * this.h);
    this.hashW = Math.ceil(this.w / 3);
    for (let i = 0; i < this.hashW * this.hashW; i++) this.hash.push([]);
    for (let t = 0; t < TEAMS; t++) this.vis.push(new Uint8Array(this.w * this.h));
    for (let i = 0; i < this.w * this.h; i++) if (!WALKABLE[this.terrain[i]]) this.grid[i] = 1;
    for (const t of this.map.trees) this.addNode('tree', t.x, t.y, 100, t.v);
    for (const d of this.map.deposits) this.addNode(d.kind, d.x, d.y, d.amount, 0);
    for (const p of this.map.props) { const pr = { id: this.nextId++, ...p }; this.props.push(pr); this.grid[p.y * this.w + p.x] = 2; }
    o.players.forEach((s, i) => {
      const p: Player = {
        id: i, team: s.team, name: s.name, color: s.color, isAI: !!s.ai, res: { food: s.res.food || 0, wood: s.res.wood || 0, stone: s.res.stone || 0, gold: s.res.gold || 0 },
        age: s.age, techs: new Set(), mods: newPlayerMods(), popCap: 0, popUsed: 0, alive: true,
        stats: { gathered: { food: 0, wood: 0, stone: 0, gold: 0 }, kills: 0, lost: 0, built: 0, trained: 0, razed: 0 },
        prices: { food: 100, wood: 100, stone: 130, gold: 160 }, generals: new Set(), ageUp: false,
      };
      if (s.ai) p.ai = { cfg: s.ai, t: 0, thinkT: 1 + i * 0.3, attackT: 0, waveN: 0, army: [], attacking: false, targetId: 0, known: new Set(), lastDefend: -99, nextWave: s.ai.firstAttack, wantWorkers: 12, buildT: 0, scoutT: 0 };
      this.players.push(p);
      for (const t of s.techs || []) applyTechEffects(this, p, t);
    });
    if (o.defaultStart) o.players.forEach((_, i) => this.spawnStart(i, this.map.starts[i] || this.map.starts[0], 6));
    this.recalcVision();
  }

  spawnStart(pid: number, s: { x: number; y: number }, workers: number) {
    const tcx = Math.round(s.x) - 2, tcy = Math.round(s.y) - 2;
    this.addBuilding('townCenter', pid, tcx, tcy, true);
    for (let i = 0; i < workers; i++) this.addUnit('worker', pid, s.x + (i % 3) - 1 + 0.5, s.y + 3.2 + Math.floor(i / 3) * 0.8);
    this.addUnit('lightInf', pid, s.x + 3.5, s.y + 3.4);
    this.addUnit('spearman', pid, s.x + 4.3, s.y + 3.0);
  }

  msg(text: string, kind = 'info') { this.msgs.push({ t: this.time, text, kind }); if (this.msgs.length > 40) this.msgs.shift(); }
  addFx(kind: string, x: number, y: number, dur = 0.6, extra: Partial<Fx> = {}) { if (this.fx.length < 400) this.fx.push({ kind, x, y, t: 0, dur, ...extra }); }
  hostile(a: number, b: number) { return a !== b; }

  addNode(kind: ResNode['kind'], x: number, y: number, amount: number, v: number) {
    const n: ResNode = { id: this.nextId++, kind, x, y, amount, max: amount, v, gatherers: 0 };
    this.nodes.set(n.id, n); this.grid[y * this.w + x] = 2; this.occ[y * this.w + x] = n.id; return n;
  }
  removeNode(n: ResNode) { this.nodes.delete(n.id); const i = n.y * this.w + n.x; this.grid[i] = 0; this.occ[i] = 0; }

  addUnit(type: string, owner: number, x: number, y: number): Unit {
    const p = this.players[owner];
    const u: Unit = {
      id: this.nextId++, type, owner, team: p.team, x, y, face: Math.PI / 4, hp: 1, maxHp: 1, order: { t: 'idle' }, path: [], pi: 0, repathT: 0, cd: Math.random(),
      ax: x, ay: y, tgt: 0, tk: '', carryRes: null, carry: 0, gT: 0, buffs: {}, burn: 0, stun: 0, inside: 0, garrison: [], acqT: Math.random() * 0.4, blockB: 0,
      stuckT: 0, lx: x, ly: y, flash: 0, anim: Math.random() * 6, aura: { spd: 0, atk: 0, arm: 0, rng: 0, bld: 0, reg: 0, red: 0 }, abCd: 0, kills: 0, goalR: 0.4,
      lastRes: null, lastResId: 0, sx: x, sy: y, moving: false,
      formation: 'none', morale: 100, maxMorale: 100, isRouting: false, facingAngle: Math.PI / 4,
    };
    u.maxHp = maxHpOfUnit(this, u); u.hp = u.maxHp;
    this.units.set(u.id, u);
    if (UNITS[type].cls === 'general') p.generals.add(UNITS[type].gid!);
    return u;
  }

  addBuilding(type: string, owner: number, tx: number, ty: number, built = true): Building {
    const def = BUILDINGS[type], p = this.players[owner];
    const b: Building = {
      id: this.nextId++, type, owner, team: p.team, x: tx, y: ty, w: def.size, h: def.size, hp: 1, maxHp: 1, built, progress: built ? 1 : 0, builders: 0, bnow: 0,
      queue: [], rally: null, level: 1, cd: 0, garrison: [], attach: null, attachBuild: null, attachCd: 0, gate: 'auto', flash: 0, farmers: 0, aim: 0, lit: 0, stun: 0,
    };
    b.maxHp = maxHpOfBuilding(this, b); b.hp = built ? b.maxHp : Math.max(10, b.maxHp * 0.05);
    this.buildings.set(b.id, b);
    for (let y = ty; y < ty + b.h; y++) for (let x = tx; x < tx + b.w; x++) { const i = y * this.w + x; this.grid[i] = type === 'wall' ? 4 : 3; this.occ[i] = b.id; }
    if (built) p.stats.built++;
    this.recalcPop();
    return b;
  }
  recalcPop() { recalcPop(this); }

  killUnit(u: Unit, killerOwner = -1) {
    if (!this.units.has(u.id)) return;
    this.forNear(u.x, u.y, 7, v => { if (v.team === u.team && v.id !== u.id && !v.inside) v.morale = Math.max(0, v.morale - (UNITS[u.type].cls === 'general' ? 18 : 5)); });
    this.units.delete(u.id);
    const p = this.players[u.owner]; p.stats.lost++;
    if (killerOwner >= 0 && killerOwner !== u.owner) { this.players[killerOwner].stats.kills++; const k = this.units.get(0); void k; if (killerOwner === this.me) this.killsByMe++; }
    const d = UNITS[u.type];
    if (d.cls === 'general') { p.generals.delete(d.gid!); this.msg(`${d.name} has fallen!`, u.owner === this.me ? 'bad' : 'good'); }
    for (const gid of u.garrison) { const c = this.units.get(gid); if (c) { c.inside = 0; c.x = u.x; c.y = u.y; unstick(this, c); } }
    this.addFx('death', u.x, u.y, 0.7, { color: p.color });
    this.sel = this.sel.filter(i => i !== u.id);
    this.recalcPop();
  }

  canPlace(type: string, tx: number, ty: number, owner: number, ignoreFog = false): string | null {
    const def = BUILDINGS[type], p = this.players[owner];
    if (tx < 0 || ty < 0 || tx + def.size > this.w || ty + def.size > this.h) return 'Out of map';
    if (p.age < def.age) return 'Requires Age';
    for (const r of def.req) if (!this.hasBuilding(owner, r)) return `Requires ${BUILDINGS[r].name}`;
    if (def.tech && !p.techs.has(def.tech)) return `Requires tech: ${def.tech}`;
    const lv = this.level[ty * this.w + tx];
    for (let y = ty; y < ty + def.size; y++) for (let x = tx; x < tx + def.size; x++) {
      const i = y * this.w + x;
      if (!BUILDABLE[this.terrain[i]]) return 'Bad terrain';
      if (this.grid[i] !== 0) return 'Blocked';
      if (this.level[i] !== lv) return 'Ground not flat';
      if (!ignoreFog && this.vis[p.team][i] === 0) return 'Unexplored';
    }
    return null;
  }
  hasBuilding(owner: number, type: string) { for (const b of this.buildings.values()) if (b.owner === owner && b.type === type && b.built) return true; return false; }
  countBuildings(owner: number, type: string, builtOnly = true) { let n = 0; for (const b of this.buildings.values()) if (b.owner === owner && b.type === type && (!builtOnly || b.built)) n++; return n; }

  forNear(x: number, y: number, r: number, fn: (u: Unit) => void) {
    const hw = this.hashW, x0 = Math.max(0, Math.floor((x - r) / 3)), x1 = Math.min(hw - 1, Math.floor((x + r) / 3)), y0 = Math.max(0, Math.floor((y - r) / 3)), y1 = Math.min(hw - 1, Math.floor((y + r) / 3));
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) { const c = this.hash[cy * hw + cx]; for (let i = 0; i < c.length; i++) fn(c[i]); }
  }
  rebuildHash() {
    for (const c of this.hash) c.length = 0;
    for (const u of this.units.values()) if (!u.inside) { const cx = Math.max(0, Math.min(this.hashW - 1, Math.floor(u.x / 3))), cy = Math.max(0, Math.min(this.hashW - 1, Math.floor(u.y / 3))); this.hash[cy * this.hashW + cx].push(u); }
  }

  nearestDrop(owner: number, res: Res, x: number, y: number): Building | null {
    let best: Building | null = null, bd = 1e9;
    for (const b of this.buildings.values()) {
      if (b.owner !== owner || !b.built || !BUILDINGS[b.type].drop.includes(res)) continue;
      const d = Math.hypot(b.x + b.w / 2 - x, b.y + b.h / 2 - y); if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  visibleTo(team: number, x: number, y: number) { const ix = Math.floor(x), iy = Math.floor(y); if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return false; return this.vis[team][iy * this.w + ix] === 2; }
  exploredBy(team: number, x: number, y: number) { const ix = Math.floor(x), iy = Math.floor(y); if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return false; return this.vis[team][iy * this.w + ix] >= 1; }

  recalcVision() {
    const teams = new Set(this.players.map(p => p.team));
    for (const t of teams) {
      const v = this.vis[t];
      for (let i = 0; i < v.length; i++) if (v[i] === 2) v[i] = 1;
      const mark = (cx: number, cy: number, r: number) => {
        const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(this.w - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r)), r2 = r * r;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const dx = x + 0.5 - cx, dy = y + 0.5 - cy; if (dx * dx + dy * dy <= r2) v[y * this.w + x] = 2; }
      };
      for (const u of this.units.values()) if (u.team === t && !u.inside) mark(u.x, u.y, UNITS[u.type].vision + (u.buffs.reveal > this.time ? 6 : 0));
      for (const b of this.buildings.values()) if (b.team === t && b.built) mark(b.x + b.w / 2, b.y + b.h / 2, BUILDINGS[b.type].vision + (BUILDINGS[b.type].cat === 'def' ? this.players[b.owner].mods.towerVis || 0 : 0));
      if (t === this.players[this.me].team) for (const r of this.revealT) if (r.until > this.time) mark(r.x, r.y, r.r);
      for (const z of this.zones) if (z.owner === t) mark(z.x, z.y, z.r + 3);
    }
    this.revealT = this.revealT.filter(r => r.until > this.time);
    if (this.noFog) this.vis[this.players[this.me].team].fill(2);
  }

  setSel(ids: number[]) { this.sel = ids; }

  update(rdt: number) {
    if (this.paused || this.result) return;
    const dt = Math.min(rdt, 0.05) * this.speed;
    this.time += dt; this.tick++;
    this.rebuildHash(); this.pathBudget = 16;
    this.generals = []; this.litBeacons = []; this.motiv = [];
    for (const u of this.units.values()) if (UNITS[u.type].cls === 'general' && !u.inside) this.generals.push(u);
    for (const b of this.buildings.values()) { b.farmers = 0; b.builders = b.bnow; b.bnow = 0; if (b.type === 'beaconTower' && b.lit > 0) this.litBeacons.push(b); if (b.type === 'motivation' && b.built) this.motiv.push(b); }
    for (const u of this.units.values()) { updateUnit(this, u, dt); }
    for (const b of this.buildings.values()) updateBuilding(this, b, dt);
    updateProjectiles(this, dt);
    for (let i = this.fx.length - 1; i >= 0; i--) { this.fx[i].t += dt; if (this.fx[i].t >= this.fx[i].dur) this.fx.splice(i, 1); }
    this.popT -= dt; if (this.popT <= 0) { this.popT = 0.5; this.recalcPop(); }
    this.visT -= dt; if (this.visT <= 0) { this.visT = 0.35; this.recalcVision(); }
    this.trapT -= dt; if (this.trapT <= 0) { this.trapT = 0.3; this.updateTraps(); }
    this.zoneT -= dt; if (this.zoneT <= 0) { this.zoneT = 0.5; this.updateZones(0.5); }
    for (const p of this.players) if (p.ai && p.alive) updateAI(this, p, dt);
    for (const e of this.events) if (!e.done && this.time >= e.t) { e.done = true; e.fn(this); }
    if (this.scenario) this.scenario.update(this, dt);
    this.winT -= dt; if (this.winT <= 0) { this.winT = 1; this.checkEnd(); }
  }

  updateTraps() {
    for (const t of this.traps) {
      if (t.done) continue;
      for (const u of this.units.values()) {
        if (u.team === t.team || u.inside) continue;
        const d = Math.hypot(u.x - t.x, u.y - t.y);
        if (!t.revealed && UNITS[u.type].tags.includes('scout') && d < 6) { t.revealed = true; if (u.team === this.players[this.me].team) this.msg('Scout detected a hidden trap!', 'warn'); }
        if (d < 0.8) {
          t.done = true; t.revealed = true; this.addFx('boom', t.x, t.y, 0.8, { r: 1.5 });
          this.forNear(t.x, t.y, 1.6, v => { if (v.team !== t.team) { v.hp -= 60; v.flash = 0.3; if (v.hp <= 0) this.killUnit(v, -1); } });
          if (u.team === this.players[this.me].team) this.msg('A hidden trap was triggered!', 'bad');
          break;
        }
      }
    }
  }
  updateZones(dt: number) {
    for (const z of this.zones) {
      const cnt = [0, 0, 0, 0];
      this.forNear(z.x, z.y, z.r, u => { const d = UNITS[u.type]; if (Math.hypot(u.x - z.x, u.y - z.y) <= z.r && d.cls !== 'worker' && d.id !== 'scout') cnt[u.team]++; });
      let present = -1, n = 0;
      for (let t = 0; t < TEAMS; t++) if (cnt[t] > 0) { n++; present = t; }
      if (n === 1 && present !== z.owner) {
        z.prog += dt * (4 + cnt[present]) / 4; // ~4-6 s with a few units
        if (z.prog >= 10) {
          z.owner = present; z.prog = 0;
          this.msg(`${z.name} ${present === this.players[this.me].team ? 'captured!' : 'lost!'}`, present === this.players[this.me].team ? 'good' : 'bad');
          if (present === this.players[this.me].team) this.zoneReward(z);
        }
      } else if (n === 0 && z.prog > 0) z.prog = Math.max(0, z.prog - dt);
    }
  }
  zoneReward(z: Zone) {
    const me = this.players[this.me];
    if (z.reward === 'resources') for (const r of RES) me.res[r] += 250;
    else if (z.reward === 'units') for (let i = 0; i < 4; i++) this.addUnit('spearman', this.me, z.x + i - 1.5, z.y + 1.5);
    else if (z.reward === 'reveal') this.revealT.push({ x: z.x, y: z.y, r: 14, until: this.time + 40 });
    else if (z.reward === 'archers') for (let i = 0; i < 4; i++) this.addUnit('archer', this.me, z.x + i - 1.5, z.y + 1.5);
  }

  checkEnd() {
    for (const p of this.players) {
      if (!p.alive) continue;
      let has = false;
      for (const b of this.buildings.values()) if (b.owner === p.id && b.type !== 'wall') { has = true; break; }
      if (!has) for (const u of this.units.values()) if (u.owner === p.id && UNITS[u.type].cls === 'worker') { has = true; break; }
      if (!has) {
        p.alive = false;
        for (const u of [...this.units.values()]) if (u.owner === p.id) this.killUnit(u);
        for (const b of [...this.buildings.values()]) if (b.owner === p.id) destroyBuilding(this, b, -1, true);
        this.msg(`${p.name} has been eliminated!`, p.id === this.me ? 'bad' : 'good');
      }
    }
    if (!this.players[this.me].alive) { this.result = 'defeat'; return; }
    if (this.scenario) return; // campaign objectives decide victory
    const myTeam = this.players[this.me].team;
    if (!this.players.some(p => p.alive && p.team !== myTeam)) this.result = 'victory';
  }

  /** Utility used by AI & scripts */
  findFreeSpot(cx: number, cy: number, maxR = 6): { x: number; y: number } {
    for (let r = 0; r <= maxR; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = Math.floor(cx) + dx, y = Math.floor(cy) + dy;
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
      if (this.grid[y * this.w + x] === 0) return { x: x + 0.5, y: y + 0.5 };
    }
    return { x: cx, y: cy };
  }
  generalList() { return GENERALS; }
  attachDef(t: string) { return (ATTACH as Record<string, unknown>)[t]; }
}
