import type { MiraclePower } from './god-powers';
import type { GroundPoint } from './world-systems';

export interface MiracleLoot {
  food: number;
  wood: number;
  water: number;
  object: number;
}

export interface Miracle extends GroundPoint {
  id: string;
  power: MiraclePower;
  radius: number;
  remaining: number; // simulation seconds
  duration: number;
  seenBy: string[];
  targetId?: string;
  loot?: MiracleLoot;
  dropped?: boolean; // Material recovered from a resident, possibly combined with an existing pile.
}
