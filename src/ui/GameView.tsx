import { useCallback, useEffect, useRef, useState } from 'react';
import type { Game } from '../game/engine';
import { Renderer, UIState } from '../game/render';
import { AGES, BUILDINGS, UNITS } from '../game/data';
import { canAfford, pay } from '../game/economy';
import { contextOrder, isMil, setOrder, Hit } from '../game/units';
import { RES, RES_ICON, Unit } from '../game/types';
import type { EventChoice, EventEffect, HistoricalEvent, Mission } from '../game/campaign';
import Panel, { Mode } from './Panel';

interface Props { game: Game; mission?: Mission; onEnd: (r: 'victory' | 'defeat') => void; onQuit: () => void }
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const effectText = (e: EventEffect) => {
  const out: string[] = [];
  for (const r of RES) if (e[r] !== undefined) out.push(`${e[r]! >= 0 ? '+' : ''}${e[r]} ${r}`);
  if (e.morale !== undefined) out.push(`${e.morale >= 0 ? '+' : ''}${e.morale} morale`);
  if (e.moraleCap !== undefined) out.push(`${e.moraleCap >= 0 ? '+' : ''}${e.moraleCap} morale cap`);
  if (e.reputation !== undefined) out.push(`${e.reputation >= 0 ? '+' : ''}${e.reputation} reputation`);
  if (e.loyalty !== undefined) out.push(`${e.loyalty >= 0 ? '+' : ''}${e.loyalty} loyalty`);
  if (e.intelligence !== undefined) out.push(`${e.intelligence >= 0 ? '+' : ''}${e.intelligence} intelligence`);
  if (e.missionTimeSeconds !== undefined) out.push(`${e.missionTimeSeconds >= 0 ? '+' : ''}${e.missionTimeSeconds}s mission time`);
  if (e.recruit?.length) out.push(e.recruit.map(x => `${x.count} ${x.type}`).join(', '));
  if (e.reinforcements?.length) out.push(`${e.reinforcements.reduce((n, x) => n + x.count, 0)} reinforcements`);
  if (e.unlockUnit) out.push(`Unlock ${e.unlockUnit}`);
  if (e.flags) out.push(`Persistent flags: ${Object.keys(e.flags).join(', ')}`);
  return out.join(' · ');
};

export default function GameView({ game: g, mission, onEnd, onQuit }: Props) {
  const wrap = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), mini = useRef<HTMLCanvasElement>(null);
  const rr = useRef<Renderer | null>(null);
  const ui = useRef<UIState>({ sel: [], ghost: null, line: null, markers: [] });
  const [, setTick] = useState(0);
  const [mode, setModeS] = useState<Mode>({ kind: 'none' });
  const modeRef = useRef<Mode>(mode); modeRef.current = mode;
  const [dragSel, setDragSel] = useState(() => !(typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)));
  const dragRef = useRef(dragSel); dragRef.current = dragSel;
  const [menu, setMenu] = useState(false), [objOpen, setObjOpen] = useState(true), [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [historicalEvent, setHistoricalEvent] = useState<HistoricalEvent | null>(null);
  const ended = useRef(false), keys = useRef(new Set<string>()), groupSel = useRef(false), snap = useRef<{ sel: number[]; group: boolean }>({ sel: [], group: false });
  const lastTap = useRef({ t: 0, type: '' }), ghostTile = useRef<{ x: number; y: number } | null>(null), idleIdx = useRef(0);
  const bump = useCallback(() => setTick(t => t + 1), []);
  const toast = useCallback((t: string) => { g.msg(t, 'warn'); bump(); }, [g, bump]);
  const dueHistoricalEvent = () => mission?.historicalEvents?.find(e => {
    if (g.historicalResolved.has(e.id)) return false;
    if (e.timing === 'pre_mission') return g.time <= 0.25;
    if (e.timing === 'in_mission') return !g.result && g.time >= (e.triggerAtSeconds ?? 90);
    return g.result === 'victory';
  });
  const applyEffect = (effect: EventEffect) => {
    const p = g.players[g.me];
    for (const res of RES) if (effect[res] !== undefined) p.res[res] += effect[res]!;
    if (effect.moraleCap !== undefined) for (const u of g.units.values()) if (u.owner === g.me) { u.maxMorale += effect.moraleCap!; u.morale = Math.min(u.maxMorale, u.morale + effect.moraleCap!); }
    if (effect.morale !== undefined) for (const u of g.units.values()) if (u.owner === g.me) u.morale = Math.max(0, Math.min(u.maxMorale, u.morale + effect.morale!));
    if (effect.recruit) for (const r of effect.recruit) if (UNITS[r.type]) for (let i = 0; i < r.count; i++) { const s = g.findFreeSpot( [...g.units.values()].find(u => u.owner === g.me)?.x || 8, [...g.units.values()].find(u => u.owner === g.me)?.y || 8 ); g.addUnit(r.type, g.me, s.x, s.y); }
    if (effect.reinforcements) for (const r of effect.reinforcements) if (UNITS[r.type]) {
      const delay = r.delaySeconds || 0;
      g.events.push({ t: g.time + delay, done: false, fn: game => { for (let i = 0; i < r.count; i++) { const s = game.findFreeSpot(8, 8); game.addUnit(r.type, game.me, s.x, s.y); } game.msg(`${r.count} ${UNITS[r.type].name} reinforcements have arrived.`, 'good'); } });
    }
    if (effect.unlockUnit) g.historicalFlags[`unlock_unit_${effect.unlockUnit}`] = 1;
    if (effect.missionTimeSeconds) g.time = Math.max(0, g.time + effect.missionTimeSeconds);
    for (const key of ['reputation', 'loyalty', 'intelligence'] as const) if (effect[key] !== undefined) g.historicalFlags[key] = (g.historicalFlags[key] || 0) + effect[key]!;
    if (effect.flags) for (const [key, value] of Object.entries(effect.flags)) g.historicalFlags[key] = value ? 1 : 0;
    if (g.scenario) g.scenario.flags = { ...g.historicalFlags };
  };
  const chooseHistoricalEvent = (choice: EventChoice) => {
    if (!historicalEvent) return;
    for (const effect of choice.effects) applyEffect(effect);
    g.historicalResolved.add(historicalEvent.id);
    g.paused = false;
    g.msg(`${historicalEvent.title}: ${choice.label}`, 'good');
    setHistoricalEvent(null); bump();
  };
  useEffect(() => {
    const pre = mission?.historicalEvents?.find(e => e.timing === 'pre_mission' && !g.historicalResolved.has(e.id));
    if (pre) { g.paused = true; setHistoricalEvent(pre); }
    // A pre-mission event is intentionally presented before the first playable frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, mission]);
  const setMode = useCallback((m: Mode) => {
    setModeS(m); modeRef.current = m; ui.current.line = null; ghostTile.current = null;
    if (m.kind === 'place') { const r = rr.current!, [x, y] = r.groundAt(r.W / 2, r.H / 2.2), s = BUILDINGS[m.type!].size; setGhost(Math.round(x - s / 2), Math.round(y - s / 2)); } else ui.current.ghost = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ownSel = () => g.sel.map(i => g.units.get(i)).filter((u): u is Unit => !!u && u.owner === g.me && !u.inside);
  const setGhost = (x: number, y: number) => {
    const m = modeRef.current; if (m.kind !== 'place') return;
    const d = BUILDINGS[m.type!], err = g.canPlace(m.type!, x, y, g.me), ok = !err && canAfford(g.players[g.me], d.cost);
    ghostTile.current = { x, y }; ui.current.ghost = { type: m.type!, x, y, ok };
  };
  const marker = (x: number, y: number, kind: string) => { ui.current.markers.push({ x, y, t: 0, kind }); };

  const placeBuilding = (type: string, x: number, y: number): boolean => {
    const p = g.players[g.me], def = BUILDINGS[type], err = g.canPlace(type, x, y, g.me);
    if (err) { toast(err); return false; }
    if (!canAfford(p, def.cost)) { toast('Not enough resources'); return false; }
    const ws = ownSel().filter(u => UNITS[u.type].cls === 'worker');
    if (!ws.length) { toast('Select workers first'); return false; }
    pay(p, def.cost); const b = g.addBuilding(type, g.me, x, y, false);
    for (const w of ws) setOrder(g, w, { t: 'build', id: b.id });
    return true;
  };
  const buildLine = (cells: { x: number; y: number; ok: boolean }[]) => {
    const p = g.players[g.me], ws = ownSel().filter(u => UNITS[u.type].cls === 'worker'); if (!ws.length) { toast('Select workers first'); return; }
    let n = 0, first: number | null = null;
    for (const c of cells) { if (!c.ok || !canAfford(p, BUILDINGS.wall.cost) || g.canPlace('wall', c.x, c.y, g.me)) continue; pay(p, BUILDINGS.wall.cost); const b = g.addBuilding('wall', g.me, c.x, c.y, false); if (first === null) first = b.id; n++; }
    if (first !== null) for (const w of ws) setOrder(g, w, { t: 'build', id: first }); else toast('Cannot build walls there');
    if (n < cells.filter(c => c.ok).length) toast('Some segments were skipped (resources/blocked)');
  };
  const lineCells = (a: [number, number], b: [number, number]) => {
    const p = g.players[g.me], dx = b[0] - a[0], dy = b[1] - a[1], cells: { x: number; y: number; ok: boolean }[] = [];
    const horiz = Math.abs(dx) >= Math.abs(dy), n = (horiz ? Math.abs(dx) : Math.abs(dy)) + 1; let budget = p.res.stone;
    for (let i = 0; i < n; i++) { const x = horiz ? a[0] + Math.sign(dx || 1) * i : a[0], y = horiz ? a[1] : a[1] + Math.sign(dy || 1) * i; let ok = g.canPlace('wall', x, y, g.me) === null; if (ok) { if (budget >= 6) budget -= 6; else ok = false; } cells.push({ x, y, ok }); }
    return cells;
  };

  // ---------- main loop ----------
  useEffect(() => {
    const r = new Renderer(cv.current!, g); rr.current = r;
    const size = () => { const w = wrap.current!; r.resize(w.clientWidth, w.clientHeight, Math.min(2, window.devicePixelRatio || 1)); };
    size(); const ro = new ResizeObserver(size); ro.observe(wrap.current!);
    const tc = [...g.buildings.values()].find(b => b.owner === g.me && b.type === 'townCenter') || [...g.buildings.values()].find(b => b.owner === g.me);
    if (tc) r.centerOn(tc.x + tc.w / 2, tc.y + tc.h / 2); else { const u = [...g.units.values()].find(x => x.owner === g.me); if (u) r.centerOn(u.x, u.y); }
    let last = performance.now(), miniT = 0, hudT = 0, raf = 0;
      const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      g.update(dt);
      if (!historicalEvent) {
        const due = dueHistoricalEvent();
        if (due) { g.paused = true; setHistoricalEvent(due); }
      }
      const k = keys.current, sp = 700 * dt / r.cam.z;
      if (k.has('arrowleft') || k.has('a')) r.cam.x -= sp; if (k.has('arrowright') || k.has('d')) r.cam.x += sp; if (k.has('arrowup') || k.has('w')) r.cam.y -= sp; if (k.has('arrowdown') || k.has('s')) r.cam.y += sp;
      if (k.size) r.clamp();
      ui.current.sel = g.sel; for (const m of ui.current.markers) m.t += dt * 1.6; ui.current.markers = ui.current.markers.filter(m => m.t < 1);
      r.draw(ui.current, dt);
      miniT += dt; if (miniT > 0.12 && mini.current) { miniT = 0; r.drawMinimap(mini.current); }
      hudT += dt; if (hudT > 0.25) { hudT = 0; setTick(t => t + 1); }
      if (g.result && !ended.current) { ended.current = true; setTimeout(() => onEnd(g.result!), 1800); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const kd = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's'].includes(key) && !e.ctrlKey) { keys.current.add(key); if (key.startsWith('arrow')) e.preventDefault(); }
      if (key === 'escape') { if (modeRef.current.kind !== 'none') setMode({ kind: 'none' }); else if (g.sel.length) { g.sel = []; } else setMenu(m => !m); }
      if (key === 'h') ownSel().forEach(u => setOrder(g, u, { t: 'hold' }));
      if (key === 'x') ownSel().forEach(u => setOrder(g, u, { t: 'idle' }));
      if (key === ' ') { g.paused = !g.paused; e.preventDefault(); }
    };
    const ku = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g]);

  // ---------- input ----------
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number; mx: number; my: number } | null>(null);
  const down = useRef<{ x: number; y: number; lx: number; ly: number; btn: number; type: string; moved: boolean; boxing: boolean; ws?: [number, number] } | null>(null);
  const rel = (e: React.PointerEvent) => { const b = cv.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };

  const command = (hit: Hit) => { const us = ownSel(); if (!us.length) return false; contextOrder(g, us, hit, g.me); const en = hit.kind === 'unit' ? g.units.get(hit.id)?.team !== g.players[g.me].team : hit.kind === 'building' ? g.buildings.get(hit.id)?.team !== g.players[g.me].team : false; marker(hit.x, hit.y, en ? 'attack' : 'move'); return true; };
  const applyCmd = (cmd: string, hit: Hit) => {
    const us = ownSel(), me = g.players[g.me];
    if (cmd === 'rally') { const b = g.sel.length === 1 ? g.buildings.get(g.sel[0]) : undefined; if (b) { const bb = hit.kind === 'building' ? g.buildings.get(hit.id) : undefined; b.rally = { x: hit.x, y: hit.y, res: hit.kind === 'node' ? hit.id : bb && bb.type === 'farm' && bb.owner === g.me ? bb.id : undefined }; marker(hit.x, hit.y, 'move'); } setMode({ kind: 'none' }); return; }
    for (const u of us) {
      if (cmd === 'patrol') setOrder(g, u, { t: 'patrol', bx: hit.x, by: hit.y });
      else if (cmd === 'defend') setOrder(g, u, { t: 'defend', x: hit.x, y: hit.y, r: 9 });
      else if (cmd === 'amove') setOrder(g, u, { t: 'amove', x: hit.x, y: hit.y, r: 2 });
      else if (cmd === 'protect') { const b = hit.kind === 'building' ? g.buildings.get(hit.id) : undefined; if (b && b.team === me.team) setOrder(g, u, { t: 'protect', id: b.id, r: 8 }); else { toast('Tap a friendly building'); return; } }
      else if (cmd === 'garrison') { if (hit.kind === 'building') setOrder(g, u, { t: 'garrison', id: hit.id }); else if (hit.kind === 'unit') setOrder(g, u, { t: 'garrison', id: hit.id, k: 'u' }); else { toast('Tap a building'); return; } }
    }
    marker(hit.x, hit.y, cmd === 'amove' ? 'attack' : 'move'); setMode({ kind: 'none' });
  };
  const selectUnit = (u: Unit, ptype: string, shift: boolean) => {
    const now = performance.now(), dbl = now - lastTap.current.t < 400 && lastTap.current.type === u.type;
    const r = rr.current!;
    if (shift) { g.sel = g.sel.includes(u.id) ? g.sel.filter(i => i !== u.id) : [...g.sel.filter(i => g.units.has(i)), u.id]; lastTap.current = { t: 0, type: '' }; return; }
    if (!dbl) { snap.current = { sel: [...g.sel], group: groupSel.current }; g.sel = [u.id]; groupSel.current = false; lastTap.current = { t: now, type: u.type }; }
    else {
      const ids = r.visibleUnitsOfType(u.type, g.me);
      g.sel = snap.current.group && snap.current.sel.length ? Array.from(new Set([...snap.current.sel.filter(i => g.units.has(i)), ...ids])) : ids;
      groupSel.current = true; lastTap.current = { t: 0, type: '' };
      toast(`Selected ${ids.length} ${UNITS[u.type].name}${ids.length > 1 ? 's' : ''}`);
    }
    void ptype;
  };
  const handleTap = (sx: number, sy: number, btn: number, ptype: string, shift: boolean) => {
    const r = rr.current!, hit = r.pick(sx, sy), m = modeRef.current, mouse = ptype === 'mouse', me = g.players[g.me];
    if (btn === 2) { if (m.kind !== 'none') { setMode({ kind: 'none' }); return; } if (!command(hit)) { const b = g.sel.length === 1 ? g.buildings.get(g.sel[0]) : undefined; if (b && b.owner === g.me && BUILDINGS[b.type].trains.length) applyCmd('rally', hit); } return; }
    if (m.kind === 'place') {
      const s = BUILDINGS[m.type!].size, x = Math.round(hit.x - s / 2), y = Math.round(hit.y - s / 2), gt = ghostTile.current;
      if (mouse || (gt && gt.x === x && gt.y === y)) { if (placeBuilding(m.type!, x, y)) { if (!shift) setMode({ kind: 'none' }); } } else setGhost(x, y);
      return;
    }
    if (m.kind === 'cmd') { applyCmd(m.cmd!, hit); return; }
    if (m.kind === 'wall') { return; }
    const us = ownSel(), hasUnits = us.length > 0;
    if (hit.kind === 'unit') {
      const u = g.units.get(hit.id)!;
      if (u.owner === g.me) { groupSel.current = groupSel.current && false; selectUnit(u, ptype, shift); }
      else if (!mouse && hasUnits) command(hit); else { g.sel = [u.id]; }
    } else if (hit.kind === 'building') {
      const b = g.buildings.get(hit.id)!;
      if (b.team === me.team) {
        const ws = us.some(u => UNITS[u.type].cls === 'worker');
        if (ws && (!b.built || b.hp < b.maxHp - 1 || (b.type === 'farm' && b.owner === g.me))) command(hit); else { g.sel = [b.id]; groupSel.current = false; }
      } else if (!mouse && hasUnits) command(hit); else g.sel = [b.id];
    } else if (hit.kind === 'node') {
      if (us.some(u => UNITS[u.type].cls === 'worker')) command(hit); else g.sel = [hit.id];
    } else {
      if (!mouse && hasUnits) command(hit); else if (mouse && !shift) { g.sel = []; groupSel.current = false; }
    }
    bump();
  };

  const onDown = (e: React.PointerEvent) => {
    cv.current!.setPointerCapture(e.pointerId); const p = rel(e); pts.current.set(e.pointerId, p);
    if (pts.current.size === 2) { const [a, b] = [...pts.current.values()]; pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: rr.current!.cam.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; down.current = null; setBox(null); return; }
    if (pts.current.size > 2) return;
    const ws = modeRef.current.kind === 'wall' && e.button === 0 ? (() => { const [x, y] = rr.current!.groundAt(p.x, p.y); return [Math.floor(x), Math.floor(y)] as [number, number]; })() : undefined;
    down.current = { x: p.x, y: p.y, lx: p.x, ly: p.y, btn: e.button, type: e.pointerType, moved: false, boxing: false, ws };
    if (ws) { ui.current.line = lineCells(ws, ws); }
  };
  const onMove = (e: React.PointerEvent) => {
    const p = rel(e), r = rr.current!; if (pts.current.has(e.pointerId)) pts.current.set(e.pointerId, p);
    if (pinch.current && pts.current.size >= 2) {
      const [a, b] = [...pts.current.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      r.cam.z = pinch.current.z * d / pinch.current.d; r.cam.x -= (mx - pinch.current.mx) / r.cam.z; r.cam.y -= (my - pinch.current.my) / r.cam.z; pinch.current.mx = mx; pinch.current.my = my; r.clamp(); return;
    }
    const m = modeRef.current;
    if (m.kind === 'place' && e.pointerType === 'mouse' && !down.current) { const [x, y] = r.groundAt(p.x, p.y), s = BUILDINGS[m.type!].size; setGhost(Math.round(x - s / 2), Math.round(y - s / 2)); }
    const d = down.current; if (!d) return;
    if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) > 8) d.moved = true;
    if (!d.moved) return;
    if (d.ws) { const [x, y] = r.groundAt(p.x, p.y); ui.current.line = lineCells(d.ws, [Math.floor(x), Math.floor(y)]); return; }
    if (d.btn === 0 && dragRef.current && (m.kind === 'none' || m.kind === 'cmd') && e.pointerType !== 'pen') { d.boxing = true; setBox({ x0: d.x, y0: d.y, x1: p.x, y1: p.y }); }
    else if (m.kind === 'place' && d.btn === 0 && e.pointerType !== 'mouse') { const [x, y] = r.groundAt(p.x, p.y), s = BUILDINGS[m.type!].size; setGhost(Math.round(x - s / 2), Math.round(y - s / 2)); }
    else { r.cam.x -= (p.x - d.lx) / r.cam.z; r.cam.y -= (p.y - d.ly) / r.cam.z; r.clamp(); }
    d.lx = p.x; d.ly = p.y;
  };
  const onUp = (e: React.PointerEvent) => {
    const p = rel(e); pts.current.delete(e.pointerId);
    if (pinch.current) { if (pts.current.size < 2) pinch.current = null; down.current = null; return; }
    const d = down.current; down.current = null; if (!d) return;
    if (d.ws) { const [x, y] = rr.current!.groundAt(p.x, p.y); const cells = lineCells(d.ws, d.moved ? [Math.floor(x), Math.floor(y)] : d.ws); buildLine(cells); ui.current.line = null; setMode({ kind: 'none' }); bump(); return; }
    if (d.boxing) {
      setBox(null); const ids = rr.current!.unitsInBox(d.x, d.y, p.x, p.y);
      if (ids.length) { g.sel = e.shiftKey ? Array.from(new Set([...g.sel, ...ids])) : ids; groupSel.current = true; if (modeRef.current.kind === 'cmd') setMode({ kind: 'none' }); } bump(); return;
    }
    if (!d.moved) handleTap(p.x, p.y, d.btn, d.type, e.shiftKey);
  };
  const onWheel = (e: React.WheelEvent) => { const r = rr.current!; r.cam.z *= e.deltaY < 0 ? 1.1 : 0.9; r.clamp(); };
  const miniPtr = (e: React.PointerEvent) => { const c = mini.current!, b = c.getBoundingClientRect(), r = rr.current!; const [x, y] = r.miniToTile((e.clientX - b.left) * c.width / b.width, (e.clientY - b.top) * c.height / b.height, c); if (e.buttons === 1 || e.type === 'pointerdown') r.centerOn(x, y); };

  // ---------- HUD helpers ----------
  const p = g.players[g.me], r0 = rr.current;
  const idleWorker = () => { const ws = [...g.units.values()].filter(u => u.owner === g.me && UNITS[u.type].cls === 'worker' && u.order.t === 'idle' && !u.inside); if (!ws.length) { toast('No idle workers'); return; } const u = ws[idleIdx.current++ % ws.length]; g.sel = [u.id]; r0?.centerOn(u.x, u.y); bump(); };
  const selArmy = () => { const us = [...g.units.values()].filter(u => u.owner === g.me && !u.inside && (isMil(u) || u.type === 'siegeTower' || u.type === 'medic')); if (!us.length) { toast('No army'); return; } g.sel = us.map(u => u.id); groupSel.current = true; bump(); };
  const toTC = () => { const t = [...g.buildings.values()].find(b => b.owner === g.me && b.type === 'townCenter'); if (t) { r0?.centerOn(t.x + 2, t.y + 2); g.sel = [t.id]; bump(); } };
  const msgs = g.msgs.filter(m => g.time - m.t < 7).slice(-4);
  const sc = g.scenario;
  const surv = mission?.objectives.find(o => o.k === 'survive') as { n: number } | undefined;
  const popFull = p.popUsed >= p.popCap;
  const mode0 = mode.kind === 'place';

  return (
    <div ref={wrap} className="fixed inset-0 touch-none select-none overflow-hidden bg-black text-white" onContextMenu={e => e.preventDefault()}>
      <canvas ref={cv} className="absolute inset-0 h-full w-full" style={{ touchAction: 'none' }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel} />
      {box && <div className="pointer-events-none absolute border border-green-400 bg-green-400/15" style={{ left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }} />}

      {/* top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-1 bg-gradient-to-b from-black/85 to-black/40 px-1.5 py-1 text-[12px] font-semibold">
        {RES.map(r => <div key={r} className="rounded bg-slate-900/80 px-1.5 py-0.5">{RES_ICON[r]} {Math.floor(p.res[r])}</div>)}
        <div className={`rounded px-1.5 py-0.5 ${popFull ? 'bg-red-900/80 text-red-200' : 'bg-slate-900/80'}`}>👥 {p.popUsed}/{p.popCap}</div>
        <div className="hidden rounded bg-slate-900/80 px-1.5 py-0.5 text-amber-200 sm:block">{AGES[p.age]}</div>
        <div className="ml-auto flex items-center gap-1">
          <span className="rounded bg-slate-900/80 px-1.5 py-0.5 text-slate-300">{fmt(g.time)}</span>
          <button className="pointer-events-auto rounded bg-slate-800 px-2 py-0.5 text-base" onClick={() => setMenu(true)}>☰</button>
        </div>
      </div>

      {/* minimap */}
      <div className="pointer-events-auto absolute left-1.5 top-9 overflow-hidden rounded-lg border-2 border-amber-700/80 bg-black/60 shadow-lg">
        <canvas ref={mini} width={200} height={100} className="block h-[64px] w-[128px] sm:h-[90px] sm:w-[180px]" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); miniPtr(e); }} onPointerMove={miniPtr} />
      </div>

      {/* side buttons */}
      <div className="pointer-events-auto absolute right-1.5 top-9 flex flex-col gap-1.5">
        {[
          { i: dragSel ? '⬚' : '✋', l: dragSel ? 'Box ON' : 'Box OFF', f: () => setDragSel(v => !v), on: dragSel },
          { i: '✖', l: 'Clear', f: () => { g.sel = []; groupSel.current = false; setMode({ kind: 'none' }); bump(); } },
          { i: '👷', l: 'Idle', f: idleWorker }, { i: '⚔️', l: 'Army', f: selArmy }, { i: '🏛️', l: 'Town', f: toTC },
          { i: g.paused ? '▶️' : '⏸', l: 'Pause', f: () => { g.paused = !g.paused; bump(); } }, { i: '⏩', l: `x${g.speed}`, f: () => { g.speed = g.speed >= 3 ? 1 : g.speed + 1; bump(); } },
        ].map((b, i) => <button key={i} onClick={b.f} className={`flex h-10 w-11 flex-col items-center justify-center rounded-lg border text-sm shadow ${b.on ? 'border-green-400 bg-green-900/80' : 'border-slate-600 bg-slate-900/85'}`}><span className="leading-none">{b.i}</span><span className="text-[8px] leading-none text-slate-300">{b.l}</span></button>)}
      </div>

      {/* objectives */}
      {sc && <div className="pointer-events-auto absolute left-1/2 top-9 w-[46vw] max-w-[300px] -translate-x-1/2 sm:left-[200px] sm:translate-x-0" style={{ minWidth: 150 }}>
        <button onClick={() => setObjOpen(o => !o)} className="flex w-full items-center justify-between rounded-t-lg bg-slate-900/90 px-2 py-0.5 text-[11px] font-bold text-amber-300">📜 Objectives {surv && <span className="text-slate-300">⏳ {fmt(Math.max(0, surv.n - g.time))}</span>}<span>{objOpen ? '▲' : '▼'}</span></button>
        {objOpen && <div className="max-h-[34vh] space-y-0.5 overflow-y-auto rounded-b-lg bg-slate-900/80 p-1.5 text-[11px]">
          {sc.objectives.map(o => <div key={o.id} className={o.done ? 'text-emerald-400' : o.failed ? 'text-red-400 line-through' : o.optional ? 'text-sky-300' : 'text-slate-100'}>
            {o.done ? '✅' : o.failed ? '❌' : o.optional ? '⭐' : '🔸'} {o.text}{!o.done && o.goal > 1 && <span className="text-slate-400"> ({Math.floor(o.progress)}/{o.goal})</span>}</div>)}
          {g.time < 25 && mission && <div className="mt-1 border-t border-slate-700 pt-1 text-[10px] italic text-slate-400">💡 {mission.hint}</div>}
        </div>}
      </div>}

      {/* toasts */}
      <div className="pointer-events-none absolute inset-x-0 top-[104px] flex flex-col items-center gap-1 sm:top-[110px]" style={{ paddingLeft: sc ? 0 : 0 }}>
        {msgs.map((m, i) => <div key={i} className={`rounded-full px-3 py-1 text-[12px] font-semibold shadow-lg ${m.kind === 'bad' ? 'bg-red-800/90' : m.kind === 'good' ? 'bg-emerald-800/90' : m.kind === 'warn' ? 'bg-amber-700/90' : 'bg-slate-800/90'}`}>{m.text}</div>)}
      </div>

      {g.paused && <div className="pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 rounded-xl bg-black/70 px-6 py-3 text-2xl font-bold text-amber-300">⏸ PAUSED</div>}
      {g.result && <div className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-black/55 text-5xl font-black tracking-widest ${g.result === 'victory' ? 'text-amber-300' : 'text-red-400'}`}>{g.result === 'victory' ? '⚔️ VICTORY ⚔️' : '💀 DEFEAT 💀'}</div>}

      {historicalEvent && <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-3 sm:p-6">
        <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-amber-500/70 bg-gradient-to-b from-slate-900 to-slate-950 p-4 shadow-2xl sm:p-6">
          <div className="mb-1 text-center text-[10px] font-bold uppercase tracking-[0.25em] text-amber-400">Historical Decision · {historicalEvent.timing.replace('_', ' ')}</div>
          <h2 className="text-center text-xl font-black text-amber-200 sm:text-3xl">{historicalEvent.title}</h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-sm leading-relaxed text-slate-200 sm:text-base">{historicalEvent.description}</p>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {historicalEvent.choices.map(choice => <button key={choice.id} className="group rounded-xl border border-slate-700 bg-slate-800/90 p-3 text-left transition hover:border-amber-400 hover:bg-slate-700 active:scale-[.98]" onClick={() => chooseHistoricalEvent(choice)}>
              <div className="font-bold text-amber-100 group-hover:text-amber-300">{choice.label}</div>
              <div className="mt-2 text-xs leading-relaxed text-slate-300">{choice.description}</div>
              <div className="mt-3 border-t border-slate-700 pt-2 text-[11px] font-semibold leading-relaxed text-emerald-300">{choice.effects.map(effectText).join(' · ')}</div>
            </button>)}
          </div>
          <div className="mt-4 text-center text-[10px] text-slate-500">The game is paused until you make a decision. Consequences may persist into future missions.</div>
        </div>
      </div>}

      {/* placement confirm */}
      {mode0 && <div className="pointer-events-auto absolute inset-x-0 bottom-24 flex justify-center gap-2">
        <button className="rounded-full bg-emerald-600 px-5 py-2 text-sm font-bold shadow-lg active:scale-95" onClick={() => { const gt = ghostTile.current; if (gt && placeBuilding(mode.type!, gt.x, gt.y)) { setMode({ kind: 'none' }); bump(); } }}>✔ Confirm</button>
        <button className="rounded-full bg-red-700 px-5 py-2 text-sm font-bold shadow-lg active:scale-95" onClick={() => setMode({ kind: 'none' })}>✖ Cancel</button>
      </div>}

      {/* bottom panel */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 sm:left-1/2 sm:right-auto sm:w-[760px] sm:-translate-x-1/2"><Panel g={g} mode={mode} setMode={setMode} toast={toast} bump={bump} /></div>

      {menu && <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/70 p-4">
        <div className="max-h-[90vh] w-full max-w-md space-y-2 overflow-y-auto rounded-2xl border border-amber-600/60 bg-slate-900 p-4 text-sm">
          <h2 className="text-center text-xl font-bold text-amber-300">⚔️ Game Menu</h2>
          <button className="w-full rounded-lg bg-emerald-700 py-2 font-bold" onClick={() => setMenu(false)}>▶ Resume</button>
          <button className="w-full rounded-lg bg-slate-700 py-2" onClick={() => { g.noFog = !g.noFog; g.recalcVision(); setMenu(false); }}>🌫️ Fog of war: {g.noFog ? 'OFF' : 'ON'} (toggle)</button>
          <button className="w-full rounded-lg bg-red-800 py-2 font-bold" onClick={onQuit}>🏳️ Quit to Menu</button>
          <div className="rounded-lg bg-black/40 p-2 text-[11px] leading-relaxed text-slate-300">
            <b className="text-amber-200">Controls</b><br />
            • Tap to select; <b>double-tap</b> a unit = all visible of that type; double-tap another type = add it.<br />
            • With units selected, tap ground/enemy/resource to move/attack/gather. Desktop: right-click.<br />
            • <b>Box ON/OFF</b>: one-finger drag selects (ON) or pans (OFF). Two fingers: pan + pinch zoom.<br />
            • Workers → 🔨 Build; walls: drag a line. Select a wall segment to add Gate / Arrow Slit / Walkway / Ballista / Boiling Oil.<br />
            • Commands: Hold, Defend Position, Protect Building, Patrol, Attack-Move, Garrison.<br />
            • Keys: WASD/arrows pan, H hold, X stop, Space pause, Esc cancel.
          </div>
        </div>
      </div>}
    </div>
  );
}
