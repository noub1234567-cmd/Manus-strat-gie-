import { ATTACH, BUILDINGS, GENERALS, UNITS } from './data';
import { ckeyOf } from './engine';
import type { Game } from './engine';
import { mod, finishAttach, updateProduction, maxHpOfBuilding } from './economy';
import type { Building, GeneralDef, Proj, Unit, UnitDef } from './types';
import { FORMATIONS, directionalMultiplier } from './formations';

const GEN: Record<string, GeneralDef> = {}; for (const g of GENERALS) GEN[g.id] = g;
export const dtypeOf = (d: UnitDef) => (d.range > 0 && (d.proj === 'arrow' || d.proj === 'bolt') ? 'pierce' : 'melee');
export const brect = (b: Building) => ({ x: b.x, y: b.y, w: b.w, h: b.h });
export const rectDist = (px: number, py: number, b: { x: number; y: number; w: number; h: number }) => Math.hypot(Math.max(b.x - px, 0, px - (b.x + b.w)), Math.max(b.y - py, 0, py - (b.y + b.h)));

export function refreshAura(g: Game, u: Unit) {
  const a = u.aura; a.spd = a.atk = a.arm = a.rng = a.bld = a.reg = a.red = 0;
  for (const gen of g.generals) {
    if (gen.team !== u.team) continue;
    const gd = GEN[UNITS[gen.type].gid!];
    if (!gd.compat.includes(u.type)) continue;
    const gp = g.players[gen.owner], m = 1 + mod(gp, 'auraM'), r = gd.aura.r + mod(gp, 'auraR');
    if (Math.hypot(gen.x - u.x, gen.y - u.y) <= r) { const x = gd.aura; a.spd += (x.spd || 0) * m; a.atk += (x.atk || 0) * m; a.arm += (x.arm || 0) * m; a.rng += (x.rng || 0) * m; a.bld += (x.bld || 0) * m; a.reg += (x.reg || 0) * m; }
    if ((u.buffs['ab_' + gd.id] || 0) > g.time) { const x = gd.ability; a.spd += x.spd || 0; a.atk += x.atk || 0; a.arm += x.arm || 0; a.rng += x.rng || 0; a.bld += x.bld || 0; }
  }
  g.forNear(u.x, u.y, 3, v => { if (v.team === u.team && UNITS[v.type].tags.includes('shield') && Math.hypot(v.x - u.x, v.y - u.y) <= 3) a.red = 0.25; });
}

export function useAbility(g: Game, gen: Unit): string | null {
  const gd = GEN[UNITS[gen.type].gid!], ab = gd.ability, p = g.players[gen.owner];
  if (gen.abCd > 0) return `Cooldown ${Math.ceil(gen.abCd)}s`;
  gen.abCd = ab.cd * (1 - (gd.id === 'strategist' ? gd.aura.cdr || 0 : 0)) ;
  const r = ab.r + mod(p, 'auraR');
  g.addFx('shock', gen.x, gen.y, 1, { r, color: p.color });
  g.forNear(gen.x, gen.y, r, u => {
    if (u.team !== gen.team || u.inside) return;
    if (u.id !== gen.id && !gd.compat.includes(u.type)) return;
    u.buffs['ab_' + gd.id] = g.time + ab.dur;
    if (ab.special === 'heal25') u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.25);
    if (ab.special === 'repairSiege' && UNITS[u.type].cls === 'siege') u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.2);
  });
  if (ab.special === 'reveal') { g.revealT.push({ x: gen.x, y: gen.y, r: 20, until: g.time + ab.dur }); }
  if (ab.special === 'lightning') {
    const foes: Unit[] = [];
    g.forNear(gen.x, gen.y, 7, u => { if (u.team !== gen.team && !u.inside && foes.length < 6) foes.push(u); });
    for (const f of foes) { g.addFx('bolt', f.x, f.y, 0.6); f.stun = 2; hurtUnit(g, f, 60, 'true', gen.owner, 0, gen); }
  }
  g.msg(`${ab.name}!`, 'good');
  return null;
}

export function unitSpeed(g: Game, u: Unit) {
  const d = UNITS[u.type], p = g.players[u.owner], ck = ckeyOf(u.type);
  let m = 1 + mod(p, 'spd.' + ck) + u.aura.spd;
  const i = Math.floor(u.y) * g.w + Math.floor(u.x);
  if (g.terrain[i] === 1) m *= 0.7;
  if (u.burn > 0) m *= 0.8;
  m *= FORMATIONS[u.formation].speedMultiplier;
  if (u.isRouting) m *= 1.12;
  return Math.max(0.3, d.speed * m);
}
export function unitRange(g: Game, u: Unit) { const d = UNITS[u.type]; if (d.range <= 0) return 0; return d.range + mod(g.players[u.owner], 'rng.' + ckeyOf(u.type)) + u.aura.rng; }
export function unitReload(g: Game, u: Unit) { const d = UNITS[u.type]; return d.reload / (1 + (d.range > 0 ? mod(g.players[u.owner], 'rate.ranged') : 0)); }

export function atkDamage(g: Game, u: Unit, tk: string, t: Unit | Building | null): number {
  const d = UNITS[u.type], p = g.players[u.owner], ck = ckeyOf(u.type);
  const base = d.atk + mod(p, 'atk.' + ck), m = 1 + mod(p, 'dmg.all') + u.aura.atk;
  if (tk === 'b' && t) { const b = t as Building; return base * m * d.bld * (b.type === 'wall' ? d.wall : 1) * (1 + (ck === 'siege' ? mod(p, 'siegeBld') : 0) + u.aura.bld); }
  let bb = base;
  if (t) for (const tag of UNITS[(t as Unit).type].tags) if (d.bonus[tag]) bb += d.bonus[tag];
  const formation = FORMATIONS[u.formation];
  const directional = t && tk === 'u' ? directionalMultiplier(u, t as Unit) : { damage: 1, morale: 1, flank: false };
  const elevation = t && tk === 'u' ? (g.level[Math.floor(u.y) * g.w + Math.floor(u.x)] > g.level[Math.floor((t as Unit).y) * g.w + Math.floor((t as Unit).x)] ? 1.08 : 1) : 1;
  return bb * m * d.vsUnit * (1 + formation.attackBonus) * directional.damage * elevation;
}

function notifyAttack(g: Game, owner: number, x: number, y: number) {
  if (owner !== g.me) return;
  if (!g.ping || g.time - g.ping.t > 12) { g.ping = { x, y, t: g.time }; g.msg('Your forces are under attack!', 'bad'); }
}

export function hurtUnit(g: Game, t: Unit, dmg: number, dtype: string, srcOwner: number, ignore = 0, src?: Unit) {
  if (!g.units.has(t.id) || t.inside) return;
  const d = UNITS[t.type], p = g.players[t.owner], ck = ckeyOf(t.type);
  let arm = dtype === 'pierce' ? d.pArmor : d.armor;
  arm += mod(p, 'arm.' + ck) + t.aura.arm;
  if (dtype === 'true' || dtype === 'fire') arm = 0;
  arm = Math.max(0, arm * (1 - ignore));
  let mult = 1 / (1 + 0.1 * arm);
  if (dtype === 'pierce') mult *= 1 - t.aura.red;
  mult *= Math.max(0.5, 1 - FORMATIONS[t.formation].defenseBonus);
  if (dtype === 'pierce') mult *= 1 - FORMATIONS[t.formation].projectileMitigation;
  dmg = Math.max(0.5, dmg * mult);
  const directional = src ? directionalMultiplier(src, t) : { morale: 1 };
  const moraleLoss = Math.min(18, (dmg / Math.max(1, t.maxHp)) * 65 * directional.morale);
  t.morale = Math.max(0, t.morale - moraleLoss);
  if (t.morale < 20 && !t.isRouting && UNITS[t.type].cls !== 'worker') { t.isRouting = true; t.order = { t: 'move', x: t.x - Math.cos(t.face) * 6, y: t.y - Math.sin(t.face) * 6, r: 0.5 }; t.tgt = 0; g.addFx('ping', t.x, t.y, 0.8); }
  t.hp -= dmg; t.flash = 0.18;
  if ((srcOwner === g.me || t.owner === g.me) && dmg >= 1) g.addFx('dmg', t.x + (Math.random() - 0.5) * 0.4, t.y, 0.7, { text: String(Math.round(dmg)), color: t.owner === g.me ? '#ff8a8a' : '#ffffff' });
  notifyAttack(g, t.owner, t.x, t.y);
  if (src && !t.tgt && d.atk > 0 && ['idle', 'hold', 'defend', 'protect', 'patrol'].includes(t.order.t)) { t.tgt = src.id; t.tk = 'u'; }
  if (t.hp <= 0) { if (src) src.kills++; g.killUnit(t, srcOwner); }
}

export function hurtBuilding(g: Game, b: Building, dmg: number, srcOwner: number, src?: Unit) {
  if (!g.buildings.has(b.id)) return;
  const def = BUILDINGS[b.type];
  dmg = Math.max(0.5, dmg / (1 + 0.04 * def.armor));
  b.hp -= dmg; b.flash = 0.15;
  if (g.me === srcOwner || b.owner === g.me) g.addFx('dmg', b.x + b.w / 2 + (Math.random() - 0.5), b.y + b.h / 2, 0.7, { text: String(Math.round(dmg)), color: b.owner === g.me ? '#ff8a8a' : '#fff' });
  notifyAttack(g, b.owner, b.x + b.w / 2, b.y + b.h / 2);
  void src;
  if (b.hp <= 0) destroyBuilding(g, b, srcOwner);
}

export function destroyBuilding(g: Game, b: Building, killer: number, silent = false) {
  if (!g.buildings.has(b.id)) return;
  g.buildings.delete(b.id);
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) { const i = y * g.w + x; g.grid[i] = 0; g.occ[i] = 0; }
  for (const id of b.garrison) { const u = g.units.get(id); if (u) { u.inside = 0; const s = g.findFreeSpot(b.x + b.w / 2, b.y + b.h + 0.5, 5); u.x = s.x; u.y = s.y; } }
  g.sel = g.sel.filter(i => i !== b.id);
  const p = g.players[b.owner]; p.stats.lost++;
  if (killer >= 0 && killer !== b.owner) g.players[killer].stats.razed++;
  if (!silent) {
    g.addFx('collapse', b.x + b.w / 2, b.y + b.h / 2, 1.2, { r: b.w });
    if (b.owner === g.me && b.type !== 'wall') g.msg(`${BUILDINGS[b.type].name} destroyed!`, 'bad');
    else if (killer === g.me && b.type !== 'wall') g.msg(`Enemy ${BUILDINGS[b.type].name} destroyed`, 'good');
  }
  g.recalcPop();
}

// ---- projectiles ----
const PSPD: Record<string, number> = { arrow: 15, bolt: 18, stone: 7, cannon: 11, ballista: 24, oil: 7 };
export function spawnProj(g: Game, kind: string, sx: number, sy: number, tx: number, ty: number, o: Partial<Proj> & { owner: number; team: number; dmg: number }) {
  const dist = Math.hypot(tx - sx, ty - sy), dur = Math.max(0.15, dist / (PSPD[kind] || 14));
  g.projs.push({
    kind, x: sx, y: sy, sx, sy, tx, ty, t: 0, dur, splash: 0, pierce: 0, tid: 0, tk: 'u', bonus: {}, ignore: 0, fromB: false, arc: kind === 'stone' || kind === 'cannon' ? 2.2 : kind === 'oil' ? 0.6 : 0.5,
    atkCls: '', bldM: 0, wallM: 1, unitM: 1, dtype: 'pierce', ...o,
  });
}

function victimsLine(g: Game, p: Proj, max: number) {
  const out: { u: Unit; d: number }[] = [];
  const dx = p.tx - p.sx, dy = p.ty - p.sy, L2 = dx * dx + dy * dy || 1;
  g.forNear((p.sx + p.tx) / 2, (p.sy + p.ty) / 2, Math.sqrt(L2) / 2 + 1, u => {
    if (u.team === p.team || u.inside) return;
    const t = Math.max(0, Math.min(1, ((u.x - p.sx) * dx + (u.y - p.sy) * dy) / L2));
    if (Math.hypot(p.sx + dx * t - u.x, p.sy + dy * t - u.y) < 0.7) out.push({ u, d: t });
  });
  return out.sort((a, b) => a.d - b.d).slice(0, max);
}
const bonusOf = (p: Proj, u: Unit) => { let b = 0; for (const tag of UNITS[u.type].tags) if (p.bonus[tag]) b += p.bonus[tag]; return b; };

function impact(g: Game, p: Proj) {
  const src = p.sid ? g.units.get(p.sid) : undefined;
  if (p.pierce > 0) {
    victimsLine(g, p, p.pierce).forEach((v, i) => hurtUnit(g, v.u, (p.dmg + bonusOf(p, v.u)) * [1, 0.75, 0.5][i], p.dtype, p.owner, p.ignore, src));
    g.addFx('hit', p.tx, p.ty, 0.3); return;
  }
  if (p.splash > 0) {
    g.addFx(p.kind === 'oil' ? 'oilsplash' : 'boom', p.tx, p.ty, p.kind === 'oil' ? 0.9 : 0.7, { r: p.splash });
    g.forNear(p.tx, p.ty, p.splash + 1, u => {
      if (u.team === p.team || u.inside) return;
      const d = Math.hypot(u.x - p.tx, u.y - p.ty); if (d > p.splash) return;
      hurtUnit(g, u, (p.dmg + bonusOf(p, u)) * (1 - 0.4 * d / p.splash), p.dtype, p.owner, p.ignore);
      if (p.oil) u.burn = 4;
    });
    if (p.bldM > 0) for (const b of [...g.buildings.values()]) {
      if (b.team === p.team) continue;
      if (rectDist(p.tx, p.ty, b) <= p.splash * 0.8) hurtBuilding(g, b, p.bldM * (b.type === 'wall' ? p.wallM : 1), p.owner);
    }
    return;
  }
  if (p.tk === 'b') { const b = g.buildings.get(p.tid); if (b && b.team !== p.team) hurtBuilding(g, b, p.bldM * (b.type === 'wall' ? p.wallM : 1), p.owner); return; }
  let hit: Unit | null = null, bd = 0.9;
  const t = g.units.get(p.tid);
  if (t && !t.inside && Math.hypot(t.x - p.tx, t.y - p.ty) < 1.0) hit = t;
  else g.forNear(p.tx, p.ty, 0.8, u => { if (u.team === p.team || u.inside) return; const d = Math.hypot(u.x - p.tx, u.y - p.ty); if (d < bd) { bd = d; hit = u; } });
  if (hit) { const h = hit as Unit; hurtUnit(g, h, p.dmg + bonusOf(p, h), p.dtype, p.owner, p.ignore); g.addFx('hit', h.x, h.y, 0.25); }
}

export function updateProjectiles(g: Game, dt: number) {
  for (let i = g.projs.length - 1; i >= 0; i--) {
    const p = g.projs[i]; p.t += dt;
    const k = Math.min(1, p.t / p.dur); p.x = p.sx + (p.tx - p.sx) * k; p.y = p.sy + (p.ty - p.sy) * k;
    if (p.t >= p.dur) { g.projs.splice(i, 1); impact(g, p); }
  }
}

// ---- unit attacks ----
export function fireUnit(g: Game, u: Unit, tgt: Unit | Building, tk: string, ox?: number, oy?: number) {
  const d = UNITS[u.type], x0 = ox ?? u.x, y0 = oy ?? u.y;
  u.cd = unitReload(g, u);
  const tx = tk === 'u' ? (tgt as Unit).x : (tgt as Building).x + (tgt as Building).w / 2, ty = tk === 'u' ? (tgt as Unit).y : (tgt as Building).y + (tgt as Building).h / 2;
  if (ox === undefined) u.face = Math.atan2(ty - y0, tx - x0);
  if (d.range <= 0) {
    const dmg = atkDamage(g, u, tk, tgt);
    if (tk === 'u') hurtUnit(g, tgt as Unit, dmg, 'melee', u.owner, d.ignore, u); else hurtBuilding(g, tgt as Building, dmg, u.owner, u);
    g.addFx('hit', tx, ty, 0.25);
    return;
  }
  const dist = Math.hypot(tx - x0, ty - y0), dur = dist / (PSPD[d.proj] || 14);
  let lx = tx, ly = ty;
  if (tk === 'u') { const t = tgt as Unit; if (t.moving) { lx += Math.cos(t.face) * unitSpeed(g, t) * dur * 0.85; ly += Math.sin(t.face) * unitSpeed(g, t) * dur * 0.85; } }
  const ck = ckeyOf(u.type), p = g.players[u.owner];
  const base = (d.atk + mod(p, 'atk.' + ck)) * (1 + mod(p, 'dmg.all') + u.aura.atk);
  const bm = base * d.bld * (1 + (ck === 'siege' ? mod(p, 'siegeBld') : 0) + u.aura.bld);
  spawnProj(g, d.proj, x0, y0, lx, ly, {
    owner: u.owner, team: u.team, sid: u.id, dmg: tk === 'u' ? atkDamage(g, u, 'u', tgt) : base * d.vsUnit, splash: d.splash, tid: tgt.id, tk, bonus: d.bonus, ignore: d.ignore,
    bldM: tk === 'b' && !d.splash ? atkDamage(g, u, 'b', tgt) : d.splash ? bm : 0, wallM: d.wall, dtype: dtypeOf(d) === 'pierce' ? 'pierce' : 'melee', atkCls: ck,
  });
}

export function findEnemyUnit(g: Game, team: number, x: number, y: number, range: number, min = 0, prefer?: string, vis = true): Unit | null {
  let best: Unit | null = null, bs = 1e9;
  g.forNear(x, y, range, u => {
    if (u.team === team || u.inside) return;
    const d = Math.hypot(u.x - x, u.y - y); if (d > range || d < min) return;
    if (vis && !g.visibleTo(team, u.x, u.y)) return;
    const td = UNITS[u.type];
    let s = d - (prefer && td.tags.includes(prefer) ? 6 : 0) + (td.cls === 'worker' ? 1.5 : 0);
    if (td.tags.includes('siege')) s -= 1;
    if (s < bs) { bs = s; best = u; }
  });
  return best;
}

// ---- buildings ----
export function updateBuilding(g: Game, b: Building, dt: number) {
  const def = BUILDINGS[b.type], p = g.players[b.owner];
  b.flash = Math.max(0, b.flash - dt);
  if (!b.built) {
    if (b.progress >= 1) {
      b.built = true; b.hp = Math.min(b.maxHp, b.hp); p.stats.built++; g.recalcPop();
      if (b.owner === g.me && b.type !== 'wall') g.msg(`${def.name} completed`, 'good');
    }
    return;
  }
  updateProduction(g, b, dt);
  if (b.attachBuild) { b.attachBuild.left -= dt; if (b.attachBuild.left <= 0) finishAttach(g, b, b.attachBuild.type); }
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  if (b.stun > 0) { b.stun -= dt; return; }
  if (b.lit > 0 && b.type === 'motivation') b.lit -= dt;
  if (b.cd > 0 && (b.type === 'motivation' || b.type === 'beaconTower')) b.cd -= dt;
  // healing aura
  if (b.type === 'healing' || b.type === 'townCenter' || b.type === 'keep') {
    const heal = b.type === 'healing' ? 3 * (1 + mod(p, 'heal')) : 0;
    if (heal > 0) g.forNear(cx, cy, 5, u => { if (u.team === b.team && u.hp < u.maxHp && UNITS[u.type].cls !== 'siege') u.hp = Math.min(u.maxHp, u.hp + heal * dt); });
    for (const id of b.garrison) { const u = g.units.get(id); if (u && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + 2 * dt); }
  }
  if (b.type === 'beaconTower') {
    b.aim -= dt; if (b.lit > 0) b.lit -= dt;
    if (b.aim <= 0) {
      b.aim = 1; const R = 16 + mod(p, 'beacon');
      const e = findEnemyUnit(g, b.team, cx, cy, R, 0, undefined, false);
      if (e) {
        if (b.lit <= 0 && b.owner === g.me) g.msg('🔥 Beacon lit! Enemies approaching!', 'warn');
        b.lit = 4; g.alerts[b.team] = { x: e.x, y: e.y, until: g.time + 8, stamp: Math.floor(g.time) };
      }
    }
  }
  // garrisoned ranged units fire from inside
  if (b.garrison.length) {
    const bonus = b.type === 'wall' && b.attach === 'walkway' ? 2 : 1;
    for (const id of b.garrison) {
      const u = g.units.get(id), d = u && UNITS[u.type]; if (!u || !d) continue;
      u.cd -= dt; if (d.range <= 0 || d.atk <= 0 || u.cd > 0) continue;
      const t = findEnemyUnit(g, b.team, cx, cy, unitRange(g, u) + bonus, 0);
      if (t) fireUnit(g, u, t, 'u', cx, cy); else u.cd = 0.3;
    }
  }
  if (def.atk) {
    b.cd -= dt;
    if (b.cd <= 0) {
      const a = def.atk, range = a.range + mod(p, 'towerRng') + 0.4 * (b.level - 1), min = Math.max(0, a.min - mod(p, 'towerMin'));
      const t = findEnemyUnit(g, b.team, cx, cy, range, min, a.prefer);
      if (!t) b.cd = 0.25;
      else {
        let boost = 1 + mod(p, 'towerDmg') + 0.15 * (b.level - 1);
        if (b.type === 'cannonTower') boost += mod(p, 'cannonDmg');
        for (const lb of g.litBeacons) if (lb.team === b.team && Math.hypot(lb.x - b.x, lb.y - b.y) < 10) { boost += 0.2; break; }
        for (let k = 0; k < a.arrows; k++) {
          const jx = (Math.random() - 0.5) * (a.arrows > 1 ? 1.2 : 0.4), jy = (Math.random() - 0.5) * (a.arrows > 1 ? 1.2 : 0.4);
          spawnProj(g, a.proj, cx, cy, t.x + jx, t.y + jy, { owner: b.owner, team: b.team, dmg: a.dmg * boost, splash: a.splash, tid: t.id, bonus: a.bonus || {}, bldM: a.splash ? a.dmg * boost * 0.5 : 0, wallM: 1, fromB: true, dtype: a.proj === 'cannon' ? 'melee' : 'pierce' });
        }
        b.cd = a.reload;
      }
    }
  }
  if (b.type === 'wall' && b.attach && b.attach !== 'gate' && b.attach !== 'walkway') {
    b.attachCd -= dt;
    if (b.attachCd <= 0) {
      const d = ATTACH[b.attach], isOil = b.attach === 'oil';
      const range = d.range + (isOil ? 0 : mod(p, 'attachRng'));
      const t = findEnemyUnit(g, b.team, cx, cy, range, d.min, b.attach === 'ballista' ? 'siege' : isOil ? 'siege' : undefined);
      if (!t) b.attachCd = 0.25;
      else {
        const dmg = d.dmg * (1 + (isOil ? mod(p, 'oilDmg') : mod(p, 'attachDmg')));
        const bonus: Record<string, number> = b.attach === 'ballista' ? { siege: 26, cavalry: 20 } : isOil ? { siege: dmg } : {};
        if (b.attach === 'ballista') {
          const ang = Math.atan2(t.y - cy, t.x - cx), L = Math.min(range, Math.hypot(t.x - cx, t.y - cy) + 2);
          spawnProj(g, 'ballista', cx, cy, cx + Math.cos(ang) * L, cy + Math.sin(ang) * L, { owner: b.owner, team: b.team, dmg, pierce: d.pierce, bonus, fromB: true, dtype: 'pierce', tid: t.id });
        } else if (isOil) {
          spawnProj(g, 'oil', cx, cy, t.x, t.y, { owner: b.owner, team: b.team, dmg, splash: d.splash, bonus, fromB: true, dtype: 'fire', oil: true, tid: t.id });
        } else spawnProj(g, 'arrow', cx, cy, t.x + (Math.random() - 0.5) * 0.4, t.y + (Math.random() - 0.5) * 0.4, { owner: b.owner, team: b.team, dmg, fromB: true, dtype: 'pierce', tid: t.id });
        b.attachCd = d.reload;
      }
    }
  }
  if (b.maxHp !== maxHpOfBuilding(g, b) && g.tick % 120 === 0) { const m = maxHpOfBuilding(g, b); b.hp += m - b.maxHp; b.maxHp = m; }
}
