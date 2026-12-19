import { useState } from 'react';
import { CHAPTERS, MISSIONS, Mission } from '../game/campaign';
import { CampaignSave, SkirmishSave } from '../game/save';
import type { Game } from '../game/engine';
import { GENERALS, UNITS, BUILDINGS } from '../game/data';

const DIFF = ['Easy', 'Normal', 'Hard'];
const Shell = ({ children, title, onBack }: { children: React.ReactNode; title?: string; onBack?: () => void }) => (
  <div className="fixed inset-0 overflow-y-auto bg-gradient-to-b from-slate-950 via-slate-900 to-stone-950 font-serif text-slate-100">
    <div className="pointer-events-none fixed inset-0 opacity-30" style={{ backgroundImage: 'radial-gradient(circle at 20% 10%, rgba(217,119,6,.25), transparent 40%), radial-gradient(circle at 80% 90%, rgba(120,53,15,.35), transparent 45%)' }} />
    <div className="relative mx-auto max-w-3xl p-4 pb-16">
      {(title || onBack) && <div className="mb-4 flex items-center gap-3">{onBack && <button onClick={onBack} className="rounded-lg border border-amber-700 bg-slate-800 px-3 py-1.5 text-sm hover:bg-slate-700">← Back</button>}<h1 className="text-xl font-bold text-amber-300 sm:text-2xl">{title}</h1></div>}
      {children}
    </div>
  </div>
);
const Gold = ({ children, onClick, className = '', disabled }: { children: React.ReactNode; onClick?: () => void; className?: string; disabled?: boolean }) => (
  <button disabled={disabled} onClick={onClick} className={`rounded-xl border-2 border-amber-500/70 bg-gradient-to-b from-amber-600 to-amber-800 px-5 py-3 font-bold text-white shadow-lg transition hover:from-amber-500 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${className}`}>{children}</button>
);

export function MainMenu({ onCampaign, onSkirmish, onHelp, save }: { onCampaign: () => void; onSkirmish: () => void; onHelp: () => void; save: CampaignSave }) {
  const done = Object.keys(save.done).length;
  return (
    <Shell>
      <div className="flex min-h-[85vh] flex-col items-center justify-center text-center">
        <div className="text-6xl drop-shadow-lg sm:text-7xl">🏰⚔️👑</div>
        <h1 className="mt-3 bg-gradient-to-b from-amber-200 to-amber-600 bg-clip-text text-4xl font-black tracking-wider text-transparent sm:text-6xl">KINGDOMS AT WAR</h1>
        <div className="mt-1 text-lg text-amber-200/90" dir="rtl">ممالك في حرب — لعبة استراتيجية عصور وسطى</div>
        <p className="mt-2 max-w-md text-sm text-slate-400">A real-time medieval strategy game: build your economy, raise walls, command generals and crush your enemies.</p>
        <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
          <Gold onClick={onCampaign}>📜 Campaign <span className="text-xs font-normal text-amber-100/80">({done}/{MISSIONS.length} missions)</span></Gold>
          <Gold onClick={onSkirmish} className="!from-slate-600 !to-slate-800 !border-slate-400/60">🗺️ Skirmish</Gold>
          <Gold onClick={onHelp} className="!from-slate-700 !to-slate-900 !border-slate-500/50 !py-2 text-sm">❓ How to Play</Gold>
        </div>
        <div className="mt-8 grid max-w-md grid-cols-4 gap-2 text-2xl opacity-70">{GENERALS.map(g => <span key={g.id} title={g.name}>{g.icon}</span>)}</div>
      </div>
    </Shell>
  );
}

export function Help({ onBack }: { onBack: () => void }) {
  return (
    <Shell title="How to Play" onBack={onBack}>
      <div className="space-y-3 text-sm leading-relaxed text-slate-300">
        <section className="rounded-xl bg-black/30 p-3"><b className="text-amber-300">Selecting & commanding</b><br />Tap a unit/building to select. <b>Double-tap</b> a unit to select every visible unit of that type; double-tap a different type to <i>add</i> it to the selection. Use the <b>Box ON/OFF</b> button to switch one-finger drag between box-selecting and panning. With units selected, tap the ground to move, an enemy to attack, a resource to gather. Commands: Hold, Defend Position, Protect Building, Patrol, Attack-Move, Garrison.</section>
        <section className="rounded-xl bg-black/30 p-3"><b className="text-amber-300">Economy</b><br />Four resources: 🌾 food (farms, berries), 🪵 wood, 🪨 stone, 🪙 gold. Workers never fight. Build Houses for population, Warehouses/Mills/Lumber Mills near resources, a Market to trade and a Motivation Center to boost workers. Advance ages at the Town Center to unlock buildings and units.</section>
        <section className="rounded-xl bg-black/30 p-3"><b className="text-amber-300">Walls, gates & wall weapons</b><br />Choose Build → Walls and drag a line. Tap a wall segment to convert it to a <b>Gate</b> (Auto/Open/Closed), or add an <b>Arrow Slit</b>, <b>Guard Walkway</b> (garrison 2 archers), <b>Wall Ballista</b> (piercing bolt) or <b>Boiling Oil</b> (burns everything at the wall base). Rams smash walls and gates; Siege Towers carry infantry over them.</section>
        <section className="rounded-xl bg-black/30 p-3"><b className="text-amber-300">Units</b>
          <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">{Object.values(UNITS).filter(u => u.cls !== 'general').map(u => <div key={u.id} className="text-xs"><b>{u.icon} {u.name}</b> — {u.desc}</div>)}</div></section>
        <section className="rounded-xl bg-black/30 p-3"><b className="text-amber-300">Generals (Generals Hall)</b>
          <div className="mt-1 space-y-1">{GENERALS.map(g => <div key={g.id} className="text-xs"><b>{g.icon} {g.name}</b> — {g.desc} <i className="text-amber-200">Ability: {g.ability.name}</i></div>)}</div></section>
        <section className="rounded-xl bg-black/30 p-3"><b className="text-amber-300">Buildings</b><div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">{Object.values(BUILDINGS).map(b => <div key={b.id} className="text-xs"><b>{b.icon} {b.name}</b> — {b.desc}</div>)}</div></section>
      </div>
    </Shell>
  );
}

export function CampaignMenu({ save, setDiff, onPick, onBack, onReset }: { save: CampaignSave; setDiff: (d: 0 | 1 | 2) => void; onPick: (m: Mission) => void; onBack: () => void; onReset: () => void }) {
  const [open, setOpen] = useState(() => { const next = MISSIONS.find(m => !save.done[m.id]); return next ? next.chapter : 1; });
  const unlocked = (i: number) => i === 0 || !!save.done[MISSIONS[i - 1].id];
  return (
    <Shell title="📜 Campaign" onBack={onBack}>
      <div className="mb-4 flex items-center gap-2 rounded-xl bg-black/30 p-2 text-sm">
        <span className="text-slate-400">Difficulty:</span>
        {DIFF.map((d, i) => <button key={d} onClick={() => setDiff(i as 0 | 1 | 2)} className={`flex-1 rounded-lg py-1.5 font-bold ${save.difficulty === i ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{d}</button>)}
      </div>
      {CHAPTERS.map(ch => {
        const ms = MISSIONS.filter(m => m.chapter === ch.id), first = MISSIONS.indexOf(ms[0]), isOpen = open === ch.id, doneN = ms.filter(m => save.done[m.id]).length, locked = !unlocked(first);
        return (
          <div key={ch.id} className="mb-3 overflow-hidden rounded-2xl border border-amber-800/60">
            <button disabled={locked} onClick={() => setOpen(isOpen ? 0 : ch.id)} className={`flex w-full items-center gap-3 bg-gradient-to-r ${ch.color} p-3 text-left ${locked ? 'opacity-50' : ''}`}>
              <span className="text-3xl">{locked ? '🔒' : ch.icon}</span>
              <span className="flex-1"><span className="block text-xs uppercase tracking-widest text-amber-200/80">Chapter {ch.id}</span><span className="block text-lg font-bold">{ch.title}</span><span className="block text-xs text-slate-200/80">{ch.blurb}</span></span>
              <span className="text-xs">{doneN}/{ms.length}</span>
            </button>
            {isOpen && !locked && <div className="space-y-2 bg-black/40 p-2">
              {ms.map(m => {
                const idx = MISSIONS.indexOf(m), un = unlocked(idx), rec = save.done[m.id], opt = m.objectives.filter(o => o.optional).length;
                return <button key={m.id} disabled={!un} onClick={() => onPick(m)} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${un ? 'border-slate-600 bg-slate-800/80 hover:border-amber-400' : 'border-slate-800 bg-slate-900/60 opacity-50'}`}>
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-900/60 text-lg font-bold text-amber-200">{un ? `${m.chapter}.${m.n}` : '🔒'}</span>
                  <span className="flex-1"><span className="block font-bold text-amber-100">{m.title}</span><span className="block text-xs text-slate-400">{m.summary}</span>
                    <span className="mt-0.5 block text-[11px] text-amber-300">{m.historicalEvents?.length ? `📜 ${m.historicalEvents.length} historical decision${m.historicalEvents.length > 1 ? 's' : ''}` : ''}</span>
                    {rec && <span className="mt-0.5 block text-[11px] text-emerald-400">✔ Completed on {DIFF[rec.diff]} · ⭐ {rec.bonus.length}/{opt} bonus · best {Math.floor(rec.time / 60)}m{Math.floor(rec.time % 60)}s</span>}</span>
                  {un && <span className="text-xl">{rec ? '↻' : '▶'}</span>}
                </button>;
              })}
            </div>}
          </div>
        );
      })}
      <button onClick={() => { if (confirm('Erase all campaign progress? (Skirmish is not affected)')) onReset(); }} className="mt-4 text-xs text-slate-500 underline">Reset campaign progress</button>
    </Shell>
  );
}

export function Briefing({ m, diff, onStart, onBack }: { m: Mission; diff: number; onStart: () => void; onBack: () => void }) {
  return (
    <Shell title={`Mission ${m.chapter}.${m.n} — ${m.title}`} onBack={onBack}>
      <div className="rounded-2xl border border-amber-800/60 bg-gradient-to-b from-amber-950/50 to-black/50 p-4">
        <div className="text-xs uppercase tracking-widest text-amber-400">{CHAPTERS[m.chapter - 1].title} · {DIFF[diff]}</div>
        <div className="mt-2 space-y-3 text-base italic leading-relaxed text-amber-50/90">{m.intro.map((t, i) => <p key={i}>“{t}”</p>)}</div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-black/40 p-3"><b className="text-amber-300">Primary objectives</b><ul className="mt-1 space-y-1 text-sm">{m.objectives.filter(o => !o.optional).map(o => <li key={o.id}>🔸 {o.text}</li>)}</ul></div>
        <div className="rounded-xl bg-black/40 p-3"><b className="text-sky-300">Optional objectives</b><ul className="mt-1 space-y-1 text-sm text-sky-100">{m.objectives.filter(o => o.optional).map(o => <li key={o.id}>⭐ {o.text}</li>)}{!m.objectives.some(o => o.optional) && <li className="text-slate-500">None</li>}</ul></div>
      </div>
      <div className="mt-3 rounded-xl bg-black/30 p-3 text-sm text-slate-300">💡 {m.hint}<br /><span className="text-xs text-slate-500">Enemies: {m.others.filter(o => o.team !== 0).map(o => o.name).join(', ')}{m.others.some(o => o.team === 0) ? ` · Allies: ${m.others.filter(o => o.team === 0).map(o => o.name).join(', ')}` : ''}</span></div>
      {m.historicalEvents?.length ? <div className="mt-3 rounded-xl border border-amber-700/60 bg-amber-950/30 p-3 text-sm text-amber-100"><b>📜 Historical decisions</b><div className="mt-1 space-y-1 text-xs text-amber-200/80">{m.historicalEvents.map(e => <div key={e.id}>• {e.title} <span className="text-slate-400">({e.timing.replace('_', ' ')})</span></div>)}</div><div className="mt-2 text-[11px] text-slate-400">The battle pauses while you choose. Some consequences carry into future missions.</div></div> : null}
      <Gold onClick={onStart} className="mt-5 w-full text-lg">⚔️ Begin Mission</Gold>
    </Shell>
  );
}

export function Result({ g, m, diff, bonus, next, onNext, onRetry, onMenu }: { g: Game; m?: Mission; diff: number; bonus: string[]; next?: Mission; onNext: () => void; onRetry: () => void; onMenu: () => void }) {
  const win = g.result === 'victory', s = g.players[g.me].stats;
  return (
    <Shell>
      <div className="mx-auto max-w-xl pt-6 text-center">
        <div className="text-6xl">{win ? '🏆' : '💀'}</div>
        <h1 className={`mt-2 text-4xl font-black ${win ? 'text-amber-300' : 'text-red-400'}`}>{win ? 'VICTORY' : 'DEFEAT'}</h1>
        {m && <div className="mt-1 text-sm text-slate-400">{m.title} · {DIFF[diff]}</div>}
        {m && win && <div className="mt-4 space-y-2 rounded-2xl border border-amber-800/60 bg-amber-950/30 p-4 text-left italic text-amber-50/90">{m.outro.map((t, i) => <p key={i}>“{t}”</p>)}</div>}
        {m && !win && <div className="mt-4 rounded-xl bg-black/40 p-3 text-sm text-slate-300">Your kingdom has fallen — regroup and try again.</div>}
        {g.scenario && <div className="mt-4 rounded-xl bg-black/40 p-3 text-left text-sm">{g.scenario.objectives.map(o => <div key={o.id} className={o.done ? 'text-emerald-400' : o.optional ? 'text-slate-400' : 'text-slate-300'}>{o.done ? '✅' : o.failed ? '❌' : o.optional ? '⭐' : '🔸'} {o.text}{o.optional && o.done && bonus.includes(o.id) ? ' (bonus!)' : ''}</div>)}</div>}
        <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
          {[['⏱ Time', `${Math.floor(g.time / 60)}m ${Math.floor(g.time % 60)}s`], ['⚔️ Kills', s.kills], ['💀 Lost', s.lost], ['🏗 Built', s.built], ['🪖 Trained', s.trained], ['🏚 Razed', s.razed]].map(([k, v]) => <div key={String(k)} className="rounded-lg bg-black/40 p-2"><div className="text-xs text-slate-400">{k}</div><div className="font-bold text-amber-100">{v}</div></div>)}
        </div>
        <div className="mt-6 flex flex-col gap-2">
          {win && next && <Gold onClick={onNext}>▶ Next: {next.title}</Gold>}
          <Gold onClick={onRetry} className="!from-slate-600 !to-slate-800 !border-slate-400/60">↻ {win ? 'Replay' : 'Retry'}</Gold>
          <Gold onClick={onMenu} className="!from-slate-700 !to-slate-900 !border-slate-500/50 !py-2">Menu</Gold>
        </div>
      </div>
    </Shell>
  );
}

export function SkirmishSetup({ save, onStart, onBack }: { save: SkirmishSave; onStart: (s: SkirmishSave['settings']) => void; onBack: () => void }) {
  const [s, setS] = useState(save.settings);
  const set = <K extends keyof typeof s>(k: K, v: (typeof s)[K]) => setS(o => ({ ...o, [k]: v }));
  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="mb-3"><div className="mb-1 text-xs uppercase tracking-wider text-slate-400">{label}</div><div className="flex flex-wrap gap-1.5">{children}</div></div>;
  const Opt = <T,>({ v, cur, on, children }: { v: T; cur: T; on: (v: T) => void; children: React.ReactNode }) => <button onClick={() => on(v)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${v === cur ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{children}</button>;
  return (
    <Shell title="🗺️ Skirmish" onBack={onBack}>
      <div className="mb-3 rounded-xl bg-black/30 p-2 text-sm text-slate-300">Record: <b className="text-emerald-400">{save.wins} wins</b> · <b className="text-red-400">{save.losses} losses</b> <span className="text-xs text-slate-500">(saved separately from the campaign)</span></div>
      <div className="rounded-2xl bg-black/30 p-4">
        <Row label="Map size">{[[48, 'Small'], [64, 'Medium'], [80, 'Large']].map(([v, l]) => <Opt key={v} v={v as number} cur={s.size} on={x => set('size', x)}>{l}</Opt>)}</Row>
        <Row label="Opponents">{[1, 2, 3].map(v => <Opt key={v} v={v} cur={s.enemies} on={x => set('enemies', x)}>{v} AI</Opt>)}</Row>
        <Row label="AI difficulty">{DIFF.map((l, v) => <Opt key={l} v={v as 0 | 1 | 2} cur={s.difficulty} on={x => set('difficulty', x)}>{l}</Opt>)}</Row>
        <Row label="AI style">{['balanced', 'rush', 'turtle', 'siege'].map(v => <Opt key={v} v={v} cur={s.style} on={x => set('style', x)}>{v}</Opt>)}</Row>
        <Row label="Starting age">{['Dark', 'Feudal', 'Castle', 'Imperial'].map((l, v) => <Opt key={l} v={v} cur={s.age} on={x => set('age', x)}>{l}</Opt>)}</Row>
        <Row label="Starting resources">{[[0.7, 'Low'], [1, 'Standard'], [2, 'High'], [4, 'Huge']].map(([v, l]) => <Opt key={l as string} v={v as number} cur={s.res} on={x => set('res', x)}>{l}</Opt>)}</Row>
        <Row label="Rivers">{[0, 1, 2].map(v => <Opt key={v} v={v} cur={s.river} on={x => set('river', x)}>{v}</Opt>)}</Row>
        <Row label="Lakes / water">{[[0, 'None'], [0.6, 'Some'], [1.2, 'Many']].map(([v, l]) => <Opt key={l as string} v={v as number} cur={s.water} on={x => set('water', x)}>{l}</Opt>)}</Row>
        <Row label="Hills & mountains">{[[0.2, 'Flat'], [0.6, 'Rolling'], [1, 'Rugged']].map(([v, l]) => <Opt key={l as string} v={v as number} cur={s.hills} on={x => set('hills', x)}>{l}</Opt>)}</Row>
        <Row label="Forests">{[[0.3, 'Sparse'], [0.8, 'Normal'], [1.3, 'Dense']].map(([v, l]) => <Opt key={l as string} v={v as number} cur={s.forest} on={x => set('forest', x)}>{l}</Opt>)}</Row>
        <Row label="Fog of war"><Opt v={true} cur={s.fog} on={x => set('fog', x)}>On</Opt><Opt v={false} cur={s.fog} on={x => set('fog', x)}>Off</Opt></Row>
        <Row label={`Map seed: ${s.seed}`}><button onClick={() => set('seed', Math.floor(Math.random() * 9999))} className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm">🎲 Randomize</button></Row>
      </div>
      <Gold onClick={() => onStart(s)} className="mt-5 w-full text-lg">⚔️ Start Skirmish</Gold>
    </Shell>
  );
}
