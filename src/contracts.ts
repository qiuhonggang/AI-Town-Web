import type { ResidentLife } from './life-types';
import type { LineageState } from './lineage';
import type { Community } from './settlements';
import type { Miracle, MiracleLoot } from './miracle-types';
import type { ClimateState, Skills, Wellbeing, Wellness } from './world-realism';
import type { DisasterKind, DisasterZone, GroundPoint, Tribe, TribeId, TribeRelation } from './world-systems';
import type { GodPower, WildlifePower, MiraclePower } from './god-powers';
import type { PendingWildlifeDecision, WildlifeAction, WildlifeDecision, WildlifeNeeds, WildlifeSpecies } from './wildlife';

export type ResidentAction = 'farm' | 'forage' | 'wood' | 'plant' | 'build' | 'rest' | 'fish' | 'craft' | 'evacuate' | 'rescue' | 'rebuild' | 'trade' | 'negotiate' | 'contest' | 'drink' | 'eat' | 'cook' | 'care' | 'clean'
  | 'bond' | 'family' | 'child' | 'collect' | 'settle';
export const ACTION_NAMES: Record<ResidentAction, string> = {
  farm: '耕种', forage: '采集', wood: '伐木', plant: '植树', build: '建造', rest: '休息', fish: '捕鱼', craft: '制作工具',
  evacuate: '撤离', rescue: '救援', rebuild: '重建', trade: '交换物资', negotiate: '协商', contest: '争夺资源',
  bond: '交往', family: '结伴成家', child: '商量养育孩子', collect: '拾取物资', settle: '迁居建村',
  drink: '饮水', eat: '进食', cook: '烹煮', care: '照护', clean: '清理营地',
};
export const ACTIONS = Object.keys(ACTION_NAMES) as ResidentAction[];
export type Species = 'resident' | WildlifeSpecies;
export type Weather = 'clear' | 'rain' | 'drought' | 'fog' | 'storm' | 'snow'
  | 'overcast' | 'wind' | 'heatwave' | 'cold' | 'sleet' | 'dust' | 'blizzard';
export type Intervention = Weather | 'replant';
export type Era = 'camp' | 'clan' | 'village' | 'town';
export const ERA_NAMES: Record<Era, string> = { camp: '远古营地', clan: '农耕部落', village: '定居村落', town: '早期集镇' };
export type BuildingType = 'campfire' | 'farm' | 'storehouse' | 'workshop';
export const BUILDINGS: Record<BuildingType, {name:string; wood:number; food:number; era:Era; size:number; detail:string}> = {
  campfire: {name:'营火', wood:4, food:0, era:'camp', size:1.1, detail:'给居民取暖，寒冷时帮助恢复精力。'},
  farm: {name:'耕地', wood:9, food:3, era:'camp', size:2.5, detail:'让居民开始耕作，收成随水分和气温变化。'},
  storehouse: {name:'储藏屋', wood:13, food:3, era:'clan', size:1.75, detail:'增加可保存的食物和木材。'},
  workshop: {name:'工坊', wood:18, food:5, era:'village', size:2, detail:'让居民制作工具并积累知识。'},
};
export interface PlacedBuilding { id: string; type: BuildingType; x: number; z: number }
export interface Civilization {
  era: Era;
  knowledge: number;
  nextEra: Era | null;
  milestones: { label: string; met: boolean }[];
}
export interface Atmosphere { temperature: number; humidity: number; airQuality: number }
export interface BuildResult { ok: boolean; message: string }
export type GroundTool = { kind: 'build'; type: BuildingType } | { kind: 'wildlife'; power: WildlifePower } | { kind: 'miracle'; power: MiraclePower } | { kind: 'disaster'; disaster: DisasterKind };
export interface ResidentMessage {
  text: string;
  at: number; // elapsed in-game hours
}
export const DAY_SECONDS = 200;
export const DAYS_PER_SEASON = 8;
export const DAYS_PER_YEAR = 4 * DAYS_PER_SEASON;
export const worldHour = (day: number, hour: number) => (day - 1) * 24 + hour;

export interface Actor {
  id: string;
  name: string;
  kind: Species;
  x: number;
  z: number;
  heading: number; // radians, heading 0 faces +Z
  walking: boolean;
  variant: number;
  role?: string;
  tribeId?: TribeId;
  distress?: number; // 0..100; at high levels the resident needs help
  awaitingModel?: boolean;
  life?: ResidentLife;
  carrying?: MiracleLoot;
  wellbeing?: Wellbeing;
  wildlifeNeeds?: WildlifeNeeds;
  wildlifeAction?: WildlifeAction;
  skills?: Skills;
  action?: ResidentAction;
  thought?: string;
  lastActionResult?: ResidentMessage;
  speech?: ResidentMessage & { listenerId: string };
  source?: 'local' | 'model';
  energy?: number;
}
export type EventKind = 'world' | 'resident' | 'ecology' | 'god';
export interface JournalEvent {
  id: number;
  day: number;
  hour: number; // 0..24
  kind: EventKind;
  title: string;
  detail: string;
  actorId?: string;
}
export interface World {
  lineage?: LineageState;
  communities?: Community[];
  miracles?: Miracle[];
  day: number;
  hour: number; // decimal 0..24
  weather: Weather;
  climate: ClimateState;
  wellness: Wellness;
  food: number;
  wood: number;
  buildings: number; // starts at 4, max 7
  civilization: Civilization;
  tribes: Tribe[];
  relations: TribeRelation[];
  disasters: DisasterZone[];
  atmosphere: Atmosphere;
  biosphere: { surfaceWater: number; wildPlants: number; nutrients: number; prey: number; predators: number };
  placed: PlacedBuilding[];
  ecology: { moisture: number; forest: number; fertility: number }; // 0..100
  actors: Actor[];
  journal: JournalEvent[]; // newest first
}
export interface ModelContext {
  age?: number;
  life?: string;
  opportunities?: string;
  socialNeeds?: ResidentLife['needs'];
  proposal?: 'family' | 'child';
  contacts?: Partial<Record<'bond' | 'family' | 'child', string>>;
  actorId?: string;
  era?: Era;
  temperature?: number;
  humidity?: number;
  airQuality?: number;
  ecosystem?: string;
  settlement?: string;
  conditions?: string;
  diplomacy?: string;
  health?: string;
  skills?: string;
  environment?: string;
  knowledge?: string;
  name: string;
  role: string;
  hour: number;
  weather: Weather;
  food: number;
  wood: number;
  forest: number;
  moisture: number;
  energy: number;
  memory: string;
  actions: ResidentAction[];
}
export interface ModelDecision { action: ResidentAction; reason: string; speech?: string }
export interface PendingDecision { id: string; token: number; context: ModelContext }
export interface Simulation {
  readonly world: World;
  step(seconds: number): void;
  intervene(action: Intervention): string;
  setModelDriven(enabled: boolean): void;
  triggerDisaster(kind: DisasterKind, point: GroundPoint): BuildResult;
  checkDisasterPlacement(kind: DisasterKind, point: GroundPoint): string | null;
  usePower(power: GodPower, point?: { x: number; z: number }): BuildResult;
  checkMiraclePlacement(power: MiraclePower, point: GroundPoint): string | null;
  checkWildlifePlacement(power: WildlifePower, x: number, z: number): string | null;
  checkPlacement(type: BuildingType, x: number, z: number): string | null;
  place(type: BuildingType, x: number, z: number): BuildResult;
  nextDecision(): PendingDecision | undefined;
  nextWildlifeDecision(): PendingWildlifeDecision | undefined;
  releaseWildlifeDecision(id: string, token: number): void;
  applyWildlifeDecision(id: string, token: number, decision: WildlifeDecision): boolean;
  releaseDecision(id: string, token: number): void;
  applyDecision(id: string, token: number, decision: ModelDecision): boolean;
  snapshot(): unknown;
}
export interface UIHandlers {
  newMap(): void;
  overview(): void;
  build(type: BuildingType | null): void;
  setSpeed(speed: number): void;
  intervene(action: Intervention): void;
  disaster(kind: DisasterKind | null): void;
  focus(x: number, z: number): void;
  modelSettings(): void;
  power(power: GodPower | null): void;
  select(id: string | null): void;
  zoom(delta: number): void;
  resetCamera(): void;
  follow(id: string | null): void;
}
