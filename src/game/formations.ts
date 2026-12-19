import type { FormationType, Unit } from './types';

export interface FormationConfig {
  speedMultiplier: number;
  defenseBonus: number;
  attackBonus: number;
  spacing: number;
  projectileMitigation: number;
  flankVulnerability: number;
  chargeBonus: number;
}

export const FORMATIONS: Record<FormationType, FormationConfig> = {
  none: { speedMultiplier: 1, defenseBonus: 0, attackBonus: 0, spacing: 0.9, projectileMitigation: 0, flankVulnerability: 0, chargeBonus: 0 },
  shield_wall: { speedMultiplier: 0.58, defenseBonus: 0.28, attackBonus: 0.04, spacing: 0.72, projectileMitigation: 0.45, flankVulnerability: 0.12, chargeBonus: 0 },
  archer_line: { speedMultiplier: 0.82, defenseBonus: -0.12, attackBonus: 0.12, spacing: 1.45, projectileMitigation: 0, flankVulnerability: 0.18, chargeBonus: 0 },
  wedge: { speedMultiplier: 1.08, defenseBonus: 0.02, attackBonus: 0.14, spacing: 0.95, projectileMitigation: 0, flankVulnerability: 0.28, chargeBonus: 0.24 },
};

export const formationLabel: Record<FormationType, string> = {
  none: 'No formation', shield_wall: 'Shield Wall', archer_line: 'Archer Line', wedge: 'Wedge',
};

export function formationSlots(units: Unit[], cx: number, cy: number, facing: number, formation: FormationType): Map<number, { x: number; y: number }> {
  const out = new Map<number, { x: number; y: number }>();
  const cfg = FORMATIONS[formation];
  const cos = Math.cos(facing), sin = Math.sin(facing);
  const ordered = [...units].sort((a, b) => a.id - b.id);
  ordered.forEach((u, i) => {
    let forward = 0, lateral = 0;
    if (formation === 'shield_wall' || formation === 'archer_line') {
      const cols = Math.max(1, Math.ceil(Math.sqrt(ordered.length) * (formation === 'archer_line' ? 1.8 : 1.3)));
      const row = Math.floor(i / cols), col = i % cols;
      forward = (row - Math.floor(ordered.length / cols) * 0.25) * cfg.spacing;
      lateral = (col - (Math.min(cols, ordered.length - row * cols) - 1) / 2) * cfg.spacing;
    } else if (formation === 'wedge') {
      const row = Math.floor((Math.sqrt(8 * i + 1) - 1) / 2);
      const start = row * (row + 1) / 2;
      lateral = (i - start - row / 2) * cfg.spacing;
      forward = row * cfg.spacing * 0.82;
    } else {
      const cols = Math.max(1, Math.ceil(Math.sqrt(ordered.length)));
      forward = Math.floor(i / cols) * cfg.spacing;
      lateral = (i % cols - (Math.min(cols, ordered.length - Math.floor(i / cols) * cols) - 1) / 2) * cfg.spacing;
    }
    out.set(u.id, { x: cx + cos * forward - sin * lateral, y: cy + sin * forward + cos * lateral });
  });
  return out;
}

export function facingOf(units: Unit[], fallback = 0): number {
  if (!units.length) return fallback;
  const moving = units.filter(u => u.moving);
  const source = moving.length ? moving : units;
  return Math.atan2(source.reduce((s, u) => s + Math.sin(u.face), 0), source.reduce((s, u) => s + Math.cos(u.face), 0));
}

export function directionalMultiplier(attacker: Unit, target: Unit): { damage: number; morale: number; flank: boolean } {
  const angle = Math.atan2(attacker.y - target.y, attacker.x - target.x);
  let delta = Math.abs(Math.atan2(Math.sin(angle - target.face), Math.cos(angle - target.face)));
  const flank = delta > Math.PI * 0.35;
  const rear = delta > Math.PI * 0.65;
  return { damage: rear ? 1.35 : flank ? 1.18 : 1, morale: rear ? 1.6 : flank ? 1.25 : 1, flank };
}
