import { useState } from 'react';
import type { Game } from '../game/engine';
import { AGES, AGE_COST, AGE_REQ_TEXT, ATTACH, BUILDINGS, GENERALS, TECHS, UNITS } from '../game/data';
import { ageBlock, attachBlock, cancelAttach, cancelQueue, canAfford, enqueueAge, enqueueTech, enqueueUnit, enqueueUpgrade, startAttach, techBlock, trade, tradeRate, unitBlock, upgradeBlock, upgradeCost } from '../game/economy';
import { setFormation, setOrder, unloadBuilding, unloadTower } from '../game/units';
import { useAbility } from '../game/combat';
import { RES, RES_ICON, AttachType, Building, Cost, FormationType, Res, Unit } from '../game/types';
import { destroyBuilding } from '../game/combat';

export interface Mode { kind: 'none' | 'place' | 'wall' | 'cmd'; type?: string; cmd?: string }
interface Props { g: Game; mode: Mode; setMode: (m: Mode) => void; toast: (t: string) => void; bump: () => void }

const Chip = ({ c, p }: { c: Cost; p: { res: Record<Res, number> } }) => (
  <span className="flex flex-wrap gap-x-1.5 text-[10px] leading-tight">
    {RES.filter(r => c[r]).map(r => <span key={r} className={p.res[r] >= (c[r] || 0) ? 'text-slate-200' : 'text-red-400'}>{c[r]}{RES_ICON[r]}</span>)}
  </span>
);
const Btn = ({ children, onClick, disabled, className = '', title }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; className?: string; title?: string }) => (
  <button title={title} onClick={onClick} className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition active:scale-95 ${disabled ? 'border-slate-700 bg-slate-800/60 text-slate-500' : 'border-amber-700/60 bg-gradient-to-b from-slate-700 to-slate-800 text-slate-100 hover:border-amber-400'} ${className}`}>{children}</button>
);
const Bar = ({ r, c = 'bg-green-500' }: { r: number; c?: string }) => <div className="h-1.5 w-full overflow-hidden rounded bg-black/60"><div className={`h-full ${c}`} style={{ width: `${Math.max(0, Math.min(1, r)) * 100}%` }} /></div>;

export default function Panel({ g, mode, setMode, toast, bump }: Props) {
  const [showBuild, setShowBuild] = useState(false);
  const [cat, setCat] = useState<'eco' | 'mil' | 'def' | 'wall'>('eco');
  const p = g.players[g.me];
  const units = g.sel.map(i => g.units.get(i)).filter(Boolean) as Unit[];
  const bld = units.length === 0 && g.sel.length === 1 ? g.buildings.get(g.sel[0]) : undefined;
  const node = units.length === 0 && !bld && g.sel.length === 1 ? g.nodes.get(g.sel[0]) : undefined;
  const act = (fn: () => string | null | void) => { const r = fn(); if (r) toast(r); bump(); };

  if (mode.kind !== 'none') {
    const txt = mode.kind === 'place' ? `Placing ${BUILDINGS[mode.type!].name}: tap to position, then ✔ Confirm` : mode.kind === 'wall' ? 'Drag on the map to draw a wall line' : ({ patrol: 'Tap the map to set the patrol point', defend: 'Tap the map to set the defend position', protect: 'Tap a friendly building to protect', amove: 'Tap the map to attack-move', garrison: 'Tap a building (or Siege Tower) to enter', rally: 'Tap the map or a resource to set the rally point' } as Record<string, string>)[mode.cmd!];
    return <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-t-xl border-t border-amber-500/50 bg-slate-900/95 px-3 py-2 text-xs text-amber-200">
      <span>{txt}</span>
      <Btn onClick={() => setMode({ kind: 'none' })} className="!border-red-700 !text-red-300">✖ Cancel</Btn>
    </div>;
  }

  // ---------- units ----------
  if (units.length) {
    const own = units.every(u => u.owner === g.me), first = units[0], d = UNITS[first.type];
    const groups = new Map<string, Unit[]>(); for (const u of units) { const a = groups.get(u.type) || []; a.push(u); groups.set(u.type, a); }
    const hasWorker = units.some(u => UNITS[u.type].cls === 'worker'), allWorker = units.every(u => UNITS[u.type].cls === 'worker');
    const gens = units.filter(u => UNITS[u.type].cls === 'general'), towers = units.filter(u => u.type === 'siegeTower');
    const setAll = (o: { t: string }) => { for (const u of units) setOrder(g, u, { ...o }); bump(); };
    const onlyType = (t: string) => { g.sel = (groups.get(t) || []).map(u => u.id); bump(); };
    const orderLabel: Record<string, string> = { idle: 'Idle', move: 'Moving', amove: 'Attack-moving', attack: 'Attacking', gather: 'Gathering', build: 'Building', repair: 'Repairing', hold: 'Holding position', defend: 'Defending position', protect: 'Protecting building', patrol: 'Patrolling', garrison: 'Entering' };
    const hp = units.reduce((s, u) => s + u.hp, 0), mhp = units.reduce((s, u) => s + u.maxHp, 0);
    return <div className="pointer-events-auto max-h-[44vh] overflow-y-auto rounded-t-xl border-t border-amber-500/40 bg-slate-900/95 p-2 text-slate-100">
      <div className="flex gap-2">
        <div className="flex flex-wrap content-start gap-1" style={{ maxWidth: '55%' }}>
          {[...groups.entries()].map(([t, us]) => <button key={t} onClick={() => onlyType(t)} className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-slate-600 bg-slate-800 text-xl hover:border-amber-400" title={UNITS[t].name}>{UNITS[t].icon}<span className="absolute -bottom-1 -right-1 rounded bg-black/80 px-1 text-[9px]">{us.length}</span></button>)}
        </div>
        <div className="min-w-0 flex-1 text-[11px]">
          {units.length === 1 ? <>
            <div className="flex items-center justify-between"><b className="truncate text-sm text-amber-200">{d.icon} {d.name}</b><span className="text-slate-400">{g.players[first.owner].name}</span></div>
            <Bar r={first.hp / first.maxHp} /><Bar r={first.morale / first.maxMorale} c={first.isRouting ? 'bg-red-500' : 'bg-sky-400'} /><div className="mt-0.5 text-slate-300">❤️ {Math.ceil(first.hp)}/{first.maxHp}  ⚔️ {d.atk}{Object.entries(d.bonus).map(([k, v]) => ` (+${v} vs ${k})`).join('')}  🛡️ {d.armor}/{d.pArmor}  🏹 {d.range ? d.range : 'melee'}  👟 {d.speed}</div>
            <div className="text-slate-400">{d.role}: {d.desc}</div>
            {own && <div className={first.isRouting ? 'text-red-300' : 'text-emerald-300'}>{first.isRouting ? 'Routing · morale recovering' : `${orderLabel[first.order.t] || first.order.t} · ${first.formation.replace('_', ' ')}`}{first.carry > 1 ? ` · carrying ${Math.floor(first.carry)}${first.carryRes ? RES_ICON[first.carryRes] : ''}` : ''}</div>}
            {first.garrison.length > 0 && <div className="text-sky-300">Carrying {first.garrison.length} infantry</div>}
          </> : <><b className="text-sm text-amber-200">{units.length} units selected</b><Bar r={hp / mhp} /><div className="text-slate-400">Tap an icon to narrow the selection.</div></>}
        </div>
      </div>
      {own && <div className="mt-2 grid grid-cols-4 gap-1 sm:grid-cols-8">
        {!allWorker && <>
          <Btn onClick={() => setAll({ t: 'idle' })}>⏹ Stop</Btn>
          <Btn onClick={() => setAll({ t: 'hold' })}>✋ Hold</Btn>
          {!allWorker && <FormationButtons units={units} bump={bump} />}
          <Btn onClick={() => setMode({ kind: 'cmd', cmd: 'defend' })}>🛡️ Defend Pos.</Btn>
          <Btn onClick={() => setMode({ kind: 'cmd', cmd: 'protect' })}>🏰 Protect Bld.</Btn>
          <Btn onClick={() => setMode({ kind: 'cmd', cmd: 'patrol' })}>🔁 Patrol</Btn>
          <Btn onClick={() => setMode({ kind: 'cmd', cmd: 'amove' })}>⚔️ Attack-Move</Btn>
        </>}
        {allWorker && <Btn onClick={() => setAll({ t: 'idle' })}>⏹ Stop</Btn>}
        <Btn onClick={() => setMode({ kind: 'cmd', cmd: 'garrison' })}>🏠 Garrison</Btn>
        {hasWorker && <Btn onClick={() => setShowBuild(s => !s)} className="!border-amber-400 !text-amber-200">🔨 Build {showBuild ? '▲' : '▼'}</Btn>}
        {towers.length > 0 && <Btn onClick={() => { towers.forEach(t => unloadTower(g, t)); bump(); }}>⬇️ Unload</Btn>}
        {gens.map(gn => { const gd = GENERALS.find(x => x.id === UNITS[gn.type].gid)!; return <Btn key={gn.id} disabled={gn.abCd > 0} onClick={() => act(() => useAbility(g, gn))} className="col-span-2 !border-yellow-500">✨ {gd.ability.name} {gn.abCd > 0 ? `(${Math.ceil(gn.abCd)}s)` : ''}</Btn>; })}
      </div>}
      {gens.length === 1 && units.length === 1 && (() => { const gd = GENERALS.find(x => x.id === UNITS[gens[0].type].gid)!; return <div className="mt-1 rounded bg-black/30 p-1.5 text-[10px] text-slate-300"><b className="text-yellow-300">{gd.role}</b> — {gd.desc}<br />Aura ({gd.aura.r} tiles) boosts: {gd.compat.map(c => UNITS[c].icon + UNITS[c].name).join(', ')}.<br /><b>{gd.ability.name}:</b> {gd.ability.desc}</div>; })()}
      {own && hasWorker && showBuild && <BuildMenu g={g} cat={cat} setCat={setCat} onPick={(t) => { setShowBuild(false); setMode(t === 'wall' ? { kind: 'wall' } : { kind: 'place', type: t }); }} />}
    </div>;
  }

  // ---------- building ----------
  if (bld) return <BuildingPanel g={g} b={bld} act={act} setMode={setMode} toast={toast} bump={bump} />;
  if (node) return <div className="pointer-events-auto rounded-t-xl border-t border-amber-500/40 bg-slate-900/95 p-2 text-xs text-slate-200">{node.kind === 'tree' ? '🌳 Tree' : node.kind === 'berries' ? '🫐 Berry bush' : node.kind === 'gold' ? '🪙 Gold deposit' : '🪨 Stone deposit'} — {Math.ceil(node.amount)} left. Select workers and tap it to gather.</div>;

  // nothing selected
  return <div className="pointer-events-auto flex items-center justify-between rounded-t-xl border-t border-slate-700 bg-slate-900/90 px-3 py-1.5 text-[11px] text-slate-400">
    <span>{AGES[p.age]} · Tap units/buildings to select · double-tap a unit to select all of its type</span>
  </div>;
}

function BuildMenu({ g, cat, setCat, onPick }: { g: Game; cat: 'eco' | 'mil' | 'def' | 'wall'; setCat: (c: 'eco' | 'mil' | 'def' | 'wall') => void; onPick: (t: string) => void }) {
  const p = g.players[g.me];
  const cats: ['eco' | 'mil' | 'def' | 'wall', string][] = [['eco', '🌾 Economy'], ['mil', '⚔️ Military'], ['def', '🏯 Defense'], ['wall', '🧱 Walls']];
  const items = Object.values(BUILDINGS).filter(b => b.cat === cat);
  const reason = (id: string) => { const d = BUILDINGS[id]; if (p.age < d.age) return `Needs ${AGES[d.age]}`; for (const r of d.req) if (!g.hasBuilding(g.me, r)) return `Needs ${BUILDINGS[r].name}`; if (d.tech && !p.techs.has(d.tech)) return 'Needs Chemistry'; if (!canAfford(p, d.cost)) return 'Too expensive'; return ''; };
  return <div className="mt-2 rounded-lg bg-black/30 p-1.5">
    <div className="mb-1 flex gap-1">{cats.map(([c, l]) => <button key={c} onClick={() => setCat(c)} className={`flex-1 rounded px-1 py-1 text-[11px] ${cat === c ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{l}</button>)}</div>
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
      {items.map(d => { const why = reason(d.id), locked = why.startsWith('Needs'); return <Btn key={d.id} disabled={locked} onClick={() => onPick(d.id)} title={d.desc}>
        <div className="flex items-center gap-1"><span className="text-base">{d.icon}</span><b className="truncate">{d.name}</b></div>
        <Chip c={d.cost} p={p} />{why && <div className="text-[9px] text-amber-400">{why}</div>}
        {!why && <div className="line-clamp-2 text-[9px] text-slate-400">{d.desc}</div>}
      </Btn>; })}
    </div>
  </div>;
}

function FormationButtons({ units, bump }: { units: Unit[]; bump: () => void }) {
  const opts: [FormationType, string][] = [['none', '↔️ Free'], ['shield_wall', '🛡️ Wall'], ['archer_line', '🏹 Line'], ['wedge', '🔻 Wedge']];
  const active = units.every(u => u.formation === units[0].formation) ? units[0].formation : 'none';
  return <>{opts.map(([f, label]) => <Btn key={f} onClick={() => { setFormation(units, f); bump(); }} className={active === f ? '!border-emerald-400 !bg-emerald-900/70' : ''} title="Apply formation">{label}</Btn>)}</>;
}

function BuildingPanel({ g, b, act, setMode, toast, bump }: { g: Game; b: Building; act: (f: () => string | null | void) => void; setMode: (m: Mode) => void; toast: (t: string) => void; bump: () => void }) {
  const p = g.players[g.me], def = BUILDINGS[b.type], own = b.owner === g.me || (g.players[b.owner].team === p.team && false);
  const [tab, setTab] = useState<'make' | 'tech' | 'more'>('make');
  const head = <div className="flex items-start justify-between gap-2">
    <div className="min-w-0"><b className="text-sm text-amber-200">{def.icon} {def.name}{b.attach ? ` · ${ATTACH[b.attach].name}` : ''}</b> <span className="text-[10px] text-slate-400">Lv{b.level} · {g.players[b.owner].name}</span>
      <div className="w-40"><Bar r={b.hp / b.maxHp} /></div><div className="text-[10px] text-slate-300">❤️ {Math.ceil(b.hp)}/{b.maxHp}  🛡️ {def.armor}{!b.built ? `  🔨 ${Math.round(b.progress * 100)}%` : ''}{b.garrison.length ? `  🏠 ${b.garrison.length}` : ''}</div></div>
    <div className="max-w-[45%] text-[10px] text-slate-400">{def.desc}</div>
  </div>;
  if (!own) return <div className="pointer-events-auto rounded-t-xl border-t border-red-500/40 bg-slate-900/95 p-2 text-slate-100">{head}<div className="text-[11px] text-red-300">{g.players[b.owner].team === p.team ? 'Allied structure.' : 'Enemy structure.'}</div></div>;
  if (!b.built) return <div className="pointer-events-auto rounded-t-xl border-t border-amber-500/40 bg-slate-900/95 p-2 text-slate-100">{head}<Btn className="mt-1 !border-red-700 !text-red-300" onClick={() => act(() => { const c = def.cost; for (const r of RES) p.res[r] += Math.round((c[r] || 0) * 0.75); destroyBuilding(g, b, -1, true); })}>✖ Cancel construction (75% refund)</Btn></div>;
  const tabs: ['make' | 'tech' | 'more', string, boolean][] = [['make', '🏭 Train', def.trains.length > 0], ['tech', '📚 Research', def.techs.length > 0], ['more', '⚙️ Manage', true]];
  const shown = tabs.filter(t => t[2]);
  const cur = shown.find(t => t[0] === tab) ? tab : shown[0][0];
  const isWall = b.type === 'wall';
  return <div className="pointer-events-auto max-h-[46vh] overflow-y-auto rounded-t-xl border-t border-amber-500/40 bg-slate-900/95 p-2 text-slate-100">
    {head}
    {b.queue.length > 0 && <div className="mt-1 flex gap-1 overflow-x-auto">
      {b.queue.map((q, i) => <button key={i} onClick={() => act(() => cancelQueue(g, b, i))} title="Cancel (refund)" className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded border border-slate-600 bg-slate-800 text-lg">
        {q.kind === 'tech' ? TECHS[q.id].icon : q.kind === 'age' ? '⏫' : q.kind === 'upgrade' ? '⬆️' : UNITS[q.id].icon}
        {i === 0 && <div className="absolute inset-x-0 bottom-0"><Bar r={1 - q.left / q.total} c="bg-sky-400" /></div>}</button>)}
    </div>}
    {b.attachBuild && <div className="mt-1 flex items-center gap-2 text-[11px] text-amber-300">Constructing {ATTACH[b.attachBuild.type].name}… <Btn onClick={() => act(() => { cancelAttach(g, b); })} className="!py-0.5">Cancel</Btn></div>}
    {!isWall && <div className="mt-1.5 flex gap-1">{shown.map(([t, l]) => <button key={t} onClick={() => setTab(t)} className={`flex-1 rounded py-1 text-[11px] ${cur === t ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{l}</button>)}</div>}
    {!isWall && cur === 'make' && <div className="mt-1.5 grid grid-cols-2 gap-1 sm:grid-cols-4">
      {def.trains.map(id => { const u = UNITS[id], why = unitBlock(g, p, b, id); return <Btn key={id} disabled={!!why} onClick={() => act(() => enqueueUnit(g, b, id))} title={u.desc}>
        <div className="flex items-center gap-1"><span className="text-base">{u.icon}</span><b className="truncate">{u.name}</b></div><Chip c={u.cost} p={p} />
        <div className="text-[9px] text-slate-400">👥{u.pop} · ⏱{u.time}s{u.cls === 'general' ? ' · General' : ''}</div>{why && <div className="text-[9px] text-amber-400">{why}</div>}</Btn>; })}
    </div>}
    {!isWall && cur === 'tech' && <div className="mt-1.5 grid grid-cols-2 gap-1 sm:grid-cols-4">
      {def.techs.map(id => { const t = TECHS[id], why = techBlock(g, p, b, id), done = p.techs.has(id); return <Btn key={id} disabled={!!why} onClick={() => act(() => enqueueTech(g, b, id))} className={done ? '!border-emerald-700' : ''}>
        <div className="flex items-center gap-1"><span className="text-base">{t.icon}</span><b className="truncate">{t.name}</b>{done && <span className="text-emerald-400">✓</span>}</div>
        {!done && <Chip c={t.cost} p={p} />}<div className="text-[9px] text-slate-400">{t.desc}</div>{why && !done && <div className="text-[9px] text-amber-400">{why}</div>}</Btn>; })}
    </div>}
    {(isWall || cur === 'more') && <div className="mt-1.5 space-y-1.5">
      {isWall && <WallPanel g={g} b={b} act={act} />}
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
        {b.type === 'townCenter' && (() => { const why = ageBlock(g, p, b); const nx = Math.min(3, p.age + 1); return <Btn disabled={!!why} onClick={() => act(() => enqueueAge(g, b))} className="col-span-2 !border-amber-500"><b>⏫ Advance to {AGES[nx]}</b><Chip c={AGE_COST[nx]} p={p} /><div className="text-[9px] text-slate-400">{AGE_REQ_TEXT[nx]}</div>{why && <div className="text-[9px] text-amber-400">{why}</div>}</Btn>; })()}
        {!isWall && (() => { const why = upgradeBlock(g, b); return <Btn disabled={!!why} onClick={() => act(() => enqueueUpgrade(g, b))}><b>⬆️ Upgrade Lv{b.level + 1}</b>{b.level < 3 && <Chip c={upgradeCost(b)} p={p} />}<div className="text-[9px] text-slate-400">+30% HP{def.atk ? ', +15% damage' : ''}{b.type === 'house' ? ', +2 pop' : ''}{b.type === 'townCenter' ? ', +5 pop' : ''}</div>{why && <div className="text-[9px] text-amber-400">{why}</div>}</Btn>; })()}
        {(def.trains.length > 0) && <Btn onClick={() => setMode({ kind: 'cmd', cmd: 'rally' })}>🚩 Set Rally Point</Btn>}
        {b.garrison.length > 0 && b.type !== 'farm' && <Btn onClick={() => act(() => unloadBuilding(g, b))}>⬇️ Unload ({b.garrison.length})</Btn>}
        {b.type === 'motivation' && <Btn disabled={b.cd > 0} onClick={() => act(() => { b.lit = 30; b.cd = 120; g.msg('Rousing Speech! Workers gather +40% faster.', 'good'); })}>📣 Rousing Speech {b.cd > 0 ? `(${Math.ceil(b.cd)}s)` : ''}</Btn>}
        {b.type !== 'townCenter' && <Btn className="!border-red-800 !text-red-300" onClick={() => act(() => { for (const r of RES) p.res[r] += Math.round((def.cost[r] || 0) * 0.5); for (const q of [...b.queue]) { void q; } destroyBuilding(g, b, -1); })}>🗑️ Demolish (50%)</Btn>}
      </div>
      {b.type === 'market' && <Market g={g} bump={bump} toast={toast} />}
    </div>}
  </div>;
}

function WallPanel({ g, b, act }: { g: Game; b: Building; act: (f: () => string | null | void) => void }) {
  const p = g.players[g.me];
  return <div className="rounded-lg bg-black/30 p-1.5">
    {b.attach === 'gate' && <div className="mb-1.5 flex items-center gap-1 text-[11px]"><b className="text-amber-200">🚪 Gate:</b>
      {(['auto', 'open', 'closed'] as const).map(s => <button key={s} onClick={() => act(() => { b.gate = s; })} className={`rounded px-2 py-1 ${b.gate === s ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{s === 'auto' ? 'Auto (friends)' : s === 'open' ? 'Open' : 'Closed'}</button>)}</div>}
    {b.attach === 'walkway' && <div className="mb-1 text-[11px] text-sky-300">🪜 Walkway: {b.garrison.length}/2 archers stationed. Select ranged units → Garrison → tap this wall.</div>}
    {!b.attach && !b.attachBuild && <div className="grid grid-cols-2 gap-1 sm:grid-cols-5">
      {(Object.keys(ATTACH) as AttachType[]).map(t => { const a = ATTACH[t], why = attachBlock(g, b, t); return <Btn key={t} disabled={!!why} onClick={() => act(() => startAttach(g, b, t))} title={a.desc}>
        <div className="flex items-center gap-1"><span className="text-base">{a.icon}</span><b>{a.name}</b></div><Chip c={a.cost} p={p} /><div className="line-clamp-3 text-[9px] text-slate-400">{a.desc}</div>{why && <div className="text-[9px] text-amber-400">{why}</div>}</Btn>; })}
    </div>}
    {b.attach && b.attach !== 'gate' && b.attach !== 'walkway' && <div className="text-[11px] text-slate-300">{ATTACH[b.attach].icon} {ATTACH[b.attach].desc}</div>}
  </div>;
}

function Market({ g, bump, toast }: { g: Game; bump: () => void; toast: (t: string) => void }) {
  const p = g.players[g.me];
  return <div className="rounded-lg bg-black/30 p-1.5 text-[11px]"><b className="text-amber-200">⚖️ Trade 100 →</b>
    <div className="mt-1 grid grid-cols-4 gap-1">{RES.map(s => <div key={s} className="space-y-1"><div className="text-center text-slate-400">Sell {RES_ICON[s]}</div>
      {RES.filter(r => r !== s).map(r => <Btn key={r} disabled={p.res[s] < 100} onClick={() => { const e = trade(g, p, s, r); if (e) toast(e); bump(); }} className="w-full !px-1 text-center">{RES_ICON[r]} {tradeRate(p, s, r)}</Btn>)}</div>)}</div></div>;
}
