import { agePopulation, completeLineage, initializeLineage, lineageContext, lineageTarget, resurrectAt, youthAllows } from './lineage';
import { initializeLives, lifeSummary, bond, hydrateLife, updateLives } from './resident-life';
import { buildCommunity, communityContext, communityObstacles, communityOf, communityTarget, completeSettlement, depositCommunity, initializeCommunities, settlementTarget, tickCommunities } from './settlements';
import { checkMiraclePlacement, takeMiracle, deliverMiracle, dropMiracle, validMiracleLoad, collectTarget, harvestMultiplier, initializeMiracles, miracleContext, placeMiracle, tickMiracles } from './miracles';
import { DISASTERS } from './world-systems';
import type { DisasterKind, DisasterZone, TribeId, Tribe } from './world-systems';
import { createDisaster, disasterAt, findEvacuation, findRebuildTarget, findRepairPoint, findRescueTarget, repairDisaster, rescueVictim, startDisaster, tickDisasters } from './simulation-disasters';
import { createTribes, diplomacySummary, refreshTribes, tradeTarget, tribalOutcome } from './simulation-tribes';
import { GOD_POWERS, isWildlifePower } from './god-powers';
import type { GodPower, WildlifePower } from './god-powers';
import { ACTIONS, ACTION_NAMES, BUILDINGS, ERA_NAMES, worldHour, DAY_SECONDS } from './contracts';
import type { Actor, BuildingType, BuildResult, EventKind, Intervention, JournalEvent, ModelDecision, PendingDecision, PlacedBuilding, ResidentAction, Simulation, Species, Weather, World } from './contracts';
import { BIOME_NAMES, BRIDGE_Z, DISTRICTS, FARM, FISH, FOREST, HOMES, INLET, LAKE, MAP_EDGE, MARSH, REPLANT, SQUARE, TARN, TRIBE_SITES, WORLD_SEED, biomeAt, lakeDistance, riverWidth, riverX, tribeHome, waterRisk } from './world-layout';
import { chooseWaypoints, distance, insideHome, landNear, onFoot, spawnOnLand } from './simulation-navigation';
import type { Point } from './simulation-navigation';
import { groundY } from './world-elevation';
import { FOUNDING_RESIDENTS, OUTPOST_PEOPLE, PEOPLE } from './simulation-people';
import { ERA_REACH, ERAS, WEATHER_EFFECTS, WEATHER_NAMES, climateTarget, freshCivilization, refreshMilestones, storageLimit } from './simulation-civilization';
import type { Development } from './simulation-civilization';
import { canPerformWellbeingAction, createSkills, createWellbeing, createWellness, healthActionTarget, healthDescription, healthPace, learnSkill, naturalWaterAt, performWellbeingAction, provideCare, skillDescription, skillFactor, summarizeWellness, updateHealth, wellnessAt } from './simulation-health';
import { chooseWeather, createClimate, localClimateAt, updateClimate, validClimate, WEATHER_MESSAGES } from './simulation-weather';
import { AILMENT_NAMES, SEASON_NAMES, SKILL_NAMES } from './world-realism';
import type { Skill } from './world-realism';
import { SPECIES_TRAITS, vegetationAvailability, WILDLIFE_ACTION_NAMES } from './wildlife';
import type { PendingWildlifeDecision, WildlifeAction, WildlifeCue, WildlifeDecision, WildlifeNeeds } from './wildlife';

const HOUR_PER_SECOND = 24 / DAY_SECONDS;
const WOOD_FOR_HOME = 18;
const FOOD_FOR_HOME = 4;
const MAX_JOURNAL = 72;
const MAX_DECISION_AGE = 100;
const REDECISION_DELAY = 24;
const MODEL_REQUEST_DELAY = 4;
const RESCUE_THRESHOLD = 25;
const MAX_PLACED = 48;
const INITIAL_SHELTERS = 2;
const CARE_RADIUS = 14;
const CARE_REACH = 3;
const BASE_FOOD = 24;
const BASE_WOOD = 15;
const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));

interface Job {
  action: ResidentAction;
  path: Point[];
  remaining: number;
  source: 'local' | 'model';
  reason: string;
  construction?: Construction;
  victimId?: string;
  /** Last known position of the patient, refreshed while the caregiver is en route. */
  patientPosition?: Point;
  disasterId?: string;
  targetId?: string;
  destination?: Point;
  otherId?: TribeId;
  escort?: boolean;
}

type Construction = Omit<PlacedBuilding, 'id'>;

interface PersonState {
  vocation: ResidentAction;
  memory: string;
  job?: Job;
  lastAction?: ResidentAction;
}

interface WildlifePlan {
  action: WildlifeAction;
  goal: Point;
  preyId?: string;
}

interface WildlifeJob extends WildlifePlan {
  startedAt: number;
  checkedAt: number;
}

interface WildlifeState {
  id: string;
  path: Point[];
  wait: number;
  huntReadyAt?: number;
  home?: Point;
  job?: WildlifeJob;
}

interface SavedState {
  version: 4;
  seed: number;
  world: World;
  people: Record<string, PersonState>;
  wildlife: WildlifeState[];
  elapsed: number;
  weatherUntil: number;
  nextJournalId: number;
  rng: number;
  development: Development;
  nextEcologyPulse: number;
}
type PreviousWorld = Omit<World, 'climate' | 'wellness'> & Partial<Pick<World, 'climate' | 'wellness'>>;
type PreviousState = Omit<SavedState, 'version' | 'world'> & { version: 2 | 3; world: PreviousWorld };
type LegacyState = Omit<SavedState, 'version' | 'world' | 'development' | 'nextEcologyPulse'> & {
  version: 1;
  world: Omit<PreviousWorld, 'civilization' | 'atmosphere' | 'placed' | 'biosphere'>;
};

const JOB_SECONDS: Record<ResidentAction, number> = {
  farm: 4.2, forage: 4, wood: 5.2, plant: 5.6, build: 7, rest: 7, fish: 4.8, craft: 6.5,
  evacuate: .4, rescue: .65, rebuild: 5.4, trade: 2.6, negotiate: 2.4, contest: 3.0,
  bond: 3.4, family: 5, child: 4.6, collect: 2.2, settle: 6,
  drink: 1.6, eat: 2.4, cook: 4.5, clean: 4.7, care: 3.6,
};

function seedOffset(index: number): number {
  let value = WORLD_SEED ^ Math.imul(index + 1, 0x9e3779b1);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) >>> 0) / 0x100000000 - 0.5;
}

function landStart(x: number, z: number, index: number, buildings = INITIAL_SHELTERS): Point {
  return spawnOnLand({ x: x + seedOffset(index) * 1.4, z: z + seedOffset(index + 20) * 1.4 }, buildings);
}

const RESIDENT_START = [
  [SQUARE[0] + 4.1, SQUARE[1] + 5.4],
  [riverX(BRIDGE_Z) + 5.8, BRIDGE_Z + 0.1],
  [SQUARE[0] + 3.6, SQUARE[1] + 1.4],
  [SQUARE[0] + 0.3, SQUARE[1] + 2.3],
  [FISH[0] + 2, FISH[1] + 0.2],
  [SQUARE[0] + 3.2, SQUARE[1] + 5.4],
  [FARM[0] - 2.4, FARM[1] - 1.3],
  [REPLANT[0] - 2.1, REPLANT[1] + 2.6],
  [SQUARE[0] + 2.1, SQUARE[1] - 2.8],
  [FISH[0] + 2.9, FISH[1] + 2.1],
  [SQUARE[0] - 5.6, SQUARE[1] + 2.8],
  [SQUARE[0] - 1.7, SQUARE[1] + 3.8],
  [FARM[0] - 1.8, FARM[1] + 2.4],
  [REPLANT[0] - 1.2, REPLANT[1] - 2.1],
  [SQUARE[0] + 6.4, SQUARE[1] + 2.3],
  [FISH[0] + 1.5, FISH[1] - 2],
] as const;

function spawnResident(index: number, occupants: readonly Actor[], buildings: number, placed: readonly PlacedBuilding[]): Actor {
  const profile = PEOPLE[index];
  const [x, z] = RESIDENT_START[index];
  const base = landStart(x, z, index, buildings);
  const spacing = [base];
  for (let slot = 0; slot < 24; slot++) {
    const rotation = (slot + index) * 2.399963;
    const distance = 1.15 + slot * .25;
    spacing.push({ x: base.x + Math.cos(rotation) * distance, z: base.z + Math.sin(rotation) * distance });
  }
  const position = spacing.find(candidate =>
    onFoot(candidate, buildings)
    && !occupants.some(actor => distance(actor, candidate) < .67)
    && !placed.some(item => distance(item, candidate) < BUILDINGS[item.type].size)
  ) ?? base;
  return {
    id: profile.id, name: profile.name, kind: 'resident',
    ...position, heading: index * 1.57, walking: false, variant: index, role: profile.role, tribeId: 'moss',
    source: 'local', energy: 76 + (index * 7 % 22),
  };
}

const HOME_WILDLIFE = [
  { id: 'deer-1', x: FOREST[0] - 1.4, z: FOREST[1] - 1.9, kind: 'deer', name: '斑点鹿' },
  { id: 'deer-2', x: REPLANT[0] + 3.2, z: REPLANT[1] - 2.3, kind: 'deer', name: '小鹿' },
  { id: 'rabbit-1', x: FARM[0] + 2.2, z: FARM[1] - 2.3, kind: 'rabbit', name: '灰兔' },
  { id: 'rabbit-2', x: FISH[0] + 2.8, z: FISH[1] + 2.7, kind: 'rabbit', name: '白兔' },
  { id: 'rabbit-3', x: SQUARE[0] + 4.2, z: SQUARE[1] - 9.2, kind: 'rabbit', name: '野兔' },
  { id: 'fox-1', x: riverX(BRIDGE_Z + 4.4) - 6.5, z: BRIDGE_Z + 4.4, kind: 'fox', name: '赤狐' },
  { id: 'bird-1', x: SQUARE[0] - 4, z: SQUARE[1] - 2.6, kind: 'bird', name: '山雀' },
  { id: 'bird-2', x: FARM[0] + 3.6, z: FARM[1] + 6.3, kind: 'bird', name: '山雀' },
] as const;

function regionalWildlife(): { id: string; kind: Species; name: string; x: number; z: number }[] {
  return DISTRICTS.slice(1).flatMap(({ id, position: [x, z] }, index) => {
    const basin = id === 'lake' ? LAKE : id === 'reedmarsh' ? MARSH : id === 'tidal-bay' ? INLET : id === 'glacial-ridge' ? TARN : undefined;
    const px = basin ? basin.center[0] + basin.width + 7 : x;
    const pz = basin ? basin.center[1] : z;
    const biome = biomeAt(px, pz);
    const deerPresent = !['desert','snowfield','coast'].includes(biome) && id !== 'tidal-bay' && id !== 'gold-dunes';
    const birdName = id === 'tidal-bay' ? '海鸥' : basin ? '水鸟' : biome === 'desert' ? '沙雀' : '山雀';
    return [
      ...(deerPresent ? [{ id: `${id}-deer`, x: px, z: pz + 4.4, kind: 'deer' as const, name: '斑点鹿' }] : []),
      { id: `${id}-rabbit`, x: px + 3.9, z: pz + 1, kind: 'rabbit' as const, name: biome === 'snowfield' ? '白兔' : '灰兔' },
      { id: `${id}-bird`, x: basin ? px - 5 : x, z: pz, kind: 'bird' as const, name: birdName },
      ...(index % 2 === 0 && id !== 'tidal-bay' ? [{ id: `${id}-fox`, x: px - 2.3, z: pz + 7.5, kind: 'fox' as const, name: '赤狐' }] : []),
    ];
  });
}

const WILDLIFE = [...HOME_WILDLIFE, ...regionalWildlife()];
const MAX_ACTORS = Math.max(112, PEOPLE.length + OUTPOST_PEOPLE.length + WILDLIFE.length + 36);
function spawnWildlife(index: number): Actor {
  const seed = WILDLIFE[index];
  return { ...seed, ...landStart(seed.x, seed.z, index + 6), heading: index * .86, walking: false, variant: index };
}

const START_FIRE = (): PlacedBuilding => ({
  id: 'campfire-first', type: 'campfire', x: SQUARE[0] - .5, z: SQUARE[1] - .45,
});

function createBiosphere(actors: readonly Actor[]) {
  return {
    surfaceWater: 72, wildPlants: 77, nutrients: 70,
    prey: actors.filter(actor => actor.kind === 'deer' || actor.kind === 'rabbit').length,
    predators: actors.filter(actor => actor.kind === 'fox').length,
  };
}

function createState(): SavedState {
  const placed = [START_FIRE()];
  const residents: Actor[] = [];
  for (let index = 0; index < PEOPLE.length; index++) {
    residents.push(spawnResident(index, residents, INITIAL_SHELTERS, placed));
  }
  const animals: Actor[] = WILDLIFE.map((_, index) => spawnWildlife(index));
  return {
    version: 4, seed: WORLD_SEED,
    world: {
      day: 1, hour: 8.5, weather: 'clear', food: BASE_FOOD + (PEOPLE.length - FOUNDING_RESIDENTS) * 3.2,
      wood: BASE_WOOD + (PEOPLE.length - FOUNDING_RESIDENTS) * 1.2, buildings: INITIAL_SHELTERS,
      ecology: { moisture: 68, forest: 76, fertility: 72 },
      atmosphere: { temperature: 19, humidity: 56, airQuality: 88 },
      climate: createClimate(1, 'clear'), wellness: createWellness(),
      biosphere: createBiosphere(animals),
      civilization: freshCivilization(), placed, tribes: [], relations: [], disasters: [],
      actors: [...residents, ...animals],
      journal: [{ id: 1, day: 1, hour: 8.5, kind: 'world', title: '河湾点起第一堆火',
        detail: `坡地和河岸的 ${residents.length} 位居民在两间草棚旁扎营，先靠采集和捕鱼补粮。等积累了经验，他们就能开垦田地、建房和制具。` }],
    },
    people: Object.fromEntries(PEOPLE.map(person => [person.id, { vocation: person.vocation, memory: person.trait }])),
    wildlife: animals.map((animal, index) => ({ id: animal.id, path: [], wait: index * 0.4 })),
    elapsed: 0, weatherUntil: 86, nextJournalId: 2, rng: (WORLD_SEED ^ 0x30272) >>> 0,
    development: { sustenance: 0, harvests: 0, crafts: 0 }, nextEcologyPulse: 26,
  };
}

const objectRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const finiteProperties = (object: Record<string, unknown>, keys: string[]) => keys.every(key => finite(object[key]));
const positive = (number: unknown): number is number => finite(number) && number >= 0;
const validAction = (value: unknown): value is ResidentAction => ACTIONS.some(action => action === value);
const validPath = (value: unknown) => Array.isArray(value) && value.length <= 60
  && value.every(point => objectRecord(point) && finiteProperties(point, ['x', 'z']));
const validWeather = (value: unknown): value is Weather => typeof value === 'string' && Object.hasOwn(WEATHER_EFFECTS, value);
const validBuilding = (value: unknown): value is BuildingType => typeof value === 'string' && Object.hasOwn(BUILDINGS, value);
const validConstruction = (value: unknown) => objectRecord(value) && validBuilding(value.type)
  && finite(value.x) && finite(value.z) && Math.abs(value.x) <= MAP_EDGE && Math.abs(value.z) <= MAP_EDGE;
const validMessage = (value: unknown) =>
  objectRecord(value) && typeof value.text === 'string' && value.text.length <= 160 && positive(value.at);
const isWildlifeAction = (value: unknown): value is WildlifeAction =>
  typeof value === 'string' && Object.hasOwn(WILDLIFE_ACTION_NAMES, value);
const validWildlifeNeeds = (value: unknown): value is WildlifeNeeds => objectRecord(value)
  && [value.hunger, value.thirst].every(level => positive(level) && level <= 100);
const validSpecies = (value: unknown): value is Species => ['resident', 'deer', 'rabbit', 'fox', 'bird'].includes(String(value));

const validTribeId = (id: unknown): id is TribeId => id === 'moss' || id === 'pine' || id === 'reed';
const validDisaster = (id: unknown): id is DisasterKind => typeof id === 'string' && Object.hasOwn(DISASTERS, id);

function validActors(value: unknown): value is Actor[] {
  if (!Array.isArray(value) || value.length > MAX_ACTORS + 256) return false;
  if (!value.every(actor =>
    objectRecord(actor) && typeof actor.id === 'string' && typeof actor.name === 'string'
    && validSpecies(actor.kind) && finiteProperties(actor, ['x', 'z', 'heading', 'variant'])
    && typeof actor.walking === 'boolean'
    && (actor.action === undefined || validAction(actor.action))
    && (actor.wildlifeAction === undefined || isWildlifeAction(actor.wildlifeAction))
    && (actor.wildlifeNeeds === undefined || validWildlifeNeeds(actor.wildlifeNeeds))
    && (actor.tribeId === undefined || validTribeId(actor.tribeId))
    && (actor.distress === undefined || positive(actor.distress) && actor.distress <= 100)
    && (actor.thought === undefined || typeof actor.thought === 'string')
    && (actor.carrying === undefined || actor.kind === 'resident' && actor.action === 'collect' && validMiracleLoad(actor.carrying))
    && (actor.lastActionResult === undefined || validMessage(actor.lastActionResult))
    && (actor.speech === undefined || objectRecord(actor.speech) && validMessage(actor.speech)
      && typeof actor.speech.listenerId === 'string')
    && (actor.kind !== 'resident' || (typeof actor.role === 'string' && finite(actor.energy)))
  )) return false;
  return new Set(value.map(actor => actor.id)).size === value.length;
}

function validJournal(value: unknown): boolean {
  return Array.isArray(value) && value.length <= MAX_JOURNAL && value.every(event =>
    objectRecord(event) && finiteProperties(event, ['id', 'day', 'hour']) && typeof event.title === 'string'
    && typeof event.detail === 'string' && ['world', 'resident', 'ecology', 'god'].includes(String(event.kind)),
  );
}

function validPersonState(value: unknown): boolean {
  if (!objectRecord(value) || !validAction(value.vocation) || typeof value.memory !== 'string') return false;
  if (value.job === undefined) return true;
  const job = value.job;
  return objectRecord(job) && validAction(job.action) && validPath(job.path) && positive(job.remaining)
    && (job.source === 'local' || job.source === 'model') && typeof job.reason === 'string' && (job.construction === undefined || validConstruction(job.construction))
    && (job.victimId === undefined || typeof job.victimId === 'string')
    && (job.patientPosition === undefined || objectRecord(job.patientPosition) && finiteProperties(job.patientPosition, ['x', 'z']))
    && (job.targetId === undefined || typeof job.targetId === 'string')
    && (job.destination === undefined || objectRecord(job.destination) && finiteProperties(job.destination, ['x','z']))
    && (job.disasterId === undefined || typeof job.disasterId === 'string')
    && (job.otherId === undefined || validTribeId(job.otherId))
    && (job.escort === undefined || typeof job.escort === 'boolean');
}

function isSave(value: unknown): value is SavedState | PreviousState | LegacyState {
  if (!objectRecord(value) || (value.version !== 1 && value.version !== 2 && value.version !== 3 && value.version !== 4) || value.seed !== WORLD_SEED
    || !finiteProperties(value, ['elapsed', 'weatherUntil', 'nextJournalId', 'rng'])) return false;
  const { world, people, wildlife } = value;
  if (!objectRecord(world) || !finiteProperties(world, ['day', 'hour', 'food', 'wood', 'buildings'])
    || !positive(world.hour) || world.hour >= 24 || !positive(world.day) || world.day < 1
    || !positive(world.buildings) || world.buildings < INITIAL_SHELTERS || !Number.isInteger(world.buildings) || world.buildings > 7
    || !positive(world.food) || !positive(world.wood)
    || !validWeather(world.weather)
    || !objectRecord(world.ecology) || !finiteProperties(world.ecology, ['moisture', 'forest', 'fertility'])
    || !validActors(world.actors) || !validJournal(world.journal)) return false;
  const civilization = world.civilization;
  if (value.version !== 1 && (
    !objectRecord(world.atmosphere) || !finiteProperties(world.atmosphere, ['temperature', 'humidity', 'airQuality'])
    || !objectRecord(world.biosphere) || !finiteProperties(world.biosphere, ['surfaceWater', 'wildPlants', 'nutrients', 'prey', 'predators'])
    || !objectRecord(civilization) || !ERAS.some(era => era === civilization.era) || !positive(civilization.knowledge)
    || !Array.isArray(world.placed) || world.placed.length > MAX_PLACED
    || !world.placed.every(building => objectRecord(building) && typeof building.id === 'string' && validConstruction(building))
    || new Set(world.placed.map(building => building.id)).size !== world.placed.length
    || !objectRecord(value.development) || !finiteProperties(value.development, ['sustenance', 'harvests', 'crafts'])
    || !positive(value.nextEcologyPulse)
  )) return false;
  if (world.disasters !== undefined && (!Array.isArray(world.disasters) || !world.disasters.every(zone =>
    objectRecord(zone) && typeof zone.id === 'string' && validDisaster(zone.kind)
    && finiteProperties(zone, ['x','z','radius','endsAt','progress','damage'])
    && ['active','recovery','resolved'].includes(String(zone.phase))))) return false;
  if (world.tribes !== undefined && (!Array.isArray(world.tribes) || world.tribes.length > 3 || !world.tribes.every(tribe =>
    objectRecord(tribe) && validTribeId(tribe.id) && finiteProperties(tribe, ['food','wood','buildings','knowledge','damage','x','z','color'])
    && typeof tribe.name === 'string' && ERAS.some(era => era === tribe.era)))) return false;
  if (world.relations !== undefined && (!Array.isArray(world.relations) || !world.relations.every(relation =>
    objectRecord(relation) && validTribeId(relation.left) && validTribeId(relation.right)
    && finiteProperties(relation, ['tension','trades','disputes'])))) return false;
  if (!objectRecord(people)) return false;
  const residentIds = new Set(world.actors.filter(actor => actor.kind === 'resident').map(actor => actor.id));
  const requiredResidents = value.version >= 3 ? PEOPLE : PEOPLE.slice(0, FOUNDING_RESIDENTS);
  const deceasedIds = new Set<string>();
  if (objectRecord(world.lineage) && Array.isArray(world.lineage.deceased)) {
    for (const entry of world.lineage.deceased) {
      if (!objectRecord(entry) || !objectRecord(entry.actor) || typeof entry.actor.id !== 'string') return false;
      deceasedIds.add(entry.actor.id);
    }
  }
  if (!requiredResidents.every(seed => residentIds.has(seed.id) || deceasedIds.has(seed.id))
    || [...residentIds].some(id => deceasedIds.has(id) || !validPersonState(people[id]))) return false;
  const animalIds = new Set(world.actors.filter(actor => actor.kind !== 'resident').map(actor => actor.id));
  return Array.isArray(wildlife) && wildlife.length === animalIds.size
    && wildlife.every(w => objectRecord(w) && typeof w.id === 'string' && animalIds.delete(w.id) && validPath(w.path) && positive(w.wait)
      && (w.home === undefined || objectRecord(w.home) && finiteProperties(w.home, ['x','z']))
      && (w.huntReadyAt === undefined || positive(w.huntReadyAt))
      && (w.job === undefined || objectRecord(w.job) && isWildlifeAction(w.job.action)
        && objectRecord(w.job.goal) && finiteProperties(w.job.goal, ['x','z'])
        && positive(w.job.startedAt) && positive(w.job.checkedAt)
        && (w.job.preyId === undefined || typeof w.job.preyId === 'string')));
}

function upgradeLegacy(saved: LegacyState): PreviousState {
  const world: World = {
    ...saved.world,
    civilization: freshCivilization('village', 46), tribes: [], disasters: [], relations: [],
    atmosphere: { temperature: 19, humidity: 56, airQuality: 88 },
    climate: createClimate(saved.world.day, saved.world.weather), wellness: createWellness(),
    biosphere: createBiosphere(saved.world.actors),
    placed: [
      START_FIRE(), { id: 'farm-legacy', type: 'farm', x: FARM[0], z: FARM[1] },
      { id: 'stock-legacy', type: 'storehouse', x: SQUARE[0] + 8.5, z: SQUARE[1] + 2.3 },
    ],
  };
  world.atmosphere = climateTarget(world);
  return {
    ...saved, world, version: 2,
    weatherUntil: Math.max(saved.weatherUntil, saved.elapsed + 40),
    development: { sustenance: 12, harvests: 5, crafts: 0 },
    nextEcologyPulse: saved.elapsed + 26,
  };
}

const PREVIOUS_REGIONS = ['lake', 'ridge', 'meadow', 'mesa'];

function loadState(raw: unknown): SavedState | undefined {
  if (!isSave(raw)) return;
  const previous = structuredClone(raw);
  if ('edict' in previous.world) {
    Reflect.deleteProperty(previous.world, 'edict');
    for (const actor of previous.world.actors) {
      if (actor.kind === 'resident' && !actor.action && actor.thought === '护林令生效，我先停下伐木。') {
        delete actor.thought;
      }
    }
  }
  if (previous.version === 4) return previous;
  const saved = previous.version === 1 ? upgradeLegacy(previous) : previous;
  const { world } = saved;
  const present = new Set(world.actors.map(actor => actor.id));

  let arrived = 0;
  PEOPLE.forEach((person, index) => {
    if (present.has(person.id)) return;
    const actor = spawnResident(index, world.actors, world.buildings, world.placed);
    world.actors.push(actor);
    saved.people[actor.id] = { vocation: person.vocation, memory: person.trait };
    arrived++;
  });
  if (arrived) {
    const food = arrived * 2;
    world.food += food;
    world.wood += arrived;
    world.journal.unshift({
      id: saved.nextJournalId++, day: world.day, hour: world.hour, kind: 'world',
      title: '新的居民来到河谷',
      detail: `${arrived} 位居民在河谷定居，随身带来 ${food} 份口粮和 ${arrived} 份木料。`,
    });
    world.journal = world.journal.slice(0, MAX_JOURNAL);
  }

  WILDLIFE.forEach((seed, index) => {
    const knownDistrict = PREVIOUS_REGIONS.some(id => seed.id.startsWith(id + '-'));
    // Old districts already have their own history, including animals lost before the update.
    const oldMap = Math.max(Math.abs(seed.x), Math.abs(seed.z)) < 168;
    if (world.actors.length >= MAX_ACTORS || present.has(seed.id) || previous.version === 3 && oldMap
      || previous.version === 2 && (index < HOME_WILDLIFE.length || knownDistrict)) return;
    const actor = spawnWildlife(index);
    world.actors.push(actor);
    saved.wildlife.push({ id: actor.id, path: [], wait: index * .3 });
  });

  return { ...saved, world: { ...world, climate: createClimate(world.day, world.weather), wellness: createWellness() }, version: 4 };
}

export function createSimulation(save?: unknown): Simulation {
  const loaded = loadState(save);
  const state = loaded ?? createState();
  const world = state.world;
  world.tribes ??= [];
  world.disasters ??= [];
  world.relations ??= [];
  if (!validClimate(world.climate)) world.climate = createClimate(world.day, world.weather);
  createTribes(world);
  initializeOutposts();
  const residents = world.actors.filter(actor => actor.kind === 'resident');
  initializeLives(world);
  initializeLineage(world);
  initializeCommunities(world);
  initializeMiracles(world);
  initializeHealth();
  const rationReserve = Math.max(12, Math.ceil(residents.filter(actor => actor.tribeId === 'moss').length * 1.45));
  const actors = new Map(world.actors.map(actor => [actor.id, actor]));
  let lastSpeechAt = Math.max(-Infinity, ...residents.map(actor => actor.speech?.at ?? -Infinity));
  const decisionOrder: Actor[] = [];
  const rosters = TRIBE_SITES.map(site => residents.filter(actor => actor.tribeId === site.id));
  for (let index = 0; index < Math.max(...rosters.map(roster => roster.length)); index++) {
    for (const roster of rosters) if (roster[index]) decisionOrder.push(roster[index]);
  }
  const pending = new Map<string, {
    token: number;
    issuedAt: number;
    rescueId?: string;
    patientId?: string;
    targets: Partial<Record<ResidentAction, string>>;
    actions: ResidentAction[];
    destination?: Point;
  }>();
  const lastRequest = new Map<string, number>();
  const wildlifePending = new Map<string, {
    token: number; issuedAt: number; cue: WildlifeCue; key: string; choices: Map<WildlifeAction, WildlifePlan>;
  }>();
  const wildlifeLastRequest = new Map<string, { key: string; at: number }>();
  let nextWildlifeScan = 0;
  for (const actor of world.actors) {
    if (actor.kind !== 'resident') actor.awaitingModel = false;
  }
  const escapeRetryAt = new Map<string, number>();
  let nextToken = 0;
  let nextResident = 0;
  let modelDriven = false;

  function initializeHealth() {
    const defaultWellness = createWellness();
    const validWellness = (value: unknown, maxReserve: number) => objectRecord(value)
      && finiteProperties(value, ['sanitation', 'cleanWater', 'preparedMeals', 'infirm'])
      && positive(value.sanitation) && value.sanitation <= 100
      && ['cleanWater', 'preparedMeals', 'infirm'].every(key => positive(value[key]) && value[key] <= maxReserve);
    if (!validWellness(world.wellness, 150)) world.wellness = defaultWellness;
    for (const tribe of world.tribes) {
      if (!validWellness(tribe.wellness, 100)) tribe.wellness = createWellness();
    }
    const profiles = new Map([...PEOPLE, ...OUTPOST_PEOPLE].map(profile => [String(profile.id), profile]));
    for (const actor of residents) {
      const profile = profiles.get(actor.id);
      const person = state.people[actor.id];
      if (profile) {
        actor.role = profile.role;
        person.vocation = profile.vocation;
      }
      const defaults = createSkills(actor.role ?? '居民', person.vocation, actor.variant);
      const skills = actor.skills;
      if (!objectRecord(skills) || (Object.keys(SKILL_NAMES) as Skill[]).some(key => !positive(skills[key]) || skills[key] > 100)) actor.skills = defaults;
      const wellbeing = actor.wellbeing;
      if (!objectRecord(wellbeing) || ['hunger', 'thirst', 'shelter', 'severity'].some(key => !positive(wellbeing[key]) || wellbeing[key] > 100)
        || wellbeing.ailment !== undefined && (typeof wellbeing.ailment !== 'string' || !Object.hasOwn(AILMENT_NAMES, wellbeing.ailment))) {
        actor.wellbeing = createWellbeing(actor.variant);
      } else if (wellbeing.exposure !== undefined && (!objectRecord(wellbeing.exposure)
        || Object.entries(wellbeing.exposure).some(([kind, amount]) => !Object.hasOwn(AILMENT_NAMES, kind) || !positive(amount) || amount > 100))) {
        delete wellbeing.exposure;
      }
    }
    summarizeWellness(world);
  }

  function initializeOutposts() {
    for (const actor of world.actors) if (actor.kind === 'resident') actor.tribeId ??= 'moss';
    const present = new Set(world.actors.map(actor => actor.id));
    let arrivals = 0;
    for (const profile of OUTPOST_PEOPLE) {
      if (present.has(profile.id) || world.lineage?.deceased?.some(entry => entry.actor.id === profile.id)) continue;
      const site = TRIBE_SITES.find(candidate => candidate.id === profile.tribeId)!;
      const index = OUTPOST_PEOPLE.indexOf(profile) % 6;
      const homeCollision = [0,1].map(slot => {
        const [x,z] = tribeHome(site, slot);
        return {x,z,radius:1.65};
      });
      const open = Array.from({length:12}, (_, offset) => {
        const angle = index * Math.PI / 3 + offset * .52;
        const radius = 3 + index % 2 + offset * .23;
        return {x:site.x+Math.cos(angle)*radius,z:site.z+Math.sin(angle)*radius};
      }).find(point => onFoot(point, world.buildings, homeCollision)
        && world.actors.every(actor => distance(actor, point) > .8)) ?? spawnOnLand(site, world.buildings);
      world.actors.push({
        id: profile.id, tribeId: profile.tribeId, name: profile.name, role: profile.role, kind:'resident',
        ...open, heading:index * 1.6, walking:false, variant: PEOPLE.length + OUTPOST_PEOPLE.indexOf(profile),
        source:'local', energy:85 + index % 3 * 4,
      });
      state.people[profile.id] = {vocation:profile.vocation, memory:profile.trait};
      arrivals++;
    }
    for (const site of TRIBE_SITES) {
      if (site.id === 'moss' || world.placed.some(part => part.id === `campfire-${site.id}`)) continue;
      world.placed.push({id:`campfire-${site.id}`,type:'campfire',x:site.x,z:site.z});
    }
    if (arrivals) log('world', '两个部落在远方扎营', `松岭部与芦泽部共有 ${arrivals} 位居民，分别在各自的领地安顿下来。`);
  }

  function tribeOf(id: TribeId = 'moss'): Tribe {
    return world.tribes.find(candidate => candidate.id === id) ?? world.tribes[0];
  }

  function ownerOf(point: Point): TribeId {
    return TRIBE_SITES.reduce((nearest, site) => distance(site, point) < distance(nearest, point) ? site : nearest).id;
  }

  const inventory = (id: TribeId = 'moss') => id === 'moss' ? world : tribeOf(id);
  const tribeEra = (id: TribeId = 'moss') => id === 'moss' ? world.civilization.era : tribeOf(id).era;
  const tribePopulation = (id: TribeId = 'moss') => residents.filter(actor => actor.tribeId === id && !actor.life?.communityId).length;
  const facilities = (id: TribeId = 'moss') => world.placed.filter(item => ownerOf(item) === id);
  const safety = (point: Point) => !disasterAt(world, point) && onFoot(point, world.buildings, obstacles);
  const solidBuildings = () => [
    ...communityObstacles(world),
    ...world.placed.filter(item => item.type === 'storehouse' || item.type === 'workshop')
      .map(item => ({ x: item.x, z: item.z, radius: BUILDINGS[item.type].size * .82 })),
    ...world.tribes.filter(tribe => tribe.id !== 'moss').flatMap(tribe =>
      Array.from({length:tribe.buildings}, (_, index) => {
        const [x,z] = tribeHome(tribe,index);
        return {x,z,radius:1.65};
      })),
  ];
  let obstacles = solidBuildings();
  const travel = (origin: Point, target: Point) => chooseWaypoints(origin, target, world.buildings, obstacles);
  const gain = (resource: 'food' | 'wood', amount: number, id: TribeId = 'moss') => {
    const supplies = inventory(id);
    const stored = Math.max(0, Math.min(amount, storageLimit(facilities(id), resource, tribePopulation(id)) - supplies[resource]));
    supplies[resource] += stored;
    return stored;
  };

  function random(): number {
    state.rng = (Math.imul(state.rng, 1664525) + 1013904223) >>> 0;
    return state.rng / 0x100000000;
  }

  function log(kind: EventKind, title: string, detail: string, actorId?: string) {
    const entry: JournalEvent = {
      id: state.nextJournalId++, day: world.day, hour: world.hour, kind, title, detail,
    };
    if (actorId) entry.actorId = actorId;
    world.journal.unshift(entry);
    if (world.journal.length > MAX_JOURNAL) world.journal.pop();
  }

  const populationHooks = {
    safe: safety,
    log: (title: string, detail: string, id?: string) => log('resident', title, detail, id),
    vocation: (actor: Actor) => state.people[actor.id]?.vocation ?? 'forage',
    mature(actor: Actor, vocation: ResidentAction) {
      state.people[actor.id].vocation = vocation;
      pending.delete(actor.id);
      lastRequest.delete(actor.id);
    },
    add(actor: Actor, vocation: ResidentAction = 'forage') {
      if (actors.has(actor.id)) return;
      actor.energy ??= 80;
      actor.role ??= '孩童';
      actor.wellbeing ??= createWellbeing(actor.variant);
      actor.skills ??= createSkills(actor.role, vocation, actor.variant);
      const life = hydrateLife(actor);
      state.people[actor.id] = { vocation, memory: life.memories[0] ?? life.longMemory };
      actor.awaitingModel = modelDriven;
      actor.walking = false;
      delete actor.action;
      delete actor.source;
      if (!world.actors.includes(actor)) world.actors.push(actor);
      actors.set(actor.id, actor);
      residents.push(actor);
      decisionOrder.push(actor);
    },
    remove(actor: Actor) {
      putDownLoad(actor);
      actors.delete(actor.id);
      pending.delete(actor.id);
      lastRequest.delete(actor.id);
      delete state.people[actor.id];
      for (const list of [residents, decisionOrder, world.actors]) {
        const index = list.indexOf(actor);
        if (index >= 0) list.splice(index, 1);
      }
      nextResident %= Math.max(1, decisionOrder.length);
      for (const other of residents) {
        const job = state.people[other.id].job;
        if (job?.targetId === actor.id || job?.victimId === actor.id) {
          resetJob(other, `得知${actor.name}已经离开人世。`);
        }
      }
    },
  };

  function closest(type: BuildingType, from: Point, id: TribeId = 'moss'): PlacedBuilding | undefined {
    let nearest: PlacedBuilding | undefined;
    for (const item of facilities(id)) {
      if (item.type === type && (!nearest || distance(item, from) < distance(nearest, from))) nearest = item;
    }
    return nearest;
  }

  function updateCivilization() {
    const next = refreshMilestones({ ...world, placed: facilities() }, state.development);
    if (!next || tribeOf().damage >= 53) return;
    world.civilization.era = next;
    refreshMilestones({ ...world, placed: facilities() }, state.development);
    const unlocked = next === 'clan' ? '居民已经掌握农耕，现在可以修筑储藏屋。'
      : next === 'village' ? '粮食有了储备，现在可以建立工坊，学习制陶和工具。'
      : '居民能储备口粮并制作工具，建造范围随聚落发展扩大。';
    log('world', `进入${ERA_NAMES[next]}`, unlocked);
  }

  function placementError({ type, x, z }: Construction, id: TribeId = 'moss'): string | undefined {
    if (!validBuilding(type) || !Number.isFinite(x) || !Number.isFinite(z)) return '选择一个有效的建造位置。';
    const spec = BUILDINGS[type];
    const era = tribeEra(id);
    const supplies = inventory(id);
    const site = tribeOf(id);
    if (ERAS.indexOf(era) < ERAS.indexOf(spec.era)) return `需要进入${ERA_NAMES[spec.era]}才能建造。`;
    if (supplies.wood < spec.wood || supplies.food < spec.food) return `需要 ${spec.wood} 木材${spec.food ? `和 ${spec.food} 粮食` : ''}。`;
    if (world.placed.length >= MAX_PLACED) return '现有设施已达到沙盘上限。';
    if (distance({x,z}, site) > ERA_REACH[era] || ownerOf({x,z}) !== id) return '离聚落太远。文明发展后可以建得更远。';
    if (disasterAt(world, {x,z})) return '灾害仍在持续，暂时无法施工。';
    if (world.communities?.some(c => distance({x,z}, c) < 9 + spec.size)) return '这里已有居民定居，请留出建造空间。';
    if (type === 'farm' && ['desert','snowfield','badlands','karst','coast'].includes(biomeAt(x, z))) {
      return '这片地形缺少适合现有农耕方式的土壤。';
    }
    let low = Infinity, high = -Infinity;
    for (const [dx, dz] of [[0,0],[1,0],[0,1],[-1,0],[0,-1],[.7,.7],[-.7,.7],[.7,-.7],[-.7,-.7]]) {
      const px = x + dx * spec.size, pz = z + dz * spec.size;
      if (Math.max(Math.abs(px), Math.abs(pz)) > MAP_EDGE - 2) return '留出沙盘边缘作为通路。';
      if (waterRisk(px, pz) || Math.abs(px - riverX(pz)) < riverWidth(pz) + .58 || lakeDistance(px, pz) < .13) {
        return '这里太靠近水域，换一处干燥陆地。';
      }
      const elevation = groundY(px, pz);
      low = Math.min(low, elevation);
      high = Math.max(high, elevation);
    }
    if (high - low > .23 + spec.size * .12) return '地面起伏太大，现有建造技术需要更平整的地块。';
    const remoteHome = id !== 'moss' && Array.from({length:7}, (_, index) => {
      const [hx,hz] = tribeHome(site,index);
      return Math.hypot(hx-x,hz-z) < spec.size + 1.8;
    }).some(Boolean);
    if (remoteHome || insideHome({x,z}, HOMES.length, spec.size + .22) || world.placed.some(other =>
      distance(other, {x,z}) < BUILDINGS[other.type].size + spec.size + .7)) {
      return '与房屋或设施太近，需要留出通路。';
    }
    if ((type === 'storehouse' || type === 'workshop') && world.actors.some(actor =>
      actor.kind !== 'bird' && distance(actor, {x,z}) < spec.size + .35)) {
      return '有居民或动物在这里，稍后再建造。';
    }
  }

  function buildFacility(construction: Construction, id: TribeId = 'moss'): BuildResult {
    const error = placementError(construction, id);
    if (error) return { ok: false, message: error };
    const spec = BUILDINGS[construction.type];
    const item = { ...construction, id: `facility-${state.nextJournalId}` };
    const supplies = inventory(id);
    supplies.wood -= spec.wood;
    supplies.food -= spec.food;
    world.placed.push(item);
    obstacles = solidBuildings();
    for (const actor of residents) {
      const job = state.people[actor.id].job;
      const goal = job?.path.at(-1);
      if (job && goal) {
        const urgent = job.action === 'rescue' || job.action === 'evacuate';
        const exclusions = world.disasters.filter(zone => zone.phase === 'active'
          && !(urgent && (distance(zone,actor) <= zone.radius || distance(zone,goal) <= zone.radius)));
        const path = chooseWaypoints(actor, goal, world.buildings, [...obstacles, ...exclusions]);
        if (path.length) job.path = path;
        else resetJob(actor, '原来的路径不再安全，重新观察附近。');
      }
    }
    if (construction.type === 'storehouse' || construction.type === 'workshop') {
      for (const animal of state.wildlife) {
        const actor = actors.get(animal.id);
        const goal = animal.path.at(-1);
        if (goal && actor && actor.kind !== 'bird') animal.path = travel(actor, goal);
      }
    }
    return { ok: true, message: `${spec.name}已建成` };
  }

  function snappedConstruction(type: BuildingType, x: number, z: number): Construction {
    return { type, x: Math.round(x * 2) / 2, z: Math.round(z * 2) / 2 };
  }

  function checkPlacement(type: BuildingType, x: number, z: number): string | null {
    return placementError(snappedConstruction(type, x, z)) ?? null;
  }

  function place(type: BuildingType, x: number, z: number): BuildResult {
    const result = buildFacility(snappedConstruction(type, x, z));
    if (!result.ok) return result;
    log('god', result.message, BUILDINGS[type].detail);
    updateCivilization();
    refreshTribes(world);
    return result;
  }

  function suggestedFacility(id: TribeId = 'moss'): Construction | undefined {
    const era = tribeEra(id);
    const supplies = inventory(id);
    const site = tribeOf(id);
    const knowledge = id === 'moss' ? world.civilization.knowledge : site.knowledge;
    const existing = facilities(id);
    let type: BuildingType | undefined;
    if (era === 'camp' && !existing.some(p => p.type === 'farm')
      && (id === 'moss' ? state.development.sustenance >= 4 && knowledge >= 7 : knowledge >= 5)) type = 'farm';
    if (era === 'clan' && !existing.some(p => p.type === 'storehouse')) type = 'storehouse';
    if (era === 'village' && !existing.some(p => p.type === 'workshop')) type = 'workshop';
    if (!type || supplies.wood < BUILDINGS[type].wood || supplies.food < BUILDINGS[type].food) return;
    const [cx, cz] = id === 'moss'
      ? (type === 'farm' ? FARM : type === 'storehouse' ? [SQUARE[0] + 7.9, SQUARE[1] + 1.7] : [SQUARE[0] + 5, SQUARE[1] - 6.8])
      : [site.x + (type === 'farm' ? 10 : type === 'storehouse' ? -10 : 11), site.z + (type === 'farm' ? 2 : type === 'storehouse' ? 4 : -6)];
    for (const [dx, dz] of [[0,0],[3,0],[0,3],[3,3],[-3,3],[0,-3],[5,2],[4,-4],[-4,-4]]) {
      const item = { type, x: cx + dx, z: cz + dz };
      if (!placementError(item, id)) return item;
    }
  }

  function canBuildHouse(id: TribeId = 'moss'): boolean {
    const supplies = inventory(id);
    const [x,z] = tribeHome(tribeOf(id), supplies.buildings);
    return tribeEra(id) !== 'camp' && supplies.buildings < HOMES.length
      && supplies.wood >= WOOD_FOR_HOME && supplies.food >= FOOD_FOR_HOME && !disasterAt(world,{x,z});
  }

  function rescueTarget(actor: Actor, targetId?: string): Actor | undefined {
    const claimed = new Set<string>();
    for (const [id, person] of Object.entries(state.people)) {
      if (id !== actor.id && person.job?.action === 'rescue' && person.job.victimId) claimed.add(person.job.victimId);
    }
    for (const [id, ticket] of pending) {
      if (id !== actor.id && ticket.rescueId && state.elapsed - ticket.issuedAt <= MAX_DECISION_AGE) claimed.add(ticket.rescueId);
    }
    if (!claimed.size && !targetId) return findRescueTarget(world, actor);
    const people = world.actors.filter(other => !claimed.has(other.id) && (!targetId || other.id === targetId));
    return findRescueTarget({ ...world, actors: people }, actor);
  }

  function careTarget(actor: Actor, targetId?: string): Actor | undefined {
    const claimed = new Set(residents.flatMap(helper => {
      if (helper === actor) return [];
      const job = state.people[helper.id].job;
      return job?.action === 'care' && job.victimId ? [job.victimId] : [];
    }));
    for (const [id, ticket] of pending) {
      if (id !== actor.id && ticket.patientId && state.elapsed - ticket.issuedAt <= MAX_DECISION_AGE) claimed.add(ticket.patientId);
    }
    let nearest: Actor | undefined;
    let best = CARE_RADIUS;
    for (const other of residents) {
      if (other === actor || other.tribeId !== actor.tribeId || claimed.has(other.id) || targetId && other.id !== targetId) continue;
      if (!other.wellbeing?.ailment || other.wellbeing.severity < 12 || disasterAt(world, other) || beingEscorted(other.id)) continue;
      const gap = distance(actor, other);
      if (gap >= best) continue;
      nearest = other;
      best = gap;
    }
    return nearest;
  }

  function workableWater(point: Point): boolean {
    const local = localClimateAt(world, point.x, point.z);
    return world.weather !== 'storm' && world.weather !== 'blizzard' && local.visibility >= 25 && local.windSpeed < 50 && world.climate.soilIce < 86;
  }

  function allowed(actor: Actor): ResidentAction[] {
    const id = actor.tribeId ?? 'moss';
    const community = communityOf(world, actor);
    const supplies = community ?? inventory(id);
    const energy = actor.energy ?? 0;
    const danger = disasterAt(world, actor);
    if (danger) {
      const actions: ResidentAction[] = ['evacuate'];
      if (youthAllows(actor, 'rescue') && energy > 28 && (actor.distress ?? 0) < 64 && rescueTarget(actor)) actions.push('rescue');
      return actions;
    }
    const needs: ResidentAction[] = ['drink','eat'];
    const readyForNeeds = needs.filter(action => usableHealthAction(actor, action));
    const { hunger = 0, thirst = 0 } = actor.wellbeing ?? {};
    const criticalNeeds = thirst >= 85 && readyForNeeds.includes('drink') || hunger >= 88 && readyForNeeds.includes('eat');
    if (energy < 15 || criticalNeeds) return ['rest', ...readyForNeeds];
    const canContact = energy > 37;
    return ACTIONS.filter(action => {
      if (!youthAllows(actor, action)) return false;
      if (community && ['trade','negotiate','contest','rebuild'].includes(action)) return false;
      switch (action) {
        case 'bond':
        case 'family':
        case 'child': return !!lineageTarget(world, actor, action);
        case 'collect': return !!collectTarget(world, actor);
        case 'settle': return energy > 35 && !!settlementTarget(world, actor, safety);
        case 'build': return community ? !!communityTarget(world, actor, action) : !!suggestedFacility(id) || canBuildHouse(id);
        case 'wood':
        case 'plant': {
          const target = targetOf(actor, action);
          const sustainable = action === 'wood' ? world.ecology.forest > 18 : world.ecology.forest < 97;
          return sustainable && !!target && !disasterAt(world, target);
        }
        case 'farm': {
          const target = targetOf(actor,action);
          return world.weather !== 'storm' && world.weather !== 'blizzard' && world.climate.soilIce < 80 && world.ecology.moisture > 8 && !!target && !disasterAt(world,target);
        }
        case 'fish': {
          const target = targetOf(actor, action);
          return !!target && workableWater(target) && !disasterAt(world,target);
        }
        case 'craft': return community ? supplies.wood >= 1 && !!communityTarget(world, actor, action)
          : ERAS.indexOf(tribeEra(id)) >= ERAS.indexOf('village')
          && supplies.wood >= 1 && facilities(id).some(item => item.type === 'workshop');
        case 'drink':
        case 'eat': return readyForNeeds.includes(action);
        case 'cook':
        case 'clean': return usableHealthAction(actor, action);
        case 'care': return energy > 24 && (actor.wellbeing?.severity ?? 0) < 65 && !!careTarget(actor);
        case 'evacuate': return false;
        case 'rescue': return energy > 26 && (actor.distress ?? 0) < 50 && !!rescueTarget(actor);
        case 'rebuild': {
          const zone = findRebuildTarget(world,actor);
          return supplies.wood >= 4 && !!zone && !!findRepairPoint(world,actor,zone,safety);
        }
        case 'trade':
        case 'negotiate':
        case 'contest': {
          const target = canContact && tradeTarget(world,actor,action);
          return !!target && !disasterAt(world,target.point);
        }
        default: {
          const target = targetOf(actor,action);
          return !!target && !disasterAt(world,target);
        }
      }
    });
  }

  function usableHealthAction(actor: Actor, action: ResidentAction): boolean {
    if (action !== 'drink' && action !== 'eat' && action !== 'cook' && action !== 'clean') return false;
    if (action === 'drink' && (actor.life?.age ?? 18) < 6 && wellnessAt(world, actor).cleanWater < 1) return false;
    const point = healthActionTarget(world, actor, action);
    return !!point && !disasterAt(world, point) && canPerformWellbeingAction(world, actor, action);
  }

  function reasonFor(action: ResidentAction): string {
    switch (action) {
      case 'farm': return world.ecology.moisture > 50 ? '泥土还有水分，先给粮仓添些谷物。' : '趁土还没干透，尽量收一些粮食。';
      case 'forage': return world.food < rationReserve ? '粮仓快见底了，我去采能马上吃的浆果。' : '我去林缘看看，熟透的果子不能一直晾着。';
      case 'wood': return '要盖新屋还需要木料，我会留住幼苗。';
      case 'plant': return world.ecology.forest < 58 ? '林冠稀了，先在林缘补一些苗。' : '多种一些树，动物就能有遮蔽的地方。';
      case 'build': return '木料和口粮都够了，可以把这间新屋搭起来。';
      case 'rest': return world.atmosphere.temperature < 7 ? '冷风消耗体力，回营火旁暖暖手。' : world.weather === 'storm' ? '风暴时先回营地歇息。' : '先歇一下，晚些时候还有活要做。';
      case 'fish': return world.biosphere.surfaceWater < 30 ? '河水很浅，我得去更深的钓点。' : '沿河试着下一网，给大家换一点口味。';
      case 'craft': return '用木料做些新工具，把试出来的办法记下来。';
      case 'evacuate': return '先离开危险区域，找一块安全的地方。';
      case 'rescue': return '附近有人需要帮助，我去看看。';
      case 'rebuild': return '等危险过去，就用木料修复受损的地方。';
      case 'trade': return '带着余下的物资去交换。';
      case 'negotiate': return '先说清楚大家各需要什么。';
      case 'contest': return '我要去争取部落需要的份额。';
      case 'drink': return '该补些水了，我先看看营地还有没有备好的洁水。';
      case 'eat': return '肚子开始饿了，回营地取一份口粮。';
      case 'cook': return '营火还在，取一些口粮煮熟，留给接下来回来的人。';
      case 'care': return '有人身体不舒服，我去看看能帮上什么。';
      case 'collect': return '附近有些东西，我去看能不能带回来。';
      case 'bond': return '想找身边的人聊聊。';
      case 'family': return '想和亲近的人商量今后怎么生活。';
      case 'child': return '和伴侣一起考虑家里的生计与养育。';
      case 'settle': return '去看看适合安家的地方。';
      case 'clean': return '营地和取水处需要打理，先攒下几份洁水。';
    }
  }

  function targetOf(actor: Actor, action: ResidentAction, construction?: Construction): Point | undefined {
    const id = actor.tribeId ?? 'moss';
    const site = tribeOf(id);
    const local = id === 'moss';
    if (communityOf(world, actor) && ['rest','forage','farm','plant','wood','fish','build','craft'].includes(action)) {
      return communityTarget(world, actor, action);
    }
    const lane = (actor.variant % 7 - 3) * .44;
    const row = ((actor.variant % 3) - 1) * .33;
    switch (action) {
      case 'farm': {
        const plot = closest('farm', actor, id);
        return plot && { x: plot.x + lane, z: plot.z + .8 + row };
      }
      case 'forage': return local ? { x: REPLANT[0] - .5 + lane, z: REPLANT[1] + 1.4 * row }
        : landNear({ x: site.x + 8 + lane, z: site.z + 7 + row * 2 }, site);
      case 'wood': return local ? { x: FOREST[0] + lane, z: FOREST[1] + 2 * row }
        : landNear({x:site.x +(id === 'pine' ? 11 : 9) + lane,z:site.z - 8 + row*2},site);
      case 'plant': return local ? { x: REPLANT[0] + lane, z: REPLANT[1] + 1.6 + row }
        : landNear({x:site.x + 6 + lane,z:site.z - 8 + row*2},site);
      case 'fish': {
        if (local) return { x: FISH[0] + .45 + row * .6, z: FISH[1] + lane };
        if (id === 'reed') {
          const [cx,cz] = MARSH.center;
          const target = { x: cx + MARSH.width + 1.5 + row, z: cz + lane };
          return landNear(target, site);
        }
        const z = site.z + lane;
        return landNear({x:riverX(z) + riverWidth(z) + .5,z},site);
      }
      case 'build': {
        if (construction) return { x: construction.x + lane * .4, z: construction.z + BUILDINGS[construction.type].size + .57 };
        const [x, z] = tribeHome(site, inventory(id).buildings);
        return { x, z: z + 1.9 + lane * .2 };
      }
      case 'rest': {
        if (disasterAt(world, actor)) return {x:actor.x,z:actor.z};
        const fire = closest('campfire', actor, id);
        const center = fire ?? site;
        const angle = actor.variant * 2.399963;
        const radius = 1.3 + (actor.variant % 5) * .23;
        const climate = localClimateAt(world, site.x, site.z);
        const needsCover = climate.temperature > 31 || climate.airQuality < 51 || climate.windSpeed > 40
          || ['rain','sleet','snow','blizzard'].includes(world.weather);
        if (needsCover) {
          const sheltered = Array.from({length: inventory(id).buildings}, (_, slot) => {
            const [x, z] = tribeHome(site, slot);
            return {x: x + lane * .3, z: z + 2.15 + row * .35};
          }).filter(safety).sort((a,b) => distance(a, actor) - distance(b, actor));
          if (sheltered.length) return sheltered[0];
        }
        return { x: center.x + Math.cos(angle) * radius, z: center.z + Math.sin(angle) * radius };
      }
      case 'craft': {
        const shop = closest('workshop', actor, id);
        return shop && { x: shop.x + lane, z: shop.z + BUILDINGS.workshop.size + .2 };
      }
      case 'drink':
      case 'eat':
      case 'cook':
      case 'clean': return healthActionTarget(world, actor, action);
      case 'evacuate': return findEvacuation(world, actor, safety);
      default: return undefined;
    }
  }

  function start(actor: Actor, action: ResidentAction, source: 'local' | 'model', reason: string, targetId?: string, destination?: Point) {
    const id = actor.tribeId ?? 'moss';
    const construction = action === 'build' && !communityOf(world, actor) ? suggestedFacility(id) : undefined;
    const contact = action === 'bond' || action === 'family' || action === 'child'
      ? lineageTarget(world, actor, action, targetId) : undefined;
    const pickup = action === 'collect' ? collectTarget(world, actor, targetId) : undefined;
    const settlement = action === 'settle' ? destination ?? settlementTarget(world, actor, safety) : undefined;
    const victim = action === 'rescue' ? rescueTarget(actor, targetId) : undefined;
    const patient = action === 'care' ? careTarget(actor, targetId) : undefined;
    const zone = action === 'rebuild' ? findRebuildTarget(world, actor) : undefined;
    const meeting = action === 'trade' || action === 'negotiate' || action === 'contest' ? tradeTarget(world, actor, action) : undefined;
    const repairPoint = zone && findRepairPoint(world,actor,zone,safety);
    const goal = contact ?? pickup ?? settlement ?? victim ?? patient ?? repairPoint ?? meeting?.point ?? targetOf(actor, action, construction);
    if (!goal) return false;
    if (!['rescue','evacuate','rest'].includes(action) && disasterAt(world,goal)) return false;
    const urgent = action === 'rescue' || action === 'evacuate';
    const exclusions = world.disasters.filter(zone => zone.phase === 'active'
      && !(urgent && (distance(zone,actor) <= zone.radius || distance(zone,goal) <= zone.radius)));
    const path = chooseWaypoints(actor, goal, world.buildings, [...obstacles, ...exclusions]);
    if (!path.length) return false;
    const person = state.people[actor.id];
    const plan = construction && source === 'local' ? `当前需要${BUILDINGS[construction.type].name}。${BUILDINGS[construction.type].detail}` : reason;
    person.job = { action, source, reason: plan, path, remaining: JOB_SECONDS[action] * (0.90 + random() * 0.2) / skillFactor(actor, action) };
    if (contact || pickup) person.job.targetId = contact?.id ?? pickup?.id;
    if (settlement) person.job.destination = { x: settlement.x, z: settlement.z };
    if (construction) person.job.construction = construction;
    if (victim) person.job.victimId = victim.id;
    if (patient) {
      person.job.victimId = patient.id;
      person.job.patientPosition = {x: patient.x, z: patient.z};
    }
    if (zone) person.job.disasterId = zone.id;
    if (meeting) person.job.otherId = meeting.otherId;
    actor.awaitingModel = false;
    actor.action = action;
    actor.source = source;
    actor.thought = plan;
    actor.walking = distance(actor, path[0]) > .03;
    return true;
  }

  function choose(actor: Actor): ResidentAction {
    const { vocation, lastAction } = state.people[actor.id];
    const eligible = allowed(actor);
    const id = actor.tribeId ?? 'moss';
    const supplies = inventory(id);
    const reserve = id === 'moss' ? rationReserve : Math.max(8, tribePopulation(id) * 2);
    if (eligible.includes('evacuate')) return 'evacuate';
    if (eligible.includes('rescue') && (vocation === 'plant' || vocation === 'build' || vocation === 'care')) return 'rescue';
    const { hunger = 0, thirst = 0, severity = 0 } = actor.wellbeing ?? {};
    if (thirst >= 49 && eligible.includes('drink')) return 'drink';
    if (hunger >= 52 && eligible.includes('eat')) return 'eat';
    if (eligible.includes('rebuild') && (vocation === 'build' || vocation === 'craft')) return 'rebuild';
    const energy = actor.energy ?? 0;
    if (energy < 31 || ((world.hour < 5 || world.hour >= 22) && energy < 73)) return 'rest';
    if (severity > 62 || (world.weather === 'storm' || world.weather === 'blizzard') && energy < 70 || world.atmosphere.temperature < 3 && energy < 44) return 'rest';
    const { cleanWater, sanitation, preparedMeals } = wellnessAt(world, actor);
    if (eligible.includes('care') && (vocation === 'care' || (actor.skills?.care ?? 0) >= 58)) return 'care';
    const noCleaner = !residents.some(other => other.tribeId === id && state.people[other.id].job?.action === 'clean');
    if (eligible.includes('clean') && noCleaner && (cleanWater < 1 && supplies.wood >= 1 || vocation === 'clean' && cleanWater <= 4
      || sanitation < 49 && (actor.variant + world.day) % 5 === 1)) return 'clean';
    if (vocation === 'cook' && eligible.includes('cook') && preparedMeals < 3 && supplies.food > reserve) return 'cook';
    if (supplies.food < reserve) {
      const emergency = supplies.food < Math.max(7, Math.floor(tribePopulation(id) * .6));
      const allowedBuilder = vocation === 'build' && eligible.includes('build') && !emergency;
      if (!allowedBuilder) {
        if (eligible.includes('farm') && vocation !== 'fish' && (world.biosphere.wildPlants < 40 || vocation === 'farm')) return 'farm';
        if (eligible.includes('fish') && (vocation === 'fish' || world.biosphere.wildPlants < 32)) return 'fish';
        if (eligible.includes('forage')) return 'forage';
      }
    }
    const constructionRole = vocation === 'build' || vocation === 'craft';
    const unfinishedSettlement = tribeEra(id) !== 'town';
    if (constructionRole && (vocation === 'build' || unfinishedSettlement) && eligible.includes('build')
      && !residents.some(person => person.tribeId === id && state.people[person.id].job?.action === 'build')) return 'build';
    if (unfinishedSettlement && constructionRole && supplies.wood < WOOD_FOR_HOME + 6 && eligible.includes('wood')) return 'wood';
    if (eligible.includes('craft') && (vocation === 'build' || vocation === 'plant')
      && state.development.crafts < 6 && (lastAction !== 'craft' || random() < .42)) return 'craft';
    if (vocation === 'clean' || vocation === 'cook' || vocation === 'care') {
      if (supplies.wood < 19 && eligible.includes('wood')) return 'wood';
      if (world.biosphere.wildPlants < 43 && eligible.includes('plant')) return 'plant';
      return eligible.includes('forage') ? 'forage' : 'rest';
    }
    if (vocation === 'build') {
      if (eligible.includes('wood') && supplies.wood < WOOD_FOR_HOME + 6) return 'wood';
      if (eligible.includes('plant') && world.biosphere.wildPlants < 54) return 'plant';
      return eligible.includes('forage') ? 'forage' : 'rest';
    }
    if (vocation === 'forage' && world.biosphere.wildPlants < 28 && eligible.includes('plant')) return 'plant';
    if (vocation === 'plant' && world.ecology.forest < 63 && eligible.includes('plant')) return 'plant';
    if (vocation === 'wood' && (supplies.wood >= 45 || world.ecology.forest < 42)) return eligible.includes('plant') ? 'plant' : 'forage';
    if (!eligible.includes(vocation)) {
      if (eligible.includes('farm') && (vocation === 'plant' || vocation === 'farm') && world.biosphere.wildPlants < 42) return 'farm';
      if (eligible.includes('fish') && world.biosphere.wildPlants < 35) return 'fish';
      return eligible.includes('forage') ? 'forage' : 'rest';
    }
    if (lastAction === vocation && random() < 0.23) return 'rest';
    return vocation;
  }

  function shareResult(actor: Actor, action: ResidentAction, message: string, at: number) {
    if (action === 'rest' || at - lastSpeechAt < .63) return;
    let listener: Actor | undefined;
    let range = 3.4;
    for (const other of residents) {
      if (other === actor || other.speech && at - other.speech.at < 1.3) continue;
      const separation = distance(actor, other);
      if (separation < range) {
        listener = other;
        range = separation;
      }
    }
    if (!listener) return;
    const announcement = message
      .replace(/^取得/, '我带回了')
      .replace(/^摘得/, '我摘到了')
      .replace(/^入库/, '我存了')
      .replace(/^带回/, '我带回了');
    actor.speech = { text: `${listener.name}，${announcement}`, at, listenerId: listener.id };
    lastSpeechAt = at;
  }

  function finish(actor: Actor, job: Job) {
    const ecology = world.ecology;
    const bio = world.biosphere;
    const atmosphere = localClimateAt(world, actor.x, actor.z);
    const id = actor.tribeId ?? 'moss';
    const settlement = communityOf(world, actor);
    const supplies = settlement ?? inventory(id);
    const tribe = tribeOf(id);
    const local = !settlement && id === 'moss';
    const store = (resource: 'food' | 'wood', amount: number) => settlement
      ? depositCommunity(world, actor, resource, amount) : gain(resource, amount, id);
    const biome = atmosphere.biome;
    const skill = skillFactor(actor, job.action);
    let effect: string;
    let learned = 1;
    switch (job.action) {
      case 'collect': {
        learned = 0;
        const home = healthActionTarget(world, actor, 'eat');
        if (actor.carrying) {
          if (home && distance(actor, home) <= 3 && !disasterAt(world, actor)) {
            effect = deliverMiracle(world, actor, actor.carrying, gain);
            delete actor.carrying;
          } else {
            putDownLoad(actor);
            effect = '没能安全回到营地，先把东西放在这里。';
          }
          break;
        }
        const cargo = job.targetId && takeMiracle(world, actor, job.targetId);
        if (!cargo) {
          effect = '到达时，已经没有可以带走的物资了。';
          break;
        }
        const hazards = world.disasters.filter(zone => zone.phase === 'active');
        const path = home && !disasterAt(world, home)
          ? chooseWaypoints(actor, home, world.buildings, [...obstacles, ...hazards]) : [];
        if (!home || !path.length || distance(path[path.length - 1], home) > 3) {
          dropMiracle(world, actor, cargo);
          effect = '暂时走不回营地，先把物资留在这里。';
          break;
        }
        actor.carrying = cargo;
        actor.thought = '东西已经装好了，带回营地和大家分享。';
        job.path = path;
        job.remaining = .7;
        delete job.targetId;
        return;
      }
      case 'bond':
      case 'family':
      case 'child':
        effect = job.targetId ? completeLineage(world, actor, job.action, job.targetId) : '没能碰面。';
        learned = 0;
        break;
      case 'settle': {
        const outcome = job.destination && distance(actor, job.destination) < 1.7
          ? completeSettlement(world, actor, job.destination, safety) : undefined;
        effect = outcome ?? '原定的落脚处已不合适，暂缓迁居。';
        learned = 0;
        if (outcome) obstacles = solidBuildings();
        break;
      }
      case 'farm': {
        const warm = clamp((atmosphere.temperature + 1) / 16, 0, 1);
        const thawed = 1 - world.climate.soilIce / 105;
        const growingMoisture = ecology.moisture > 82 ? 164 - ecology.moisture : ecology.moisture;
        const ground = biome === 'grassland' ? 1.12 : biome === 'wetland' && ecology.moisture > 75 ? .69
          : ['snowfield','desert','badlands','karst'].includes(biome) ? .61 : 1;
        const harvest = (world.weather === 'storm' || world.weather === 'blizzard') ? 0 : Math.round((1 + growingMoisture * ecology.fertility / 870)
          * warm * thawed * ground * skill * harvestMultiplier(world, actor) * (.70 + bio.nutrients * .005));
        const stored = store('food', harvest);
        ecology.fertility = clamp(ecology.fertility - harvest * .24);
        bio.nutrients = clamp(bio.nutrients - harvest * .30);
        if (local && harvest > 0) state.development.harvests++;
        learned = harvest > 0 ? 2 : 0;
        effect = harvest === 0 ? '恶劣天气或地温过低，这次田间作业没有收成。'
          : stored === 0 ? '储藏空间已满，这批谷物没有入库。'
          : `入库 ${stored} 份谷物。${warm < .62 || thawed < .7 ? '低温压低了收成。'
            : ground < .8 ? '地块条件限制了收成。' : '耕作消耗了土壤养分。'}`;
        break;
      }
      case 'forage': {
        const ground = biome === 'woodland' ? 1.18 : ['snowfield','desert','badlands'].includes(biome) ? .42 : .93;
        const gathered = Math.max(0, Math.round((bio.wildPlants / 17 - .4) * ground * skill * harvestMultiplier(world, actor)));
        const stored = store('food', gathered);
        bio.wildPlants = clamp(bio.wildPlants - stored * 1.14);
        if (local && stored > 0) state.development.sustenance++;
        learned = stored > 0 ? 1 : 0;
        effect = stored > 0 ? `摘得 ${stored} 份浆果，林缘可采植物变少了。`
          : gathered > 0 ? '找到了浆果，但储藏空间已满。' : '林缘浆果不足，等新芽长出来再来。';
        break;
      }
      case 'wood': {
        if (ecology.forest <= 18) {
          effect = '找到的都是幼树，这次没有伐木。';
        } else {
          const timber = ['woodland','highland'].includes(biome) ? 1.12 : biome === 'desert' ? .44 : .84;
          const stored = store('wood', Math.round((atmosphere.temperature < 1 ? 3 : 5) * timber * skill));
          ecology.forest = clamp(ecology.forest - stored * .46);
          bio.wildPlants = clamp(bio.wildPlants - stored * .28);
          effect = stored > 0 ? `取得 ${stored} 份木材，附近森林覆盖有所下降。` : '木料仓已满，这次没有伐木。';
          learned = stored > 0 ? 1 : 0;
        }
        break;
      }
      case 'plant': {
        const ground = ['desert','snowfield','badlands'].includes(biome) ? .46 : 1;
        const planted = Math.round((ecology.moisture > 35 && atmosphere.temperature > 6 ? 4 : 1) * ground * skill);
        ecology.forest = clamp(ecology.forest + planted);
        bio.wildPlants = clamp(bio.wildPlants + planted * 1.15);
        bio.nutrients = clamp(bio.nutrients + planted * .38);
        ecology.fertility = clamp(ecology.fertility + planted * .34);
        learned = planted > 0 ? 1 : 0;
        effect = planted >= 3 ? '补种树苗改善了林木覆盖，地表留住更多水和养分。'
          : planted > 0 ? '地温或土壤水分限制了林木恢复，只有少量树苗存活。' : '这里的幼苗没能在当前条件下存活。';
        break;
      }
      case 'fish': {
        const catchSize = workableWater(actor) ? Math.round((world.weather === 'drought' || bio.surfaceWater < 30 ? 1 : 4) * skill) : 0;
        const stored = store('food', catchSize);
        if (local && stored > 0) state.development.sustenance++;
        learned = stored > 0 ? 1 : 0;
        effect = stored > 0 ? (catchSize === 1 ? '河水偏浅，只捕到 1 份鱼。' : `带回 ${stored} 份鱼，补入储藏。`)
          : catchSize === 0 ? '风浪、低能见度或结冰让水边无法下网。' : '储藏空间已满，渔获没有入库。';
        break;
      }
      case 'build':
        if (settlement) {
          const outcome = buildCommunity(world, actor);
          effect = outcome ?? '现有材料不足，暂时停工。';
          learned = outcome ? 3 : 0;
          if (outcome) obstacles = solidBuildings();
        } else if (job.construction) {
          const construction = job.construction;
          if (facilities(id).some(building => building.type === construction.type)) {
            effect = `${BUILDINGS[construction.type].name}已经有了，这次没有重复施工。`;
            break;
          }
          const result = buildFacility(construction, id);
          effect = result.ok ? `${result.message}。${BUILDINGS[construction.type].detail}` : result.message;
          learned = result.ok ? 4 : 0;
        } else if (canBuildHouse(id)) {
          supplies.wood -= WOOD_FOR_HOME;
          supplies.food -= FOOD_FOR_HOME;
          supplies.buildings++;
          obstacles = solidBuildings();
          effect = `用掉 ${WOOD_FOR_HOME} 份木料与 ${FOOD_FOR_HOME} 份口粮，新家落成了。`;
          learned = 3;
        } else {
          effect = '工地条件变了，等物资齐了再开工。';
          learned = 0;
        }
        break;
      case 'rest': {
        const fire = settlement ?? closest('campfire', actor, id);
        const warming = !!fire && distance(fire, actor) < 2.7;
        const sheltered = (actor.wellbeing?.shelter ?? 0) > 37;
        actor.energy = Math.min(100, (actor.energy ?? 0) + (warming && atmosphere.temperature < 11 ? 39 : sheltered ? 35 : 29));
        effect = warming && atmosphere.temperature < 11 ? '在营火旁取暖，恢复了更多体力。'
          : sheltered ? '在遮蔽处歇息，恢复了体力。' : '歇息以后有了继续工作的力气。';
        learned = 0;
        break;
      }
      case 'evacuate':
        if (disasterAt(world, actor)) effect = '还在灾害范围内，必须再找一条路。';
        else {
          actor.distress = Math.max(0, (actor.distress ?? 0) - 35);
          effect = '已经走到灾区外的安全地带。';
        }
        learned = 0;
        break;
      case 'rescue': {
        const victim = job.victimId && actors.get(job.victimId);
        effect = victim ? rescueVictim(world, victim, actor, safety) : '这次没有找到需要协助的居民。';
        if (job.escort && victim && !disasterAt(world, victim)) {
          bond(actor, victim, 16);
          effect = `已协助${victim.name}离开灾区。${effect}`;
        }
        learned = 0;
        break;
      }
      case 'rebuild': {
        const zone = world.disasters.find(zone => zone.id === job.disasterId);
        effect = zone && distance(zone, actor) <= zone.radius
          ? repairDisaster(world, zone, tribe) : '没有到达可修复的灾区。';
        learned = 2;
        break;
      }
      case 'trade':
      case 'negotiate':
      case 'contest':
        effect = job.otherId ? tribalOutcome(job.action, world, actor, job.otherId) : '没有找到要会合的部落。';
        learned = job.action === 'contest' ? 0 : 1;
        break;
      case 'craft':
        if (supplies.wood < 1 || (settlement ? !communityTarget(world, actor, 'craft')
          : ERAS.indexOf(tribeEra(id)) < ERAS.indexOf('village') || !closest('workshop', actor, id))) {
          effect = '材料暂时不够，工坊没有做出工具。';
          learned = 0;
        } else {
          supplies.wood -= 1;
          if (local) state.development.crafts++;
          effect = '在工坊完成了一次制陶与制具，工具做法留给了下一批居民。';
          learned = Math.round(4 * skill);
        }
        break;
      case 'drink':
      case 'eat':
      case 'cook':
      case 'clean': {
        const outcome = performWellbeingAction(world, actor, job.action);
        effect = outcome ?? '可用的物资或位置变了，这次没能完成。';
        learned = outcome && (job.action === 'cook' || job.action === 'clean') ? 1 : 0;
        break;
      }
      case 'care': {
        const patient = job.victimId ? actors.get(job.victimId) : undefined;
        const outcome = patient && distance(actor, patient) <= CARE_REACH && !disasterAt(world, patient)
          ? provideCare(world, actor, patient) : undefined;
        if (outcome && patient) bond(actor, patient, 12);
        effect = outcome ?? '在附近没有找到还需要照护的人。';
        learned = outcome ? 1 : 0;
        break;
      }
    }
    if (!['rest','evacuate','eat','drink'].includes(job.action)) {
      const coldOrHeat = atmosphere.temperature < 7 || atmosphere.temperature > 31;
      const stress = (coldOrHeat ? 4 : 0) + (atmosphere.airQuality < 57 ? 3 : 0);
      actor.energy = clamp((actor.energy ?? 0) - 13 - stress);
    }
    if (learned > 0) learnSkill(actor, job.action);
    if (settlement) settlement.knowledge = Math.min(9999, settlement.knowledge + learned);
    else if (local) world.civilization.knowledge = Math.min(9999, world.civilization.knowledge + learned);
    else tribe.knowledge = Math.min(9999, tribe.knowledge + learned);
    const person = state.people[actor.id];
    person.memory = `${job.reason} ${effect}`;
    person.lastAction = job.action;
    delete person.job;
    if (modelDriven) {
      delete actor.action;
      actor.awaitingModel = true;
    }
    actor.thought = effect;
    const at = worldHour(world.day, world.hour);
    let summary = effect.split('。', 1)[0];
    if (summary.includes('新家落成了')) summary = '盖好了新屋';
    else if (/^(取得|摘得|带回|入库)/.test(summary)) summary = summary.split('，', 1)[0];
    actor.lastActionResult = { text: summary, at };
    if (!modelDriven) shareResult(actor, job.action, summary, at);
    if (job.action !== 'rest' || job.source === 'model' || atmosphere.temperature < 11) {
      log('resident', `${actor.name}${job.action === 'build' && effect.startsWith('用掉') ? '盖好了新屋' : '结束' + ACTION_NAMES[job.action]}`,
        job.source === 'model' ? `大模型决定 · ${effect}` : effect, actor.id);
    }
    const previousEra = tribe.era;
    updateCivilization();
    refreshTribes(world);
    if (!local && tribe.era !== previousEra) log('world', `${tribe.name}进入${ERA_NAMES[tribe.era]}`,
      '当地居民通过自己的劳作、建设和积累推进了部落发展。', actor.id);
  }

  function walk(actor: Actor, route: Point[], speed: number, seconds: number) {
    const next = route[0];
    if (next && actor.kind !== 'bird') {
      const length = distance(actor, next);
      if (length > .12) {
        const t = Math.min(1, .8 / length);
        const ahead = groundY(actor.x + (next.x - actor.x) * t, actor.z + (next.z - actor.z) * t);
        const grade = (ahead - groundY(actor.x, actor.z)) / (length * t);
        // Near a bridge, the terrain represents the riverbed under the level deck.
        const crossing = Math.abs(actor.x - riverX(actor.z)) < riverWidth(actor.z) + 1;
        if (!crossing) speed *= Math.max(.38, 1 / (1 + Math.max(0, grade) * 1.75 + Math.max(0, -grade - .12) * .82));
      }
    }
    let budget = seconds * speed;
    while (route.length && budget > 0.0001) {
      const goal = route[0];
      const length = distance(actor, goal);
      if (length > 0.001) actor.heading = Math.atan2(goal.x - actor.x, goal.z - actor.z);
      if (budget >= length) {
        actor.x = goal.x;
        actor.z = goal.z;
        route.shift();
        budget -= length;
      } else {
        actor.x += (goal.x - actor.x) * budget / length;
        actor.z += (goal.z - actor.z) * budget / length;
        budget = 0;
      }
    }
    actor.walking = route.length > 0;
  }

  function beingEscorted(id: string) {
    return Object.values(state.people).some(person => person.job?.escort && person.job.victimId === id);
  }

  function putDownLoad(actor: Actor) {
    if (!actor.carrying) return;
    dropMiracle(world, actor, actor.carrying);
    delete actor.carrying;
  }

  function resetJob(actor: Actor, thought?: string) {
    putDownLoad(actor);
    delete state.people[actor.id].job;
    delete actor.action;
    delete actor.source;
    actor.walking = false;
    actor.awaitingModel = modelDriven;
    if (thought) actor.thought = thought;
  }

  function setModelDriven(enabled: boolean) {
    modelDriven = enabled;
    if (!enabled) return;
    for (const actor of residents) {
      const job = state.people[actor.id].job;
      if (actor.source === 'local') delete actor.speech;
      if (job?.source === 'local') resetJob(actor, '等待新的模型决策。');
      if (!job || job.source === 'local') actor.awaitingModel = true;
    }
  }

  function followEscort(helper: Actor, target: Actor) {
    if (distance(helper,target) <= .55) return;
    const dx = target.x - helper.x, dz = target.z - helper.z;
    const length = Math.hypot(dx,dz);
    const point = {x:helper.x + dx / length * .5, z:helper.z + dz / length * .5};
    const position = onFoot(point,world.buildings,obstacles) ? point : helper;
    target.x = position.x;
    target.z = position.z;
    target.heading = helper.heading;
  }

  function beginEscort(actor: Actor, job: Job): boolean {
    if (job.action !== 'rescue' || job.escort || !job.victimId) return false;
    const victim = actors.get(job.victimId);
    if (!victim || distance(actor,victim) > 2.4 || (victim.distress ?? 0) < RESCUE_THRESHOLD || beingEscorted(victim.id)) return false;
    const exit = findEvacuation(world, victim, safety);
    const route = exit && travel(actor,exit);
    if (!route?.length) return false;
    resetJob(victim, `正在接受${actor.name}的协助。`);
    pending.delete(victim.id);
    victim.awaitingModel = false;
    job.escort = true;
    job.path = route;
    return true;
  }

  function trackPatient(actor: Actor, job: Job): boolean {
    if (job.action !== 'care') return true;
    const patient = job.victimId && actors.get(job.victimId);
    if (!patient || !patient.wellbeing?.ailment || patient.wellbeing.severity < 12 || disasterAt(world, patient)
      || beingEscorted(patient.id) || distance(actor, patient) > CARE_RADIUS + 3) {
      resetJob(actor, '照护对象已经离开附近或无需帮助。');
      return false;
    }
    if (distance(actor, patient) <= CARE_REACH - .3) {
      if (job.path.length) {
        job.path = [];
        actor.walking = false;
      }
      return true;
    }
    if (job.path.length && job.patientPosition && distance(job.patientPosition, patient) < 1.7) return true;
    const activeDisasters = world.disasters.filter(zone => zone.phase === 'active');
    const route = chooseWaypoints(actor, patient, world.buildings, [...obstacles, ...activeDisasters]);
    if (route.length) {
      job.path = route;
      job.patientPosition = {x: patient.x, z: patient.z};
      return true;
    }
    resetJob(actor, '目前没有安全的路线抵达照护对象身边。');
    return false;
  }

  // Social decisions refer to the person who was visible when the decision was made.
  function trackContact(actor: Actor, job: Job): boolean {
    if (job.action !== 'bond' && job.action !== 'family' && job.action !== 'child') return true;
    const target = job.targetId && actors.get(job.targetId);
    if (!target || distance(actor, target) > 24 || disasterAt(world, target) || beingEscorted(target.id)) {
      resetJob(actor, '对方已经走远了，改天再谈。');
      return false;
    }
    if (distance(actor, target) <= 1.5) {
      job.path = [];
      actor.walking = false;
      return true;
    }
    const destination = job.path.at(-1);
    if (destination && distance(destination, target) <= 1.2) return true;
    const hazards = world.disasters.filter(zone => zone.phase === 'active');
    job.path = chooseWaypoints(actor, target, world.buildings, [...obstacles, ...hazards]);
    if (job.path.length) return true;
    resetJob(actor, '中途无法安全通行，等一等再去找对方。');
    return false;
  }

  function updateResidents(seconds: number) {
    for (const actor of residents) {
      if (beingEscorted(actor.id)) continue;
      const person = state.people[actor.id];
      if (!person.job) {
        if (modelDriven) {
          actor.awaitingModel = true;
          continue;
        }
        const preferred = choose(actor);
        if (!start(actor, preferred, 'local', reasonFor(preferred))) {
          start(actor, 'rest', 'local', reasonFor('rest'));
        }
      }
      const job = person.job;
      if (!job || !trackPatient(actor, job) || !trackContact(actor, job)) continue;
      if (job.action === 'collect' && !actor.carrying && !world.miracles?.some(item => item.id === job.targetId && item.loot)) {
        resetJob(actor, '原来的东西已经不在了。');
        continue;
      }
      const speed = job.action === 'evacuate' ? 3.25 : job.action === 'rescue' ? (job.escort ? 2.75 : 3.75)
        : ['trade','negotiate','contest'].includes(job.action) ? 3.55 : 1.62 + (actor.variant % 8) * .045;
      const casualty = job.escort && job.victimId ? actors.get(job.victimId) : undefined;
      if (job.path.length) {
        const biome = biomeAt(actor.x, actor.z);
        const footing = ['snowfield','wetland','desert','karst'].includes(biome) ? .86 : biome === 'highland' ? .93 : 1;
        const icePace = 1 - world.climate.soilIce * .0024;
        const age = actor.life?.age ?? 24;
        const stride = age < 6 ? .48 : age < 14 ? .78 : age > 64 ? .75 : 1;
        walk(actor, job.path, speed * stride * (actor.carrying ? .83 : 1) * WEATHER_EFFECTS[world.weather].pace * footing * icePace * healthPace(actor), seconds);
        if (casualty) followEscort(actor,casualty);
      } else if (!beginEscort(actor,job)) {
        job.remaining = Math.max(0, job.remaining - seconds);
        if (job.remaining === 0) finish(actor, job);
      }
    }
  }

  function syncFoodWeb() {
    const bio = world.biosphere;
    bio.prey = 0;
    bio.predators = 0;
    for (const actor of world.actors) {
      if (actor.kind === 'rabbit' || actor.kind === 'deer') bio.prey++;
      if (actor.kind === 'fox') bio.predators++;
    }
  }

  function removeFauna(actor: Actor) {
    const actorIndex = world.actors.indexOf(actor);
    if (actorIndex < 0) return;
    world.actors.splice(actorIndex, 1);
    const faunaIndex = state.wildlife.findIndex(animal => animal.id === actor.id);
    if (faunaIndex >= 0) state.wildlife.splice(faunaIndex, 1);
    actors.delete(actor.id);
    wildlifePending.delete(actor.id);
    wildlifeLastRequest.delete(actor.id);
    escapeRetryAt.delete(actor.id);
    syncFoodWeb();
  }

  function pulseFoodWeb() {
    const bio = world.biosphere;
    if (bio.wildPlants > 47 && bio.surfaceWater > 32 && world.atmosphere.temperature >= 6) {
      const birth = WILDLIFE.findIndex(seed => seed.kind === 'rabbit' && !actors.has(seed.id));
      if (birth >= 0) {
        const actor = spawnWildlife(birth);
        world.actors.push(actor);
        state.wildlife.push({ id: actor.id, path: [], wait: 1 });
        actors.set(actor.id, actor);
        bio.wildPlants = clamp(bio.wildPlants - 3);
        syncFoodWeb();
        log('ecology', '幼兔在林缘出现', '有水和植物的地方，兔群开始恢复。');
      }
    }
  }

  function nearbyFauna(actor: Actor, kind: Species, range: number): Actor | undefined {
    let nearest: Actor | undefined;
    let closestDistance = range;
    for (const other of world.actors) {
      if (other.kind !== kind) continue;
      const gap = distance(actor, other);
      if (gap < closestDistance) {
        nearest = other;
        closestDistance = gap;
      }
    }
    return nearest;
  }

  function wildlifeNeeds(actor: Actor): WildlifeNeeds {
    return actor.wildlifeNeeds ??= {
      hunger: 28 + (actor.variant * 11 % 22),
      thirst: 20 + (actor.variant * 7 % 22),
    };
  }

  function senseWildlife(actor: Actor, animal: WildlifeState) {
    if (actor.kind === 'resident') return;
    const kind = actor.kind;
    const traits = SPECIES_TRAITS[kind];
    const needs = wildlifeNeeds(actor);
    const local = localClimateAt(world, actor.x, actor.z);
    const zone = disasterAt(world, actor);
    const cover = local.biome === 'woodland' || local.biome === 'karst';
    const visibility = .55 + local.visibility * .0045;
    const predator = kind === 'rabbit'
      ? nearbyFauna(actor, 'fox', traits.perception * visibility * (cover ? .77 : 1)) : undefined;
    const harsh = local.windSpeed > traits.wind || local.temperature < traits.cold || local.airQuality < 48
      || ((world.weather === 'storm' || world.weather === 'blizzard') && kind === 'bird');
    const hot = local.temperature > traits.heat;
    const seesPrey = kind === 'fox' && !zone && !harsh && (animal.huntReadyAt ?? 0) <= state.elapsed
      && world.biosphere.prey > 4
      ? nearbyFauna(actor, 'rabbit', traits.perception * (local.windSpeed > 28 ? .63 : .9) * visibility) : undefined;
    const food = vegetationAvailability(local.biome, world.biosphere.wildPlants, world.ecology.moisture);
    const scarceWater = world.biosphere.surfaceWater <= 35;
    const cue: WildlifeCue | undefined = zone || predator ? 'danger'
      : needs.thirst >= 65 || ((scarceWater || hot) && needs.thirst >= 32) ? 'water'
        : harsh ? 'weather'
          : seesPrey && needs.hunger >= 55 ? 'prey'
            : needs.hunger >= 68 || (traits.forage && food < 30 && needs.hunger >= 46) ? 'food' : undefined;
    const priority = zone ? 100 : predator ? 90 : cue === 'water' ? 70 : cue === 'weather' ? 61 : cue === 'prey' ? 54 : 48;
    const key = zone?.id ?? predator?.id
      ?? (cue === 'prey' ? seesPrey?.id : cue === 'weather' ? world.weather : cue) ?? '';
    return { actor, animal, kind, traits, local, needs, zone, predator, seesPrey, cue, priority, key, food, hot, harsh, scarceWater };
  }

  type WildlifeSenses = NonNullable<ReturnType<typeof senseWildlife>>;
  type RoutedWildlifePlan = WildlifePlan & { path: Point[] };

  function wildlifeRoute(senses: WildlifeSenses, goal: Point): Point[] {
    const { actor, kind, zone, traits } = senses;
    const hazards = world.disasters.filter(disaster => disaster.phase === 'active' && disaster !== zone);
    if (!safety(goal)) return [];
    const path = kind === 'bird' ? [{ x: goal.x, z: goal.z }]
      : chooseWaypoints(actor, goal, world.buildings, [...obstacles, ...hazards]);
    if (!path.length || distance(path.at(-1)!, goal) >= .7
      || hazards.some(hazard => routeMeetsZone(actor, path, hazard))) return [];
    const length = path.reduce((sum, point, index) => sum + distance(index === 0 ? actor : path[index - 1], point), 0);
    return zone || length <= traits.perception * 1.8 + 5 ? path : [];
  }

  function habitatChoices(senses: WildlifeSenses, action: 'forage' | 'shelter' | 'migrate' | 'flee') {
    const { actor, traits, zone, predator, kind } = senses;
    const radii = action === 'migrate' ? [traits.migration, traits.migration * .70]
      : action === 'flee' ? [Math.min(traits.perception, 8), Math.min(traits.perception, 5)]
        : [Math.max(2.7, traits.perception * .25), Math.max(5, traits.perception * .5)];
    const points: { point: Point; score: number }[] = [];
    const facing = predator ? Math.atan2(actor.z - predator.z, actor.x - predator.x) : Math.PI / 2 - actor.heading;
    const presentHabitat = traits.preferred.includes(senses.local.biome);
    for (const radius of radii) {
      for (let index = 0; index < 10; index++) {
        const angle = facing + index * Math.PI / 5;
        const point = { x: actor.x + Math.cos(angle) * radius, z: actor.z + Math.sin(angle) * radius };
        if (!safety(point)) continue;
        if (predator && distance(predator, point) <= distance(predator, actor) + 2) continue;
        if (zone && distance(zone, point) <= zone.radius + 2) continue;
        const local = localClimateAt(world, point.x, point.z);
        const cover = local.biome === 'woodland' || local.biome === 'karst';
        if (action === 'shelter' && !cover) continue;
        const food = vegetationAvailability(local.biome, world.biosphere.wildPlants, world.ecology.moisture);
        if (action === 'forage' && food < (kind === 'bird' ? 16 : 20)) continue;
        const habitat = traits.preferred.includes(local.biome);
        if (action === 'migrate' && !habitat) continue;
        const water = action === 'migrate' && senses.cue === 'water'
          ? naturalWaterAt(world, point, site => safety(site) && distance(actor, site) <= traits.perception) : undefined;
        if (action === 'migrate' && senses.cue === 'water' && (!water || distance(water.point, point) > 6)) continue;
        if (action === 'migrate' && senses.cue === 'food' && traits.forage && food <= senses.food + 6 && presentHabitat) continue;
        const score = (habitat ? 10 : 0) + (cover ? 7 : 0) + food * (action === 'forage' ? .36 : .08)
          - local.windSpeed * .4 - Math.max(0, local.temperature - traits.heat) * 2 + local.airQuality * .10
          + (predator ? distance(predator, point) * 2 : 0) - radius * (action === 'migrate' ? .12 : .55);
        points.push({ point, score });
      }
    }
    return points.sort((a, b) => b.score - a.score).map(item => item.point);
  }

  function planWildlife(senses: WildlifeSenses, action: WildlifeAction): RoutedWildlifePlan | undefined {
    const { actor, traits, zone, predator, seesPrey } = senses;
    let points: Point[];
    if (action === 'hunt') points = seesPrey ? [seesPrey] : [];
    else if (action === 'drink') {
      const source = naturalWaterAt(world, actor, point => distance(actor, point) <= traits.perception && safety(point));
      points = source ? [source.point] : [];
    } else if (action === 'flee' && zone) {
      const exit = findEvacuation(world, actor, safety);
      points = exit ? [exit] : [];
    } else if (action === 'flee' && !predator) {
      points = [];
    } else {
      points = habitatChoices(senses, action);
    }
    for (const goal of points.slice(0, 4)) {
      const path = wildlifeRoute(senses, goal);
      if (!path.length || path.length > 60) continue;
      return {
        action, goal: { x: goal.x, z: goal.z }, path,
        ...(action === 'hunt' && seesPrey ? { preyId: seesPrey.id } : {}),
      };
    }
  }

  function eligibleWildlifeActions(senses: WildlifeSenses): WildlifeAction[] {
    const { cue, traits, needs, harsh, predator, zone } = senses;
    if (cue === 'danger') {
      return zone || (predator && distance(predator, senses.actor) < 3) ? ['flee', 'shelter'] : ['flee', 'shelter', 'migrate'];
    }
    if (cue === 'weather') return ['shelter', 'migrate', ...(needs.thirst > 54 ? ['drink' as const] : [])];
    if (cue === 'water') return ['drink', 'migrate', ...(harsh ? ['shelter' as const] : [])];
    if (cue === 'prey') return ['hunt', 'migrate'];
    if (cue === 'food') return traits.forage ? ['forage', 'migrate'] : ['migrate'];
    return [];
  }

  function startWildlife(senses: WildlifeSenses, plan: RoutedWildlifePlan, source: 'model' | 'local', reason?: string) {
    const { actor, animal } = senses;
    const { path, ...job } = plan;
    animal.job = { ...job, startedAt: state.elapsed, checkedAt: state.elapsed };
    animal.path = path;
    actor.walking = path.length > 0;
    actor.wildlifeAction = job.action;
    actor.source = source;
    actor.thought = reason;
  }

  function nextWildlifeDecision(): PendingWildlifeDecision | undefined {
    if (state.elapsed < nextWildlifeScan) return;
    nextWildlifeScan = state.elapsed + 1.35;
    const candidates = state.wildlife.flatMap(animal => {
      const actor = actors.get(animal.id);
      const sensed = actor && senseWildlife(actor, animal);
      if (!sensed?.cue) return [];
      const ticket = wildlifePending.get(animal.id);
      if (ticket && state.elapsed - ticket.issuedAt < 25) return [];
      const last = wildlifeLastRequest.get(animal.id);
      if ((last?.key === sensed.key && state.elapsed - last.at < 70)
        || (last && state.elapsed - last.at < 19 && sensed.cue !== 'danger')
        || (last && state.elapsed - last.at < 8)) return [];
      if (animal.job && sensed.actor.source === 'model' && sensed.cue !== 'danger') return [];
      return [{ sensed, cue: sensed.cue, age: state.elapsed - (last?.at ?? -1000) }];
    }).sort((a, b) => b.sensed.priority - a.sensed.priority || b.age - a.age);
    for (const { sensed, cue } of candidates.slice(0, 4)) {
      const { actor, kind, needs, local, key, predator, seesPrey, zone, food } = sensed;
      const choices = new Map<WildlifeAction, WildlifePlan>();
      for (const action of eligibleWildlifeActions(sensed)) {
        const plan = planWildlife(sensed, action);
        if (plan) choices.set(action, {action, goal: plan.goal, preyId: plan.preyId});
      }
      if (!choices.size) {
        wildlifeLastRequest.set(actor.id, { key, at: state.elapsed - 54 });
        continue;
      }
      const token = ++nextToken;
      wildlifePending.set(actor.id, { token, issuedAt: state.elapsed, cue, key, choices });
      wildlifeLastRequest.set(actor.id, { key, at: state.elapsed });
      actor.awaitingModel = true;
      const weather = world.weather;
      const observation = [
        `${WEATHER_NAMES[weather]}，脚下是${BIOME_NAMES[local.biome]}，气温 ${Math.round(local.temperature)}℃，风速 ${Math.round(local.windSpeed)} km/h，能见度 ${Math.round(local.visibility)}%。`,
        zone ? `脚下有${DISASTERS[zone.kind].name}。` : '',
        predator ? `约 ${Math.round(distance(actor, predator))} 米外有赤狐。` : '',
        seesPrey ? `约 ${Math.round(distance(actor, seesPrey))} 米外有野兔。` : '',
        sensed.traits.forage ? (food < 30 ? '身边可食植物稀疏。' : '附近能找到一些可食植物。') : '',
        cue === 'water' ? (choices.has('drink') ? '感知范围内有可到达的水边。' : '周围暂时没有找到可到达的水边。') : '',
      ].filter(Boolean).join('');
      return { id: actor.id, token, context: {
        species: kind, cue, weather, observation, hunger: Math.round(needs.hunger), thirst: Math.round(needs.thirst),
        options: [...choices.values()].map(plan => ({
          action: plan.action,
          observation: `约 ${Math.round(distance(actor, plan.goal))} 米，${BIOME_NAMES[biomeAt(plan.goal.x, plan.goal.z)]}。`,
        })),
      } };
    }
  }

  function releaseWildlifeDecision(id: string, token: number) {
    if (wildlifePending.get(id)?.token !== token) return;
    wildlifePending.delete(id);
    const actor = actors.get(id);
    if (actor) actor.awaitingModel = false;
  }

  function applyWildlifeDecision(id: string, token: number, decision: WildlifeDecision): boolean {
    const ticket = wildlifePending.get(id);
    if (!ticket || ticket.token !== token) return false;
    releaseWildlifeDecision(id, token);
    const actor = actors.get(id);
    const animal = state.wildlife.find(other => other.id === id);
    const choice = ticket.choices.get(decision?.action);
    const sensed = actor && animal && senseWildlife(actor, animal);
    const reason = typeof decision?.reason === 'string' ? decision.reason.trim().slice(0, 120) : '';
    if (!sensed || !reason || !choice || sensed.cue !== ticket.cue || sensed.key !== ticket.key
      || state.elapsed - ticket.issuedAt > 25 || !eligibleWildlifeActions(sensed).includes(decision.action)) return false;
    if (choice.preyId && sensed.seesPrey?.id !== choice.preyId) return false;
    const goal = choice.preyId && sensed.seesPrey ? sensed.seesPrey : choice.goal;
    if (!sensed.zone && distance(sensed.actor, goal) > sensed.traits.perception + 3) return false;
    if (sensed.predator && distance(sensed.predator, goal) <= distance(sensed.predator, sensed.actor) + 1) return false;
    const path = wildlifeRoute(sensed, goal);
    if (!path.length || path.length > 60) return false;
    startWildlife(sensed, { ...choice, goal: { x: goal.x, z: goal.z }, path }, 'model', reason);
    log('ecology', `${actor.name}${WILDLIFE_ACTION_NAMES[decision.action]}`, `大模型决定 · ${reason}`, actor.id);
    return true;
  }

  function finishWildlife(actor: Actor, animal: WildlifeState, result?: string) {
    const wasModel = actor.source === 'model';
    const hunted = animal.job?.action === 'hunt';
    if (result && (wasModel || hunted)) log('ecology', hunted ? '赤狐捕到一只野兔' : actor.name, result, actor.id);
    actor.thought = result;
    actor.walking = false;
    delete actor.wildlifeAction;
    delete actor.source;
    delete animal.job;
    animal.path = [];
    animal.wait = result ? 6 : 1.3;
  }

  function advanceWildlifeJob(sensed: WildlifeSenses, seconds: number, pace: number) {
    const { actor, animal, kind, needs, traits, zone } = sensed;
    const job = animal.job!;
    const blocked = world.disasters.some(hazard => hazard.phase === 'active' && hazard !== zone
      && animal.path.length && routeMeetsZone(actor, animal.path, hazard));
    if (state.elapsed - job.startedAt > 60 || blocked || (disasterAt(world, job.goal) && job.action !== 'flee')) {
      finishWildlife(actor, animal);
      return;
    }
    if (job.action === 'hunt') {
      const prey = job.preyId && actors.get(job.preyId);
      if (!prey || kind !== 'fox' || zone || sensed.harsh || world.biosphere.prey <= 4
        || distance(actor, prey) > traits.perception || disasterAt(world, prey)) {
        finishWildlife(actor, animal);
        return;
      }
      const gap = distance(actor, prey);
      if (gap <= .80 && safety(prey)) {
        removeFauna(prey);
        animal.huntReadyAt = state.elapsed + 38;
        needs.hunger = Math.max(0, needs.hunger - 67);
        world.biosphere.nutrients = clamp(world.biosphere.nutrients + 1.2);
        finishWildlife(actor, animal, '捕到一只野兔，兔群数量和饥饿状态随之变化。');
        return;
      }
      const checking = gap < 4 ? .13 : .54;
      if (state.elapsed >= job.checkedAt + checking && (!animal.path.length || distance(prey, job.goal) > .29)) {
        animal.path = wildlifeRoute(sensed, prey);
        job.goal = { x: prey.x, z: prey.z };
        job.checkedAt = state.elapsed;
      }
      const pursuit = state.elapsed - job.startedAt < 9 ? 2.85 : 1.22;
      walk(actor, animal.path, pace * pursuit, seconds);
      return;
    }
    walk(actor, animal.path, pace * (job.action === 'flee' ? 1.64 : 1), seconds);
    if (animal.path.length) return;
    let result: string | undefined;
    switch (job.action) {
      case 'migrate':
        animal.home = { x: actor.x, z: actor.z };
        result = '抵达新栖地，接下来的活动将围绕这里展开。';
        break;
      case 'flee': result = '已离开刚才的危险位置。'; break;
      case 'shelter': result = '已抵达有掩护的地点。'; break;
      case 'drink': {
        const water = naturalWaterAt(world, actor, point => distance(actor, point) < 2.8 && safety(point));
        if (water) {
          needs.thirst = Math.max(0, needs.thirst - 63);
          result = '在水边喝到了水，口渴缓解。';
        }
        break;
      }
      case 'forage': {
        const plants = vegetationAvailability(biomeAt(actor.x, actor.z), world.biosphere.wildPlants, world.ecology.moisture);
        const food = kind !== 'fox' && plants >= 16 ? Math.min(.6, world.biosphere.wildPlants) : 0;
        if (food) {
          world.biosphere.wildPlants -= food;
          needs.hunger = Math.max(0, needs.hunger - 51);
          result = '在附近找到了食物，饥饿缓解。';
        }
        break;
      }
    }
    finishWildlife(actor, animal, result);
  }

  function updateWildlife(seconds: number) {
    for (const animal of [...state.wildlife]) {
      const actor = actors.get(animal.id);
      if (!actor || actor.kind === 'resident') continue;
      const traits = SPECIES_TRAITS[actor.kind];
      const needs = wildlifeNeeds(actor);
      needs.hunger = clamp(needs.hunger + seconds * (actor.kind === 'fox' ? .29 : .34));
      needs.thirst = clamp(needs.thirst + seconds * (.34 + Math.max(0, world.atmosphere.temperature - 24) * .023));
      const zone = disasterAt(world, actor);
      const nearbyFox = actor.kind === 'rabbit' ? nearbyFauna(actor, 'fox', 2.55) : undefined;
      const endangered = zone || nearbyFox;
      const stayingSafe = animal.job && (animal.job.action === 'flee' || animal.job.action === 'shelter')
        && safety(animal.job.goal);
      if (endangered && !stayingSafe && (escapeRetryAt.get(actor.id) ?? 0) <= state.elapsed) {
        escapeRetryAt.set(actor.id, state.elapsed + .6);
        const sensed = senseWildlife(actor, animal)!;
        const escape = planWildlife(sensed, 'flee');
        if (escape) startWildlife(sensed, escape, 'local');
      }
      const pace = traits.speed * (actor.kind === 'bird' && (world.weather === 'storm' || world.weather === 'blizzard') ? .65 : .62 + .38 * WEATHER_EFFECTS[world.weather].pace);
      if (animal.job) {
        advanceWildlifeJob(senseWildlife(actor, animal)!, seconds, pace);
        continue;
      }
      if (!animal.path.length) {
        animal.wait = Math.max(0, animal.wait - seconds);
        if (animal.wait > 0) continue;
        const sensed = senseWildlife(actor, animal)!;
        const options = eligibleWildlifeActions(sensed);
        const waiting = wildlifePending.get(actor.id);
        // Routine needs can wait briefly for a model response. Emergency escape has already started above.
        const thinking = waiting && state.elapsed - waiting.issuedAt < 7;
        if (options.length && !thinking) {
          for (const action of options) {
            const plan = planWildlife(sensed, action);
            if (!plan) continue;
            startWildlife(sensed, plan, 'local');
            break;
          }
          if (animal.job) continue;
        }
        const angle = random() * Math.PI * 2;
        const home = animal.home ?? WILDLIFE.find(seed => seed.id === actor.id) ?? actor;
        const center = distance(actor, home) <= traits.perception ? home : actor;
        const radius = actor.kind === 'bird' ? (sensed.harsh ? 2.8 : 9) : 2 + random() * (sensed.harsh ? 2 : 4);
        const target = { x: center.x + Math.cos(angle) * radius, z: center.z + Math.sin(angle) * radius };
        const goal = actor.kind === 'bird' ? {
          x: clamp(target.x, -MAP_EDGE + 3, MAP_EDGE - 3), z: clamp(target.z, -MAP_EDGE + 3, MAP_EDGE - 3),
        } : landNear(target, actor);
        animal.path = wildlifeRoute(sensed, goal);
        animal.wait = (sensed.harsh ? 1.65 : .55) + random() * (actor.kind === 'rabbit' ? 1.75 : 3.6);
      }
      walk(actor, animal.path, pace, seconds);
    }
  }
  function updateClock(seconds: number) {
    world.hour += seconds * HOUR_PER_SECOND;
    if (world.hour >= 24) {
      world.hour -= 24;
      world.day++;
      log('world', `进入第 ${world.day} 天`, `聚落共有 ${world.buildings} 间房屋，粮仓剩下 ${world.food} 份食物。`);
    }
  }

  function checkWaterStress(before: number) {
    if (before <= 35 || world.biosphere.surfaceWater > 35) return;
    log('ecology', '水塘和湿岸正在缩小', '附近的野生动物开始寻找更容易抵达的水源。');
  }

  function setWeather(weather: Weather) {
    const condition = WEATHER_EFFECTS[weather];
    world.weather = weather;
    state.weatherUntil = state.elapsed + condition.duration;
    world.ecology.moisture = clamp(world.ecology.moisture + condition.moistureStart);
    const before = world.biosphere.surfaceWater;
    world.biosphere.surfaceWater = clamp(before + condition.moistureStart * .73);
    const target = climateTarget(world);
    for (const prop of ['temperature', 'humidity', 'airQuality'] as const) {
      world.atmosphere[prop] += (target[prop] - world.atmosphere[prop]) * .7;
    }
    checkWaterStress(before);
  }

  function updateEcology(seconds: number) {
    if (state.elapsed >= state.weatherUntil) {
      const next = chooseWeather(world, random());
      setWeather(next);
      const [title, detail] = WEATHER_MESSAGES[next];
      log('ecology', title, detail);
    }
    const eco = world.ecology;
    const bio = world.biosphere;
    const weather = WEATHER_EFFECTS[world.weather];
    const atmosphere = world.atmosphere;
    const { melt, rainFraction, frost } = updateClimate(world, seconds);
    const climate = climateTarget(world);
    for (const prop of ['temperature', 'humidity', 'airQuality'] as const) {
      atmosphere[prop] += (climate[prop] - atmosphere[prop]) * Math.min(1, seconds * .32);
    }
    const previousWater = bio.surfaceWater;
    const infiltration = (.85 + eco.forest * .002) * (1 - frost * .65);
    const baseflow = .006 * (62 - previousWater) + (eco.forest / 100 - .65) * .12;
    const sun = Math.max(0, Math.cos((world.hour - 14) * Math.PI / 12)) * (1 - world.climate.cloudCover / 125);
    const evaporation = .012 + .045 * sun + .0012 * world.climate.windSpeed * (1 - atmosphere.humidity / 100);
    const liquid = weather.moistureChange * rainFraction;
    const runoff = liquid * (liquid > 0 ? 1.4 + frost * .35 : 1.15);
    bio.surfaceWater = clamp(previousWater + (runoff - evaporation + baseflow) * seconds + melt * (.65 + frost * .22));
    eco.moisture = clamp(eco.moisture
      + (liquid * (liquid > 0 ? infiltration : 1) - evaporation * .28 + (bio.surfaceWater - eco.moisture) * .016) * seconds
      + melt * (.35 - frost * .22));
    checkWaterStress(previousWater);
    if (eco.moisture < 28 || bio.surfaceWater < 20) eco.forest = clamp(eco.forest - .069 * seconds);
    else eco.forest = clamp(eco.forest + (.01 + eco.moisture * .0003) * seconds);
    const growing = clamp((atmosphere.temperature + 2) / 18, .08, 1) * (1 - frost * .55);
    const photosynthesis = (.045 + .63 * growing) * (eco.moisture / 100) * (.66 + eco.forest * .006 + bio.nutrients * .004);
    bio.wildPlants = clamp(bio.wildPlants + (photosynthesis - .0065 * bio.prey - (eco.moisture < 28 ? .12 : 0)) * seconds);
    const litter = .026 + eco.forest * .0015 + bio.prey * .0016;
    const erosion = .014 + Math.max(0, runoff - .35) * .15 + melt / seconds * .02;
    bio.nutrients = clamp(bio.nutrients + (litter - erosion - photosynthesis * .054) * seconds);
    eco.fertility = clamp(eco.fertility + ((bio.nutrients - eco.fertility) * .014 + (eco.moisture > 55 ? .018 : 0)) * seconds);
    if (state.elapsed >= state.nextEcologyPulse) {
      pulseFoodWeb();
      state.nextEcologyPulse = state.elapsed + 26;
    }
  }

  function step(seconds: number) {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    let time = Math.min(seconds, 3);
    while (time > 0.00001) {
      const dt = Math.min(time, 0.15);
      state.elapsed += dt;
      updateClock(dt);
      updateEcology(dt);
      tickDisasters(world,state.elapsed,dt,(title,detail) => log('world',title,detail));
      tickMiracles(world, dt, log);
      tickCommunities(world, dt, log);
      updateHealth(world, dt, (title, detail, actorId) => log('ecology', title, detail, actorId));
      updateResidents(dt);
      updateLives(world, dt);
      agePopulation(world, dt, populationHooks);
      updateWildlife(dt);
      time -= dt;
    }
  }

  function intervene(action: Intervention): string {
    const eco = world.ecology;
    if (action === 'replant') {
      if (eco.forest >= 98) return '林木已经很茂密，林地暂时无需补植。';
      eco.forest = clamp(eco.forest + 12);
      eco.fertility = clamp(eco.fertility + 6);
      world.biosphere.wildPlants = clamp(world.biosphere.wildPlants + 13);
      world.biosphere.nutrients = clamp(world.biosphere.nutrients + 6);
      log('god', '林缘迎来新苗', '林木和野生植物一起恢复，落叶还会慢慢补回土壤养分。');
      return '林缘迎来新苗';
    }
    if (!validWeather(action)) return '选择一种天气。';
    if (world.weather === action) return `当前天气已经是${WEATHER_NAMES[action]}。`;
    setWeather(action);
    const [title, detail] = WEATHER_MESSAGES[action];
    log('god', title, detail);
    return title;
  }

  function wildlifeSites(power: WildlifePower, x: number, z: number): Point[] | string {
    if (!Number.isFinite(x) || !Number.isFinite(z) || Math.max(Math.abs(x), Math.abs(z)) >= MAP_EDGE - 2) {
      return '请选择沙盘内的陆地。';
    }
    const count = power === 'rabbits' ? 3 : 1;
    if (world.actors.length + count > MAX_ACTORS) return '当前野生动物较多，请先观察种群变化。';
    const isHabitable = (point: Point) =>
      !waterRisk(point.x, point.z)
      && Math.abs(point.x - riverX(point.z)) > riverWidth(point.z) + .2
      && onFoot(point, world.buildings, obstacles);
    if (!isHabitable({ x, z })) return '此处无法安置动物，请选开阔陆地。';
    const sites: Point[] = [];
    for (let index = 0; index < 24; index++) {
      const radius = index === 0 ? 0 : .72 + index * .09;
      const angle = index * 2.399963;
      const point = { x: x + Math.cos(angle) * radius, z: z + Math.sin(angle) * radius };
      if (!isHabitable(point)
        || sites.some(site => distance(site, point) < .68)
        || world.actors.some(actor => distance(actor, point) < .62)) continue;
      sites.push(point);
      if (sites.length === count) return sites;
    }
    return '附近没有足够的空地，请换一个位置。';
  }

  function checkWildlifePlacement(power: WildlifePower, x: number, z: number): string | null {
    const sites = wildlifeSites(power, x, z);
    return typeof sites === 'string' ? sites : null;
  }

  function godResult(title: string, detail: string): BuildResult {
    refreshTribes(world);
    log('god', title, detail);
    return { ok: true, message: detail };
  }

  function usePower(power: GodPower, point?: Point): BuildResult {
    if (!Object.hasOwn(GOD_POWERS, power)) return { ok: false, message: '没有这项神迹。' };
    const title = GOD_POWERS[power].name;
    if (isWildlifePower(power)) {
      if (!point) return { ok: false, message: '请在沙盘上选择一块陆地。' };
      const sites = wildlifeSites(power, point.x, point.z);
      if (typeof sites === 'string') return { ok: false, message: sites };
      const kind = power === 'fox' ? 'fox' : 'rabbit';
      const name = power === 'fox' ? '赤狐' : '野兔';
      const region = DISTRICTS.reduce((closest, item) =>
        Math.hypot(point.x - item.position[0], point.z - item.position[1])
        < Math.hypot(point.x - closest.position[0], point.z - closest.position[1]) ? item : closest);
      for (const [i, home] of sites.entries()) {
        const id = `arrival-${state.nextJournalId}-${i}`;
        const actor: Actor = { id, kind, name, ...home, heading: random() * Math.PI * 2, walking: false, variant: i };
        world.actors.push(actor);
        state.wildlife.push({ id, home, path: [], wait: 1 + i * .5 });
        actors.set(id, actor);
      }
      syncFoodWeb();
      return godResult(title, `${region.name}附近出现了 ${sites.length} 只${name}。`);
    }

    if (!point) return { ok: false, message: '请在地图上选择神迹出现的位置。' };
    const result = placeMiracle(world, power, point, `miracle-${state.nextJournalId}`, safety,
      site => resurrectAt(world, site, populationHooks));
    if (!result.ok) return result;
    const miracle = world.miracles?.at(-1);
    const subject = miracle?.targetId ? actors.get(miracle.targetId) : undefined;
    if (subject && subject.kind === 'resident') {
      pending.delete(subject.id);
      lastRequest.delete(subject.id);
      if (power === 'forget') {
        state.people[subject.id].memory = '';
        resetJob(subject);
        delete subject.lastActionResult;
        delete subject.thought;
        delete subject.speech;
      }
    }
    return godResult(title, result.message);
  }

  function checkDisasterPlacement(kind: DisasterKind, point: Point): string | null {
    if (!validDisaster(kind) || !finite(point?.x) || !finite(point?.z)
      || Math.max(Math.abs(point.x),Math.abs(point.z)) > MAP_EDGE - 2) return '请选择地图范围内的位置。';
    if (kind === 'fire' && (waterRisk(point.x,point.z) || Math.abs(point.x-riverX(point.z)) < riverWidth(point.z))) {
      return '山火需要在陆地上触发。';
    }
    const active = world.disasters.filter(zone => zone.phase === 'active');
    if (active.length >= 4) return '地图上同时发生的灾害已达上限。';
    if (world.disasters.filter(zone => zone.phase !== 'resolved').length >= 12) return '还有多处灾区未恢复，请先观察重建。';
    if (active.some(zone => zone.kind === kind && distance(zone,point) < zone.radius * .8)) {
      return '这里已经发生同类灾害。';
    }
    return null;
  }

  function routeMeetsZone(actor: Actor, route: Point[], zone: DisasterZone): boolean {
    let previous: Point = actor;
    for (const point of route) {
      const dx = point.x - previous.x, dz = point.z - previous.z;
      const span = dx * dx + dz * dz || 1;
      const t = clamp(((zone.x - previous.x) * dx + (zone.z - previous.z) * dz) / span, 0, 1);
      if (Math.hypot(zone.x - previous.x - dx*t, zone.z - previous.z - dz*t) <= zone.radius) return true;
      previous = point;
    }
    return false;
  }

  function triggerDisaster(kind: DisasterKind, point: Point): BuildResult {
    const error = checkDisasterPlacement(kind, point);
    if (error) return {ok:false,message:error};
    const zone = createDisaster(kind, point, state.elapsed, `disaster-${state.nextJournalId}`);
    world.disasters.push(zone);
    while (world.disasters.length > 12) {
      const old = world.disasters.findIndex(zone => zone.phase === 'resolved');
      if (old < 0) break;
      world.disasters.splice(old,1);
    }
    const detail = startDisaster(world,zone);
    for (const actor of residents) {
      const job = state.people[actor.id].job;
      const inRange = distance(actor,zone) <= zone.radius + 8;
      if (inRange || job && routeMeetsZone(actor,job.path,zone)) {
        pending.delete(actor.id);
        lastRequest.delete(actor.id);
      }
      if (distance(actor,zone) <= zone.radius || job && routeMeetsZone(actor,job.path,zone)) {
        resetJob(actor, `附近发生${DISASTERS[kind].name}，需要重新观察现场。`);
      }
    }
    refreshTribes(world);
    log('god', `局部${DISASTERS[kind].name}`, detail);
    return {ok:true,message:detail};
  }

  function releaseDecision(id: string, token: number) {
    if (pending.get(id)?.token !== token) return;
    pending.delete(id);
    lastRequest.set(id,state.elapsed);
  }

  function hazardSummary(actor: Actor, victim?: Actor): string {
    const zone = disasterAt(world,actor);
    const rebuilding = findRebuildTarget(world,actor);
    const personal = `自身困境 ${Math.round(actor.distress ?? 0)}/100。`;
    const danger = zone ? `你在${DISASTERS[zone.kind].name}范围内，当前还未解除。` : '当前站在灾害范围外。';
    const help = victim ? `附近的${victim.name}需要协助，距你约 ${Math.round(distance(actor,victim))} 米。` : '';
    const work = rebuilding ? `附近的${DISASTERS[rebuilding.kind].name}已退去，仍有 ${rebuilding.damage} 点损伤待修复。` : '';
    return danger + personal + help + work;
  }

  function knowledgeSummary(actor: Actor, id: TribeId): string {
    const era = communityOf(world, actor)?.era ?? tribeEra(id);
    const known = era === 'camp' ? '营火取暖、烹煮、营地清理和朴素照护。开垦耕地后才能农耕。'
      : era === 'clan' ? '已经积累农耕经验，能建储藏屋储粮，也能扩建住所。'
      : era === 'village' ? '可以建设工坊，在工坊用木料制陶和制具。'
      : '已经会储粮、制陶和制具，可以在较广范围内扩建。';
    const vocation = state.people[actor.id].vocation;
    return `${ERA_NAMES[era]}。${known}本地只具备早期聚落的物资和方法，照护限于陪护、洁水、休息和保暖。你平时擅长${ACTION_NAMES[vocation]}，实际熟练度见个人经验。`;
  }

  function personHealthSummary(actor: Actor, patient?: Actor): string {
    const assistance = patient?.wellbeing?.ailment
      ? `离你约 ${Math.round(distance(actor, patient))} 米的${patient.name}有${AILMENT_NAMES[patient.wellbeing.ailment]}，需要照护。` : '';
    return `${healthDescription(actor, world)}${assistance}`;
  }

  function nextDecision(): PendingDecision | undefined {
    let candidate: Actor | undefined;
    let score = -Infinity;
    let candidateIndex = 0;
    for (let index = 0; index < decisionOrder.length; index++) {
      const actor = decisionOrder[(nextResident + index) % decisionOrder.length];
      const outstanding = pending.get(actor.id);
      if (outstanding && state.elapsed - outstanding.issuedAt <= MAX_DECISION_AGE) continue;
      if (state.elapsed - (lastRequest.get(actor.id) ?? -Infinity) < (modelDriven ? MODEL_REQUEST_DELAY : REDECISION_DELAY)) continue;
      if ((modelDriven || actor.source === 'model') && state.people[actor.id].job || beingEscorted(actor.id)) continue;
      const needs = actor.wellbeing;
      const healthUrgency = needs ? Math.max(needs.hunger, needs.thirst, needs.severity) : 0;
      const urgent = disasterAt(world,actor) ? 80 + (actor.distress ?? 0) * .12
        : rescueTarget(actor) ? 24 : findRebuildTarget(world,actor) ? 12 : healthUrgency >= 83 ? 10
          : state.people[actor.id].vocation === 'care' && careTarget(actor) ? 8 : 0;
      const neverAsked = lastRequest.has(actor.id) ? 0 : 32;
      if (urgent + neverAsked <= score) continue;
      candidate = actor;
      score = urgent + neverAsked;
      candidateIndex = index;
    }
    if (!candidate) return;
    nextResident = (nextResident + candidateIndex + 1) % decisionOrder.length;
    const actor = candidate;
    const actions = allowed(actor);
    const victim = actions.includes('rescue') ? rescueTarget(actor) : undefined;
    const patient = actions.includes('care') ? careTarget(actor) : undefined;
    const token = ++nextToken;
    const targets: Partial<Record<ResidentAction, string>> = {};
    const contacts: Partial<Record<'bond' | 'family' | 'child', string>> = {};
    const opportunities = [lineageContext(world, actor), miracleContext(world, actor), communityContext(world, actor)];
    for (const action of ['bond', 'family', 'child'] as const) {
      if (!actions.includes(action)) continue;
      const contact = lineageTarget(world, actor, action);
      if (contact) {
        contacts[action] = contact.name;
        targets[action] = contact.id;
        opportunities.push(`${ACTION_NAMES[action]}的对象是${contact.name}，相距约 ${Math.round(distance(contact, actor))} 米。`);
      }
    }
    if (actions.includes('collect')) targets.collect = collectTarget(world, actor)?.id;
    const destination = actions.includes('settle') ? settlementTarget(world, actor, safety) : undefined;
    pending.set(actor.id, {
      token, issuedAt: state.elapsed, rescueId: victim?.id, patientId: patient?.id,
      targets, actions: [...actions], destination,
    });
    lastRequest.set(actor.id, state.elapsed);
    const { name, role = '居民', energy = 0, tribeId = 'moss' } = actor;
    const community = communityOf(world, actor);
    const supplies = community ?? inventory(tribeId);
    const local = localClimateAt(world, actor.x, actor.z);
    const structures = [...new Set(facilities(tribeId).map(building => BUILDINGS[building.type].name))].join('、') || '暂无';
    const { windDirection, snowpack, soilIce, season } = world.climate;
    const wind = ['北','东北','东','东南','南','西南','西','西北'][Math.round((Math.PI + windDirection) * 4 / Math.PI) % 8];
    const breeze = local.windSpeed > 40 ? '强风' : local.windSpeed > 21 ? '风势较大' : local.windSpeed > 9 ? '有微风' : '近乎无风';
    const visibility = local.visibility < 38 ? '很难看清远处' : local.visibility < 72 ? '远处有些模糊' : '视野开阔';
    const clouds = local.cloudCover > 77 ? '厚云遮着天空' : local.cloudCover > 40 ? '云时常遮住天光' : '天空只有薄云';
    const ground = soilIce > 36 ? '，地面已经结冻' : snowpack > 8 ? '，有积雪未融' : '';
    return {
      id: actor.id, token,
      context: {
        name, role, hour: world.hour, weather: world.weather, food: supplies.food, wood: supplies.wood,
        forest: world.ecology.forest, moisture: world.ecology.moisture, energy,
        memory: state.people[actor.id].memory, actions,
        actorId: actor.id, age: Math.floor(actor.life?.age ?? 18),
        life: lifeSummary(actor, world).slice(0, 1550),
        contacts,
        socialNeeds: actor.life && { ...actor.life.needs },
        proposal: world.lineage?.offers.find(o => o.toId === actor.id && targets[o.action] === o.fromId)?.action,
        opportunities: opportunities.filter(Boolean).join(' ').slice(0, 1300),
        era: community?.era ?? tribeEra(tribeId), settlement: community?.name ?? tribeOf(tribeId).name,
        conditions: hazardSummary(actor, victim), diplomacy: community ? '我已迁居，原部落的交涉由留在那里的人负责。' : diplomacySummary(world,actor),
        temperature: Math.round(local.temperature), humidity: Math.round(local.humidity), airQuality: Math.round(local.airQuality),
        ecosystem: community ? communityContext(world, actor).slice(0, 360) : `本部 ${tribePopulation(tribeId)} 人，河湖水量 ${Math.round(world.biosphere.surfaceWater)}，野生植物 ${Math.round(world.biosphere.wildPlants)}，土壤养分 ${Math.round(world.biosphere.nutrients)}；本部设施 ${structures}。`,
        health: personHealthSummary(actor, patient), skills: skillDescription(actor), knowledge: knowledgeSummary(actor, tribeId),
        environment: `${SEASON_NAMES[season]}，脚下是${BIOME_NAMES[local.biome]}，${breeze}，风来自${wind}方，${visibility}，${clouds}${ground}。`,
      },
    };
  }

  function applyDecision(id: string, token: number, decision: ModelDecision): boolean {
    const ticket = pending.get(id);
    if (!ticket || ticket.token !== token || state.elapsed - ticket.issuedAt > MAX_DECISION_AGE) return false;
    pending.delete(id);
    const actor = actors.get(id);
    const reason = typeof decision?.reason === 'string' ? decision.reason.trim().slice(0, 160) : '';
    if (!actor || actor.kind !== 'resident' || !reason || !ticket.actions.includes(decision.action)
      || !allowed(actor).includes(decision.action)) return false;
    const target = decision.action === 'care' ? ticket.patientId
      : decision.action === 'rescue' ? ticket.rescueId : ticket.targets[decision.action];
    if (!start(actor, decision.action, 'model', reason, target, ticket.destination)) return false;
    if (typeof decision.speech === 'string' && decision.speech.trim()) {
      const listener = residents.find(other => other.id !== id && distance(other,actor) < 4.2);
      if (listener) actor.speech = { text: decision.speech.trim().slice(0,48), listenerId: listener.id,
        at: worldHour(world.day,world.hour) };
    }
    log('resident', `${actor.name}决定${ACTION_NAMES[decision.action]}`, `大模型决定 · ${reason}`, id);
    return true;
  }

  syncFoodWeb();
  updateCivilization();
  refreshTribes(world);
  if (!loaded) {
    for (const actor of residents) {
      const preferred = choose(actor);
      start(actor, preferred, 'local', reasonFor(preferred));
    }
  }

  return {
    checkMiraclePlacement: (power, point) => checkMiraclePlacement(world, power, point, safety),
    world, step, intervene, setModelDriven, triggerDisaster, checkDisasterPlacement, usePower, checkWildlifePlacement, place, checkPlacement, nextDecision, releaseDecision, applyDecision, nextWildlifeDecision, releaseWildlifeDecision, applyWildlifeDecision, snapshot: () => structuredClone(state) };
}
