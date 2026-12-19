import { ATTACH, BUILDINGS, UNITS } from './data';
import type { Game } from './engine';
import { Goal, PathOpt, cellCost, findPath, lineClear } from './path';
import { brect, fireUnit, hurtUnit, rectDist, refreshAura, unitRange, unitSpeed } from './combat';
import { mod, canAfford, pay } from './economy';
import type { Building, FormationType, Order, Res, ResNode, Unit } from './types';
import { formationSlots, facingOf } from './formations';

export const resOf = (k: ResNode['kind']): Res => (k === 'tree' ? 'wood' : k === 'berries' ? 'food' : k);
const RATE: Record<string, number> = { tree: 0.8, berries: 1.0, farm: 0.45, stone: 0.7, gold: 0.65 };
export const isMil = (u: Unit) => { const d = UNITS[u.type]; return d.atk > 0 && d.cls !== 'worker'; };

export function optFor(u: Unit): PathOpt {
  const d = UNITS[u.type];
  if (d.id === 'siegeTower') return { breach: 0, cross: true };
  if (d.cls === 'worker' || d.id === 'medic' || d.atk <= 0) return { breach: 0, cross: false };
  if (d.id === 'ram') return { breach: 6, cross: false };
  if (d.id === 'catapult') return { breach: 45, cross: false };
  return { breach: 26, cross: false };
}

export function setOrder(g: Game, u: Unit, o: Order) {
  if (u.inside) return;
  if (u.isRouting && (o.t === 'attack' || o.t === 'amove' || o.t === 'patrol' || o.t === 'defend')) return;
  const d = UNITS[u.type];
  if (d.cls === 'worker' && (o.t === 'attack' || o.t === 'amove' || o.t === 'patrol')) { const t = o.k === 'b' ? g.buildings.get(o.id!) : g.units.get(o.id!); o = { t: 'move', x: t ? t.x : o.x, y: t ? t.y : o.y }; }
  if (d.id === 'medic' && o.t === 'attack') return;
  if (d.atk <= 0 && d.cls !== 'worker' && ['attack', 'amove', 'patrol', 'hold', 'defend', 'protect'].includes(o.t)) { if (d.id === 'medic' && o.t !== 'attack') { /* medics may hold */ } else if (o.t === 'attack' || o.t === 'amove') o = { t: 'move', x: o.x, y: o.y }; }
  u.order = o; u.path = []; u.pi = 0; u.tgt = 0; u.blockB = 0; u.repathT = 0; u.stuckT = 0; u.goalR = o.r ?? 0.4; u.moving = false;
  if (o.t === 'idle' || o.t === 'hold') { u.ax = u.x; u.ay = u.y; }
  if (o.t === 'defend') { u.ax = o.x!; u.ay = o.y!; }
  if (o.t === 'patrol') { o.ax = u.x; o.ay = u.y; o.leg = 0; }
  if (o.t === 'attack') { u.tgt = o.id!; u.tk = o.k || 'u'; }
}

export function setFormation(units: Unit[], formation: FormationType, cx?: number, cy?: number, facing?: number) {
  const centerX = cx ?? units.reduce((s, u) => s + u.x, 0) / Math.max(1, units.length);
  const centerY = cy ?? units.reduce((s, u) => s + u.y, 0) / Math.max(1, units.length);
  const angle = facing ?? facingOf(units);
  const slots = formationSlots(units, centerX, centerY, angle, formation);
  for (const u of units) {
    u.formation = formation; u.facingAngle = angle;
    const p = slots.get(u.id);
    if (p) u.formationSlotOffset = { x: p.x - centerX, y: p.y - centerY };
  }
}

export function unstick(g: Game, u: Unit) {
  const ix = Math.max(0, Math.min(g.w - 1, Math.floor(u.x))), iy = Math.max(0, Math.min(g.h - 1, Math.floor(u.y)));
  const c = cellCost(g, u.team, iy * g.w + ix, optFor(u));
  if (c >= 0 && c <= 4) return;
  const s = g.findFreeSpot(u.x, u.y, 8); u.x = s.x; u.y = s.y; u.path = []; u.pi = 0;
}

function smooth(g: Game, u: Unit, path: number[]) {
  if (path.length <= 2) return path;
  const opt = optFor(u), out: number[] = [];
  let cx = u.x, cy = u.y, i = 0; const n = path.length / 2;
  while (i < n) {
    let j = Math.min(n - 1, i + 14);
    for (; j > i; j--) if (lineClear(g, u.team, cx, cy, path[j * 2], path[j * 2 + 1], opt)) break;
    out.push(path[j * 2], path[j * 2 + 1]); cx = path[j * 2]; cy = path[j * 2 + 1]; i = j + 1;
  }
  return out;
}

function goTo(g: Game, u: Unit, goal: Goal) {
  const p = findPath(g, u.team, u.x, u.y, goal, optFor(u));
  u.path = p ? smooth(g, u, p) : []; u.pi = 0; u.sx = goal.x; u.sy = goal.y;
  return p !== null;
}

function tryMove(g: Game, u: Unit, nx: number, ny: number) {
  const opt = optFor(u);
  const ok = (x: number, y: number) => { if (x < 0.1 || y < 0.1 || x > g.w - 0.1 || y > g.h - 0.1) return false; const c = cellCost(g, u.team, Math.floor(y) * g.w + Math.floor(x), opt); return c >= 0 && c <= 4; };
  if (ok(nx, ny)) { u.x = nx; u.y = ny; return true; }
  if (ok(nx, u.y)) { u.x = nx; return true; }
  if (ok(u.x, ny)) { u.y = ny; return true; }
  return false;
}

/** Follow current path. Returns true when path is finished. */
function followPath(g: Game, u: Unit, dt: number): boolean {
  if (u.pi >= u.path.length) { u.moving = false; return true; }
  const px = u.path[u.pi], py = u.path[u.pi + 1], dx = px - u.x, dy = py - u.y, d = Math.hypot(dx, dy), sp = unitSpeed(g, u) * dt;
  if (d <= Math.max(sp, 0.06)) { u.x = px; u.y = py; u.pi += 2; if (u.pi >= u.path.length) { u.moving = false; return true; } return false; }
  const nx = u.x + (dx / d) * sp, ny = u.y + (dy / d) * sp;
  u.face = Math.atan2(dy, dx);
  const ci = Math.floor(ny) * g.w + Math.floor(nx);
  if (ci !== Math.floor(u.y) * g.w + Math.floor(u.x)) {
    const c = cellCost(g, u.team, ci, optFor(u));
    if (c < 0 || c > 4) {
      const b = g.buildings.get(g.occ[ci]);
      if (b && b.team !== u.team && optFor(u).breach > 0) { u.blockB = b.id; u.moving = false; return false; }
      u.path = []; u.repathT = 0; u.moving = false; u.stuckT += 0.5; return false;
    }
  }
  tryMove(g, u, nx, ny); u.moving = true; u.anim += dt * 8;
  return false;
}

/** Approach a goal; true when reached (or gave up). */
function approach(g: Game, u: Unit, dt: number, goal: Goal, reached: () => boolean): boolean {
  if (reached()) { u.moving = false; u.path = []; return true; }
  u.repathT -= dt;
  if (u.pi >= u.path.length || u.repathT <= 0) {
    if (u.pi >= u.path.length && u.path.length > 0 && !reached()) { u.stuckT += 1; u.path = []; }
    if (u.stuckT >= 3) { u.stuckT = 0; u.moving = false; return true; }
    if (g.pathBudget > 0 && (u.path.length === 0 || u.repathT <= 0)) {
      g.pathBudget--; goTo(g, u, goal); u.repathT = 0.9 + Math.random() * 0.5;
      if (u.path.length === 0 && !reached()) { u.stuckT += 1; if (u.stuckT >= 3) { u.stuckT = 0; return true; } }
    } else if (u.path.length === 0) return false;
  }
  followPath(g, u, dt);
  return false;
}
const pointGoal = (x: number, y: number, r: number): Goal => ({ x, y, r });
const rectGoal = (b: Building, r: number): Goal => ({ x: b.x + b.w / 2, y: b.y + b.h / 2, r, rect: brect(b) });

function moveStep(g: Game, u: Unit, dt: number, x: number, y: number, r: number) {
  return approach(g, u, dt, pointGoal(x, y, r), () => {
    const d = Math.hypot(x - u.x, y - u.y);
    if (d <= r) return true;
    if (d < 2.6 && u.pi >= u.path.length - 2) { let crowd = 0; g.forNear(u.x, u.y, 0.5, v => { if (v !== u && !v.moving && v.order.t !== 'gather') crowd++; }); if (crowd >= 2) return true; }
    return false;
  });
}

function validTarget(g: Game, u: Unit): { t: Unit | Building; tk: string } | null {
  if (!u.tgt) return null;
  if (u.tk === 'b') { const b = g.buildings.get(u.tgt); return b && b.team !== u.team ? { t: b, tk: 'b' } : null; }
  const t = g.units.get(u.tgt);
  return t && !t.inside && t.team !== u.team ? { t, tk: 'u' } : null;
}
const tpos = (t: Unit | Building, tk: string) => tk === 'u' ? { x: (t as Unit).x, y: (t as Unit).y } : { x: (t as Building).x + (t as Building).w / 2, y: (t as Building).y + (t as Building).h / 2 };

function acquire(g: Game, u: Unit, range: number, withBld: boolean) {
  const d = UNITS[u.type]; let bs = 1e9, bu: Unit | null = null, bb: Building | null = null, bbs = 1e9;
  const siege = d.cls === 'siege';
  if (!(d.id === 'ram')) g.forNear(u.x, u.y, range, v => {
    if (v.team === u.team || v.inside || !g.visibleTo(u.team, v.x, v.y)) return;
    const dist = Math.hypot(v.x - u.x, v.y - u.y); if (dist > range) return;
    const vd = UNITS[v.type]; let s = dist;
    if (vd.atk <= 0) s += 3; if (vd.cls === 'worker') s += 1.5;
    if (d.bonus.cavalry && vd.tags.includes('cavalry')) s -= 3;
    if (d.bonus.ranged && vd.tags.includes('ranged')) s -= 3;
    if (vd.id === 'siegeTower' && d.cls === 'ranged') s -= 1;
    if (s < bs) { bs = s; bu = v; }
  });
  if (withBld || siege) for (const b of g.buildings.values()) {
    if (b.team === u.team || !g.exploredBy(u.team, b.x + b.w / 2, b.y + b.h / 2)) continue;
    const dist = rectDist(u.x, u.y, b); if (dist > range) continue;
    const def = BUILDINGS[b.type]; let s = dist + (b.type === 'wall' ? 6 : 0) - (def.atk ? 3 : 0) + (!b.built ? 4 : 0);
    if (siege) s -= 8; if (s < bbs) { bbs = s; bb = b; }
  }
  if (!withBld && !siege) for (const b of g.buildings.values()) { // idle units answer towers that shoot them
    if (b.team === u.team || !BUILDINGS[b.type].atk || !b.built) continue;
    const dist = rectDist(u.x, u.y, b); if (dist > Math.max(range * 0.6, unitRange(g, u) + 0.5) || !g.visibleTo(u.team, b.x, b.y)) continue;
    if (dist < bbs) { bbs = dist; bb = b; }
  }
  if (bu && bb) { if (siege || d.id === 'ram') { u.tgt = (bb as Building).id; u.tk = 'b'; } else if (bs <= bbs) { u.tgt = (bu as Unit).id; u.tk = 'u'; } else { u.tgt = (bb as Building).id; u.tk = 'b'; } }
  else if (bu) { u.tgt = (bu as Unit).id; u.tk = 'u'; } else if (bb) { u.tgt = (bb as Building).id; u.tk = 'b'; }
}

interface CMode { hold: boolean; leash: number; cx: number; cy: number; builds: boolean }
function combat(g: Game, u: Unit, dt: number, m: CMode): boolean {
  const d = UNITS[u.type];
  let v = validTarget(g, u);
  if (!v) u.tgt = 0;
  u.acqT -= dt;
  const rng = unitRange(g, u);
  if (!u.tgt && u.acqT <= 0) { u.acqT = 0.35 + Math.random() * 0.15; acquire(g, u, m.hold ? Math.max(rng, 1.3) + 0.3 : Math.max(rng, 1.3) + (m.builds ? 6.5 : 4.5), m.builds); v = validTarget(g, u); }
  if (!v) return false;
  const { t, tk } = v, tp = tpos(t, tk);
  if (!m.hold && m.leash < 900 && Math.hypot(tp.x - m.cx, tp.y - m.cy) > m.leash) { u.tgt = 0; u.path = []; return false; }
  const dist = tk === 'u' ? Math.hypot(tp.x - u.x, tp.y - u.y) : rectDist(u.x, u.y, t as Building);
  const reach = rng > 0 ? rng + (tk === 'b' ? 0.4 : 0) : tk === 'u' ? 0.95 : 0.75;
  const minR = d.minRange;
  if (dist <= reach) {
    if (dist < minR) { if (!m.hold) { const ang = Math.atan2(u.y - tp.y, u.x - tp.x); moveStep(g, u, dt, u.x + Math.cos(ang) * 3, u.y + Math.sin(ang) * 3, 0.5); } return true; }
    u.moving = false; u.path = []; u.face = Math.atan2(tp.y - u.y, tp.x - u.x);
    if (u.cd <= 0 && d.atk > 0) fireUnit(g, u, t, tk);
    return true;
  }
  if (m.hold) { u.tgt = 0; return false; }
  const goal: Goal = tk === 'u' ? { x: tp.x, y: tp.y, r: Math.max(0.6, reach * 0.85) } : { ...rectGoal(t as Building, Math.max(0.6, reach * 0.9)) };
  const moved = Math.hypot(u.sx - tp.x, u.sy - tp.y) > 1.5;
  if (moved) u.repathT = Math.min(u.repathT, 0.2);
  approach(g, u, dt, goal, () => false);
  return true;
}

function nearestNode(g: Game, kind: ResNode['kind'], x: number, y: number, maxD: number) {
  let best: ResNode | null = null, bd = maxD;
  for (const n of g.nodes.values()) { if (n.kind !== kind) continue; const dd = Math.hypot(n.x + 0.5 - x, n.y + 0.5 - y); if (dd < bd) { bd = dd; best = n; } }
  return best;
}
function farmClean(g: Game, f: Building) { f.garrison = f.garrison.filter(id => { const w = g.units.get(id); return !!w && w.order.t === 'gather' && w.order.id === f.id && Math.hypot(w.x - f.x - 1, w.y - f.y - 1) < 3; }); }

function motivBonus(g: Game, u: Unit) {
  let best = 0;
  for (const b of g.motiv) if (b.team === u.team) { if (Math.hypot(b.x + 1.5 - u.x, b.y + 1.5 - u.y) <= 12) best = Math.max(best, 0.2 + (b.lit > 0 ? 0.4 : 0)); }
  return best;
}

function gatherStep(g: Game, u: Unit, dt: number) {
  const o = u.order, p = g.players[u.owner], cap = 10 + mod(p, 'carry');
  const farm = o.k === 'b' ? g.buildings.get(o.id!) : undefined;
  const node = o.k === 'b' ? undefined : g.nodes.get(o.id!);
  if (o.k === 'b' && (!farm || farm.team !== u.team)) { setOrder(g, u, { t: 'idle' }); return; }
  const res: Res | null = farm ? 'food' : node ? resOf(node.kind) : u.lastRes;
  const needDrop = u.carry > 0 && (u.carryRes !== res || u.carry >= cap || (!node && !farm));
  if (needDrop) {
    const drop = g.nearestDrop(u.owner, u.carryRes!, u.x, u.y);
    if (!drop) { if (u.moving) u.moving = false; return; }
    if (approach(g, u, dt, rectGoal(drop, 1.1), () => rectDist(u.x, u.y, drop) <= 1.3)) {
      p.res[u.carryRes!] += u.carry; p.stats.gathered[u.carryRes!] += u.carry; g.addFx('coin', drop.x + drop.w / 2, drop.y + drop.h / 2, 0.8, { text: `+${Math.round(u.carry)}` });
      u.carry = 0; u.carryRes = null; u.path = []; u.repathT = 0;
      if (!node && !farm) { // resource exhausted: find another nearby
        const k = o.x !== undefined && u.lastRes ? nodeKindOf(u.lastRes) : null;
        const n2 = k ? nearestNode(g, k, o.x!, o.y!, 16) : null;
        if (n2) { u.order = { t: 'gather', id: n2.id, x: n2.x, y: n2.y }; } else setOrder(g, u, { t: 'idle' });
      }
    }
    return;
  }
  if (!node && !farm) {
    const k = u.lastRes && o.x !== undefined ? nodeKindOf(u.lastRes) : null;
    const n2 = k ? nearestNode(g, k, o.x!, o.y!, 16) : null;
    if (n2) u.order = { t: 'gather', id: n2.id, x: n2.x, y: n2.y }; else setOrder(g, u, { t: 'idle' });
    return;
  }
  if (farm) {
    farmClean(g, farm);
    const near = rectDist(u.x, u.y, farm) <= 1.3;
    if (!near) { approach(g, u, dt, rectGoal(farm, 1.0), () => rectDist(u.x, u.y, farm) <= 1.3); return; }
    if (!farm.garrison.includes(u.id)) {
      if (farm.garrison.length >= 3) {
        let alt: Building | null = null, bd = 1e9;
        for (const f of g.buildings.values()) if (f.type === 'farm' && f.owner === u.owner && f.built) { farmClean(g, f); const dd = Math.hypot(f.x - u.x, f.y - u.y); if (f.garrison.length < 3 && dd < bd) { bd = dd; alt = f; } }
        if (alt) u.order = { t: 'gather', id: alt.id, k: 'b' }; else u.moving = false;
        return;
      }
      farm.garrison.push(u.id);
    }
    u.moving = false; u.face = Math.atan2(farm.y + 1 - u.y, farm.x + 1 - u.x); u.anim += dt * 5;
    const rate = RATE.farm * (1 + mod(p, 'gather.farm') + mod(p, 'gather.food') + mod(p, 'gather.all') + motivBonus(g, u));
    u.carryRes = 'food'; u.lastRes = 'food'; u.carry += rate * dt; return;
  }
  const n = node!;
  const near = Math.hypot(n.x + 0.5 - u.x, n.y + 0.5 - u.y) <= 1.45;
  if (!near) { approach(g, u, dt, { x: n.x + 0.5, y: n.y + 0.5, r: 1.2 }, () => Math.hypot(n.x + 0.5 - u.x, n.y + 0.5 - u.y) <= 1.45); return; }
  const r = resOf(n.kind);
  if (u.carry > 0 && u.carryRes !== r) return;
  u.moving = false; u.face = Math.atan2(n.y + 0.5 - u.y, n.x + 0.5 - u.x); u.anim += dt * 6;
  const rate = RATE[n.kind] * (1 + mod(p, 'gather.' + (n.kind === 'berries' ? 'berries' : r)) + (n.kind === 'berries' ? mod(p, 'gather.food') : 0) + mod(p, 'gather.all') + motivBonus(g, u));
  const take = Math.min(rate * dt, n.amount);
  n.amount -= take; u.carry += take; u.carryRes = r; u.lastRes = r; o.x = n.x; o.y = n.y;
  if (n.amount <= 0.01) g.removeNode(n);
}
const nodeKindOf = (r: Res): ResNode['kind'] => (r === 'wood' ? 'tree' : r === 'food' ? 'berries' : r);

function nextBuildJob(g: Game, u: Unit, from: Building) {
  let best: Building | null = null, bd = 10;
  for (const b of g.buildings.values()) if (b.owner === u.owner && !b.built && b.id !== from.id) { const dd = Math.hypot(b.x - from.x, b.y - from.y); if (dd < bd) { bd = dd; best = b; } }
  if (best) setOrder(g, u, { t: 'build', id: best.id });
  else if (from.type === 'farm') setOrder(g, u, { t: 'gather', id: from.id, k: 'b' });
  else setOrder(g, u, { t: 'idle' });
}

function buildStep(g: Game, u: Unit, dt: number, repair: boolean) {
  const b = g.buildings.get(u.order.id!);
  if (!b || b.team !== u.team) { setOrder(g, u, { t: 'idle' }); return; }
  if (!repair && b.built) { nextBuildJob(g, u, b); return; }
  if (repair && b.hp >= b.maxHp - 0.5) { setOrder(g, u, { t: 'idle' }); return; }
  if (!approach(g, u, dt, rectGoal(b, 1.0), () => rectDist(u.x, u.y, b) <= 1.35)) return;
  u.moving = false; u.face = Math.atan2(b.y + b.h / 2 - u.y, b.x + b.w / 2 - u.x); u.anim += dt * 7;
  const p = g.players[u.owner], def = BUILDINGS[b.type];
  if (!repair) {
    b.bnow++;
    const dp = dt / def.time * (1 + mod(p, 'build')) / Math.pow(Math.max(1, b.builders), 0.3);
    b.progress = Math.min(1, b.progress + dp); b.hp = Math.min(b.maxHp, b.hp + b.maxHp * dp);
  } else {
    const inc = b.maxHp / def.time * 0.7 * dt, frac = inc / b.maxHp, cost: Record<string, number> = {};
    for (const r of ['food', 'wood', 'stone', 'gold'] as Res[]) cost[r] = (def.cost[r] || 0) * 0.5 * frac;
    if (!canAfford(p, cost)) { setOrder(g, u, { t: 'idle' }); if (u.owner === g.me) g.msg('Not enough resources to repair', 'warn'); return; }
    pay(p, cost); b.hp = Math.min(b.maxHp, b.hp + inc); b.bnow = b.bnow;
  }
}

export function canGarrison(b: Building, u: Unit): boolean {
  const d = UNITS[u.type]; if (d.cls === 'siege' || !b.built) return false;
  if (b.type === 'wall') return b.attach === 'walkway' && d.tags.includes('ranged') && b.garrison.length < ATTACH.walkway.garrison;
  return BUILDINGS[b.type].garrison > b.garrison.length;
}
export function unloadBuilding(g: Game, b: Building) {
  for (const id of b.garrison) { const u = g.units.get(id); if (!u) continue; u.inside = 0; const s = g.findFreeSpot(b.x + b.w / 2, b.y + b.h + 0.5, 6); u.x = s.x; u.y = s.y; u.order = { t: 'idle' }; u.ax = u.x; u.ay = u.y; }
  if (b.type !== 'farm') b.garrison = [];
}
export function unloadTower(g: Game, t: Unit) {
  for (const id of t.garrison) { const u = g.units.get(id); if (!u) continue; u.inside = 0; const s = g.findFreeSpot(t.x, t.y, 4); u.x = s.x; u.y = s.y; u.order = { t: 'idle' }; u.ax = u.x; u.ay = u.y; }
  t.garrison = [];
}
function garrisonStep(g: Game, u: Unit, dt: number) {
  const o = u.order;
  if (o.k === 'u') {
    const t = g.units.get(o.id!);
    if (!t || t.team !== u.team || t.type !== 'siegeTower' || !UNITS[u.type].tags.includes('infantry')) { setOrder(g, u, { t: 'idle' }); return; }
    if (approach(g, u, dt, { x: t.x, y: t.y, r: 1.0 }, () => Math.hypot(t.x - u.x, t.y - u.y) <= 1.4)) {
      if (t.garrison.length < UNITS.siegeTower.carry) { t.garrison.push(u.id); u.inside = t.id; g.sel = g.sel.filter(i => i !== u.id); u.order = { t: 'idle' }; } else setOrder(g, u, { t: 'idle' });
    }
    return;
  }
  const b = g.buildings.get(o.id!);
  if (!b || b.team !== u.team || !canGarrison(b, u)) { if (b && b.team === u.team && u.owner === g.me) g.msg('Cannot garrison there', 'warn'); setOrder(g, u, { t: 'idle' }); return; }
  if (approach(g, u, dt, rectGoal(b, 1.0), () => rectDist(u.x, u.y, b) <= 1.4)) {
    b.garrison.push(u.id); u.inside = b.id; g.sel = g.sel.filter(i => i !== u.id); u.order = { t: 'idle' };
  }
}

function medicStep(g: Game, u: Unit, dt: number): boolean {
  const d = UNITS.medic, p = g.players[u.owner];
  let t = u.tgt ? g.units.get(u.tgt) : undefined;
  if (t && (t.team !== u.team || t.hp >= t.maxHp || t.inside)) { t = undefined; u.tgt = 0; }
  u.acqT -= dt;
  if (!t && u.acqT <= 0) {
    u.acqT = 0.5; let bs = 2; const found: Unit[] = [];
    g.forNear(u.x, u.y, 10, v => { if (v.team !== u.team || v === u || v.inside || v.hp >= v.maxHp || UNITS[v.type].cls === 'siege') return; const r = v.hp / v.maxHp, dd = Math.hypot(v.x - u.x, v.y - u.y); if (dd > 10) return; const s = r + dd * 0.03; if (s < bs) { bs = s; found[0] = v; } });
    if (found[0]) { t = found[0]; u.tgt = t.id; }
  }
  if (!t) return false;
  const dist = Math.hypot(t.x - u.x, t.y - u.y);
  if (dist > d.range - 0.6) { const tt = t; approach(g, u, dt, { x: tt.x, y: tt.y, r: d.range - 1 }, () => false); return true; }
  u.moving = false; u.path = []; u.face = Math.atan2(t.y - u.y, t.x - u.x);
  t.hp = Math.min(t.maxHp, t.hp + d.heal * (1 + mod(p, 'heal')) * dt);
  if (g.tick % 15 === 0) g.addFx('heal', t.x, t.y, 0.8);
  return true;
}

function returnTo(g: Game, u: Unit, dt: number, x: number, y: number, r: number) { if (Math.hypot(x - u.x, y - u.y) > r) moveStep(g, u, dt, x, y, Math.max(0.6, r * 0.5)); else u.moving = false; }

export function updateUnit(g: Game, u: Unit, dt: number) {
  const d = UNITS[u.type];
  if (u.inside) { if (u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + 0.5 * dt); return; }
  u.cd = Math.max(0, u.cd - dt); u.flash = Math.max(0, u.flash - dt); u.abCd = Math.max(0, u.abCd - dt);
  if ((g.tick + u.id) % 10 === 0) refreshAura(g, u);
  if (u.aura.reg > 0 && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.aura.reg * dt);
  if (u.burn > 0) { u.burn -= dt; hurtUnit(g, u, 6 * dt, 'true', -1); if (!g.units.has(u.id)) return; }
  if (u.stun > 0) { u.stun -= dt; u.moving = false; return; }
  if (u.isRouting) {
    u.morale = Math.min(u.maxMorale, u.morale + dt * 2.2);
    if (u.morale >= 35) { u.isRouting = false; u.order = { t: 'idle' }; u.ax = u.x; u.ay = u.y; }
    else { const threat = u.tgt ? g.units.get(u.tgt) : undefined; if (threat) { const a = Math.atan2(u.y - threat.y, u.x - threat.x); moveStep(g, u, dt, u.x + Math.cos(a) * 5, u.y + Math.sin(a) * 5, 0.5); } }
    separate(g, u, dt); return;
  }
  const nearLeader = g.generals.some(v => v.team === u.team && Math.hypot(v.x - u.x, v.y - u.y) < 10);
  if (u.order.t === 'idle' || u.order.t === 'hold' || u.order.t === 'defend') u.morale = Math.min(u.maxMorale, u.morale + dt * (nearLeader ? 2.2 : 0.65) * (u.formation !== 'none' ? 1.35 : 1));
  if ((g.tick + u.id) % 20 === 0) unstick(g, u);
  // stuck detection
  if (u.moving && (g.tick + u.id) % 18 === 0) { if (Math.hypot(u.x - u.lx, u.y - u.ly) < 0.12) { u.path = []; u.repathT = 0; } u.lx = u.x; u.ly = u.y; }
  // breaking an obstructing wall
  if (u.blockB) {
    const b = g.buildings.get(u.blockB);
    if (!b || b.team === u.team) { u.blockB = 0; u.path = []; u.repathT = 0; }
    else {
      const dist = rectDist(u.x, u.y, b); u.moving = false;
      if (dist <= Math.max(unitRange(g, u), 0) + 1.1) { u.face = Math.atan2(b.y + b.h / 2 - u.y, b.x + b.w / 2 - u.x); if (u.cd <= 0 && d.atk > 0) fireUnit(g, u, b, 'b'); }
      else { u.blockB = 0; u.path = []; }
      // a closed/own gate or reopened route: re-evaluate occasionally
      if (b.type === 'wall' && b.attach === 'gate' && b.gate === 'open') u.blockB = 0;
      separate(g, u, dt); return;
    }
  }
  const o = u.order;
  switch (o.t) {
    case 'idle': {
      if (d.cls === 'worker') break;
      if (d.id === 'medic' && medicStep(g, u, dt)) break;
      const al = g.alerts[u.team];
      if (al && al.until > g.time && u.lastResId !== al.stamp && isMil(u) && d.cls !== 'general' && Math.hypot(al.x - u.x, al.y - u.y) < 26) { u.lastResId = al.stamp; setOrder(g, u, { t: 'amove', x: al.x, y: al.y, r: 2 }); break; }
      if (d.atk > 0 && combat(g, u, dt, { hold: false, leash: 9, cx: u.ax, cy: u.ay, builds: false })) break;
      if (d.id === 'medic') { // follow the army
        let nx = -1, ny = -1, bd = 18; g.forNear(u.x, u.y, 18, v => { if (v.team === u.team && isMil(v) && UNITS[v.type].cls !== 'siege') { const dd = Math.hypot(v.x - u.x, v.y - u.y); if (dd < bd && dd > 4.5) { bd = dd; nx = v.x; ny = v.y; } } });
        if (nx >= 0) { u.ax = nx; u.ay = ny; }
      }
      returnTo(g, u, dt, u.ax, u.ay, 1.8); break;
    }
    case 'hold': if (d.id === 'medic') medicStep(g, u, dt); else if (d.atk > 0) combat(g, u, dt, { hold: true, leash: 0, cx: u.x, cy: u.y, builds: false }); break;
    case 'defend': {
      if (d.atk <= 0) break;
      if (!combat(g, u, dt, { hold: false, leash: o.r ?? 9, cx: o.x!, cy: o.y!, builds: false })) returnTo(g, u, dt, o.x!, o.y!, 2);
      break;
    }
    case 'protect': {
      const b = g.buildings.get(o.id!);
      if (!b || b.team !== u.team) { setOrder(g, u, { t: 'idle' }); break; }
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      if (!combat(g, u, dt, { hold: false, leash: (o.r ?? 8) + b.w, cx, cy, builds: false })) { if (Math.hypot(cx - u.x, cy - u.y) > b.w / 2 + 4) moveStep(g, u, dt, cx + (Math.random() - 0.5), cy + b.h / 2 + 2, 2.5); else u.moving = false; }
      break;
    }
    case 'patrol': {
      const tx = o.leg ? o.ax! : o.bx!, ty = o.leg ? o.ay! : o.by!;
      if (combat(g, u, dt, { hold: false, leash: 8, cx: u.x, cy: u.y, builds: false })) break;
      if (moveStep(g, u, dt, tx, ty, 0.8)) { o.leg = o.leg ? 0 : 1; u.path = []; }
      break;
    }
    case 'amove': {
      if (d.atk > 0 && combat(g, u, dt, { hold: false, leash: 999, cx: u.x, cy: u.y, builds: true })) break;
      if (moveStep(g, u, dt, o.x!, o.y!, o.r ?? 1.2)) { u.order = { t: 'idle' }; u.ax = u.x; u.ay = u.y; }
      break;
    }
    case 'move': {
      if (moveStep(g, u, dt, o.x!, o.y!, o.r ?? 0.4)) {
        u.order = { t: 'idle' }; u.ax = u.x; u.ay = u.y;
        if (d.id === 'siegeTower' && u.garrison.length) unloadTower(g, u);
      }
      break;
    }
    case 'attack': {
      const v = validTarget(g, u);
      if (!v || d.atk <= 0) { u.tgt = 0; u.order = { t: 'idle' }; u.ax = u.x; u.ay = u.y; break; }
      combat(g, u, dt, { hold: false, leash: 999, cx: u.x, cy: u.y, builds: true });
      break;
    }
    case 'gather': gatherStep(g, u, dt); break;
    case 'build': buildStep(g, u, dt, false); break;
    case 'repair': buildStep(g, u, dt, true); break;
    case 'garrison': garrisonStep(g, u, dt); break;
  }
  separate(g, u, dt);
}

function separate(g: Game, u: Unit, dt: number) {
  let px = 0, py = 0; const R = UNITS[u.type].cls === 'siege' ? 0.85 : 0.5;
  g.forNear(u.x, u.y, R, v => {
    if (v === u || v.inside) return;
    let dx = u.x - v.x, dy = u.y - v.y, dd = Math.hypot(dx, dy); const r = Math.max(R, UNITS[v.type].cls === 'siege' ? 0.85 : 0.5);
    if (dd >= r) return;
    if (dd < 0.001) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; dd = Math.hypot(dx, dy); }
    const f = (r - dd) / r; px += (dx / dd) * f; py += (dy / dd) * f;
  });
  if (px || py) tryMove(g, u, u.x + px * dt * 2.2, u.y + py * dt * 2.2);
}

// ---------- command helpers for UI & AI ----------
export interface Hit { kind: 'unit' | 'building' | 'node' | 'ground'; id: number; x: number; y: number }
export function contextOrder(g: Game, units: Unit[], hit: Hit, me: number) {
  const n = units.length, r = Math.min(3, 0.4 + Math.sqrt(n) * 0.35);
  for (const u of units) {
    const d = UNITS[u.type];
    if (hit.kind === 'unit') {
      const t = g.units.get(hit.id); if (!t) continue;
      if (t.team !== u.team) { if (d.atk > 0 && d.cls !== 'worker') setOrder(g, u, { t: 'attack', id: t.id, k: 'u' }); else setOrder(g, u, { t: 'move', x: t.x, y: t.y, r }); }
      else if (t.type === 'siegeTower' && UNITS[u.type].tags.includes('infantry')) setOrder(g, u, { t: 'garrison', id: t.id, k: 'u' });
      else setOrder(g, u, { t: 'move', x: t.x, y: t.y, r });
    } else if (hit.kind === 'building') {
      const b = g.buildings.get(hit.id); if (!b) continue;
      if (b.team !== u.team) { if (d.atk > 0 && d.cls !== 'worker') setOrder(g, u, { t: 'attack', id: b.id, k: 'b' }); else setOrder(g, u, { t: 'move', x: hit.x, y: hit.y, r }); }
      else if (d.cls === 'worker' && b.type === 'farm' && b.built) setOrder(g, u, { t: 'gather', id: b.id, k: 'b' });
      else if (d.cls === 'worker' && (!b.built || b.hp < b.maxHp - 1)) setOrder(g, u, { t: b.built ? 'repair' : 'build', id: b.id });
      else setOrder(g, u, { t: 'move', x: hit.x, y: hit.y, r });
    } else if (hit.kind === 'node') {
      const nd = g.nodes.get(hit.id);
      if (nd && d.cls === 'worker') setOrder(g, u, { t: 'gather', id: nd.id, x: nd.x, y: nd.y }); else setOrder(g, u, { t: 'move', x: hit.x, y: hit.y, r });
    } else if (u.formation !== 'none' && u.formationSlotOffset) setOrder(g, u, { t: 'move', x: hit.x + u.formationSlotOffset.x, y: hit.y + u.formationSlotOffset.y, r: Math.max(0.35, r * 0.6) });
    else setOrder(g, u, { t: 'move', x: hit.x, y: hit.y, r });
  }
  void me;
}
