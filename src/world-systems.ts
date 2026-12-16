import type { Wellness } from './world-realism';
import type { Era } from './contracts';

export const DISASTERS = {
  flood: { name: '洪水', radius: 14, duration: 35, detail: '区域积水，居民可能受困，设施会受损。' },
  fire: { name: '山火', radius: 13, duration: 32, detail: '烧损附近林地与设施，浓烟会影响当地居民。' },
  quake: { name: '地震', radius: 16, duration: 16, detail: '震坏设施，居民可能受伤或需要协助。' },
} as const;
export type DisasterKind = keyof typeof DISASTERS;
export interface GroundPoint { x: number; z: number }
export interface DisasterZone extends GroundPoint {
  id: string;
  kind: DisasterKind;
  radius: number;
  phase: 'active' | 'recovery' | 'resolved';
  endsAt: number; // simulation seconds
  progress: number; // 0..1 within the active phase, 1 in recovery
  damage: number; // remaining repair work, 0..100
}

export type TribeId = 'moss' | 'pine' | 'reed';
export interface TribeSite extends GroundPoint {
  id: TribeId;
  name: string;
  color: number;
}
export interface Tribe extends TribeSite {
  food: number;
  wood: number;
  buildings: number;
  knowledge: number;
  era: Era;
  damage: number; // 0..100 shelter damage
  wellness?: Wellness;
}
export interface TribeRelation {
  left: TribeId;
  right: TribeId;
  tension: number; // 0..100
  trades: number;
  disputes: number;
}
