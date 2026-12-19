import { AGES, AGE_COST, AGE_REQ_TEXT, AGE_TIME, ATTACH, BUILDINGS, TECHS, UNITS } from './data';
import { ckeyOf } from './engine';
import type { Game } from './engine';
import { setOrder } from './units';
import { AttachType, Building, Cost, Player, RES, Res, Unit } from './types';

export const newPlayerMods = (): Record<string, number> => ({});
export const mod = (p: Player, k: string) => p.mods[k] || 0;

export function maxHpOfUnit(g: Game, u: Unit) {
  const p = g.players[u.owner], d = UNITS[u.type];
  return Math.round((d.hp + mod(p, 'hp.' + ckeyOf(u.type))) * (1 + mod(p, 'hp.all')));
}
export function maxHpOfBuilding(g: Game, b: Building) {
  const p = g.players[b.owner], d = BUILDINGS[b.type];
  let m = 1 + mod(p, 'bldHp');
  if (b.type === 'wall') m += mod(p, 'wallHp');
  if (d.cat === 'def') m += mod(p, 'towerHp');
  m *= 1 + 0.3 * (b.level - 1);
  if (b.attach) m *= ATTACH[b.attach].hpMult;
  return Math.round(d.hp * m);
}
export function refreshHp(g: Game, p: Player) {
  for (const u of g.units.values()) if (u.owner === p.id) { const m = maxHpOfUnit(g, u); u.hp += m - u.maxHp; u.maxHp = m; }
  for (const b of g.buildings.values()) if (b.owner === p.id) { const m = maxHpOfBuilding(g, b); if (b.built) b.hp += m - b.maxHp; b.maxHp = m; }
}

export function recalcPop(g: Game) {
  for (const p of g.players) { p.popCap = 0; p.popUsed = 0; }
  for (const b of g.buildings.values()) {
    if (!b.built) continue;
    const d = BUILDINGS[b.type]; let add = d.pop;
    if (b.type === 'house') add += (b.level - 1) * 2; else if (b.type === 'townCenter') add += (b.level - 1) * 5;
    g.players[b.owner].popCap += add;
    for (const q of b.queue) if (q.kind === 'unit' || q.kind === 'general') g.players[b.owner].popUsed += q.pop;
  }
  for (const u of g.units.values()) g.players[u.owner].popUsed += UNITS[u.type].pop;
  for (const p of g.players) p.popCap = Math.min(200, p.popCap + (p.mods.popBonus || 0));
}

export const canAfford = (p: Player, c: Cost) => RES.every(r => p.res[r] >= (c[r] || 0));
export const pay = (p: Player, c: Cost) => { for (const r of RES) p.res[r] -= c[r] || 0; };
export const refund = (p: Player, c: Cost) => { for (const r of RES) p.res[r] += c[r] || 0; };
const scale = (c: Cost, m: number): Cost => { const o: Cost = {}; for (const r of RES) if (c[r]) o[r] = Math.round(c[r]! * m); return o; };

export function ageReqMet(g: Game, p: Player, age: number): boolean {
  const owns = (t: string) => g.hasBuilding(p.id, t);
  if (age === 1) { let n = 0; for (const b of g.buildings.values()) if (b.owner === p.id && b.built && b.type !== 'townCenter' && b.type !== 'wall') n++; return n >= 2; }
  if (age === 2) return ['archery', 'stable', 'blacksmith', 'market', 'healing', 'motivation'].filter(owns).length >= 2;
  if (age === 3) return owns('university') && owns('blacksmith');
  return true;
}

export function queued(g: Game, p: Player, kind: string, id: string) { for (const b of g.buildings.values()) if (b.owner === p.id) for (const q of b.queue) if (q.kind === kind && q.id === id) return true; return false; }

export function unitBlock(g: Game, p: Player, b: Building, id: string): string | null {
  const d = UNITS[id];
  if (!b.built) return 'Under construction';
  if (!BUILDINGS[b.type].trains.includes(id)) return 'Not trainable here';
  if (p.age < d.age) return `Requires ${AGES[d.age]}`;
  if (d.req && !g.hasBuilding(p.id, d.req)) return `Requires ${BUILDINGS[d.req].name}`;
  if (d.cls === 'general' && (p.generals.has(d.gid!) || queued(g, p, 'general', id))) return 'Already recruited';
  if (d.cls === 'general') { let n = p.generals.size; for (const bb of g.buildings.values()) if (bb.owner === p.id) for (const q of bb.queue) if (q.kind === 'general') n++; if (n >= 3) return 'Max 3 generals'; }
  if (p.popUsed + d.pop > p.popCap) return 'Need more houses';
  if (!canAfford(p, d.cost)) return 'Not enough resources';
  return null;
}
export function enqueueUnit(g: Game, b: Building, id: string): string | null {
  const p = g.players[b.owner], d = UNITS[id], err = unitBlock(g, p, b, id);
  if (err) return err;
  if (b.queue.length >= 8) return 'Queue full';
  pay(p, d.cost);
  const time = d.time * (1 - Math.min(0.5, mod(p, 'train')));
  b.queue.push({ kind: d.cls === 'general' ? 'general' : 'unit', id, left: time, total: time, cost: d.cost, pop: d.pop });
  g.recalcPop();
  return null;
}
export function techBlock(g: Game, p: Player, b: Building, id: string): string | null {
  const t = TECHS[id];
  if (!b.built) return 'Under construction';
  if (p.techs.has(id)) return 'Researched';
  if (queued(g, p, 'tech', id)) return 'In progress';
  if (p.age < t.age) return `Requires ${AGES[t.age]}`;
  if (t.req && !p.techs.has(t.req)) return `Requires ${TECHS[t.req].name}`;
  if (!canAfford(p, t.cost)) return 'Not enough resources';
  return null;
}
export function enqueueTech(g: Game, b: Building, id: string): string | null {
  const p = g.players[b.owner], err = techBlock(g, p, b, id);
  if (err) return err;
  if (b.queue.length >= 8) return 'Queue full';
  pay(p, TECHS[id].cost);
  b.queue.push({ kind: 'tech', id, left: TECHS[id].time, total: TECHS[id].time, cost: TECHS[id].cost, pop: 0 });
  return null;
}
export function ageBlock(g: Game, p: Player, b: Building): string | null {
  if (b.type !== 'townCenter' || !b.built) return 'Town Center only';
  if (p.age >= 3) return 'Max age';
  if (p.ageUp) return 'Already advancing';
  if (!ageReqMet(g, p, p.age + 1)) return AGE_REQ_TEXT[p.age + 1];
  if (!canAfford(p, AGE_COST[p.age + 1])) return 'Not enough resources';
  return null;
}
export function enqueueAge(g: Game, b: Building): string | null {
  const p = g.players[b.owner], err = ageBlock(g, p, b);
  if (err) return err;
  pay(p, AGE_COST[p.age + 1]); p.ageUp = true;
  b.queue.push({ kind: 'age', id: String(p.age + 1), left: AGE_TIME[p.age + 1], total: AGE_TIME[p.age + 1], cost: AGE_COST[p.age + 1], pop: 0 });
  return null;
}
export const upgradeCost = (b: Building) => scale(BUILDINGS[b.type].cost, 0.6 * b.level);
export function upgradeBlock(g: Game, b: Building): string | null {
  const p = g.players[b.owner];
  if (!b.built) return 'Under construction';
  if (b.level >= 3) return 'Max level';
  if (b.queue.some(q => q.kind === 'upgrade')) return 'Upgrading';
  if (p.age < b.level) return `Requires ${AGES[b.level]}`;
  if (!canAfford(p, upgradeCost(b))) return 'Not enough resources';
  return null;
}
export function enqueueUpgrade(g: Game, b: Building): string | null {
  const err = upgradeBlock(g, b); if (err) return err;
  const p = g.players[b.owner], c = upgradeCost(b), t = BUILDINGS[b.type].time * 0.8 * b.level;
  pay(p, c); b.queue.push({ kind: 'upgrade', id: 'lvl', left: t, total: t, cost: c, pop: 0 });
  return null;
}
export function cancelQueue(g: Game, b: Building, idx: number) {
  const q = b.queue[idx]; if (!q) return;
  const p = g.players[b.owner];
  refund(p, q.cost);
  if (q.kind === 'age') p.ageUp = false;
  b.queue.splice(idx, 1); g.recalcPop();
}

export function applyTechEffects(g: Game, p: Player, id: string) {
  p.techs.add(id);
  for (const [k, v] of TECHS[id].eff) p.mods[k] = (p.mods[k] || 0) + v;
  refreshHp(g, p);
}

export function spawnPoint(g: Game, b: Building) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const tx = b.rally ? b.rally.x : cx + 3, ty = b.rally ? b.rally.y : cy + 3;
  let best = { x: cx, y: cy + b.h / 2 + 0.6 }, bd = 1e9;
  for (let y = b.y - 1; y <= b.y + b.h; y++) for (let x = b.x - 1; x <= b.x + b.w; x++) {
    if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) continue;
    if (x < 0 || y < 0 || x >= g.w || y >= g.h || g.grid[y * g.w + x] !== 0) continue;
    const d = Math.hypot(x + 0.5 - tx, y + 0.5 - ty); if (d < bd) { bd = d; best = { x: x + 0.5, y: y + 0.5 }; }
  }
  return best;
}

export function updateProduction(g: Game, b: Building, dt: number) {
  const q = b.queue[0]; if (!q) return;
  const p = g.players[b.owner];
  if ((q.kind === 'unit' || q.kind === 'general') && p.popUsed - q.pop + UNITS[q.id].pop > p.popCap + 0.1 && p.popUsed > p.popCap) return;
  q.left -= dt;
  if (q.left > 0) return;
  b.queue.shift();
  if (q.kind === 'unit' || q.kind === 'general') {
    const sp = spawnPoint(g, b);
    const u = g.addUnit(q.id, b.owner, sp.x, sp.y);
    p.stats.trained++;
    if (b.rally) {
      const nd = b.rally.res ? g.nodes.get(b.rally.res) : undefined; const rb = b.rally.res ? g.buildings.get(b.rally.res) : undefined;
      if (UNITS[q.id].cls === 'worker' && nd) setOrder(g, u, { t: 'gather', id: nd.id });
      else if (UNITS[q.id].cls === 'worker' && rb && rb.type === 'farm') setOrder(g, u, { t: 'gather', id: rb.id, k: 'b' });
      else setOrder(g, u, { t: 'move', x: b.rally.x, y: b.rally.y });
    }
    if (q.id === 'siegeTower' || UNITS[q.id].cls === 'general') g.addFx('ping', sp.x, sp.y, 1);
    if (b.owner === g.me && UNITS[q.id].cls === 'general') g.msg(`${UNITS[q.id].name} joins your army!`, 'good');
  } else if (q.kind === 'tech') {
    applyTechEffects(g, p, q.id);
    if (b.owner === g.me) g.msg(`Research complete: ${TECHS[q.id].name}`, 'good');
  } else if (q.kind === 'age') {
    p.age = Number(q.id); p.ageUp = false;
    g.msg(b.owner === g.me ? `You have reached the ${AGES[p.age]}!` : `${p.name} advances to the ${AGES[p.age]}.`, b.owner === g.me ? 'good' : 'warn');
  } else if (q.kind === 'upgrade') {
    b.level++; const m = maxHpOfBuilding(g, b); b.hp += m - b.maxHp; b.maxHp = m;
    if (b.owner === g.me) g.msg(`${BUILDINGS[b.type].name} upgraded to level ${b.level}`, 'good');
  }
  g.recalcPop();
}

// ---- wall attachments ----
export function attachBlock(g: Game, b: Building, t: AttachType): string | null {
  const p = g.players[b.owner], d = ATTACH[t];
  if (b.type !== 'wall') return 'Walls only';
  if (!b.built) return 'Under construction';
  if (b.attach || b.attachBuild) return 'Segment already modified';
  if (p.age < d.age) return `Requires ${AGES[d.age]}`;
  for (const r of d.req) if (!g.hasBuilding(p.id, r)) return `Requires ${BUILDINGS[r].name}`;
  if (!canAfford(p, d.cost)) return 'Not enough resources';
  return null;
}
export function startAttach(g: Game, b: Building, t: AttachType): string | null {
  const err = attachBlock(g, b, t); if (err) return err;
  pay(g.players[b.owner], ATTACH[t].cost);
  b.attachBuild = { type: t, left: ATTACH[t].time, total: ATTACH[t].time };
  return null;
}
export function cancelAttach(g: Game, b: Building) { if (!b.attachBuild) return; refund(g.players[b.owner], ATTACH[b.attachBuild.type].cost); b.attachBuild = null; }
export function finishAttach(g: Game, b: Building, t: AttachType) {
  b.attach = t; b.attachBuild = null; b.attachCd = 1;
  if (t === 'gate') { b.gate = 'auto'; g.grid[b.y * g.w + b.x] = 5; }
  const m = maxHpOfBuilding(g, b); b.hp += m - b.maxHp; b.maxHp = m;
  if (b.owner === g.me) g.msg(`${ATTACH[t].name} completed`, 'good');
}

// ---- market ----
export function tradeFee(p: Player) { return Math.max(0.05, 0.3 - mod(p, 'trade')); }
export function tradeRate(p: Player, sell: Res, buy: Res) { return Math.floor(100 * (p.prices[sell] / p.prices[buy]) * (1 - tradeFee(p))); }
export function trade(g: Game, p: Player, sell: Res, buy: Res): string | null {
  if (!g.hasBuilding(p.id, 'market')) return 'Requires Market';
  if (sell === buy) return 'Pick different resources';
  if (p.res[sell] < 100) return 'Need 100 to sell';
  const got = tradeRate(p, sell, buy);
  p.res[sell] -= 100; p.res[buy] += got;
  p.prices[sell] = Math.max(40, p.prices[sell] * 0.96); p.prices[buy] = Math.min(300, p.prices[buy] * 1.04);
  return null;
}
