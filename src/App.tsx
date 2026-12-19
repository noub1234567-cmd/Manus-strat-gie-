import { useState } from 'react';
import { MISSIONS, Mission, buildMissionGame } from './game/campaign';
import type { Game } from './game/engine';
import { buildSkirmish } from './game/skirmish';
import { CampaignSave, SkirmishSave, loadCampaign, loadSkirmish, recordMission, resetCampaign, saveCampaign, saveSkirmish } from './game/save';
import GameView from './ui/GameView';
import { Briefing, CampaignMenu, Help, MainMenu, Result, SkirmishSetup } from './ui/Menus';

type Screen =
  | { s: 'menu' } | { s: 'help' } | { s: 'campaign' } | { s: 'skirmish' } | { s: 'brief'; m: Mission }
  | { s: 'play'; g: Game; m?: Mission; key: number; cfg?: SkirmishSave['settings'] }
  | { s: 'result'; g: Game; m?: Mission; bonus: string[]; cfg?: SkirmishSave['settings'] };

export default function App() {
  const [scr, setScr] = useState<Screen>({ s: 'menu' });
  const [camp, setCamp] = useState<CampaignSave>(() => loadCampaign());
  const [skir, setSkir] = useState<SkirmishSave>(() => loadSkirmish());
  const [key, setKey] = useState(0);

  const startMission = (m: Mission) => { setKey(k => k + 1); setScr({ s: 'play', g: buildMissionGame(m, camp.difficulty, camp.flags), m, key }); };
  const startSkirmish = (cfg: SkirmishSave['settings']) => { const ns = { ...skir, settings: cfg }; setSkir(ns); saveSkirmish(ns); setKey(k => k + 1); setScr({ s: 'play', g: buildSkirmish(cfg), cfg, key }); };

  if (scr.s === 'menu') return <MainMenu save={camp} onCampaign={() => setScr({ s: 'campaign' })} onSkirmish={() => setScr({ s: 'skirmish' })} onHelp={() => setScr({ s: 'help' })} />;
  if (scr.s === 'help') return <Help onBack={() => setScr({ s: 'menu' })} />;
  if (scr.s === 'campaign') return <CampaignMenu save={camp} setDiff={d => { const n = { ...camp, difficulty: d }; setCamp(n); saveCampaign(n); }} onPick={m => setScr({ s: 'brief', m })} onBack={() => setScr({ s: 'menu' })} onReset={() => { resetCampaign(); setCamp(loadCampaign()); }} />;
  if (scr.s === 'brief') { const m = scr.m; return <Briefing m={m} diff={camp.difficulty} onStart={() => startMission(m)} onBack={() => setScr({ s: 'campaign' })} />; }
  if (scr.s === 'skirmish') return <SkirmishSetup save={skir} onStart={startSkirmish} onBack={() => setScr({ s: 'menu' })} />;
  if (scr.s === 'play') {
    const { g, m, cfg } = scr;
    return <GameView key={scr.key} game={g} mission={m} onQuit={() => setScr({ s: m ? 'campaign' : 'menu' })}
      onEnd={res => {
        let bonus: string[] = [];
        if (m && res === 'victory') {
          bonus = g.scenario ? g.scenario.objectives.filter(o => o.optional && o.done).map(o => o.id) : [];
          setCamp(recordMission(m.id, camp.difficulty, bonus, g.time, g.scenario?.flags || {}));
        }
        if (!m) { const n = { ...skir, wins: skir.wins + (res === 'victory' ? 1 : 0), losses: skir.losses + (res === 'defeat' ? 1 : 0) }; setSkir(n); saveSkirmish(n); }
        setScr({ s: 'result', g, m, bonus, cfg });
      }} />;
  }
  const { g, m, bonus, cfg } = scr;
  const idx = m ? MISSIONS.indexOf(m) : -1, next = idx >= 0 ? MISSIONS[idx + 1] : undefined;
  return <Result g={g} m={m} diff={m ? camp.difficulty : skir.settings.difficulty} bonus={bonus} next={next}
    onNext={() => next && setScr({ s: 'brief', m: next })}
    onRetry={() => (m ? startMission(m) : cfg && startSkirmish(cfg))}
    onMenu={() => setScr({ s: m ? 'campaign' : 'menu' })} />;
}
