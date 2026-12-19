const CK = 'medieval_rts_campaign_v1', SK = 'medieval_rts_skirmish_v1';
export interface MissionRecord { diff: number; bonus: string[]; time: number; plays: number }
export interface CampaignSave { done: Record<string, MissionRecord>; difficulty: 0 | 1 | 2; flags: Record<string, number> }
export interface SkirmishSave { wins: number; losses: number; settings: { size: number; enemies: number; difficulty: 0 | 1 | 2; style: string; age: number; seed: number; river: number; water: number; hills: number; forest: number; fog: boolean; res: number } }

const read = <T,>(k: string, d: T): T => { try { const s = localStorage.getItem(k); return s ? { ...d, ...JSON.parse(s) } : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

export const loadCampaign = (): CampaignSave => read<CampaignSave>(CK, { done: {}, difficulty: 1, flags: {} });
export const saveCampaign = (s: CampaignSave) => write(CK, s);
export function recordMission(id: string, diff: number, bonus: string[], time: number, flags: Record<string, number> = {}) {
  const s = loadCampaign(), prev = s.done[id];
  s.done[id] = { diff: Math.max(diff, prev?.diff ?? 0), bonus: Array.from(new Set([...(prev?.bonus || []), ...bonus])), time: prev ? Math.min(prev.time, time) : time, plays: (prev?.plays || 0) + 1 };
  s.flags = { ...s.flags, ...flags };
  saveCampaign(s); return s;
}
export const resetCampaign = () => saveCampaign({ done: {}, difficulty: 1, flags: {} });
export const loadSkirmish = (): SkirmishSave => read<SkirmishSave>(SK, { wins: 0, losses: 0, settings: { size: 64, enemies: 1, difficulty: 1, style: 'balanced', age: 0, seed: 7, river: 1, water: 0.6, hills: 0.6, forest: 0.8, fog: true, res: 1 } });
export const saveSkirmish = (s: SkirmishSave) => write(SK, s);
