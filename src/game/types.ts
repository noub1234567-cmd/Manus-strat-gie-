export type Res = 'food' | 'wood' | 'stone' | 'gold';
export type Cost = Partial<Record<Res, number>>;
export const RES: Res[] = ['food', 'wood', 'stone', 'gold'];
export const RES_ICON: Record<Res, string> = { food: '🌾', wood: '🪵', stone: '🪨', gold: '🪙' };

export type UCls = 'worker' | 'infantry' | 'ranged' | 'cavalry' | 'special' | 'siege' | 'general';
export type FormationType = 'none' | 'shield_wall' | 'archer_line' | 'wedge';

export interface FormationConfig {
  speedMultiplier: number; defenseBonus: number; attackBonus: number; spacing: number;
  projectileMitigation: number; flankVulnerability: number; chargeBonus: number;
}

export interface UnitDef {
  id: string; name: string; icon: string; cls: UCls; tags: string[];
  hp: number; atk: number; armor: number; pArmor: number; speed: number; range: number; minRange: number; reload: number;
  cost: Cost; pop: number; time: number; from: string; age: number; req?: string; vision: number;
  bld: number; wall: number; vsUnit: number; bonus: Record<string, number>; ignore: number; splash: number;
  proj: string; carry: number; heal: number; desc: string; role: string; gid?: string;
}

export interface BuildingDef {
  id: string; name: string; icon: string; cat: 'eco' | 'mil' | 'def' | 'wall'; size: number; hp: number; armor: number;
  cost: Cost; time: number; age: number; req: string[]; pop: number; drop: Res[]; trains: string[]; techs: string[];
  vision: number; garrison: number; desc: string; tech?: string;
  atk?: { range: number; min: number; dmg: number; reload: number; arrows: number; proj: string; splash: number; bonus?: Record<string, number>; prefer?: string };
}

export interface TechDef {
  id: string; name: string; icon: string; bld: string; age: number; cost: Cost; time: number; req?: string;
  eff: [string, number][]; desc: string;
}

export interface GeneralDef {
  id: string; unit: string; name: string; icon: string; role: string; desc: string; compat: string[];
  aura: { r: number; spd?: number; atk?: number; arm?: number; rng?: number; bld?: number; reg?: number; rangedRed?: number; cdr?: number };
  ability: { name: string; dur: number; cd: number; r: number; desc: string; spd?: number; atk?: number; arm?: number; rng?: number; bld?: number; special?: string };
}

export type AttachType = 'gate' | 'slit' | 'ballista' | 'walkway' | 'oil';
export interface AttachDef {
  id: AttachType; name: string; icon: string; cost: Cost; time: number; req: string[]; age: number; desc: string;
  range: number; min: number; dmg: number; reload: number; proj: string; splash: number; pierce: number; garrison: number; hpMult: number;
}

export interface Order {
  t: string; x?: number; y?: number; id?: number; r?: number; ax?: number; ay?: number; bx?: number; by?: number; leg?: number; k?: string;
}

export interface Unit {
  id: number; type: string; owner: number; team: number; x: number; y: number; face: number;
  hp: number; maxHp: number; order: Order; path: number[]; pi: number; repathT: number; cd: number;
  ax: number; ay: number; tgt: number; tk: string; carryRes: Res | null; carry: number; gT: number;
  buffs: Record<string, number>; burn: number; stun: number; inside: number; garrison: number[];
  acqT: number; blockB: number; stuckT: number; lx: number; ly: number; flash: number; anim: number;
  aura: { spd: number; atk: number; arm: number; rng: number; bld: number; reg: number; red: number };
  abCd: number; kills: number; goalR: number; lastRes: Res | null; lastResId: number; sx: number; sy: number; moving: boolean;
  formation: FormationType; morale: number; maxMorale: number; isRouting: boolean; facingAngle: number;
  formationSlotOffset?: { x: number; y: number };
}

export interface QItem { kind: 'unit' | 'tech' | 'age' | 'general' | 'upgrade'; id: string; left: number; total: number; cost: Cost; pop: number }

export interface Building {
  id: number; type: string; owner: number; team: number; x: number; y: number; w: number; h: number;
  hp: number; maxHp: number; built: boolean; progress: number; builders: number; bnow: number;
  queue: QItem[]; rally: { x: number; y: number; res?: number } | null; level: number; cd: number;
  garrison: number[]; attach: AttachType | null; attachBuild: { type: AttachType; left: number; total: number } | null;
  attachCd: number; gate: 'auto' | 'open' | 'closed'; flash: number; tag?: string; farmers: number; aim: number; lit: number; stun: number;
}

export interface ResNode { id: number; kind: 'tree' | 'berries' | 'gold' | 'stone'; x: number; y: number; amount: number; max: number; v: number; gatherers: number }
export interface Prop { id: number; kind: string; x: number; y: number; v: number }
export interface Decor { kind: string; x: number; y: number; v: number }
export interface Zone { id: string; name: string; x: number; y: number; r: number; owner: number; prog: number; reward?: string }
export interface Trap { id: number; x: number; y: number; team: number; revealed: boolean; done: boolean }
export interface Proj {
  kind: string; x: number; y: number; sx: number; sy: number; tx: number; ty: number; t: number; dur: number; dmg: number;
  owner: number; team: number; splash: number; pierce: number; tid: number; tk: string; bonus: Record<string, number>; ignore: number; sid?: number;
  fromB: boolean; oil?: boolean; arc: number; atkCls: string; bldM: number; wallM: number; unitM: number; dtype: string;
}
export interface Fx { kind: string; x: number; y: number; t: number; dur: number; text?: string; color?: string; r?: number }

export interface Player {
  id: number; team: number; name: string; color: string; isAI: boolean; res: Record<Res, number>; age: number;
  techs: Set<string>; mods: Record<string, number>; popCap: number; popUsed: number; alive: boolean;
  stats: { gathered: Record<Res, number>; kills: number; lost: number; built: number; trained: number; razed: number };
  ai?: AIState; prices: Record<Res, number>; generals: Set<string>; ageUp: boolean;
}

export interface AIConfig { style: 'balanced' | 'rush' | 'turtle' | 'siege'; level: 0 | 1 | 2; firstAttack: number; wave: number; maxAge: number }
export interface AIState {
  cfg: AIConfig; t: number; thinkT: number; attackT: number; waveN: number; army: number[]; attacking: boolean; targetId: number;
  known: Set<number>; lastDefend: number; nextWave: number; wantWorkers: number; buildT: number; scoutT: number;
}

export interface PlayerSetup { name: string; color: string; team: number; ai?: AIConfig | null; res: Cost; age: number; techs?: string[] }

export interface MapSpec {
  size: number; seed: number; water: number; river: number; hills: number; forest: number; rocks: number;
  starts: { x: number; y: number }[]; biome?: 'temperate' | 'autumn' | 'highland'; ruins?: number; richness?: number;
}
export interface MapData {
  w: number; h: number; terrain: Uint8Array; level: Uint8Array; decor: Decor[]; trees: { x: number; y: number; v: number }[];
  deposits: { kind: 'gold' | 'stone' | 'berries'; x: number; y: number; amount: number }[]; props: { kind: string; x: number; y: number; v: number }[];
  starts: { x: number; y: number }[]; biome: string; landmarks: { x: number; y: number; name: string }[];
}

export const T_DEEP = 0, T_SHALLOW = 1, T_SAND = 2, T_GRASS = 3, T_FOREST = 4, T_HILL = 5, T_ROCK = 6, T_VALLEY = 7, T_MOUNT = 8;
export const BUILDABLE = [false, false, true, true, true, true, false, true, false];
export const WALKABLE = [false, true, true, true, true, true, true, true, false];
