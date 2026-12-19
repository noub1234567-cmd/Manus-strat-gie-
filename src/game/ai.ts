import { BUILDINGS, TECHS, UNITS, GENERALS, AGE_COST } from './data';
import type { Game } from './engine';
import { ageBlock, ageReqMet, enqueueAge, enqueueTech, enqueueUnit, techBlock, unitBlock, canAfford } from './economy';
import { isMil, setOrder } from './units';
import { rectDist } from './combat';
import type { Building, Player, Res, ResNode, Unit } from './types';

const COMP: Record<string, Record<string, [string, number][]>> = {
  balanced: { barracks: [['spearman', 3], ['lightInf', 3], ['heavyInf', 3], ['shieldBearer', 1.5]], archery: [['archer', 4], ['crossbow', 3]], stable: [['lightCav', 2], ['cavalry', 3], ['heavyCav', 2], ['scout', 0.2]], siegeWorkshop: [['ram', 2], ['catapult', 2], ['siegeTower', 1]], healing: [['medic', 1]] },
  rush: { barracks: [['lightInf', 5], ['spearman', 2], ['heavyInf', 2]], archery: [['archer', 4]], stable: [['lightCav', 5], ['cavalry', 2]], siegeWorkshop: [['ram', 2]], healing: [['medic', 0.5]] },
  turtle: { barracks: [['shieldBearer', 3], ['heavyInf', 3], ['spearman', 2]], archery: [['archer', 4], ['crossbow', 5]], stable: [['cavalry', 1]], siegeWorkshop: [['catapult', 3]], healing: [['medic', 2]] },
  siege: { barracks: [['heavyInf', 4], ['shieldBearer', 3], ['spearman', 2]], archery: [['archer', 3], ['crossbow', 3]], stable: [['cavalry', 2], ['heavyCav', 2]], siegeWorkshop: [['ram', 4], ['catapult', 3], ['siegeTower', 2]], healing: [['medic', 1.5]] },
};
const BUILD_PLAN: Record<string, [string, number, number][]> = { // type, count, minAge
  balanced: [['barracks', 1, 0], ['lumberMill', 1, 0], ['mill', 1, 0], ['archery', 1, 1], ['blacksmith', 1, 1], ['stable', 1, 1], ['market', 1, 1], ['watchtower', 1, 1], ['guardTower', 2, 1], ['healing', 1, 1], ['siegeWorkshop', 1, 2], ['university', 1, 2], ['barracks', 2, 2], ['archerTower', 2, 2], ['generalsHall', 1, 2], ['keep', 1, 2], ['stable', 2, 2], ['archery', 2, 2], ['cannonTower', 2, 3]],
  rush: [['barracks', 1, 0], ['lumberMill', 1, 0], ['barracks', 2, 0], ['stable', 1, 1], ['archery', 1, 1], ['blacksmith', 1, 1], ['stable', 2, 1], ['market', 1, 1], ['siegeWorkshop', 1, 2], ['university', 1, 2], ['generalsHall', 1, 2]],
  turtle: [['barracks', 1, 0], ['lumberMill', 1, 0], ['watchtower', 1, 0], ['archery', 1, 1], ['guardTower', 3, 1], ['blacksmith', 1, 1], ['market', 1, 1], ['healing', 1, 1], ['archerTower', 3, 1], ['university', 1, 2], ['keep', 1, 2], ['beaconTower', 1, 1], ['siegeWorkshop', 1, 2], ['generalsHall', 1, 2], ['cannonTower', 3, 2], ['guardTower', 5, 2], ['archerTower', 5, 2]],
  siege: [['barracks', 1, 0], ['lumberMill', 1, 0], ['blacksmith', 1, 1], ['archery', 1, 1], ['market', 1, 1], ['stable', 1, 1], ['siegeWorkshop', 1, 2], ['university', 1, 2], ['healing', 1, 1], ['siegeWorkshop', 2, 2], ['generalsHall', 1, 2], ['barracks', 2, 2], ['keep', 1, 2]],
};

const resOfNode = (k: ResNode['kind']): Res => (k === 'tree' ? 'wood' : k === 'berries' ? 'food' : k);

function pickWeighted<T>(arr: [T, number][]): T | null { const tot = arr.reduce((s, a) => s + a[1], 0); if (!tot) return null; let r = Math.random() * tot; for (const [v, w] of arr) { r -= w; if (r <= 0) return v; } return arr[arr.length - 1][0]; }

function findSpot(g: Game, p: Player, type: string, cx: number, cy: number, minR: number, maxR: number): { x: number; y: number } | null {
  const size = BUILDINGS[type].size;
  for (let k = 0; k < 60; k++) {
    const a = Math.random() * Math.PI * 2, r = minR + Math.random() * (maxR - minR);
    const x = Math.round(cx + Math.cos(a) * r - size / 2), y = Math.round(cy + Math.sin(a) * r - size / 2);
    if (g.canPlace(type, x, y, p.id) !== null) continue;
    let clear = true;
    for (let yy = y - 1; yy <= y + size && clear; yy++) for (let xx = x - 1; xx <= x + size; xx++) { if (xx < 0 || yy < 0 || xx >= g.w || yy >= g.h) continue; const v = g.grid[yy * g.w + xx]; if (v >= 3) { clear = false; break; } }
    if (clear) return { x, y };
  }
  return null;
}

function startBuild(g: Game, p: Player, type: string, cx: number, cy: number, minR: number, maxR: number, workers: Unit[]): boolean {
  const def = BUILDINGS[type];
  if (!canAfford(p, def.cost) || workers.length === 0) return false;
  const s = findSpot(g, p, type, cx, cy, minR, maxR); if (!s) return false;
  let w = workers[0], bd = 1e9;
  for (const u of workers) { const d = Math.hypot(u.x - s.x, u.y - s.y) + (u.order.t === 'build' ? 30 : 0) + (u.carry > 5 ? 5 : 0); if (d < bd) { bd = d; w = u; } }
  for (const r of ['food', 'wood', 'stone', 'gold'] as Res[]) p.res[r] -= def.cost[r] || 0;
  const b = g.addBuilding(type, p.id, s.x, s.y, false);
  setOrder(g, w, { t: 'build', id: b.id });
  let extra = 0;
  for (const u of workers) if (u !== w && extra < 1 && (u.order.t === 'idle' || u.order.t === 'gather') && Math.hypot(u.x - s.x, u.y - s.y) < 14) { setOrder(g, u, { t: 'build', id: b.id }); extra++; }
  return true;
}

export function updateAI(g: Game, p: Player, dt: number) {
  const ai = p.ai!; ai.t += dt; ai.thinkT -= dt; if (ai.thinkT > 0) return;
  const lvl = ai.cfg.level; ai.thinkT = [2.4, 1.4, 0.9][lvl] + Math.random() * 0.3;
  const style = ai.cfg.style;
  const workers: Unit[] = [], mil: Unit[] = [], blds: Building[] = [];
  for (const u of g.units.values()) if (u.owner === p.id && !u.inside) { if (UNITS[u.type].cls === 'worker') workers.push(u); else if (isMil(u) || u.type === 'siegeTower') mil.push(u); }
  for (const b of g.buildings.values()) if (b.owner === p.id) blds.push(b);
  const tc = blds.find(b => b.type === 'townCenter' && b.built) || blds.find(b => b.built && b.type !== 'wall');
  if (!tc) return;
  const cx = tc.x + tc.w / 2, cy = tc.y + tc.h / 2;
  const count = (t: string, builtOnly = false) => blds.filter(b => b.type === t && (!builtOnly || b.built)).length;
  const pending = blds.filter(b => !b.built && b.type !== 'wall').length;
  const idleW = workers.filter(w => w.order.t === 'idle');

  // ---- knowledge ----
  for (const b of g.buildings.values()) if (b.team !== p.team && g.exploredBy(p.team, b.x + b.w / 2, b.y + b.h / 2)) ai.known.add(b.id);
  for (const id of [...ai.known]) if (!g.buildings.has(id)) ai.known.delete(id);

  // ---- defense ----
  let threat: Unit | null = null; let tc2 = 0;
  for (const u of g.units.values()) if (u.team !== p.team && !u.inside && isMil(u)) {
    for (const b of blds) if (b.type !== 'wall' && Math.hypot(u.x - b.x, u.y - b.y) < 15 && g.visibleTo(p.team, u.x, u.y)) { threat = u; tc2++; break; }
  }
  if (threat) {
    ai.lastDefend = g.time;
    const t = threat as Unit;
    for (const u of mil) if (UNITS[u.type].id !== 'siegeTower' && (!ai.attacking || tc2 > 3 || Math.hypot(u.x - cx, u.y - cy) < 30) && (u.order.t === 'idle' || u.order.t === 'move' || u.order.t === 'defend' || ai.attacking)) {
      if (u.order.t !== 'amove' || Math.hypot((u.order.x || 0) - t.x, (u.order.y || 0) - t.y) > 8) setOrder(g, u, { t: 'amove', x: t.x, y: t.y, r: 2 });
    }
    for (const w of workers) if (Math.hypot(w.x - t.x, w.y - t.y) < 6 && lvl > 0 && Math.random() < 0.3) { const dr = g.nearestDrop(p.id, 'food', w.x, w.y); if (dr) setOrder(g, w, { t: 'move', x: dr.x + dr.w / 2, y: dr.y + dr.h + 1 }); }
  }

  // ---- worker training ----
  const wantW = Math.min(45, [14, 20, 28][lvl] + p.age * [3, 5, 6][lvl] + (style === 'rush' ? -4 : 0));
  const tcs = blds.filter(b => b.type === 'townCenter' && b.built);
  if (workers.length + tcs.reduce((s, b) => s + b.queue.filter(q => q.id === 'worker').length, 0) < wantW) for (const b of tcs) if (b.queue.length < 2 && !unitBlock(g, p, b, 'worker')) enqueueUnit(g, b, 'worker');

  // ---- idle workers: assign ----
  const counts: Record<Res, number> = { food: 0, wood: 0, stone: 0, gold: 0 };
  for (const w of workers) { const o = w.order; if (o.t === 'gather') { if (o.k === 'b') counts.food++; else { const n = g.nodes.get(o.id!); if (n) counts[resOfNode(n.kind)]++; else if (w.lastRes) counts[w.lastRes]++; } } }
  const total = Math.max(1, workers.length);
  const saving = p.age < Math.min(3, ai.cfg.maxAge) && ageReqMet(g, p, p.age + 1) && !p.ageUp;
  const base: Record<Res, number> = { food: saving ? 0.5 : 0.42, wood: 0.33, stone: 0.07, gold: 0.18 };
  if (p.res.stone > 400) base.stone = 0.02; if (p.res.gold > 700) base.gold = 0.05; if (p.res.wood > 800) base.wood = 0.12; if (p.res.food > 900) base.food = 0.15;
  if (p.age >= 1) { base.stone += 0.04; base.gold += 0.06; }
  const farms = blds.filter(b => b.type === 'farm' && b.built);
  let needFarm = false;
  const gatherNode = (kind: ResNode['kind']) => {
    let best: ResNode | null = null, bd = 34;
    for (const n of g.nodes.values()) { if (n.kind !== kind) continue; const d = Math.hypot(n.x - cx, n.y - cy); if (d < bd) { bd = d; best = n; } }
    return best;
  };
  for (const w of idleW) {
    const order = (['food', 'wood', 'stone', 'gold'] as Res[]).sort((a, b) => (base[b] * total - counts[b]) - (base[a] * total - counts[a]));
    let done = false;
    for (const r of order) {
      if (r === 'food') {
        const f = farms.find(f => { f.garrison = f.garrison.filter(id => g.units.has(id)); return f.garrison.length < 3; });
        const berry = gatherNode('berries');
        if (berry && Math.hypot(berry.x - cx, berry.y - cy) < 22) { setOrder(g, w, { t: 'gather', id: berry.id, x: berry.x, y: berry.y }); counts.food++; done = true; break; }
        if (f) { setOrder(g, w, { t: 'gather', id: f.id, k: 'b' }); f.garrison.push(w.id); counts.food++; done = true; break; }
        needFarm = true; continue;
      }
      const n = gatherNode(r === 'wood' ? 'tree' : r);
      if (n) { setOrder(g, w, { t: 'gather', id: n.id, x: n.x, y: n.y }); counts[r]++; done = true; break; }
    }
    if (!done && needFarm) { /* wait for farm */ }
  }
  // repair
  for (const b of blds) if (b.built && b.hp < b.maxHp * 0.6 && !threat) { const w = idleW.find(x => x.order.t === 'idle'); if (w) setOrder(g, w, { t: 'repair', id: b.id }); }

  // ---- building ----
  ai.buildT -= ai.thinkT;
  const free = workers.filter(w => w.order.t === 'gather' || w.order.t === 'idle');
  if (ai.buildT <= 0 && free.length > 0 && pending < (lvl === 2 ? 2 : 1)) {
    let built = false;
    const wantHouse = p.popCap - p.popUsed <= 4 + Math.floor(p.popUsed / 12) && p.popCap < 200;
    if (wantHouse && !blds.some(b => b.type === 'house' && !b.built)) built = startBuild(g, p, 'house', cx, cy, 5, 12, free);
    if (!built && (needFarm || farms.length < Math.floor(workers.length / 5)) && count('farm') < 12) {
      const mill = blds.find(b => b.type === 'mill' && b.built); const bx = mill ? mill.x : tc.x, by = mill ? mill.y : tc.y;
      if (!mill && count('mill') === 0 && canAfford(p, BUILDINGS.mill.cost)) built = startBuild(g, p, 'mill', cx, cy, 4, 8, free);
      else built = startBuild(g, p, 'farm', bx + 1, by + 1, 3, 8, free);
    }
    if (!built) { // drop-off camps near far resources
      for (const [kind, camp] of [['tree', 'lumberMill'], ['gold', 'goldMine'], ['stone', 'quarry']] as [ResNode['kind'], string][]) {
        const n = gatherNode(kind); if (!n) continue;
        const hasNear = blds.some(b => BUILDINGS[b.type].drop.includes(resOfNode(kind)) && Math.hypot(b.x + b.w / 2 - n.x, b.y + b.h / 2 - n.y) < 8);
        if (hasNear || Math.hypot(n.x - cx, n.y - cy) < 9) continue;
        let type = camp; if (g.canPlace(camp, 0, 0, p.id, true)?.startsWith('Requires')) type = 'warehouse';
        if (BUILDINGS[type].req.some(r => !g.hasBuilding(p.id, r))) type = 'warehouse';
        if (blds.some(b => b.type === type && !b.built)) continue;
        built = startBuild(g, p, type, n.x, n.y, 2, 4, free); if (built) break;
      }
    }
    if (!built) {
      for (const [type, n, minAge] of BUILD_PLAN[style]) {
        if (p.age < minAge || count(type) >= n || p.age < BUILDINGS[type].age) continue;
        if (BUILDINGS[type].req.some(r => !g.hasBuilding(p.id, r))) continue;
        if (BUILDINGS[type].tech && !p.techs.has(BUILDINGS[type].tech!)) continue;
        if (blds.length > 6 && type === 'barracks' && p.res.wood < 200) continue;
        const isDef = BUILDINGS[type].cat === 'def';
        const ang = Math.random() * 6.28; const ox = cx + Math.cos(ang) * 6, oy = cy + Math.sin(ang) * 6;
        built = startBuild(g, p, type, isDef ? ox : cx, isDef ? oy : cy, isDef ? 4 : 6, isDef ? 10 : 15, free);
        break;
      }
    }
    ai.buildT = built ? 3 : 1.5;
  }

  // ---- age ----
  if (p.age < ai.cfg.maxAge && p.age < 3) { for (const b of tcs) if (!ageBlock(g, p, b) && b.queue.length === 0) { enqueueAge(g, b); break; } }

  // ---- research ----
  if (lvl >= 1 || p.age > 0) {
    const cands: [{ b: Building; id: string }, number][] = [];
    for (const b of blds) if (b.built && b.queue.length < 1) for (const id of BUILDINGS[b.type].techs) {
      if (techBlock(g, p, b, id)) continue; const c = TECHS[id].cost;
      const fr = (c.food || 0) + (c.wood || 0) + (c.gold || 0) + (c.stone || 0);
      if (fr > (p.res.food + p.res.wood + p.res.gold + p.res.stone) * 0.4) continue;
      cands.push([{ b, id }, 1]);
    }
    if (cands.length && Math.random() < [0.2, 0.4, 0.6][lvl]) { const c = pickWeighted(cands); if (c) enqueueTech(g, c.b, c.id); }
  }
  // upgrades for key buildings (hard)
  // ---- military production ----
  const comp = COMP[style];
  const milCount = mil.length;
  const popRoom = p.popCap - p.popUsed;
  if (popRoom > 0) for (const b of blds) {
    if (!b.built || b.queue.length >= 2) continue;
    if (b.type === 'generalsHall') {
      if (p.generals.size < 2 && b.queue.length === 0 && lvl >= 1) {
        const arr: [string, number][] = [];
        for (const gd of GENERALS) if (!unitBlock(g, p, b, gd.unit)) arr.push([gd.unit, mil.filter(u => gd.compat.includes(u.type)).length + 1]);
        const pick = pickWeighted(arr); if (pick) enqueueUnit(g, b, pick);
      }
      continue;
    }
    const list = comp[b.type]; if (!list) continue;
    if (b.type === 'healing' && mil.filter(u => u.type === 'medic').length >= Math.max(2, milCount / 8)) continue;
    const arr: [string, number][] = [];
    for (const [id, w] of list) if (!unitBlock(g, p, b, id)) arr.push([id, w * (id === 'siegeTower' && mil.filter(u => u.type === 'siegeTower').length >= 2 ? 0 : 1) * ((id === 'ram' || id === 'catapult') && mil.filter(u => UNITS[u.type].cls === 'siege').length >= 5 ? 0.1 : 1)]);
    if (arr.length) { const pick = pickWeighted(arr); if (pick && saving) { const need = { ...AGE_COST[p.age + 1] }; for (const r of ['food', 'wood', 'stone', 'gold'] as Res[]) need[r] = (need[r] || 0) + (UNITS[pick].cost[r] || 0); if (!canAfford(p, need)) continue; } if (pick && (workers.length >= Math.min(10, wantW * 0.6) || style === 'rush')) enqueueUnit(g, b, pick); }
  }

  // ---- scouting & attack waves ----
  const army = mil.filter(u => u.type !== 'medic' && UNITS[u.type].cls !== 'general' || u.type === 'medic');
  if (ai.attacking) {
    const alive = army.filter(u => ai.army.includes(u.id));
    if (alive.length < Math.max(2, ai.army.length * 0.25) && ai.army.length > 0) {
      ai.attacking = false; ai.nextWave = g.time + [140, 90, 60][lvl];
      for (const u of alive) setOrder(g, u, { t: 'move', x: cx + 4, y: cy + 4 });
    } else {
      let tgt = g.buildings.get(ai.targetId);
      if (!tgt || tgt.team === p.team) tgt = pickTarget(g, p, ai.known, cx, cy);
      if (tgt) {
        ai.targetId = tgt.id;
        for (const u of alive) if ((u.order.t === 'idle' || u.order.t === 'hold') && !(threat && false)) { if (u.type === 'siegeTower') setOrder(g, u, { t: 'move', x: tgt.x + tgt.w / 2, y: tgt.y + tgt.h / 2, r: 2 }); else if (UNITS[u.type].cls === 'siege') setOrder(g, u, { t: 'attack', id: tgt.id, k: 'b' }); else setOrder(g, u, { t: 'amove', x: tgt.x + tgt.w / 2, y: tgt.y + tgt.h / 2, r: 3 }); }
      } else {
        const targets = g.map.starts.filter((_, i) => g.players[i] && g.players[i].team !== p.team);
        const s = targets[Math.floor(Math.random() * targets.length)];
        if (s) for (const u of alive) if (u.order.t === 'idle') setOrder(g, u, { t: 'amove', x: s.x + (Math.random() - 0.5) * 6, y: s.y + (Math.random() - 0.5) * 6, r: 3 });
      }
    }
  } else {
    const fighters = army.filter(u => u.type !== 'medic' && u.type !== 'siegeTower');
    const need = Math.round(ai.cfg.wave * (1 + ai.waveN * 0.3));
    if (g.time >= ai.nextWave && fighters.length >= need && !threat) {
      ai.attacking = true; ai.waveN++; ai.army = army.map(u => u.id);
      // load infantry into siege towers
      for (const t of army.filter(u => u.type === 'siegeTower')) {
        const inf = army.filter(u => UNITS[u.type].tags.includes('infantry') && !u.inside && Math.hypot(u.x - t.x, u.y - t.y) < 10).slice(0, 5);
        for (const u of inf) { u.inside = t.id; t.garrison.push(u.id); }
      }
      let tgt = pickTarget(g, p, ai.known, cx, cy);
      if (tgt) ai.targetId = tgt.id;
      for (const u of army) {
        if (u.inside) continue;
        if (tgt) { if (u.type === 'siegeTower') setOrder(g, u, { t: 'move', x: tgt.x + tgt.w / 2, y: tgt.y + tgt.h / 2, r: 2 }); else if (u.type === 'ram' || u.type === 'catapult') setOrder(g, u, { t: 'attack', id: tgt.id, k: 'b' }); else setOrder(g, u, { t: 'amove', x: tgt.x + tgt.w / 2, y: tgt.y + tgt.h / 2, r: 3 }); }
      }
      if (!tgt) {
        const targets = g.map.starts.filter((_, i) => g.players[i] && g.players[i].team !== p.team);
        const s = targets[Math.floor(Math.random() * targets.length)];
        if (s) for (const u of army) if (!u.inside) setOrder(g, u, { t: 'amove', x: s.x, y: s.y, r: 3 });
      }
      tgt = undefined;
    } else if (!threat) {
      // keep idle army gathered near the base
      for (const u of mil) if (u.order.t === 'idle' && Math.hypot(u.x - cx, u.y - cy) > 14) setOrder(g, u, { t: 'move', x: cx + 5 + Math.random() * 4, y: cy + 5 + Math.random() * 4 });
    }
  }
  void rectDist;
}

function pickTarget(g: Game, p: Player, known: Set<number>, cx: number, cy: number): Building | undefined {
  let best: Building | undefined, bs = 1e9;
  for (const id of known) {
    const b = g.buildings.get(id); if (!b || b.team === p.team) continue;
    let s = Math.hypot(b.x - cx, b.y - cy);
    if (b.type === 'wall') s += 40; else if (BUILDINGS[b.type].atk) s += 6; else if (b.type === 'townCenter') s -= 8;
    if (s < bs) { bs = s; best = b; }
  }
  return best;
}
