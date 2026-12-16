export const SEASON_NAMES = {
  spring: '春季', summer: '夏季', autumn: '秋季', winter: '冬季',
} as const;
export type Season = keyof typeof SEASON_NAMES;
export interface ClimateState {
  season: Season;
  seasonDay: number;
  windSpeed: number; // km/h in the simulated world
  windDirection: number; // radians, measured toward the wind's destination
  cloudCover: number; // 0..100
  visibility: number; // 0..100, relative
  snowpack: number; // 0..100, relative
  soilIce: number; // 0..100, relative
}

export const AILMENT_NAMES = {
  chill: '受寒不适', gut: '饮食不适', heat: '热不适', smoke: '烟尘刺激',
} as const;
export type Ailment = keyof typeof AILMENT_NAMES;
export interface Wellbeing {
  hunger: number; // 0 well-fed, 100 extremely hungry
  thirst: number; // 0 hydrated, 100 extremely thirsty
  shelter: number; // 0 exposed, 100 well sheltered
  ailment?: Ailment;
  exposure?: Partial<Record<Ailment, number>>;
  severity: number;
}

export const SKILL_NAMES = {
  foraging: '采集经验', farming: '农耕经验', craft: '工艺经验', care: '照护经验', survival: '野外经验',
} as const;
export type Skill = keyof typeof SKILL_NAMES;
export type Skills = Record<Skill, number>;
export interface Wellness {
  sanitation: number; // 0..100, relative
  cleanWater: number; // ready portions
  preparedMeals: number; // ready portions
  mealSpoilage?: number; // partial portions toward the next ambient spoilage loss
  infirm: number;
}
