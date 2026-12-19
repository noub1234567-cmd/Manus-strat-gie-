import { Game, Objective, Scenario } from './engine';
import { finishAttach } from './economy';
import { setOrder } from './units';
import { AIConfig, AttachType, Cost, MapSpec, PlayerSetup, Res, T_GRASS, WALKABLE } from './types';
import { UNITS } from './data';


export type HistoricalEventTiming = 'pre_mission' | 'in_mission' | 'post_mission';

export interface EventEffect {
  gold?: number;
  food?: number;
  wood?: number;
  stone?: number;
  morale?: number;
  moraleCap?: number;
  reputation?: number;
  loyalty?: number;
  missionTimeSeconds?: number;
  intelligence?: number;
  recruit?: ReadonlyArray<{ type: string; count: number }>;
  reinforcements?: ReadonlyArray<{ type: string; count: number; delaySeconds?: number }>;
  unlockUnit?: string;
  flags?: Readonly<Record<string, boolean>>;
}

export interface EventChoice {
  id: string;
  label: string;
  description: string;
  effects: ReadonlyArray<EventEffect>;
}

export interface HistoricalEvent {
  id: string;
  timing: HistoricalEventTiming;
  triggerAtSeconds?: number;
  title: string;
  description: string;
  choices: ReadonlyArray<EventChoice>;
}

/**
 * Historical choices are intentionally encoded as persistent flags. A future
 * mission can check `mercenary_caravan_betrayed` and spawn hostile cavalry or
 * refuse that faction's surrender, making the confiscation decision matter
 * beyond the immediate resource gain.
 */
export const HISTORICAL_EVENTS: ReadonlyArray<HistoricalEvent> = [
  {
    id: 'mercenary_caravan_at_the_crossing',
    timing: 'pre_mission',
    title: 'The Mercenary Caravan at the Crossing',
    description: 'At the river crossing, a hard-bitten caravan of mounted sellswords offers its blades before the battle. Their captain demands a large purse in gold, while his quartermaster watches your wagons with equal interest.',
    choices: [
      {
        id: 'hire_mercenary_cavalry',
        label: 'Hire the caravan',
        description: 'Pay the captain and add veteran cavalry to the opening force. The army gains speed and striking power, but the treasury begins the mission dangerously light.',
        effects: [
          { gold: -300, morale: 8, recruit: [{ type: 'lightCav', count: 4 }], flags: { mercenary_caravan_hired: true } },
        ],
      },
      {
        id: 'refuse_mercenary_cavalry',
        label: 'Refuse their price',
        description: 'Keep the gold and trust the troops raised under your own banners. You avoid a costly contract, but surrender the chance to overwhelm the enemy early.',
        effects: [
          { morale: 3, flags: { mercenary_caravan_refused: true } },
        ],
      },
      {
        id: 'confiscate_mercenary_supplies',
        label: 'Seize their supplies',
        description: 'Declare the caravan contraband, confiscate its horses and provisions, and send the sellswords away humiliated. The immediate windfall is useful, but every mercenary camp in the region will hear of it.',
        effects: [
          { gold: 180, food: 220, morale: -12, reputation: -20, flags: { mercenary_caravan_betrayed: true } },
        ],
      },
    ],
  },
  {
    id: 'fire_at_the_village_granaries',
    timing: 'in_mission',
    title: 'Fire at the Nearby Village Granaries',
    description: `Smoke rises behind the battle line: raiders have reached an allied village and its granaries are burning. Your army can answer the alarm, exploit the enemy's distraction, or take what the flames have not yet consumed.`,
    choices: [
      {
        id: 'relieve_burning_village',
        label: 'Send a detachment to relieve them',
        description: 'Break off a detachment and ride to the village. The main attack loses momentum, but the saved villagers will remember who came when the smoke rose.',
        effects: [
          { missionTimeSeconds: 45, morale: 20, reinforcements: [{ type: 'spearman', count: 3, delaySeconds: 30 }], unlockUnit: 'marsh_warden', flags: { village_granaries_saved: true, allied_village_support: true } },
        ],
      },
      {
        id: 'ignore_village_fire',
        label: 'Ignore the fire and press the attack',
        description: 'Keep every soldier moving toward the enemy objective. The attack retains its tempo, but the troops watch an allied settlement burn without aid.',
        effects: [
          { missionTimeSeconds: -30, morale: -15, loyalty: -8, flags: { village_granaries_abandoned: true } },
        ],
      },
      {
        id: 'loot_burning_granaries',
        label: 'Loot what remains',
        description: 'Strip the surviving stores before the flames consume them. The army receives an immediate supply surge, while allies learn that your protection ends when profit begins.',
        effects: [
          { food: 350, gold: 120, morale: -8, reputation: -30, loyalty: -20, flags: { village_granaries_looted: true, regional_reputation_broken: true } },
        ],
      },
    ],
  },
  {
    id: 'the_commanders_betrayal_or_pardon',
    timing: 'post_mission',
    title: "The Commander's Betrayal or Pardon",
    description: 'After victory, sealed letters reveal that one of your field commanders contacted the enemy before the battle. He now stands before the war council, asking whether his treason deserves blood, usefulness, or disgrace.',
    choices: [
      {
        id: 'execute_treasonous_commander',
        label: 'Execute him before the council',
        description: 'Make treason fatal and unmistakable. The army gains a stricter standard of discipline, but future commanders may fear that mercy has no place in your war council.',
        effects: [
          { morale: 8, moraleCap: 15, flags: { strict_military_doctrine: true, commander_executed: true } },
        ],
      },
      {
        id: 'pardon_as_double_agent',
        label: 'Pardon him and use him as bait',
        description: 'Pretend to believe his excuses and send him back as a double agent. The court accepts the risk in exchange for enemy plans and a chance to turn his betrayal against his former contact.',
        effects: [
          { intelligence: 2, reinforcements: [{ type: 'scout', count: 2 }], flags: { commander_double_agent: true, enemy_court_infiltrated: true } },
        ],
      },
      {
        id: 'strip_commander_rank',
        label: 'Strip his rank and seize his estate',
        description: 'Leave him alive but powerless. The treasury benefits from confiscated property, while the army sees that even a victor can be publicly dishonoured.',
        effects: [
          { gold: 240, morale: -10, loyalty: -5, flags: { commander_stripped: true, commander_estate_confiscated: true } },
        ],
      },
    ],
  },
];

type OD = { id: string; text: string; optional?: boolean } & (
  | { k: 'gather'; res: Res; n: number } | { k: 'build'; type: string; n: number } | { k: 'survive'; n: number } | { k: 'kills'; n: number }
  | { k: 'destroy'; tag: string } | { k: 'destroyAll' } | { k: 'protect'; tag: string } | { k: 'capture'; zones: string[] } | { k: 'age'; n: number }
  | { k: 'pop'; n: number } | { k: 'army'; n: number } | { k: 'general'; n: number } | { k: 'attach'; n: number } | { k: 'traps'; n: number }
  | { k: 'unit'; type: string; n: number } | { k: 'tech'; n: number });

export interface EnemyDef { name: string; color: string; team: number; style: AIConfig['style']; level: number; first: number; wave: number; maxAge: number; res?: Cost; age?: number }
export interface Mission {
  id: string; chapter: number; n: number; title: string; summary: string; intro: string[]; outro: string[]; map: MapSpec;
  startAge: number; res: Cost; techs?: string[]; others: EnemyDef[]; objectives: OD[]; hint: string;
  historicalEvents?: ReadonlyArray<HistoricalEvent>;
  setup: (g: Game, ds: number) => void;
}
export const CHAPTERS = [
  { id: 1, title: 'The Kingdom in Crisis', icon: '🔥', color: 'from-amber-700 to-red-900', blurb: 'Survive. Rebuild. The border villages burn and the crown is silent. Gather, build and hold the line.' },
  { id: 2, title: 'The Rise of the Kingdom', icon: '⚔️', color: 'from-emerald-700 to-teal-900', blurb: 'Expand beyond the walls. Capture strategic ground, shield your allies and break stronger factions.' },
  { id: 3, title: 'The Final War', icon: '👑', color: 'from-purple-700 to-slate-900', blurb: 'Massive armies, siege engines and fortress assaults. End the war in the Last Citadel.' },
];

const ai = (m: EnemyDef, diff: number): AIConfig => ({ style: m.style, level: Math.max(0, Math.min(2, m.level + diff - 1)) as 0 | 1 | 2, firstAttack: m.first * [1.4, 1, 0.75][diff], wave: Math.max(3, Math.round(m.wave * [0.75, 1, 1.3][diff])), maxAge: m.maxAge });
const scaleRes = (c: Cost, diff: number): Cost => { const f = [1.3, 1, 0.8][diff], o: Cost = {}; for (const [k, v] of Object.entries(c)) o[k as Res] = Math.round((v as number) * f); return o; };

// ---------- scripting helpers ----------
const jit = () => (Math.random() - 0.5) * 2.5;
function army(g: Game, pid: number, list: [string, number][], x: number, y: number, order?: { x: number; y: number }) {
  for (const [t, n] of list) for (let i = 0; i < n; i++) { const s = g.findFreeSpot(x + jit(), y + jit(), 4); const u = g.addUnit(t, pid, s.x, s.y); if (order) setOrder(g, u, { t: 'amove', x: order.x, y: order.y, r: 3 }); }
}
function wave(g: Game, pid: number, list: [string, number][], x: number, y: number, tx: number, ty: number, text: string, ds: number) {
  army(g, pid, list.map(([t, n]) => [t, Math.max(1, Math.round(n * ds))] as [string, number]), x, y, { x: tx, y: ty });
  g.msg(text, 'bad'); g.ping = { x, y, t: g.time };
}
const at = (g: Game, t: number, fn: (g: Game) => void) => g.events.push({ t, fn, done: false });
function base(g: Game, pid: number, s: { x: number; y: number }, workers: number, extra: string[] = []) {
  const tc = g.addBuilding('townCenter', pid, Math.round(s.x) - 2, Math.round(s.y) - 2, true);
  for (let i = 0; i < workers; i++) g.addUnit('worker', pid, s.x + (i % 4) - 1.5, s.y + 3.3 + Math.floor(i / 4) * 0.8);
  const slots = [[3, -7], [3, -3], [3, 1], [3, 5], [-6, -7], [-6, -3], [-6, 1], [-6, 5], [-1, -7]];
  extra.forEach((t, i) => { const sl = slots[i % slots.length]; g.addBuilding(t, pid, Math.round(s.x) + sl[0], Math.round(s.y) + sl[1], true); });
  return tc;
}
function flatten(g: Game, cx: number, cy: number, r: number) {
  for (let y = Math.max(1, Math.floor(cy - r)); y < Math.min(g.h - 1, cy + r); y++) for (let x = Math.max(1, Math.floor(cx - r)); x < Math.min(g.w - 1, cx + r); x++) {
    if (Math.hypot(x - cx, y - cy) > r) continue;
    const i = y * g.w + x; g.terrain[i] = T_GRASS; g.level[i] = 0; if (g.grid[i] === 1) g.grid[i] = 0;
    const n = g.nodes.get(g.occ[i]); if (n) g.removeNode(n);
    if (g.grid[i] === 2) g.grid[i] = 0;
  }
  g.props = g.props.filter(p => Math.hypot(p.x - cx, p.y - cy) > r);
}
function walk(g: Game, x: number, y: number) {
  for (let r = 0; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const xx = Math.round(x + dx), yy = Math.round(y + dy);
    if (xx < 1 || yy < 1 || xx >= g.w - 1 || yy >= g.h - 1) continue;
    const i = yy * g.w + xx; if (g.grid[i] === 0 && WALKABLE[g.terrain[i]]) return { x: xx + 0.5, y: yy + 0.5 };
  }
  return { x, y };
}
function zone(g: Game, id: string, name: string, x: number, y: number, reward: string) { const p = walk(g, x, y); g.zones.push({ id, name, x: p.x, y: p.y, r: 3.5, owner: -1, prog: 0, reward }); }
function trap(g: Game, x: number, y: number, team = 1) { const p = walk(g, x, y); g.traps.push({ id: g.nextId++, x: p.x, y: p.y, team, revealed: false, done: false }); }
function att(g: Game, x: number, y: number, t: AttachType, tag?: string) { const b = g.buildings.get(g.occ[y * g.w + x]); if (b && b.type === 'wall' && !b.attach) { finishAttach(g, b, t); if (tag) b.tag = tag; } }
function fortress(g: Game, pid: number, cx: number, cy: number, half: number, o: { slits?: boolean; ballistae?: number; oil?: number; towers?: boolean; gates?: boolean; walkway?: boolean } = {}) {
  flatten(g, cx, cy, half + 3);
  const x0 = cx - half, x1 = cx + half, y0 = cy - half, y1 = cy + half;
  const w = (x: number, y: number) => g.addBuilding('wall', pid, x, y, true);
  for (let x = x0; x <= x1; x++) { w(x, y0); w(x, y1); }
  for (let y = y0 + 1; y < y1; y++) { w(x0, y); w(x1, y); }
  if (o.gates !== false) { att(g, cx, y1, 'gate', 'gate'); att(g, x0, cy, 'gate'); att(g, x1, cy, 'gate'); }
  if (o.slits) for (let i = 2; i < half * 2 - 1; i += 3) { att(g, x0 + i, y0, 'slit'); att(g, x0 + i, y1, 'slit'); att(g, x0, y0 + i, 'slit'); att(g, x1, y0 + i, 'slit'); }
  const bal = o.ballistae || 0, oil = o.oil || 0;
  const bspots: [number, number][] = [[x0 + 2, y0], [x1 - 2, y0], [x0 + 2, y1], [x1 - 2, y1], [x0, y0 + 2], [x1, y0 + 2], [x0, y1 - 2], [x1, y1 - 2]];
  for (let i = 0; i < Math.min(bal, 8); i++) att(g, bspots[i][0], bspots[i][1], 'ballista');
  for (let i = 0; i < oil; i++) att(g, cx + (i % 2 ? 2 : -2) * (1 + Math.floor(i / 2)), y1, 'oil');
  if (o.walkway) for (let i = 0; i < 4; i++) att(g, x0 + 4 + i * 2, y0 + 0, 'walkway');
  if (o.towers) for (const [x, y] of [[x0 + 1, y0 + 1], [x1 - 2, y0 + 1], [x0 + 1, y1 - 2], [x1 - 2, y1 - 2]]) { const b = g.addBuilding('guardTower', pid, x, y, true); b.tag = 'tower'; }
}
const mk = (size: number, seed: number, o: Partial<MapSpec> & { starts: { x: number; y: number }[] }): MapSpec => ({ size, seed, water: 0.6, river: 0, hills: 0.6, forest: 0.8, rocks: 0.6, ruins: 3, ...o });
const BLUE = '#3b82f6', RED = '#ef4444', GREEN = '#22c55e';

export const MISSIONS: Mission[] = [
  {
    id: 'c1m1', chapter: 1, n: 1, title: 'Ashes of the Border', summary: 'Rebuild a ruined settlement and survive bandit raids.',
    historicalEvents: [{ ...HISTORICAL_EVENTS[0], triggerAtSeconds: 0 }],
    intro: ['The border village of Aldermere lies in ashes. Bandits, emboldened by the king\'s silence, have burned the granaries and scattered the garrison.', 'You are all that remains of its council. Gather wood, raise houses and plant farms — the bandits will return.'],
    outro: ['The raiders retreat into the hills. Aldermere stands, small but defiant.', 'Word of your stand spreads. Refugees and rumours both arrive: something larger is moving against the Kingdom.'],
    hint: 'Select workers and tap trees to chop. Open the Build menu (🔨) to place houses and farms.',
    map: mk(56, 11, { starts: [{ x: 13, y: 43 }, { x: 44, y: 11 }], water: 0.5, hills: 0.4 }),
    startAge: 0, res: { food: 250, wood: 250, stone: 100, gold: 0 }, others: [{ name: 'Border Bandits', color: RED, team: 1, style: 'rush', level: 0, first: 480, wave: 5, maxAge: 0 }],
    objectives: [
      { id: 'a', k: 'gather', res: 'wood', n: 500, text: 'Gather 500 wood' }, { id: 'b', k: 'build', type: 'house', n: 3, text: 'Build 3 houses' }, { id: 'c', k: 'build', type: 'farm', n: 2, text: 'Build 2 farms' },
      { id: 'd', k: 'survive', n: 420, text: 'Survive the raids (7 min)' }, { id: 'e', k: 'age', n: 1, text: 'Reach the Feudal Age', optional: true }, { id: 'f', k: 'pop', n: 18, text: 'Reach 18 population', optional: true },
    ],
    setup(g, ds) {
      const s = g.map.starts[0]; base(g, 0, s, 5); army(g, 0, [['spearman', 3], ['lightInf', 2]], s.x + 4, s.y + 4);
      const e = g.map.starts[1]; base(g, 1, e, 6); army(g, 1, [['lightInf', 3]], e.x - 3, e.y + 4);
      at(g, 200, g => wave(g, 1, [['lightInf', 4]], e.x, e.y + 5, s.x, s.y, 'Bandit raiders approach from the north-east!', ds));
      at(g, 330, g => wave(g, 1, [['lightInf', 4], ['archer', 2]], e.x, e.y + 5, s.x, s.y, 'A second raiding party is coming!', ds));
    },
  },
  {
    id: 'c1m2', chapter: 1, n: 2, title: 'The Burning Granary', summary: 'Raise an army, build your first walls and gate, and break the raider camp.',
    intro: ['Aldermere has grown into a proper town, but winter looms and the granary is gone. Raiders from a nearby camp torch what remains each night.', 'Train soldiers, wall the town and put the camp to the torch before the first snow.'],
    outro: ['The raider camp burns. Its banners — black thorns on grey — are unfamiliar.', 'Captured orders point to a warlord marching on Highmere, the keep that guards the pass.'],
    hint: 'Select a wall segment and use the 🚪 Gate button. Build a Barracks to train soldiers.',
    map: mk(60, 23, { starts: [{ x: 12, y: 47 }, { x: 47, y: 13 }], river: 1, hills: 0.5 }),
    startAge: 0, res: { food: 300, wood: 400, stone: 150, gold: 50 }, techs: [], others: [{ name: 'Thorn Raiders', color: RED, team: 1, style: 'rush', level: 1, first: 330, wave: 7, maxAge: 1 }],
    objectives: [
      { id: 'a', k: 'build', type: 'barracks', n: 1, text: 'Build a Barracks' }, { id: 'b', k: 'army', n: 10, text: 'Raise an army of 10 soldiers' }, { id: 'c', k: 'gather', res: 'food', n: 800, text: 'Gather 800 food' },
      { id: 'd', k: 'protect', tag: 'tc', text: 'Protect the Town Center' }, { id: 'e', k: 'destroy', tag: 'camp', text: 'Destroy the raider camp' },
      { id: 'f', k: 'build', type: 'wall', n: 10, text: 'Build 10 wall segments', optional: true }, { id: 'g', k: 'attach', n: 1, text: 'Add a gate or wall defense', optional: true }, { id: 'h', k: 'build', type: 'guardTower', n: 1, text: 'Build a Guard Tower', optional: true },
    ],
    setup(g, ds) {
      const s = g.map.starts[0]; const tc = base(g, 0, s, 6, ['house', 'house']); tc.tag = 'tc'; army(g, 0, [['spearman', 3], ['archer', 2]], s.x + 4, s.y + 4);
      const e = g.map.starts[1]; base(g, 1, e, 5);
      for (const [t, dx, dy] of [['barracks', -6, 4], ['watchtower', -3, 6], ['house', 5, 4]] as [string, number, number][]) { const b = g.addBuilding(t, 1, Math.round(e.x) + dx, Math.round(e.y) + dy, true); if (t !== 'house') b.tag = 'camp'; }
      army(g, 1, [['lightInf', 4], ['archer', 2]], e.x - 3, e.y + 6);
      for (const [t, n] of [[120, 3], [260, 4], [400, 5]]) at(g, t, g => wave(g, 1, [['lightInf', n], ['archer', 1]], e.x, e.y + 5, s.x, s.y, 'Raiders approach the town!', ds));
    },
  },
  {
    id: 'c1m3', chapter: 1, n: 3, title: 'Siege of Highmere', summary: 'Hold the fortified town against three escalating assaults.',
    intro: ['Highmere\'s walls are old but sound. Warlord Garrick Thorn arrives with rams and a thousand blades.', 'Man the walls. Arrow slits, boiling oil and ballistae are yours to command — and the gates must hold.'],
    outro: ['Thorn\'s army shatters against the walls of Highmere. The warlord flees with the dawn.', 'You have proven the Kingdom is not dead. The lords of the west begin to rally to your banner.'],
    hint: 'Select wall pieces to add Arrow Slits, Ballistae and Boiling Oil. Garrison archers on Walkways.',
    map: mk(64, 37, { starts: [{ x: 32, y: 44 }, { x: 50, y: 8 }], hills: 0.5 }),
    startAge: 1, res: { food: 500, wood: 700, stone: 600, gold: 300 }, techs: ['forging', 'fletching'], others: [{ name: 'Thorn Warhost', color: RED, team: 1, style: 'siege', level: 1, first: 9999, wave: 99, maxAge: 1, res: { food: 300, wood: 300, gold: 100 } }],
    objectives: [
      { id: 'a', k: 'survive', n: 660, text: 'Hold Highmere for 11 minutes' }, { id: 'b', k: 'protect', tag: 'tc', text: 'Protect the Town Center' },
      { id: 'c', k: 'kills', n: 40, text: 'Defeat 40 enemies', optional: true }, { id: 'd', k: 'attach', n: 4, text: 'Fit 4 wall defenses (slits, ballistae, oil...)', optional: true }, { id: 'e', k: 'age', n: 2, text: 'Reach the Castle Age', optional: true },
    ],
    setup(g, ds) {
      const s = g.map.starts[0]; const tc = base(g, 0, s, 8, ['barracks', 'archery', 'blacksmith']); tc.tag = 'tc';
      fortress(g, 0, Math.round(s.x), Math.round(s.y), 8, { slits: false, towers: true });
      // fortress() flattens; re-add base items on top
      army(g, 0, [['archer', 6], ['spearman', 6], ['heavyInf', 2]], s.x, s.y + 5);
      const e = g.map.starts[1]; base(g, 1, e, 4);
      const tx = s.x, ty = s.y + 12;
      at(g, 150, g => wave(g, 1, [['lightInf', 6], ['spearman', 4], ['archer', 3]], e.x, e.y + 6, tx, ty, 'Thorn\'s vanguard marches on Highmere!', ds));
      at(g, 330, g => wave(g, 1, [['heavyInf', 5], ['archer', 5], ['lightInf', 6], ['ram', 1]], e.x, e.y + 6, tx, ty, 'Second assault — a battering ram rolls toward the gate!', ds));
      at(g, 520, g => wave(g, 1, [['heavyInf', 7], ['crossbow', 5], ['cavalry', 4], ['ram', 2], ['catapult', 1]], e.x, e.y + 6, tx, ty, 'The main host of Garrick Thorn arrives!', ds));
    },
  },
  {
    id: 'c2m1', chapter: 2, n: 1, title: 'Beyond the River', summary: 'Capture the ford and the watch hill. Beware hidden traps — use your scouts.',
    historicalEvents: [{ ...HISTORICAL_EVENTS[1], triggerAtSeconds: 150 }, HISTORICAL_EVENTS[2]],
    intro: ['With Highmere secure, the Kingdom must take the initiative. Beyond the Silverrun river lies Stonebridge Ford — the gateway to the eastern provinces.', 'Take the ford and the Watch Hill above it. The enemy has buried traps along the road; a scout can sniff them out.'],
    outro: ['The ford is yours, and the hill beacon burns in your colours.', 'Allied marsh-folk send word: they are being raided by a second enemy host and beg for aid.'],
    hint: 'Move military units onto the glowing capture zones. Scouts (Stable) reveal hidden traps within 6 tiles.',
    map: mk(72, 51, { starts: [{ x: 12, y: 59 }, { x: 60, y: 12 }], river: 1, water: 0.6, hills: 0.8 }),
    startAge: 1, res: { food: 600, wood: 600, stone: 300, gold: 300 }, techs: ['forging', 'scaleMail'], others: [{ name: 'Marauder Clans', color: RED, team: 1, style: 'balanced', level: 1, first: 420, wave: 10, maxAge: 2 }],
    objectives: [
      { id: 'a', k: 'capture', zones: ['ford', 'hill'], text: 'Capture Stonebridge Ford and Watch Hill' }, { id: 'b', k: 'army', n: 20, text: 'Field an army of 20' }, { id: 'c', k: 'destroy', tag: 'outpost', text: 'Destroy the marauder outpost' },
      { id: 'd', k: 'traps', n: 3, text: 'Detect 3 hidden traps with a Scout', optional: true }, { id: 'e', k: 'age', n: 2, text: 'Reach the Castle Age', optional: true }, { id: 'f', k: 'unit', type: 'medic', n: 2, text: 'Train 2 Medics', optional: true },
    ],
    setup(g) {
      const s = g.map.starts[0]; const tc = base(g, 0, s, 8, ['barracks', 'archery', 'stable']); tc.tag = 'tc'; army(g, 0, [['spearman', 5], ['archer', 4], ['lightInf', 3], ['scout', 1]], s.x + 4, s.y - 4);
      const e = g.map.starts[1]; base(g, 1, e, 8, ['barracks', 'archery']);
      const c = g.w; zone(g, 'ford', 'Stonebridge Ford', c * 0.5, c * 0.5, 'resources'); zone(g, 'hill', 'Watch Hill', c * 0.36, c * 0.28, 'reveal');
      const o = walk(g, c * 0.66, c * 0.34); for (const [t, dx, dy] of [['guardTower', 0, 0], ['barracks', 3, 1]] as [string, number, number][]) { const b = g.addBuilding(t, 1, Math.round(o.x) + dx, Math.round(o.y) + dy, true); b.tag = 'outpost'; }
      army(g, 1, [['spearman', 4], ['archer', 3]], o.x - 2, o.y + 3);
      for (const [x, y] of [[0.44, 0.52], [0.5, 0.44], [0.4, 0.34], [0.34, 0.24], [0.56, 0.5], [0.3, 0.32]]) trap(g, c * x, c * y);
    },
  },
  {
    id: 'c2m2', chapter: 2, n: 2, title: 'Allies of the Marsh', summary: 'Protect the Marsh Wardens\' village from Blackthorn raids and smash their forward camp.',
    intro: ['The Marsh Wardens have never trusted lowlanders, yet they extend a hand. Their village, built on stilts above the fens, cannot stand alone.', 'Defend their Town Center, destroy the Blackthorn forward camp, and the marsh-folk will join your cause.'],
    outro: ['The Blackthorn camp is rubble. The Wardens raise their reed-banners in your honour.', 'Their scouts bring grim news: the enemy capital, Blackreach, is mobilising for a final war.'],
    hint: 'Your allies fight on their own. Keep their Town Center alive — if it falls, the mission is lost.',
    map: mk(64, 64, { starts: [{ x: 12, y: 50 }, { x: 14, y: 14 }, { x: 52, y: 30 }], water: 1.2, hills: 0.4, forest: 1, river: 1 }),
    startAge: 1, res: { food: 600, wood: 600, stone: 300, gold: 300 }, techs: ['forging'], others: [
      { name: 'Marsh Wardens', color: GREEN, team: 0, style: 'turtle', level: 1, first: 99999, wave: 99, maxAge: 1, res: { food: 400, wood: 400, gold: 100 }, age: 1 },
      { name: 'Blackthorn', color: RED, team: 1, style: 'rush', level: 1, first: 300, wave: 8, maxAge: 2 }],
    objectives: [
      { id: 'a', k: 'protect', tag: 'allytc', text: 'Protect the Wardens\' Town Center' }, { id: 'b', k: 'destroy', tag: 'camp', text: 'Destroy the Blackthorn forward camp' }, { id: 'c', k: 'kills', n: 30, text: 'Defeat 30 Blackthorn soldiers' },
      { id: 'd', k: 'general', n: 1, text: 'Recruit a General', optional: true }, { id: 'e', k: 'capture', zones: ['shrine'], text: 'Capture the Marsh Shrine', optional: true }, { id: 'f', k: 'build', type: 'watchtower', n: 2, text: 'Build 2 Watchtowers', optional: true },
    ],
    setup(g, ds) {
      const s = g.map.starts[0]; const tc = base(g, 0, s, 8, ['barracks', 'archery', 'blacksmith']); tc.tag = 'tc'; army(g, 0, [['spearman', 5], ['archer', 5], ['heavyInf', 2], ['lightCav', 2]], s.x + 4, s.y - 4);
      const a = g.map.starts[1]; const atc = base(g, 1, a, 6, ['house', 'guardTower']); atc.tag = 'allytc'; army(g, 1, [['spearman', 5], ['archer', 4]], a.x + 3, a.y + 5);
      const e = g.map.starts[2]; base(g, 2, e, 6, ['barracks', 'archery']);
      const cm = walk(g, 33, 24); for (const [t, dx, dy] of [['barracks', 0, 0], ['guardTower', 4, 1], ['watchtower', -2, 3]] as [string, number, number][]) { const b = g.addBuilding(t, 2, Math.round(cm.x) + dx, Math.round(cm.y) + dy, true); b.tag = 'camp'; }
      army(g, 2, [['lightInf', 5], ['archer', 4], ['cavalry', 2]], cm.x, cm.y + 4);
      zone(g, 'shrine', 'Marsh Shrine', 26, 40, 'archers');
      for (const t of [130, 260, 400, 540, 680]) at(g, t, g => wave(g, 2, [['lightInf', 4 + Math.floor(t / 200)], ['archer', 3], ['cavalry', 1 + Math.floor(t / 300)]], cm.x, cm.y, a.x + 2, a.y + 3, 'Blackthorn raiders strike the Wardens!', ds));
    },
  },
  {
    id: 'c2m3', chapter: 2, n: 3, title: 'The Iron Border', summary: 'Breach the fortified border keep with rams and catapults.',
    intro: ['The Iron Border is a chain of stone and spite: a walled keep, ballistae on the ramparts and gates of oak and iron.', 'Your engineers have built siege weapons. Break the gate, topple the keep and open the road to Blackreach.'],
    outro: ['The Iron Gate falls with a thunderous crash and the keep burns behind it.', 'Beyond lies the open road. The final war begins.'],
    hint: 'Rams are armored against arrows and shred gates. Catapults outrange towers. Protect them with infantry.',
    map: mk(72, 79, { starts: [{ x: 11, y: 60 }, { x: 58, y: 14 }], hills: 0.9, river: 1, water: 0.4 }),
    startAge: 2, res: { food: 800, wood: 900, stone: 500, gold: 600 }, techs: ['forging', 'scaleMail', 'fletching', 'masonry'], others: [{ name: 'Iron Border Garrison', color: RED, team: 1, style: 'turtle', level: 1, first: 700, wave: 10, maxAge: 2 }],
    objectives: [
      { id: 'a', k: 'destroy', tag: 'borderkeep', text: 'Destroy the Border Keep' }, { id: 'b', k: 'destroy', tag: 'gate', text: 'Break the Iron Gate' }, { id: 'c', k: 'destroy', tag: 'tower', text: 'Destroy the 4 corner towers', optional: true },
      { id: 'd', k: 'unit', type: 'ram', n: 4, text: 'Field 4 Battering Rams', optional: true }, { id: 'e', k: 'general', n: 1, text: 'Recruit a General', optional: true },
    ],
    setup(g) {
      const s = g.map.starts[0]; const tc = base(g, 0, s, 8, ['barracks', 'blacksmith', 'siegeWorkshop']); tc.tag = 'tc';
      army(g, 0, [['heavyInf', 6], ['spearman', 6], ['crossbow', 6], ['catapult', 2], ['ram', 2], ['medic', 1]], s.x + 5, s.y - 6);
      const e = g.map.starts[1]; base(g, 1, e, 8, ['barracks', 'archery']);
      fortress(g, 1, Math.round(e.x), Math.round(e.y), 8, { slits: true, ballistae: 3, oil: 2, towers: true, walkway: true });
      const k = g.addBuilding('keep', 1, Math.round(e.x) + 3, Math.round(e.y) - 7, true); k.tag = 'borderkeep';
      army(g, 1, [['crossbow', 6], ['archer', 4], ['heavyInf', 4], ['shieldBearer', 3]], e.x, e.y + 5);
    },
  },
  {
    id: 'c3m1', chapter: 3, n: 1, title: 'March on Blackreach', summary: 'A grand field campaign: raze three outposts and crush the Blackthorn field army.',
    intro: ['The Kingdom marches. Banners of every province fill the plains and the dust of ten thousand boots hides the sun.', 'Three fortified outposts protect the road to Blackreach. Destroy them, bring your generals to the front, and break the Blackthorn host.'],
    outro: ['The Blackthorn field army lies broken, its outposts smouldering.', 'Blackreach is bare to the horizon — but its master has engineers, and an unbreakable fortress awaits.'],
    hint: 'Recruit Generals at the Generals Hall — their auras boost matching unit types nearby.',
    map: mk(80, 91, { starts: [{ x: 12, y: 68 }, { x: 66, y: 12 }, { x: 40, y: 50 }, { x: 56, y: 40 }, { x: 28, y: 22 }], hills: 0.7, river: 1, ruins: 4 }),
    startAge: 2, res: { food: 1000, wood: 1000, stone: 500, gold: 800 }, techs: ['forging', 'ironCasting', 'scaleMail', 'chainMail', 'fletching', 'bodkin'], others: [{ name: 'Blackthorn Host', color: RED, team: 1, style: 'balanced', level: 2, first: 360, wave: 14, maxAge: 3 }],
    objectives: [
      { id: 'a', k: 'destroy', tag: 'outpost', text: 'Destroy the 3 enemy outposts' }, { id: 'b', k: 'kills', n: 60, text: 'Defeat 60 enemy soldiers' }, { id: 'c', k: 'army', n: 35, text: 'Field an army of 35' },
      { id: 'd', k: 'capture', zones: ['crossroads', 'ridge'], text: 'Capture the Crossroads and the Ridge', optional: true }, { id: 'e', k: 'general', n: 2, text: 'Recruit 2 Generals', optional: true },
    ],
    setup(g) {
      const s = g.map.starts[0]; const tc = base(g, 0, s, 10, ['barracks', 'archery', 'stable', 'blacksmith', 'university', 'generalsHall']); tc.tag = 'tc';
      army(g, 0, [['heavyInf', 6], ['spearman', 6], ['crossbow', 6], ['cavalry', 5], ['medic', 2]], s.x + 5, s.y - 8);
      const e = g.map.starts[1]; base(g, 1, e, 10, ['barracks', 'archery', 'stable', 'blacksmith']); army(g, 1, [['heavyInf', 6], ['crossbow', 6], ['cavalry', 4], ['spearman', 5]], e.x - 5, e.y + 6);
      for (const i of [2, 3, 4]) { const o = g.map.starts[i]; flatten(g, o.x, o.y, 6); for (const [t, dx, dy] of [['keep', -1, -1], ['guardTower', 4, 2], ['guardTower', -4, 2], ['barracks', -1, 4]] as [string, number, number][]) { const b = g.addBuilding(t, 1, Math.round(o.x) + dx, Math.round(o.y) + dy, true); b.tag = 'outpost'; } army(g, 1, [['spearman', 3], ['archer', 3], ['heavyInf', 2]], o.x, o.y + 6); }
      zone(g, 'crossroads', 'The Crossroads', 36, 36, 'resources'); zone(g, 'ridge', 'Eagle Ridge', 24, 46, 'units');
    },
  },
  {
    id: 'c3m2', chapter: 3, n: 2, title: 'The Siege Engines of Dawn', summary: 'Crack a double-gated fortress bristling with ballistae and boiling oil.',
    intro: ['Blackreach\'s outer bastion is a masterpiece of the wall-builder\'s art: ballistae on every tower, oil cauldrons over the gates and arrow slits that miss nothing.', 'Siege towers will carry your infantry over the walls while rams hammer the gates. Strike at dawn.'],
    outro: ['The bastion burns under the rising sun. Ballistae lie shattered in the rubble.', 'Only the Last Citadel remains.'],
    hint: 'Siege Towers carry 6 infantry over walls: select infantry, tap the tower to board it, move it past the wall and press Unload.',
    map: mk(80, 103, { starts: [{ x: 12, y: 66 }, { x: 62, y: 16 }], hills: 0.6, river: 0, water: 0.5 }),
    startAge: 2, res: { food: 1200, wood: 1400, stone: 600, gold: 1000 }, techs: ['forging', 'ironCasting', 'scaleMail', 'chainMail', 'fletching', 'siegeEngineers'], others: [{ name: 'Blackreach Bastion', color: RED, team: 1, style: 'siege', level: 2, first: 600, wave: 14, maxAge: 3 }],
    objectives: [
      { id: 'a', k: 'destroy', tag: 'keep', text: 'Destroy the Bastion Keep' }, { id: 'b', k: 'destroy', tag: 'gate', text: 'Destroy the main gate' }, { id: 'c', k: 'destroy', tag: 'tower', text: 'Destroy all 4 corner towers', optional: true },
      { id: 'd', k: 'unit', type: 'siegeTower', n: 2, text: 'Field 2 Siege Towers', optional: true }, { id: 'e', k: 'general', n: 1, text: 'Recruit a General (Siege Architect recommended)', optional: true },
    ],
    setup(g) {
      const s = g.map.starts[0]; const tc = base(g, 0, s, 10, ['barracks', 'blacksmith', 'siegeWorkshop', 'university', 'generalsHall']); tc.tag = 'tc';
      army(g, 0, [['heavyInf', 8], ['shieldBearer', 4], ['crossbow', 6], ['catapult', 3], ['ram', 3], ['siegeTower', 1], ['medic', 2]], s.x + 5, s.y - 8);
      const e = g.map.starts[1]; base(g, 1, e, 10, ['barracks', 'archery', 'blacksmith']);
      fortress(g, 1, Math.round(e.x), Math.round(e.y), 9, { slits: true, ballistae: 6, oil: 4, towers: true, walkway: true });
      const k = g.addBuilding('keep', 1, Math.round(e.x) - 1, Math.round(e.y) - 7, true); k.tag = 'keep';
      army(g, 1, [['crossbow', 8], ['archer', 6], ['heavyInf', 6], ['shieldBearer', 4], ['catapult', 1]], e.x, e.y + 5);
    },
  },
  {
    id: 'c3m3', chapter: 3, n: 3, title: 'The Last Citadel', summary: 'Storm the double-walled capital and end the war.',
    intro: ['The Last Citadel — a double-ringed fortress in the heart of Blackreach. Its lord commands generals and siege engines as you do.', 'Allied reinforcements will arrive in fifteen minutes. Until then you stand alone. End this war.'],
    outro: ['The Citadel\'s banner falls. Across the realm, church bells ring out the end of the war.', 'The Kingdom endures — rebuilt, united and stronger than before. Long live the realm!'],
    hint: 'The enemy will attack too. Keep defenses at home and bring generals, towers and siege to the Citadel.',
    map: mk(88, 117, { starts: [{ x: 13, y: 74 }, { x: 70, y: 14 }, { x: 74, y: 70 }], hills: 0.7, river: 1, water: 0.6, ruins: 5 }),
    startAge: 3, res: { food: 1800, wood: 1800, stone: 1200, gold: 1500 }, techs: ['forging', 'ironCasting', 'scaleMail', 'chainMail', 'fletching', 'bodkin', 'masonry', 'siegeEngineers'], others: [
      { name: 'The Dread Legion', color: RED, team: 1, style: 'siege', level: 2, first: 420, wave: 16, maxAge: 3, res: { food: 800, wood: 800, stone: 400, gold: 600 }, age: 3 },
      { name: 'Crown Reinforcements', color: BLUE, team: 0, style: 'balanced', level: 1, first: 99999, wave: 99, maxAge: 1, res: { food: 100, wood: 100 }, age: 1 }],
    objectives: [
      { id: 'a', k: 'destroy', tag: 'citadel', text: 'Destroy the Citadel Keep and Generals Hall' }, { id: 'b', k: 'protect', tag: 'tc', text: 'Keep your Town Center standing' }, { id: 'c', k: 'kills', n: 80, text: 'Defeat 80 enemies' },
      { id: 'd', k: 'general', n: 3, text: 'Recruit 3 Generals', optional: true }, { id: 'e', k: 'capture', zones: ['bridge'], text: 'Capture the Old Bridge', optional: true }, { id: 'f', k: 'unit', type: 'siegeTower', n: 2, text: 'Field 2 Siege Towers', optional: true },
    ],
    setup(g, ds) {
      const s = g.map.starts[0]; const tc = base(g, 0, s, 12, ['barracks', 'archery', 'stable', 'blacksmith', 'siegeWorkshop', 'university', 'generalsHall', 'market', 'healing']); tc.tag = 'tc';
      army(g, 0, [['heavyInf', 8], ['shieldBearer', 5], ['crossbow', 8], ['cavalry', 6], ['heavyCav', 3], ['catapult', 2], ['ram', 2], ['medic', 3]], s.x + 6, s.y - 9);
      const e = g.map.starts[1]; base(g, 1, e, 14, ['barracks', 'archery', 'stable', 'blacksmith', 'siegeWorkshop', 'university', 'generalsHall']);
      fortress(g, 1, Math.round(e.x), Math.round(e.y), 11, { slits: true, ballistae: 6, oil: 4, towers: true, walkway: true });
      for (const b of g.buildings.values()) if (b.owner === 1 && (b.type === 'generalsHall')) b.tag = 'citadel';
      const k = g.addBuilding('keep', 1, Math.round(e.x) - 1, Math.round(e.y) - 1, true); k.tag = 'citadel';
      for (const [dx, dy] of [[-6, -6], [5, -6], [-6, 5], [5, 5]]) { const t = g.addBuilding('archerTower', 1, Math.round(e.x) + dx, Math.round(e.y) + dy, true); t.tag = 'tower'; }
      army(g, 1, [['heavyInf', 10], ['crossbow', 8], ['shieldBearer', 6], ['cavalry', 5], ['catapult', 2]], e.x, e.y + 7);
      const a = g.map.starts[2]; base(g, 2, a, 4); // allied staging camp
      zone(g, 'bridge', 'The Old Bridge', 42, 42, 'resources');
      at(g, 900, g => { army(g, 2, [['heavyCav', 6], ['cavalry', 8], ['crossbow', 10], ['ram', 3]], a.x, a.y, { x: e.x, y: e.y }); g.msg('Crown reinforcements have arrived and march on the Citadel!', 'good'); });
      for (const t of [300, 600, 840]) at(g, t, g => wave(g, 1, [['heavyInf', 7], ['crossbow', 5], ['cavalry', 4], ['ram', 2]], e.x - 8, e.y + 12, s.x, s.y, 'The Dread Legion launches an assault on your camp!', ds));
    },
  },
];
export function buildMissionGame(m: Mission, diff: 0 | 1 | 2, historicalFlags: Record<string, number> = {}): Game {
  const ds = [0.75, 1, 1.35][diff];
  const players: PlayerSetup[] = [{ name: 'Your Kingdom', color: BLUE, team: 0, res: scaleRes(m.res, diff), age: m.startAge, techs: m.techs }];
  for (const o of m.others) players.push({ name: o.name, color: o.color, team: o.team, ai: ai(o, diff), res: scaleRes(o.res || { food: 400, wood: 400, stone: 200, gold: 200 }, o.team === 1 ? 1 : 1), age: o.age ?? m.startAge, techs: [] });
  const g = new Game({ map: m.map, players, mode: 'campaign', difficulty: diff, defaultStart: false, label: m.title, historicalFlags });
  m.setup(g, ds);
  g.scenario = makeScenario(m, g);
  g.recalcPop();
  for (const p of g.players) p.mods.popBonus = Math.max(0, p.popUsed + 20 - p.popCap);
  g.recalcPop();
  return g;
}

function makeScenario(m: Mission, g: Game): Scenario {
  const objs: Objective[] = m.objectives.map(o => ({ id: o.id, text: o.text, optional: !!o.optional, done: false, failed: false, progress: 0, goal: 1 }));
  const init: Record<string, number> = {};
  m.objectives.forEach(o => {
    if (o.k === 'destroy') init[o.id] = [...g.buildings.values()].filter(b => b.tag === o.tag && b.team !== 0).length;
    if (o.k === 'destroyAll') init[o.id] = [...g.buildings.values()].filter(b => b.team !== 0 && b.type !== 'wall').length;
    if (o.k === 'protect') init[o.id] = [...g.buildings.values()].filter(b => b.tag === o.tag).length;
  });
  let acc = 0, won = false;
  const sc: Scenario = {
    objectives: objs, flags: { ...g.historicalFlags },
    update(g, dt) {
      acc += dt; if (acc < 0.5 || won) return; acc = 0;
      const p = g.players[0];
      m.objectives.forEach((o, i) => {
        const ob = objs[i]; if (ob.done || ob.failed) return;
        let pr = 0, goal = 1;
        switch (o.k) {
          case 'gather': pr = p.stats.gathered[o.res]; goal = o.n; break;
          case 'build': pr = [...g.buildings.values()].filter(b => b.owner === 0 && b.built && b.type === o.type).length; goal = o.n; break;
          case 'survive': pr = g.time; goal = o.n; break;
          case 'kills': pr = p.stats.kills; goal = o.n; break;
          case 'destroy': { const left = [...g.buildings.values()].filter(b => b.tag === o.tag && b.team !== 0).length; goal = Math.max(1, init[o.id]); pr = goal - left; break; }
          case 'destroyAll': { const left = [...g.buildings.values()].filter(b => b.team !== 0 && b.type !== 'wall').length; goal = Math.max(1, init[o.id]); pr = goal - left; break; }
          case 'protect': { const left = [...g.buildings.values()].filter(b => b.tag === o.tag).length; if (left < init[o.id]) { ob.failed = true; } pr = 0; goal = 1; break; }
          case 'capture': pr = o.zones.filter(z => g.zones.find(zz => zz.id === z)?.owner === 0).length; goal = o.zones.length; break;
          case 'age': pr = p.age; goal = o.n; break;
          case 'pop': pr = p.popUsed; goal = o.n; break;
          case 'army': pr = [...g.units.values()].filter(u => u.owner === 0 && UNITS[u.type].atk > 0 && UNITS[u.type].cls !== 'worker').length; goal = o.n; break;
          case 'general': pr = p.generals.size; goal = o.n; break;
          case 'attach': pr = [...g.buildings.values()].filter(b => b.owner === 0 && b.type === 'wall' && b.attach).length; goal = o.n; break;
          case 'traps': pr = g.traps.filter(t => t.revealed).length; goal = o.n; break;
          case 'unit': pr = [...g.units.values()].filter(u => u.owner === 0 && u.type === o.type).length; goal = o.n; break;
          case 'tech': pr = p.techs.size; goal = o.n; break;
        }
        ob.progress = Math.min(pr, goal); ob.goal = goal;
        if (o.k !== 'protect' && pr >= goal) { ob.done = true; if (!ob.optional) g.msg(`Objective complete: ${ob.text}`, 'good'); else g.msg(`Bonus objective complete: ${ob.text}`, 'good'); }
      });
      for (const ob of objs) if (ob.failed && !ob.optional) { g.result = 'defeat'; g.msg(`Mission failed: ${ob.text}`, 'bad'); return; }
      const prim = objs.filter((o, i) => !o.optional && m.objectives[i].k !== 'protect');
      if (prim.every(o => o.done)) {
        won = true;
        objs.forEach((o, i) => { if (m.objectives[i].k === 'protect' && !o.failed) o.done = true; });
        g.result = 'victory';
      }
    },
  };
  return sc;
}
