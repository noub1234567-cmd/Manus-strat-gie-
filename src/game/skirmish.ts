import { Game } from './engine';
import type { AIConfig, PlayerSetup, Res } from './types';
import type { SkirmishSave } from './save';

const COLORS = ['#3b82f6', '#ef4444', '#eab308', '#a855f7'];
const NAMES = ['Your Kingdom', 'Kingdom of Ravenmoor', 'Duchy of Ironvale', 'Empire of Zahrat'];

export function buildSkirmish(s: SkirmishSave['settings']): Game {
  const n = s.size, e = s.enemies;
  const all = [{ x: 0.17, y: 0.83 }, { x: 0.83, y: 0.17 }, { x: 0.83, y: 0.83 }, { x: 0.17, y: 0.17 }].slice(0, e + 1);
  const starts = all.map(p => ({ x: Math.round(p.x * n), y: Math.round(p.y * n) }));
  const base: Record<Res, number> = { food: 300, wood: 300, stone: 200, gold: 100 };
  const res = { food: Math.round(base.food * s.res), wood: Math.round(base.wood * s.res), stone: Math.round(base.stone * s.res), gold: Math.round(base.gold * s.res) };
  const styles = ['balanced', 'rush', 'turtle', 'siege'] as const;
  const players: PlayerSetup[] = [{ name: NAMES[0], color: COLORS[0], team: 0, res: { ...res }, age: s.age }];
  for (let i = 1; i <= e; i++) {
    const style = (s.style === 'random' ? styles[i % 4] : s.style) as AIConfig['style'];
    players.push({ name: NAMES[i], color: COLORS[i], team: 1, res: { ...res }, age: s.age, ai: { style, level: s.difficulty, firstAttack: [660, 480, 330][s.difficulty] + i * 30, wave: [8, 11, 14][s.difficulty], maxAge: 3 } });
  }
  const g = new Game({ map: { size: n, seed: s.seed, water: s.water, river: s.river, hills: s.hills, forest: s.forest, rocks: 0.6, starts, ruins: 3 }, players, mode: 'skirmish', difficulty: s.difficulty, defaultStart: true, label: 'Skirmish' });
  g.noFog = !s.fog; g.recalcVision();
  return g;
}
