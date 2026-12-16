import { BUILDINGS } from './contracts';
import type { Atmosphere, BuildingType, Civilization, Era, PlacedBuilding, Weather, World } from './contracts';

export const ERAS: readonly Era[] = ['camp', 'clan', 'village', 'town'];
export const WEATHER_NAMES: Record<Weather, string> = {
  clear: '晴朗', rain: '降雨', drought: '干旱', fog: '起雾', storm: '风暴', snow: '降雪', blizzard: '暴风雪',
  overcast: '阴天', wind: '强风', heatwave: '热浪', cold: '寒潮', sleet: '雨夹雪', dust: '风沙',
};

export interface Development {
  sustenance: number;
  harvests: number;
  crafts: number;
}

export const ERA_REACH: Record<Era, number> = {
  camp: 27, clan: 41, village: 76, town: 154,
};

export interface WeatherEffect {
  duration: number;
  moistureChange: number;
  moistureStart: number;
  temperature: number;
  humidity: number;
  air: number;
  pace: number;
  windSpeed: number;
  cloudCover: number;
  visibility: number;
  precipitation: 'none' | 'rain' | 'snow' | 'mixed';
}

export const WEATHER_EFFECTS: Record<Weather, WeatherEffect> = {
  clear:    { duration: 86, moistureChange: -.065, moistureStart: 0, temperature:  0, humidity:   0, air:   0, pace: 1,   windSpeed: 9,  cloudCover: 14, visibility: 100, precipitation: 'none' },
  rain:     { duration: 36, moistureChange:   .47, moistureStart:19, temperature: -3, humidity:  29, air:   9, pace: .90, windSpeed: 18, cloudCover: 88, visibility: 64, precipitation: 'rain' },
  drought:  { duration: 42, moistureChange:  -.55, moistureStart:-32,temperature: 10, humidity: -26, air: -18, pace: .88, windSpeed: 17, cloudCover: 8,  visibility: 84, precipitation: 'none' },
  fog:      { duration: 32, moistureChange:  .095, moistureStart: 2, temperature: -4, humidity:  31, air:  -6, pace: .76, windSpeed: 4,  cloudCover: 59, visibility: 24, precipitation: 'none' },
  storm:    { duration: 26, moistureChange:   .67, moistureStart:14, temperature: -7, humidity:  34, air:  11, pace: .72, windSpeed: 57, cloudCover: 99, visibility: 34, precipitation: 'rain' },
  blizzard: { duration: 28, moistureChange:   .72, moistureStart: 0, temperature:-34, humidity:  23, air:   7, pace: .47, windSpeed: 68, cloudCover: 99, visibility: 16, precipitation: 'snow' },
  snow:     { duration: 38, moistureChange:   .36, moistureStart: 0, temperature:-21, humidity:  16, air:  12, pace: .68, windSpeed: 14, cloudCover: 91, visibility: 61, precipitation: 'snow' },
  overcast: { duration: 52, moistureChange: -.024, moistureStart: 0, temperature: -2, humidity:   9, air:  -2, pace: .98, windSpeed: 12, cloudCover: 94, visibility: 91, precipitation: 'none' },
  wind:     { duration: 35, moistureChange:  -.16, moistureStart:-3, temperature: -1, humidity:  -8, air:   9, pace: .82, windSpeed: 43, cloudCover: 42, visibility: 88, precipitation: 'none' },
  heatwave: { duration: 43, moistureChange:  -.39, moistureStart:-10,temperature: 13, humidity: -19, air: -12, pace: .84, windSpeed: 8,  cloudCover: 7,  visibility: 86, precipitation: 'none' },
  cold:     { duration: 39, moistureChange: -.028, moistureStart: 0, temperature:-18, humidity: -11, air:   4, pace: .83, windSpeed: 24, cloudCover: 36, visibility: 94, precipitation: 'none' },
  sleet:    { duration: 31, moistureChange:   .39, moistureStart: 1, temperature:-13, humidity:  25, air:   8, pace: .68, windSpeed: 26, cloudCover: 95, visibility: 43, precipitation: 'mixed' },
  dust:     { duration: 29, moistureChange:   -.30,moistureStart:-5, temperature:  6, humidity: -22, air: -37, pace: .62, windSpeed: 48, cloudCover: 28, visibility: 29, precipitation: 'none' },
};

export const SEASONAL_CLIMATE = {
  spring: { temperature: 0, humidity: 4, wind: 3, cloud: 4 },
  summer: { temperature: 7, humidity: 1, wind: -3, cloud: -3 },
  autumn: { temperature: -2, humidity: -1, wind: 2, cloud: 0 },
  winter: { temperature: -9, humidity: -6, wind: 5, cloud: 6 },
} as const;

export function climateTarget(world: World): Atmosphere {
  const conditions = WEATHER_EFFECTS[world.weather];
  const season = SEASONAL_CLIMATE[world.climate?.season ?? 'spring'];
  const cloud = (world.climate?.cloudCover ?? conditions.cloudCover) / 100;
  const wind = world.climate?.windSpeed ?? conditions.windSpeed;
  const sunWarmth = Math.cos((world.hour - 14) * Math.PI / 12) * (1 - .24 * cloud);
  const woodSmoke = world.placed.filter(building => building.type === 'campfire' || building.type === 'workshop').length;
  const smokeDispersion = Math.min(.9, Math.max(.26, 1 - wind * .014));
  return {
    temperature: 18 + season.temperature + 6.5 * sunWarmth + conditions.temperature,
    humidity: Math.min(100, Math.max(9, 37 + world.ecology.moisture * .28 + conditions.humidity + season.humidity)),
    airQuality: Math.min(100, Math.max(10, 56 + world.ecology.forest * .45 + conditions.air - woodSmoke * 3.2 * smokeDispersion)),
  };
}

export function refreshMilestones(world: World, learned: Development): Era | null {
  const civ = world.civilization;
  const milestone = (label: string, met: boolean) => ({ label, met });
  civ.nextEra = ERAS[ERAS.indexOf(civ.era) + 1] ?? null;
  const has = (type: BuildingType) => world.placed.some(building => building.type === type);
  switch (civ.era) {
    case 'camp':
      civ.milestones = [
        milestone('开垦一块耕地', has('farm')),
        milestone('完成 3 次谷物收获', learned.harvests >= 3),
        milestone('积累 18 点知识', civ.knowledge >= 18),
      ];
      break;
    case 'clan':
      civ.milestones = [
        milestone('建成一座储藏屋', has('storehouse')),
        milestone('建起 3 间住所', world.buildings >= 3),
        milestone('积累 36 点知识', civ.knowledge >= 36),
      ];
      break;
    case 'village':
      civ.milestones = [
        milestone('建成一座工坊', has('workshop')),
        milestone('在工坊完成 4 次制陶或制具', learned.crafts >= 4),
        milestone('建起 5 间住所', world.buildings >= 5),
        milestone('积累 72 点知识', civ.knowledge >= 72),
      ];
      break;
    case 'town':
      civ.milestones = [];
      break;
  }
  return civ.nextEra && civ.milestones.every(item => item.met) ? civ.nextEra : null;
}

export function canAfford(world: World, type: BuildingType): boolean {
  const spec = BUILDINGS[type];
  return ERAS.indexOf(world.civilization.era) >= ERAS.indexOf(spec.era)
    && world.wood >= spec.wood && world.food >= spec.food;
}

export function freshCivilization(era: Era = 'camp', knowledge = 0): Civilization {
  return { era, knowledge, nextEra: null, milestones: [] };
}

export function storageLimit(placed: readonly PlacedBuilding[], resource: 'food' | 'wood', population: number): number {
  const storageHouses = placed.filter(building => building.type === 'storehouse').length;
  return resource === 'food' ? Math.max(70, population * 7) + storageHouses * 55
    : Math.max(64, population * 5) + storageHouses * 36;
}
