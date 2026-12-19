import type { AttachDef, AttachType, BuildingDef, Cost, GeneralDef, TechDef, UnitDef } from './types';

export const AGES = ['Dark Age', 'Feudal Age', 'Castle Age', 'Imperial Age'];
export const AGE_COST: Cost[] = [{}, { food: 400, wood: 120 }, { food: 700, gold: 300 }, { food: 1000, gold: 700, stone: 200 }];
export const AGE_TIME = [0, 40, 55, 70];
export const AGE_REQ_TEXT = ['', 'Any 2 completed buildings besides Town Center & walls', '2 different buildings of: Archery Range, Stable, Blacksmith, Market, Healing Center, Motivation Center', 'University + Blacksmith'];

// ---------- UNITS ----------
type UIn = Partial<UnitDef> & Pick<UnitDef, 'id' | 'name' | 'icon' | 'cls' | 'hp' | 'atk' | 'speed' | 'cost' | 'pop' | 'time' | 'from' | 'age'>;
const U = (d: UIn): UnitDef => ({
  tags: [], armor: 0, pArmor: 0, range: 0, minRange: 0, reload: 1.5, vision: 7, bld: 0.25, wall: 1, vsUnit: 1, bonus: {}, ignore: 0, splash: 0,
  proj: 'arrow', carry: 0, heal: 0, desc: '', role: '', ...d,
});

export const UNITS: Record<string, UnitDef> = {};
const addU = (d: UIn) => { UNITS[d.id] = U(d); };
addU({ id: 'worker', name: 'Worker', icon: '👷', cls: 'worker', tags: ['worker'], hp: 40, atk: 0, speed: 1.7, cost: { food: 50 }, pop: 1, time: 10, from: 'townCenter', age: 0, carry: 10, vision: 6, role: 'Economy', desc: 'Non-combat villager. Gathers, builds and repairs. Never fights.' });
addU({ id: 'lightInf', name: 'Light Infantry', icon: '🗡️', cls: 'infantry', tags: ['infantry', 'light'], hp: 55, atk: 6, pArmor: 1, speed: 1.65, cost: { food: 50, wood: 20 }, pop: 1, time: 14, from: 'barracks', age: 0, reload: 1.2, role: 'Skirmisher', desc: 'Fast, cheap footman.' });
addU({ id: 'spearman', name: 'Spearman', icon: '🔱', cls: 'infantry', tags: ['infantry', 'spear'], hp: 50, atk: 4, pArmor: 2, speed: 1.6, cost: { food: 35, wood: 35 }, pop: 1, time: 14, from: 'barracks', age: 0, reload: 1.3, bonus: { cavalry: 14 }, role: 'Anti-cavalry', desc: '+14 damage against cavalry.' });
addU({ id: 'heavyInf', name: 'Heavy Infantry', icon: '⚔️', cls: 'infantry', tags: ['infantry', 'armored'], hp: 100, atk: 11, armor: 3, pArmor: 3, speed: 1.35, cost: { food: 60, gold: 40 }, pop: 1, time: 20, from: 'barracks', age: 1, reload: 1.5, role: 'Line breaker', desc: 'Armored swordsman.' });
addU({ id: 'shieldBearer', name: 'Large Shield Bearer', icon: '🛡️', cls: 'infantry', tags: ['infantry', 'armored', 'shield'], hp: 130, atk: 5, armor: 4, pArmor: 7, speed: 1.15, cost: { food: 60, wood: 50, gold: 10 }, pop: 1, time: 22, from: 'barracks', age: 1, reload: 1.6, role: 'Protector', desc: 'Allies within 3 tiles take 25% less ranged damage.' });
addU({ id: 'archer', name: 'Archer', icon: '🏹', cls: 'ranged', tags: ['ranged'], hp: 35, atk: 5, speed: 1.6, cost: { wood: 40, gold: 25 }, pop: 1, time: 14, from: 'archery', age: 0, range: 6.5, reload: 1.5, vision: 8, bld: 0.1, role: 'Ranged DPS', desc: 'Long range arrows.' });
addU({ id: 'crossbow', name: 'Crossbowman', icon: '🎯', cls: 'ranged', tags: ['ranged'], hp: 45, atk: 8, speed: 1.5, cost: { wood: 45, gold: 45 }, pop: 1, time: 18, from: 'archery', age: 1, range: 6, reload: 2.3, vision: 8, bld: 0.12, bonus: { armored: 9 }, ignore: 0.6, proj: 'bolt', role: 'Armor piercer', desc: 'Ignores 60% armor, +9 vs armored.' });
addU({ id: 'scout', name: 'Scout', icon: '🐎', cls: 'special', tags: ['cavalry', 'light', 'scout'], hp: 60, atk: 3, pArmor: 1, speed: 3.0, cost: { food: 70 }, pop: 1, time: 14, from: 'stable', age: 1, vision: 12, reload: 1.4, role: 'Recon', desc: 'Huge vision. Detects hidden traps within 6 tiles.' });
addU({ id: 'cavalry', name: 'Cavalry', icon: '🏇', cls: 'cavalry', tags: ['cavalry'], hp: 110, atk: 10, armor: 2, pArmor: 3, speed: 2.3, cost: { food: 70, gold: 45 }, pop: 2, time: 20, from: 'stable', age: 1, reload: 1.5, role: 'Shock', desc: 'Mounted knight.' });
addU({ id: 'lightCav', name: 'Light Cavalry', icon: '🐴', cls: 'cavalry', tags: ['cavalry', 'light'], hp: 75, atk: 7, pArmor: 2, speed: 2.7, cost: { food: 60, wood: 30 }, pop: 1, time: 16, from: 'stable', age: 1, reload: 1.3, bonus: { ranged: 6 }, role: 'Raider', desc: 'Fast. +6 vs ranged units.' });
addU({ id: 'heavyCav', name: 'Heavy Cavalry', icon: '🦄', cls: 'cavalry', tags: ['cavalry', 'armored'], hp: 180, atk: 15, armor: 5, pArmor: 5, speed: 1.95, cost: { food: 90, gold: 80 }, pop: 3, time: 28, from: 'stable', age: 2, req: 'blacksmith', reload: 1.7, role: 'Breakthrough', desc: 'Armored lancer.' });
addU({ id: 'medic', name: 'Medic', icon: '⚕️', cls: 'special', tags: ['support'], hp: 40, atk: 0, speed: 1.6, cost: { food: 60, gold: 40 }, pop: 1, time: 18, from: 'healing', age: 1, range: 3.5, heal: 6, vision: 7, role: 'Healer', desc: 'Heals injured friendly units automatically.' });
addU({ id: 'catapult', name: 'Catapult', icon: '☄️', cls: 'siege', tags: ['siege'], hp: 130, atk: 50, pArmor: 8, speed: 0.85, cost: { wood: 140, gold: 90 }, pop: 3, time: 34, from: 'siegeWorkshop', age: 2, range: 10, minRange: 3, reload: 5, splash: 1.5, bld: 1.3, vsUnit: 0.7, proj: 'stone', vision: 8, role: 'Artillery', desc: 'Long range splash damage vs structures.' });
addU({ id: 'ram', name: 'Battering Ram', icon: '🐏', cls: 'siege', tags: ['siege', 'ram'], hp: 260, atk: 35, armor: 2, pArmor: 14, speed: 1.1, cost: { wood: 150, gold: 50 }, pop: 3, time: 30, from: 'siegeWorkshop', age: 2, reload: 2.2, bld: 3, wall: 1.7, vsUnit: 0.25, role: 'Wall breaker', desc: 'Devastating vs walls, gates and buildings.' });
addU({ id: 'siegeTower', name: 'Siege Tower', icon: '🗼', cls: 'siege', tags: ['siege', 'tower'], hp: 320, atk: 0, armor: 3, pArmor: 9, speed: 0.95, cost: { wood: 180, gold: 70 }, pop: 4, time: 34, from: 'siegeWorkshop', age: 2, carry: 6, role: 'Wall crossing', desc: 'Carries 6 infantry over enemy walls. Tap Unload to disembark.' });

// ---------- GENERALS ----------
export const GENERALS: GeneralDef[] = [
  { id: 'citadel', unit: 'gen_citadel', name: 'The Citadel Defender', icon: '🏰', role: 'Defender', desc: 'Unbreakable defensive commander. Allied heavy infantry and shield bearers near him gain armor and regenerate.', compat: ['heavyInf', 'shieldBearer', 'crossbow'], aura: { r: 8, arm: 2, reg: 1.2 }, ability: { name: 'Hold the Citadel', dur: 15, cd: 70, r: 9, arm: 5, desc: '+5 armor and instantly heal 25% to compatible allies nearby.', special: 'heal25' } },
  { id: 'fox', unit: 'gen_fox', name: 'The Tactician / Fox of War', icon: '🦊', role: 'Tactician', desc: 'Cunning raider. Light units near him move faster and strike harder from ambush.', compat: ['lightInf', 'lightCav', 'scout', 'archer'], aura: { r: 8, spd: 0.12 }, ability: { name: 'Ambush', dur: 10, cd: 60, r: 9, spd: 0.3, atk: 0.4, desc: '+30% speed and +40% damage for light units.' } },
  { id: 'strategist', unit: 'gen_strategist', name: 'The Grand Strategist', icon: '📜', role: 'Strategist', desc: 'Master planner. Ranged units and medics near him get extra range; ability reveals the battlefield.', compat: ['archer', 'crossbow', 'medic', 'scout'], aura: { r: 9, rng: 1, cdr: 0.1 }, ability: { name: 'Grand Plan', dur: 20, cd: 80, r: 10, rng: 1.5, atk: 0.2, desc: 'Reveals a huge area, +20% attack and +1.5 range.', special: 'reveal' } },
  { id: 'vanguard', unit: 'gen_vanguard', name: 'The Ironclad Vanguard', icon: '🐗', role: 'Vanguard', desc: 'Heavily armored spearhead. Heavy troops and cavalry near him hit harder.', compat: ['heavyInf', 'heavyCav', 'cavalry'], aura: { r: 8, atk: 0.12, arm: 1 }, ability: { name: 'Iron Charge', dur: 9, cd: 65, r: 9, spd: 0.35, atk: 0.5, desc: '+35% speed, +50% damage.' } },
  { id: 'phalanx', unit: 'gen_phalanx', name: 'The Phalanx Warden', icon: '🔱', role: 'Warden', desc: 'Pike wall master. Spearmen and shield bearers near him are much sturdier and deal more damage.', compat: ['spearman', 'shieldBearer', 'lightInf'], aura: { r: 8, arm: 2, atk: 0.1 }, ability: { name: 'Pike Wall', dur: 14, cd: 70, r: 9, arm: 4, atk: 0.3, spd: -0.25, desc: '+4 armor, +30% damage, -25% speed.' } },
  { id: 'shadow', unit: 'gen_shadow', name: 'The Shadow Archer', icon: '🌙', role: 'Sniper', desc: 'Legendary marksman. Archers, crossbowmen and scouts near her deal more damage at longer range.', compat: ['archer', 'crossbow', 'scout'], aura: { r: 9, atk: 0.12, rng: 0.8 }, ability: { name: 'Volley of Shadows', dur: 10, cd: 60, r: 10, atk: 0.6, rng: 2, desc: '+60% damage and +2 range for ranged allies.' } },
  { id: 'architect', unit: 'gen_architect', name: 'The Siege Architect', icon: '⚙️', role: 'Engineer', desc: 'Master engineer. Siege units near him hit structures harder and slowly self-repair.', compat: ['catapult', 'ram', 'siegeTower'], aura: { r: 9, bld: 0.2, reg: 2 }, ability: { name: "Engineer's Might", dur: 14, cd: 75, r: 10, bld: 0.5, arm: 3, desc: '+50% structure damage, +3 armor; repairs siege 20%.', special: 'repairSiege' } },
  { id: 'storm', unit: 'gen_storm', name: 'The Storm Marshal', icon: '⚡', role: 'Marshal', desc: 'Lightning cavalry lord. All cavalry near him are faster; his ability strikes foes with lightning.', compat: ['cavalry', 'lightCav', 'heavyCav'], aura: { r: 9, spd: 0.12, atk: 0.08 }, ability: { name: 'Thunder Charge', dur: 10, cd: 65, r: 9, spd: 0.4, atk: 0.3, desc: '+40% speed, +30% damage and lightning stuns nearby foes.', special: 'lightning' } },
];
const GSTAT: Record<string, Partial<UnitDef>> = {
  citadel: { hp: 420, atk: 12, armor: 5, pArmor: 8, speed: 1.4, reload: 1.5 },
  fox: { hp: 260, atk: 11, armor: 1, pArmor: 3, speed: 2.5, reload: 1.1 },
  strategist: { hp: 240, atk: 7, armor: 1, pArmor: 2, speed: 1.7, range: 6, reload: 1.6, tags: ['ranged'] },
  vanguard: { hp: 480, atk: 17, armor: 6, pArmor: 6, speed: 1.9, reload: 1.5 },
  phalanx: { hp: 400, atk: 10, bonus: { cavalry: 14 }, armor: 4, pArmor: 6, speed: 1.35, reload: 1.3 },
  shadow: { hp: 210, atk: 12, armor: 0, pArmor: 2, speed: 1.8, range: 8, reload: 1.3, tags: ['ranged'] },
  architect: { hp: 300, atk: 9, armor: 3, pArmor: 4, speed: 1.4, reload: 1.5 },
  storm: { hp: 340, atk: 15, armor: 3, pArmor: 4, speed: 2.8, reload: 1.3, tags: ['cavalry'] },
};
for (const g of GENERALS) {
  addU({ id: g.unit, gid: g.id, name: g.name.replace('The ', ''), icon: g.icon, cls: 'general', tags: ['general', 'armored', ...(GSTAT[g.id].tags || [])], hp: 300, atk: 10, speed: 1.6, cost: { food: 200, gold: 250 }, pop: 5, time: 50, from: 'generalsHall', age: 2, vision: 9, bld: 0.3, role: g.role, desc: g.desc, ...GSTAT[g.id] } as UIn);
}

// ---------- BUILDINGS ----------
export const BUILDINGS: Record<string, BuildingDef> = {};
type BIn = Partial<BuildingDef> & Pick<BuildingDef, 'id' | 'name' | 'icon' | 'cat' | 'size' | 'hp' | 'cost' | 'time' | 'age' | 'desc'>;
const addB = (d: BIn) => { BUILDINGS[d.id] = { armor: 3, req: [], pop: 0, drop: [], trains: [], techs: [], vision: 6, garrison: 0, ...d }; };
const ALLR: ('food' | 'wood' | 'stone' | 'gold')[] = ['food', 'wood', 'stone', 'gold'];
addB({ id: 'townCenter', name: 'Town Center', icon: '🏛️', cat: 'eco', size: 4, hp: 2400, armor: 5, cost: { wood: 275, stone: 100 }, time: 90, age: 1, pop: 20, drop: ALLR, trains: ['worker'], techs: ['loom', 'wheelbarrow', 'handcart'], vision: 10, garrison: 8, desc: 'Heart of your settlement. Trains workers, advances ages, shelters 8 units and shoots arrows.', atk: { range: 8, min: 0, dmg: 5, reload: 2, arrows: 1, proj: 'arrow', splash: 0 } });
addB({ id: 'house', name: 'House', icon: '🏠', cat: 'eco', size: 2, hp: 450, armor: 1, cost: { wood: 30 }, time: 15, age: 0, pop: 5, desc: '+5 population cap.' });
addB({ id: 'farm', name: 'Farm', icon: '🌾', cat: 'eco', size: 2, hp: 300, armor: 0, cost: { wood: 60 }, time: 12, age: 0, desc: 'Endless food. 3 workers max.' });
addB({ id: 'warehouse', name: 'Warehouse', icon: '📦', cat: 'eco', size: 2, hp: 600, cost: { wood: 70 }, time: 20, age: 0, drop: ALLR, techs: ['surveying', 'masonryCranes'], desc: 'Drop-off point for every resource.' });
addB({ id: 'lumberMill', name: 'Lumber Mill', icon: '🪚', cat: 'eco', size: 2, hp: 600, cost: { wood: 80 }, time: 20, age: 0, drop: ['wood'], techs: ['doubleAxe', 'bowSaw', 'twoManSaw'], desc: 'Wood drop-off and woodcutting techs.' });
addB({ id: 'quarry', name: 'Quarry', icon: '⛏️', cat: 'eco', size: 2, hp: 600, cost: { wood: 80 }, time: 20, age: 0, req: ['lumberMill'], drop: ['stone'], techs: ['stoneMining', 'stoneShaft'], desc: 'Stone drop-off and mining techs.' });
addB({ id: 'goldMine', name: 'Gold Mine', icon: '💰', cat: 'eco', size: 2, hp: 600, cost: { wood: 80 }, time: 20, age: 0, req: ['quarry'], drop: ['gold'], techs: ['goldMining', 'goldShaft'], desc: 'Gold drop-off and mining techs.' });
addB({ id: 'mill', name: 'Mill', icon: '🌬️', cat: 'eco', size: 2, hp: 600, cost: { wood: 80 }, time: 20, age: 0, drop: ['food'], techs: ['horseCollar', 'heavyPlow', 'cropRotation'], desc: 'Food drop-off and farming techs.' });
addB({ id: 'market', name: 'Market', icon: '⚖️', cat: 'eco', size: 3, hp: 900, cost: { wood: 150, gold: 30 }, time: 35, age: 1, req: ['warehouse'], techs: ['coinage', 'banking'], desc: 'Trade resources at changing prices.' });
addB({ id: 'motivation', name: 'Motivation Center', icon: '🎺', cat: 'eco', size: 3, hp: 900, cost: { wood: 140, stone: 80 }, time: 35, age: 1, req: ['market'], techs: ['moraleSongs', 'festival', 'victoryBanners'], desc: 'Workers within 12 tiles gather 20% faster. Activate Rousing Speech for a 30s +40% boost.' });
addB({ id: 'barracks', name: 'Barracks', icon: '⚔️', cat: 'mil', size: 3, hp: 1100, cost: { wood: 150, stone: 30 }, time: 40, age: 0, trains: ['lightInf', 'spearman', 'heavyInf', 'shieldBearer'], techs: ['squires', 'conscription'], desc: 'Trains infantry.' });
addB({ id: 'archery', name: 'Archery Range', icon: '🎯', cat: 'mil', size: 3, hp: 1000, cost: { wood: 150 }, time: 40, age: 1, req: ['barracks'], trains: ['archer', 'crossbow'], techs: ['thumbRing'], desc: 'Trains archers and crossbowmen.' });
addB({ id: 'stable', name: 'Stable', icon: '🐴', cat: 'mil', size: 3, hp: 1000, cost: { wood: 150 }, time: 40, age: 1, req: ['barracks'], trains: ['scout', 'lightCav', 'cavalry', 'heavyCav'], techs: ['husbandry', 'bloodlines'], desc: 'Trains scouts and cavalry.' });
addB({ id: 'siegeWorkshop', name: 'Siege Workshop', icon: '🛠️', cat: 'mil', size: 3, hp: 1200, cost: { wood: 200, stone: 100 }, time: 50, age: 2, req: ['blacksmith'], trains: ['catapult', 'ram', 'siegeTower'], techs: ['capstan'], desc: 'Builds catapults, rams and siege towers.' });
addB({ id: 'blacksmith', name: 'Blacksmith', icon: '🔨', cat: 'mil', size: 3, hp: 1000, cost: { wood: 150, stone: 30 }, time: 40, age: 1, req: ['barracks'], techs: ['forging', 'ironCasting', 'scaleMail', 'chainMail', 'plateMail', 'fletching', 'bodkin', 'bracer', 'paddedArcher', 'scaleBarding', 'chainBarding', 'siegeEngineers', 'reinforcedBolts'], desc: 'Weapon and armor upgrades.' });
addB({ id: 'healing', name: 'Healing Center', icon: '⛑️', cat: 'mil', size: 2, hp: 700, cost: { wood: 120, stone: 40 }, time: 30, age: 1, req: ['barracks'], trains: ['medic'], techs: ['herbalism', 'medicalTraining'], desc: 'Trains medics; heals units within 5 tiles.' });
addB({ id: 'university', name: 'University', icon: '🎓', cat: 'mil', size: 3, hp: 1300, cost: { wood: 200, stone: 150, gold: 100 }, time: 60, age: 2, req: ['blacksmith', 'market'], techs: ['masonry', 'architecture', 'fortifiedWall', 'ballistics', 'murderHoles', 'chemistry', 'treadmill'], desc: 'Advanced research: fortification, ballistics, chemistry.' });
addB({ id: 'generalsHall', name: 'Generals Hall', icon: '👑', cat: 'mil', size: 3, hp: 1500, cost: { wood: 250, stone: 200, gold: 150 }, time: 70, age: 2, req: ['university', 'barracks'], trains: GENERALS.map(g => g.unit), techs: ['commandBanners', 'veteranCommanders'], desc: 'Recruit legendary generals (one of each at a time).' });
addB({ id: 'watchtower', name: 'Watchtower', icon: '🗼', cat: 'def', size: 1, hp: 500, cost: { wood: 60, stone: 30 }, time: 22, age: 0, vision: 14, garrison: 2, techs: ['eagleEyes'], desc: 'Cheap lookout with great vision and a weak bow.', atk: { range: 7, min: 0, dmg: 4, reload: 2, arrows: 1, proj: 'arrow', splash: 0 } });
addB({ id: 'guardTower', name: 'Guard Tower', icon: '🏯', cat: 'def', size: 2, hp: 900, armor: 5, cost: { wood: 50, stone: 120 }, time: 35, age: 1, req: ['barracks'], vision: 9, garrison: 3, techs: ['hoardings'], desc: 'Sturdy tower. Garrison archers to add arrows.', atk: { range: 8, min: 0, dmg: 9, reload: 2, arrows: 1, proj: 'arrow', splash: 0 } });
addB({ id: 'archerTower', name: 'Archer Tower', icon: '🏹', cat: 'def', size: 2, hp: 800, armor: 4, cost: { wood: 100, stone: 100 }, time: 38, age: 1, req: ['archery'], vision: 10, garrison: 5, techs: ['sharpArrows'], desc: 'Rapid fire: 3 arrows per volley at long range.', atk: { range: 10, min: 0, dmg: 5, reload: 2.2, arrows: 3, proj: 'arrow', splash: 0 } });
addB({ id: 'cannonTower', name: 'Cannon Tower', icon: '💣', cat: 'def', size: 2, hp: 1000, armor: 6, cost: { wood: 120, stone: 160, gold: 120 }, time: 50, age: 2, req: ['university'], tech: 'chemistry', vision: 9, garrison: 2, techs: ['heatedShot'], desc: 'Requires Chemistry. Explosive shells vs siege & crowds, min range 3.', atk: { range: 11, min: 3, dmg: 48, reload: 5, arrows: 1, proj: 'cannon', splash: 1.4, bonus: { siege: 40 }, prefer: 'siege' } });
addB({ id: 'beaconTower', name: 'Beacon Tower', icon: '🔥', cat: 'def', size: 1, hp: 450, cost: { wood: 80, stone: 60 }, time: 25, age: 1, vision: 16, techs: ['signalFires'], desc: 'Lights up when enemies approach: alerts idle army within 22 tiles, and buffs nearby towers +20%.' });
addB({ id: 'keep', name: 'Keep', icon: '🏰', cat: 'def', size: 3, hp: 3000, armor: 8, cost: { wood: 250, stone: 350, gold: 100 }, time: 80, age: 2, req: ['blacksmith'], vision: 11, garrison: 10, techs: ['fortifiedKeep'], desc: 'Fortress: 10 garrison, 3 arrows, heals garrisoned units.', atk: { range: 11, min: 0, dmg: 8, reload: 2, arrows: 3, proj: 'arrow', splash: 0 } });
addB({ id: 'wall', name: 'Stone Wall', icon: '🧱', cat: 'wall', size: 1, hp: 800, armor: 8, cost: { stone: 6 }, time: 6, age: 0, desc: 'Wall segment. Select it to add a Gate, Arrow Slit, Walkway, Ballista or Boiling Oil.' });

export const ATTACH: Record<AttachType, AttachDef> = {
  gate: { id: 'gate', name: 'Gate', icon: '🚪', cost: { wood: 60, stone: 20 }, time: 8, req: [], age: 0, desc: 'Friendly units pass automatically; enemies are blocked. Manual Open/Closed control.', range: 0, min: 0, dmg: 0, reload: 0, proj: '', splash: 0, pierce: 0, garrison: 0, hpMult: 0.9 },
  slit: { id: 'slit', name: 'Arrow Slit', icon: '🏹', cost: { wood: 40, stone: 20 }, time: 6, req: ['barracks'], age: 0, desc: 'Fast, weak arrows (range 7) at nearby enemy units.', range: 7, min: 0, dmg: 6, reload: 1.4, proj: 'arrow', splash: 0, pierce: 0, garrison: 0, hpMult: 1 },
  walkway: { id: 'walkway', name: 'Guard Walkway', icon: '🪜', cost: { wood: 40, stone: 40 }, time: 8, req: ['barracks'], age: 0, desc: '+50% wall HP. Station 2 archers/crossbowmen on the wall (+2 range, shielded from direct attack).', range: 0, min: 0, dmg: 0, reload: 0, proj: '', splash: 0, pierce: 0, garrison: 2, hpMult: 1.5 },
  ballista: { id: 'ballista', name: 'Wall Ballista', icon: '🎯', cost: { wood: 120, gold: 60 }, time: 16, req: ['blacksmith'], age: 1, desc: 'Piercing bolt (range 12, hits up to 3 in line). Extra vs siege & cavalry.', range: 12, min: 2, dmg: 40, reload: 4, proj: 'ballista', splash: 0, pierce: 3, garrison: 0, hpMult: 1 },
  oil: { id: 'oil', name: 'Boiling Oil', icon: '🛢️', cost: { wood: 60, stone: 40, gold: 80 }, time: 14, req: ['blacksmith'], age: 1, desc: 'Scalds all enemies at the wall base (range 2.5), ignores armor, burns, ×2 vs siege.', range: 2.5, min: 0, dmg: 28, reload: 6, proj: 'oil', splash: 1.7, pierce: 0, garrison: 0, hpMult: 1 },
};

// ---------- TECHS ----------
export const TECHS: Record<string, TechDef> = {};
const T = (id: string, name: string, icon: string, bld: string, age: number, cost: Cost, time: number, req: string | undefined, eff: [string, number][], desc: string) => { TECHS[id] = { id, name, icon, bld, age, cost, time, req, eff, desc }; };
T('loom', 'Loom', '🧵', 'townCenter', 0, { gold: 50 }, 25, undefined, [['hp.worker', 15]], 'Workers +15 HP.');
T('wheelbarrow', 'Wheelbarrow', '🛒', 'townCenter', 1, { food: 150, wood: 100 }, 35, undefined, [['carry', 5], ['spd.worker', 0.1]], 'Workers carry +5, +10% speed.');
T('handcart', 'Hand Cart', '🛻', 'townCenter', 2, { food: 250, wood: 200 }, 45, 'wheelbarrow', [['carry', 5], ['spd.worker', 0.1]], 'Carry +5 more, +10% speed.');
T('horseCollar', 'Horse Collar', '🐂', 'mill', 0, { food: 80, wood: 60 }, 25, undefined, [['gather.farm', 0.2]], 'Farms +20%.');
T('heavyPlow', 'Heavy Plow', '🚜', 'mill', 1, { food: 150, wood: 100 }, 35, 'horseCollar', [['gather.farm', 0.25]], 'Farms +25%.');
T('cropRotation', 'Crop Rotation', '🌱', 'mill', 2, { food: 300, wood: 200 }, 45, 'heavyPlow', [['gather.farm', 0.3], ['gather.berries', 0.3]], 'Farms and berries +30%.');
T('doubleAxe', 'Double-Bit Axe', '🪓', 'lumberMill', 0, { food: 100, wood: 50 }, 25, undefined, [['gather.wood', 0.2]], 'Wood +20%.');
T('bowSaw', 'Bow Saw', '🪚', 'lumberMill', 1, { food: 150, wood: 100 }, 35, 'doubleAxe', [['gather.wood', 0.25]], 'Wood +25%.');
T('twoManSaw', 'Two-Man Saw', '🪵', 'lumberMill', 2, { food: 250, wood: 150 }, 45, 'bowSaw', [['gather.wood', 0.3]], 'Wood +30%.');
T('stoneMining', 'Stone Mining', '⛏️', 'quarry', 0, { food: 100, wood: 75 }, 25, undefined, [['gather.stone', 0.25]], 'Stone +25%.');
T('stoneShaft', 'Stone Shaft Mining', '🪨', 'quarry', 1, { food: 200, wood: 150 }, 40, 'stoneMining', [['gather.stone', 0.3]], 'Stone +30%.');
T('goldMining', 'Gold Mining', '💰', 'goldMine', 0, { food: 100, wood: 75 }, 25, undefined, [['gather.gold', 0.25]], 'Gold +25%.');
T('goldShaft', 'Gold Shaft Mining', '🪙', 'goldMine', 1, { food: 200, wood: 150 }, 40, 'goldMining', [['gather.gold', 0.3]], 'Gold +30%.');
T('surveying', 'Surveying', '📐', 'warehouse', 0, { food: 100, wood: 100 }, 30, undefined, [['build', 0.25]], 'Construction +25% faster.');
T('masonryCranes', 'Masonry Cranes', '🏗️', 'warehouse', 1, { food: 200, wood: 150 }, 40, 'surveying', [['build', 0.25]], 'Construction +25% faster.');
T('coinage', 'Coinage', '🪙', 'market', 1, { food: 150, gold: 100 }, 35, undefined, [['trade', 0.05]], 'Market fee -5%.');
T('banking', 'Banking', '🏦', 'market', 2, { food: 250, gold: 200 }, 45, 'coinage', [['trade', 0.05]], 'Market fee -5%.');
T('moraleSongs', 'Morale Songs', '🎶', 'motivation', 1, { food: 200, gold: 100 }, 40, undefined, [['dmg.all', 0.08]], 'All units +8% damage.');
T('festival', 'Festival', '🎪', 'motivation', 1, { food: 250, gold: 50 }, 40, undefined, [['gather.all', 0.1]], 'All gathering +10%.');
T('victoryBanners', 'Victory Banners', '🚩', 'motivation', 2, { food: 300, gold: 200 }, 50, 'moraleSongs', [['hp.all', 0.1]], 'All units +10% HP.');
T('squires', 'Squires', '🥾', 'barracks', 0, { food: 100, wood: 50 }, 30, undefined, [['spd.infantry', 0.1]], 'Infantry +10% speed.');
T('conscription', 'Conscription', '📯', 'barracks', 1, { food: 150, gold: 100 }, 40, undefined, [['train', 0.15]], 'Units train 15% faster.');
T('thumbRing', 'Thumb Ring', '💍', 'archery', 1, { food: 150, gold: 100 }, 35, undefined, [['rate.ranged', 0.15]], 'Ranged +15% fire rate.');
T('husbandry', 'Husbandry', '🐎', 'stable', 0, { food: 150 }, 30, undefined, [['spd.cavalry', 0.1]], 'Cavalry +10% speed.');
T('bloodlines', 'Bloodlines', '🧬', 'stable', 1, { food: 200, gold: 100 }, 40, 'husbandry', [['hp.cavalry', 20]], 'Cavalry +20 HP.');
T('capstan', 'Capstan', '⚓', 'siegeWorkshop', 2, { wood: 200, gold: 100 }, 40, undefined, [['spd.siege', 0.15]], 'Siege +15% speed.');
T('forging', 'Forging', '🔥', 'blacksmith', 0, { food: 100, gold: 50 }, 30, undefined, [['atk.infantry', 1]], 'Infantry +1 attack.');
T('ironCasting', 'Iron Casting', '⚒️', 'blacksmith', 1, { food: 200, gold: 120 }, 40, 'forging', [['atk.infantry', 2], ['atk.cavalry', 1]], 'Infantry +2, cavalry +1 attack.');
T('scaleMail', 'Scale Mail Armor', '🥋', 'blacksmith', 0, { food: 100, gold: 50 }, 30, undefined, [['arm.infantry', 1]], 'Infantry +1 armor.');
T('chainMail', 'Chain Mail Armor', '⛓️', 'blacksmith', 1, { food: 200, gold: 100 }, 40, 'scaleMail', [['arm.infantry', 1]], 'Infantry +1 armor.');
T('plateMail', 'Plate Mail Armor', '🛡️', 'blacksmith', 2, { food: 300, gold: 200 }, 50, 'chainMail', [['arm.infantry', 2], ['arm.cavalry', 1]], 'Infantry +2, cavalry +1 armor.');
T('fletching', 'Fletching', '🪶', 'blacksmith', 0, { food: 100, gold: 50 }, 30, undefined, [['atk.ranged', 1], ['rng.ranged', 0.5]], 'Ranged +1 attack, +0.5 range.');
T('bodkin', 'Bodkin Arrow', '➳', 'blacksmith', 1, { food: 200, gold: 100 }, 40, 'fletching', [['atk.ranged', 1], ['rng.ranged', 0.5]], 'Ranged +1 attack, +0.5 range.');
T('bracer', 'Bracer', '🧤', 'blacksmith', 2, { food: 300, gold: 200 }, 50, 'bodkin', [['atk.ranged', 2], ['rng.ranged', 1]], 'Ranged +2 attack, +1 range.');
T('paddedArcher', 'Padded Archer Armor', '🦺', 'blacksmith', 1, { food: 150, gold: 80 }, 35, undefined, [['arm.ranged', 1]], 'Ranged +1 armor.');
T('scaleBarding', 'Scale Barding', '🐴', 'blacksmith', 1, { food: 150, gold: 80 }, 35, undefined, [['arm.cavalry', 1]], 'Cavalry +1 armor.');
T('chainBarding', 'Chain Barding', '🐎', 'blacksmith', 2, { food: 250, gold: 150 }, 45, 'scaleBarding', [['arm.cavalry', 1]], 'Cavalry +1 armor.');
T('siegeEngineers', 'Siege Engineers', '📏', 'blacksmith', 2, { wood: 250, gold: 200 }, 50, undefined, [['atk.siege', 6], ['rng.siege', 1], ['siegeBld', 0.2]], 'Siege +6 attack, +1 range, +20% vs structures.');
T('reinforcedBolts', 'Reinforced Bolts', '🔩', 'blacksmith', 1, { wood: 150, gold: 100 }, 40, undefined, [['attachDmg', 0.25]], 'Wall slits/ballistae +25% damage.');
T('herbalism', 'Herbalism', '🌿', 'healing', 1, { food: 150, gold: 50 }, 30, undefined, [['heal', 0.25]], 'Healing +25%.');
T('medicalTraining', 'Medical Training', '💉', 'healing', 2, { food: 250, gold: 150 }, 45, 'herbalism', [['heal', 0.35]], 'Healing +35%.');
T('masonry', 'Masonry', '🧱', 'university', 1, { food: 150, wood: 100, stone: 100 }, 40, undefined, [['bldHp', 0.15], ['wallHp', 0.15]], 'Buildings +15% HP, walls +15% more.');
T('architecture', 'Architecture', '📐', 'university', 2, { food: 250, wood: 200, stone: 200 }, 50, 'masonry', [['bldHp', 0.15]], 'Buildings +15% HP.');
T('fortifiedWall', 'Fortified Wall', '🏯', 'university', 2, { stone: 300, gold: 100 }, 50, 'masonry', [['wallHp', 0.35]], 'Walls and gates +35% HP.');
T('ballistics', 'Ballistics', '📈', 'university', 2, { wood: 200, gold: 150 }, 45, undefined, [['towerRng', 1], ['attachRng', 1]], 'Towers & wall weapons +1 range.');
T('murderHoles', 'Murder Holes', '🕳️', 'university', 2, { wood: 150, stone: 150, gold: 100 }, 45, undefined, [['oilDmg', 0.4], ['towerMin', 1]], 'Boiling oil +40% damage; towers can hit adjacent foes.');
T('chemistry', 'Chemistry', '⚗️', 'university', 2, { food: 300, gold: 250 }, 55, undefined, [['atk.ranged', 1]], 'Unlocks Cannon Tower. Ranged +1 attack.');
T('treadmill', 'Treadmill Crane', '🎡', 'university', 2, { food: 200, wood: 200 }, 40, undefined, [['build', 0.2]], 'Construction +20% faster.');
T('commandBanners', 'Command Banners', '🏳️', 'generalsHall', 2, { food: 300, gold: 250 }, 50, undefined, [['auraR', 3]], 'General auras +3 radius.');
T('veteranCommanders', 'Veteran Commanders', '🎖️', 'generalsHall', 3, { food: 400, gold: 350 }, 60, 'commandBanners', [['auraM', 0.3]], 'General auras +30% stronger.');
T('hoardings', 'Hoardings', '🪵', 'guardTower', 1, { wood: 100, stone: 100 }, 35, undefined, [['towerHp', 0.25]], 'Towers +25% HP.');
T('sharpArrows', 'Sharpened Arrows', '🏹', 'archerTower', 1, { wood: 100, gold: 100 }, 35, undefined, [['towerDmg', 0.25]], 'Towers & Keep +25% damage.');
T('eagleEyes', 'Eagle Eyes', '🦅', 'watchtower', 0, { wood: 100, gold: 50 }, 30, undefined, [['towerRng', 1], ['towerVis', 2]], 'Towers +1 range and +2 vision.');
T('heatedShot', 'Heated Shot', '🌋', 'cannonTower', 2, { stone: 200, gold: 150 }, 45, undefined, [['cannonDmg', 0.3]], 'Cannon Towers +30% damage.');
T('signalFires', 'Signal Fires', '🔥', 'beaconTower', 1, { wood: 100, stone: 50 }, 30, undefined, [['beacon', 6]], 'Beacon alert radius +6.');
T('fortifiedKeep', 'Fortified Keep', '🏰', 'keep', 2, { stone: 250, gold: 150 }, 50, undefined, [['towerDmg', 0.15], ['bldHp', 0.1]], 'Towers +15% damage, buildings +10% HP.');

export const wallDef = () => BUILDINGS.wall;
export const costStr = (c: Cost) => Object.entries(c).map(([k, v]) => `${v}${({ food: '🌾', wood: '🪵', stone: '🪨', gold: '🪙' } as Record<string, string>)[k]}`).join(' ');
