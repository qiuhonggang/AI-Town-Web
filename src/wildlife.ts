import type { Weather } from './contracts';
import type { Biome } from './world-layout';

export type WildlifeSpecies = 'deer' | 'rabbit' | 'fox' | 'bird';

export const WILDLIFE_ACTION_NAMES = {
  forage: '觅食',
  flee: '逃离危险',
  hunt: '捕猎',
  migrate: '迁往新栖地',
  drink: '寻找饮水',
  shelter: '寻找掩护',
} as const;
export type WildlifeAction = keyof typeof WILDLIFE_ACTION_NAMES;
export type WildlifeCue = 'danger' | 'water' | 'weather' | 'prey' | 'food';

export type WildlifeNeeds = { hunger: number; thirst: number };
export interface WildlifeContext extends WildlifeNeeds {
  species: WildlifeSpecies;
  cue: WildlifeCue;
  weather: Weather;
  observation: string;
  options: { action: WildlifeAction; observation: string }[];
}

export interface WildlifeDecision { action: WildlifeAction; reason: string }
export interface PendingWildlifeDecision { id: string; token: number; context: WildlifeContext }

export const SPECIES_TRAITS: Record<WildlifeSpecies, {
  speed: number; perception: number; migration: number; wind: number; cold: number; heat: number;
  forage: boolean; preferred: readonly Biome[];
}> = {
  deer:   { speed: 1.38, perception: 31, migration: 24, wind: 44, cold: -8, heat: 32, forage: true, preferred: ['woodland','grassland','wetland'] },
  rabbit: { speed: 2.48, perception: 9, migration: 9, wind: 34, cold: -5, heat: 30, forage: true, preferred: ['woodland','grassland','karst'] },
  fox:    { speed: 2.08, perception: 15, migration: 20, wind: 42, cold: -9, heat: 33, forage: false, preferred: ['woodland','grassland','badlands'] },
  bird:   { speed: 4.10, perception: 38, migration: 30, wind: 29, cold: -4, heat: 34, forage: true, preferred: ['woodland','wetland','grassland','coast'] },
};

export function vegetationAvailability(biome: Biome, plants: number, moisture: number) {
  const habitat: Record<Biome, number> = {
    woodland: 1.15, grassland: 1.02, wetland: 1.06, coast: .52, freshwater: .28,
    highland: .61, snowfield: .47, basalt: .41, karst: .56, badlands: .36, desert: .28,
  };
  return Math.min(100, plants * habitat[biome] * (.65 + moisture * .0055));
}
