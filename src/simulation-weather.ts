import { DAYS_PER_SEASON, type Weather, type World } from './contracts';
import type { ClimateState } from './world-realism';
import { SEASONAL_CLIMATE, WEATHER_EFFECTS } from './simulation-civilization';
import { biomeAt, MAP_EDGE } from './world-layout';
import { groundY } from './world-elevation';
import type { Biome } from './world-layout';

export const WEATHER_MESSAGES: Record<Weather, readonly [title: string, detail: string]> = {
  clear: ['云开见晴', '降水停止，居民出行恢复，河水与土壤随后缓慢失水。'],
  rain: ['降下甘霖', '河水和土壤水分回升，降雨也让空气更清新。'],
  drought: ['旱风吹过河湾', '河水下降，农地失水，捕鱼也变得困难。'],
  fog: ['雾漫河谷', '湿度上升，能见度下降，居民放慢脚步。'],
  storm: ['风暴越过山脊', '水位迅速上涨，露天耕作与捕鱼暂停，居民会考虑避雨。'],
  snow: ['群山开始落雪', '雪先积在地面，等气温回升再融化并补给土壤和河流。'],
  overcast: ['阴云覆盖山谷', '日照变弱，白昼温升和水分蒸发都放缓了。'],
  wind: ['劲风吹过旷野', '风会加快土壤失水，也会吹散一部分营地烟尘。'],
  heatwave: ['热浪滞留河谷', '气温升高，蒸发加快，居民更容易口渴和疲惫。'],
  cold: ['寒潮越过山岭', '气温骤降，地表逐渐冻结，融雪与田间生产放慢。'],
  blizzard: ['暴风雪来袭', '强风卷雪遮蔽视线，积雪与冻土拖慢出行，耕种和捕鱼暂停。'],
  sleet: ['雨雪交加', '液态降水补水，固态降水堆积成雪，冻湿地面拖慢出行。'],
  dust: ['风沙席卷营地', '扬尘降低能见度与空气质量，干风让地表继续失水。'],
};

const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
const TURN = Math.PI * 2;
const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));

interface ClimateFlux {
  melt: number;
  rainFraction: number;
  frost: number;
}

function seasonAt(day: number): { season: ClimateState['season']; seasonDay: number } {
  const days = Math.max(0, Math.floor(day) - 1);
  return { season: SEASONS[Math.floor(days / DAYS_PER_SEASON) % SEASONS.length], seasonDay: days % DAYS_PER_SEASON + 1 };
}

function windDirection(day: number, cloudCover: number): number {
  const yearFraction = ((day - 1) % (DAYS_PER_SEASON * SEASONS.length)) / (DAYS_PER_SEASON * SEASONS.length);
  return (TURN + .84 + yearFraction * 1.55 + Math.sin(day * 1.1 + cloudCover / 80) * .36) % TURN;
}

export function createClimate(day: number, weather: Weather): ClimateState {
  const { season, seasonDay } = seasonAt(day);
  const conditions = WEATHER_EFFECTS[weather];
  const offsets = SEASONAL_CLIMATE[season];
  return {
    season, seasonDay,
    windSpeed: Math.max(0, conditions.windSpeed + offsets.wind),
    windDirection: windDirection(day, conditions.cloudCover),
    cloudCover: clamp(conditions.cloudCover + offsets.cloud),
    visibility: conditions.visibility,
    snowpack: 0,
    soilIce: 0,
  };
}

export function validClimate(value: unknown): value is ClimateState {
  if (!value || typeof value !== 'object') return false;
  const c = value as Partial<ClimateState>;
  const finiteBetween = (input: unknown, from: number, to: number) =>
    typeof input === 'number' && Number.isFinite(input) && input >= from && input <= to;
  return SEASONS.some(season => season === c.season)
    && Number.isInteger(c.seasonDay) && finiteBetween(c.seasonDay, 1, DAYS_PER_SEASON)
    && finiteBetween(c.windSpeed, 0, 150) && finiteBetween(c.windDirection, 0, TURN)
    && [c.cloudCover, c.visibility, c.snowpack, c.soilIce].every(value => finiteBetween(value, 0, 100));
}

// Speeds are km/h. Snow and ice are game reservoirs rather than measurements.
export function updateClimate(world: World, seconds: number): ClimateFlux {
  const state = world.climate;
  const dt = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const { season, seasonDay } = seasonAt(world.day);
  state.season = season;
  state.seasonDay = seasonDay;
  const conditions = WEATHER_EFFECTS[world.weather];
  const offsets = SEASONAL_CLIMATE[season];
  const easing = 1 - Math.exp(-dt * .31);
  state.windSpeed += (Math.max(0, conditions.windSpeed + offsets.wind) - state.windSpeed) * easing;
  state.cloudCover += (clamp(conditions.cloudCover + offsets.cloud) - state.cloudCover) * easing;
  state.visibility += (conditions.visibility - state.visibility) * easing;
  const heading = windDirection(world.day + world.hour / 24, conditions.cloudCover);
  const delta = Math.atan2(Math.sin(heading - state.windDirection), Math.cos(heading - state.windDirection));
  state.windDirection = (TURN + state.windDirection + delta * easing) % TURN;

  const temperature = world.atmosphere.temperature;
  const rainFraction = conditions.precipitation === 'snow' ? 0 : conditions.precipitation === 'mixed'
    ? clamp(.43 + temperature * .045, .2, .7) : 1;
  const solidInput = Math.max(0, conditions.moistureChange) * (1 - rainFraction);
  state.snowpack = clamp(state.snowpack + solidInput * dt);
  const meltRate = temperature > 1.5 && conditions.precipitation !== 'snow'
    ? (.035 + (temperature - 1.5) * .019) * (1 + (conditions.precipitation === 'rain' ? .3 : 0)) : 0;
  const melt = Math.min(state.snowpack, meltRate * dt);
  state.snowpack -= melt;

  const exposure = Math.max(.25, 1 - state.snowpack / 136);
  const freeze = temperature < 0 ? clamp(-temperature * 7) : 0;
  const rate = temperature < 0 ? .037 * exposure : .064;
  const iceEasing = 1 - Math.exp(-dt * rate);
  state.soilIce += (freeze - state.soilIce) * iceEasing;
  return { melt, rainFraction, frost: state.soilIce / 100 };
}

const seasonalWeather: Record<ClimateState['season'], readonly (readonly [Weather, number])[]> = {
  spring: [['clear', 26], ['rain', 24], ['fog', 11], ['overcast', 16], ['wind', 10], ['storm', 8], ['sleet', 5]],
  summer: [['clear', 24], ['rain', 14], ['overcast', 8], ['wind', 12], ['storm', 15], ['heatwave', 15], ['drought', 9], ['dust', 3]],
  autumn: [['clear', 24], ['fog', 18], ['overcast', 16], ['wind', 17], ['rain', 10], ['drought', 5], ['dust', 5], ['cold', 5]],
  winter: [['clear', 19], ['snow', 17], ['blizzard', 5], ['overcast', 16], ['sleet', 15], ['cold', 16], ['wind', 8], ['fog', 4]],
};

export function chooseWeather(world: World, roll: number): Weather {
  const season = seasonAt(world.day).season;
  if (world.weather !== 'clear' && world.weather !== 'overcast') {
    if (world.weather === 'blizzard' && roll < .5) return 'snow';
    if (world.weather === 'storm' && roll < .35) return 'rain';
    if ((world.weather === 'heatwave' || world.weather === 'drought') && world.ecology.moisture < 34 && roll < .23) return 'dust';
    if (world.weather === 'cold' && roll < .28) return 'snow';
    return roll < .66 ? 'clear' : 'overcast';
  }

  const weights = seasonalWeather[season];
  let total = 0;
  const eligible: [Weather, number][] = [];
  for (const [weather, weight] of weights) {
    if (world.weather === weather) continue;
    const humidityBias = weather === 'fog' && world.ecology.moisture > 72 ? 5 : 0;
    const dustBias = weather === 'dust' && world.ecology.moisture < 35 ? 7 : 0;
    const nextWeight = weight + humidityBias + dustBias;
    total += nextWeight;
    eligible.push([weather, nextWeight]);
  }
  let pick = clamp(roll, 0, .99999) * total;
  for (const [weather, weight] of eligible) {
    pick -= weight;
    if (pick < 0) return weather;
  }
  return 'clear';
}


interface MicroclimateBias {
  sun: number;
  night: number;
  humidity: number;
  air: number;
  visibility: number;
  exposure: number;
  cloud: number;
}

const TERRAIN_CLIMATE: Record<Biome, MicroclimateBias> = {
  woodland:   { sun: -1.25, night: .70, humidity:  6, air:  2, visibility: 0, exposure: .65, cloud:  0 },
  grassland:  { sun:   .40, night:-.60, humidity: -2, air:  1, visibility: 2, exposure:1.05, cloud: -1 },
  highland:   { sun:   .05, night: .20, humidity: -2, air:  2, visibility: 1, exposure:1.30, cloud:  2 },
  snowfield:  { sun:  -.35, night: .20, humidity: -2, air:  2, visibility: 1, exposure:1.34, cloud:  3 },
  badlands:   { sun:  1.30, night:-.75, humidity: -5, air: -1, visibility:-1, exposure:1.11, cloud: -1 },
  desert:     { sun:  2.15, night:-1.10,humidity: -8, air: -2, visibility:-2, exposure:1.18, cloud: -2 },
  karst:      { sun:  -.30, night: .35, humidity:  2, air:  1, visibility:-1, exposure: .85, cloud:  0 },
  wetland:    { sun: -1.10, night: .65, humidity:  9, air:  0, visibility:-3, exposure: .81, cloud:  2 },
  coast:      { sun: -1.30, night: .85, humidity:  8, air:  1, visibility:-2, exposure:1.10, cloud:  1 },
  basalt:     { sun:  1.45, night:-.60, humidity: -5, air:  0, visibility: 1, exposure:1.23, cloud: -1 },
  freshwater: { sun: -1.40, night: .90, humidity: 10, air:  1, visibility:-2, exposure:1.08, cloud:  1 },
};

const WEATHER_CELL = 8;
const weatherGridSize = (MAP_EDGE * 2) / WEATHER_CELL + 1;
const microclimateGrid = Array.from({length: weatherGridSize ** 2}, (_, i) => {
  const x = (i % weatherGridSize) * WEATHER_CELL - MAP_EDGE;
  const z = Math.floor(i / weatherGridSize) * WEATHER_CELL - MAP_EDGE;
  return {
    ...TERRAIN_CLIMATE[biomeAt(x, z)],
    elevation: groundY(x, z),
    southAspect: clamp((groundY(x, z - 3) - groundY(x, z + 3)) / 6, -1, 1),
  };
});

function microclimateAt(x: number, z: number) {
  const gx = clamp((x + MAP_EDGE) / WEATHER_CELL, 0, weatherGridSize - 1);
  const gz = clamp((z + MAP_EDGE) / WEATHER_CELL, 0, weatherGridSize - 1);
  const ix = Math.min(Math.floor(gx), weatherGridSize - 2);
  const iz = Math.min(Math.floor(gz), weatherGridSize - 2);
  const base = iz * weatherGridSize + ix;
  const tx = gx - ix, tz = gz - iz;
  const a = microclimateGrid[base], b = microclimateGrid[base + 1];
  const c = microclimateGrid[base + weatherGridSize], d = microclimateGrid[base + weatherGridSize + 1];
  return (key: keyof typeof a) => (a[key] * (1 - tx) + b[key] * tx) * (1 - tz) + (c[key] * (1 - tx) + d[key] * tx) * tz;
}

export interface LocalClimate {
  biome: Biome;
  temperature: number;
  humidity: number;
  airQuality: number;
  visibility: number;
  windSpeed: number;
  cloudCover: number;
}

export function localClimateAt(world: World, x: number, z: number): LocalClimate {
  const biome = biomeAt(x, z);
  const bias = microclimateAt(x, z);
  const climate = world.climate;
  const dustyGround = world.weather === 'dust' && ['desert','badlands','basalt'].includes(biome);
  const fogTrap = climate.visibility < 45 && ['wetland','coast','freshwater'].includes(biome);
  let localSmoke = 0;
  for (const disaster of world.disasters) {
    if (disaster.kind !== 'fire' || disaster.phase !== 'active') continue;
    const range = 1.6 * disaster.radius;
    const dx = x - disaster.x;
    const dz = z - disaster.z;
    if (Math.abs(dx) >= range || Math.abs(dz) >= range) continue;
    localSmoke += 18 * Math.max(0, 1 - Math.hypot(dx, dz) / range);
  }
  const sun = Math.max(0, Math.cos((world.hour - 13) / 24 * TURN));
  const cloudDimming = 1 - climate.cloudCover / 122;
  const sunlight = sun * cloudDimming;
  const cooling = (1 - sun) * cloudDimming;
  const terrainWarmth = (bias('sun') + bias('southAspect') * .90) * sunlight + bias('night') * cooling;
  return {
    biome,
    temperature: world.atmosphere.temperature - bias('elevation') * .0065 + terrainWarmth,
    humidity: clamp(world.atmosphere.humidity + bias('humidity')),
    airQuality: clamp(world.atmosphere.airQuality + bias('air') - (dustyGround ? 8 : 0) - localSmoke),
    visibility: clamp(climate.visibility + bias('visibility') - (fogTrap || dustyGround ? 12 : 0) - localSmoke * .6),
    windSpeed: Math.max(0, climate.windSpeed * bias('exposure')),
    cloudCover: clamp(climate.cloudCover + bias('cloud')),
  };
}
