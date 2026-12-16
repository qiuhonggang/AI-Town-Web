import { ERA_NAMES, type Actor, type BuildingType, type EventKind, type ResidentAction, type World } from './contracts';
import { disasterAt } from './simulation-disasters';
import { naturalWaterAt } from './simulation-health';
import { distance, onFoot, type Obstacle, type Point } from './simulation-navigation';
import { groundY } from './world-elevation';
import { biomeAt, INLET, LAKE, MAP_EDGE, MARSH, riverWidth, riverX, TARN, tribeHome, TRIBE_SITES } from './world-layout';
import { DISASTERS, type Tribe, type TribeId } from './world-systems';

export interface Community extends Omit<Tribe, 'id'> {
  id: string;
  origin: TribeId;
  foundedDay: number;
  founderId: string;
  farm: boolean;
  storehouse: boolean;
  workshop: boolean;
  affectedBy: string[];
}

type SafeSite = (point: Point) => boolean;
type Journal = (kind: EventKind, title: string, detail: string, actorId?: string) => void;
type Facility = Exclude<BuildingType, 'campfire'>;
type Stock = 'wood' | 'food';

const startWood = 14;
const startFood = 8;
const maxCommunities = 9;
const settlementNames = ['山泉', '鸣溪', '溪石', '青岸', '溪谷', '桦荫', '白苇', '河畔', '木湾'];
const settlementColors = [0xc1b36e, 0x90ba8e, 0xbf8a62, 0x8fbbbd, 0xbf9785, 0x8caa68];
const validSites = new Map<TribeId, Point[]>();

export function initializeCommunities(world: World): void {
  const present = new Set<string>();
  const retained: Community[] = [];
  if (Array.isArray(world.communities)) {
    for (const site of world.communities) {
      if (!site || typeof site.id !== 'string' || !/^hamlet-[1-9]$/.test(site.id) || present.has(site.id)
        || typeof site.name !== 'string' || typeof site.founderId !== 'string' || !Object.hasOwn(ERA_NAMES, site.era)
        || !TRIBE_SITES.some(tribe => tribe.id === site.origin)
        || ![site.x, site.z, site.food, site.wood, site.knowledge, site.buildings, site.foundedDay].every(Number.isFinite)
        || Math.max(Math.abs(site.x), Math.abs(site.z)) >= MAP_EDGE - 6) continue;
      present.add(site.id);
      site.food = Math.max(0, Math.floor(site.food));
      site.wood = Math.max(0, Math.floor(site.wood));
      site.buildings = Math.max(1, Math.min(4, Math.floor(site.buildings)));
      site.farm = site.farm === true;
      site.storehouse = site.storehouse === true;
      site.workshop = site.workshop === true;
      site.foundedDay = Math.max(1, Math.floor(site.foundedDay));
      if (!Number.isInteger(site.color)) site.color = settlementColors[retained.length % settlementColors.length];
      site.damage = Number.isFinite(site.damage) ? Math.max(0, Math.min(100, site.damage)) : 0;
      if (!Array.isArray(site.affectedBy)) site.affectedBy = [];
      if (!site.wellness || ![site.wellness.sanitation, site.wellness.cleanWater, site.wellness.preparedMeals].every(Number.isFinite)) {
        site.wellness = { sanitation: 62, cleanWater: 0, preparedMeals: 0, infirm: 0 };
      }
      retained.push(site);
      if (retained.length >= maxCommunities) break;
    }
  }
  world.communities = retained;
  for (const actor of world.actors) {
    if (actor.life?.communityId && !present.has(actor.life.communityId)) delete actor.life.communityId;
  }
}

export function communityOf(world: World, actor: Actor): Community | undefined {
  const id = actor.life?.communityId;
  return id ? world.communities?.find(site => site.id === id) : undefined;
}

export function communityLot(site: Point, facility: Facility): Point {
  const dx = facility === 'farm' ? 0 : facility === 'storehouse' ? -6.2 : 6.2;
  return { x: site.x + dx, z: site.z + (facility === 'farm' ? 5.9 : 4.4) };
}

export function communityObstacles(world: World): Obstacle[] {
  const obstacles: Obstacle[] = [];
  for (const site of world.communities ?? []) {
    for (let slot = 0; slot < site.buildings; slot++) {
      const [x, z] = tribeHome(site, slot);
      obstacles.push({ x, z, radius: 1.8 });
    }
    if (site.storehouse) obstacles.push({ ...communityLot(site, 'storehouse'), radius: 1.65 });
    if (site.workshop) obstacles.push({ ...communityLot(site, 'workshop'), radius: 1.88 });
  }
  return obstacles;
}

// Reserve a level clearing with space for the homes, fire and later workshops.
function clearingAt(site: Point): boolean {
  if (Math.max(Math.abs(site.x), Math.abs(site.z)) > MAP_EDGE - 12) return false;
  if (TRIBE_SITES.some(other => distance(site, other) < 23)) return false;
  if (!['grassland', 'woodland', 'wetland'].includes(biomeAt(site.x, site.z))) return false;
  const base = groundY(site.x, site.z);
  for (let dx = -8; dx <= 8; dx += 2) {
    for (let dz = -8; dz <= 8; dz += 2) {
      const x = site.x + dx, z = site.z + dz;
      if (!onFoot({ x,z }, 7) || Math.abs(groundY(x,z) - base) > 1.44) return false;
    }
  }
  for (let slot = 0; slot < 4; slot++) {
    const [x,z] = tribeHome({ ...site, id: 'hamlet-site' }, slot);
    const baseY = groundY(x,z);
    for (const [dx,dz] of [[1.4,1.4], [-1.4,1.4], [-1.4,-1.4], [1.4,-1.4]]) {
      if (Math.abs(groundY(x + dx,z + dz) - baseY) > .32) return false;
    }
  }
  return true;
}

// Settlers explore plausible water-side sites. Cache only seed-dependent land, never mutable resources or hazards.
function clearings(origin: TribeId): Point[] {
  const cached = validSites.get(origin);
  if (cached) return cached;
  const home = TRIBE_SITES.find(tribe => tribe.id === origin)!;
  const points: Point[] = [];
  const add = (x: number, z: number) => {
    const site = { x, z };
    if (distance(home, site) <= 110 && clearingAt(site)) points.push(site);
  };
  for (const side of [1, -1]) {
    for (let z = Math.floor(home.z) - 80; z <= home.z + 80; z += 3) {
      for (const offset of [12,15,18]) {
        const x = riverX(z) + (riverWidth(z) + offset) * side;
        add(x, z);
      }
    }
  }
  for (const lake of [LAKE, MARSH, TARN, INLET]) {
    for (let turn = 0; turn < 16; turn++) {
      const angle = turn * Math.PI / 8;
      add(lake.center[0] + Math.cos(angle) * (lake.width + 15), lake.center[1] + Math.sin(angle) * (lake.depth + 15));
    }
  }
  points.sort((a, b) => distance(home, a) - distance(home, b));
  validSites.set(origin, points);
  return points;
}

function freshSite(world: World, point: Point, safe?: SafeSite) {
  if (world.communities?.some(site => distance(point, site) < 22)
    || world.placed.some(item => distance(item,point) < 11)
    || world.disasters.some(zone => zone.phase === 'active' && distance(zone,point) <= zone.radius + 9)
    || (safe && !safe(point))) return false;
  return !!naturalWaterAt(world, point, shore => distance(point,shore) < 22 && !disasterAt(world, shore));
}

function members(world: World, site: Community) {
  return world.actors.filter(actor => actor.kind === 'resident' && actor.life?.communityId === site.id);
}

function familyIn(actor: Actor, residents: Actor[]) {
  return residents.some(other => other.id !== actor.id && other.life?.householdId === actor.life?.householdId);
}

function foundingResources(world: World, actor: Actor) {
  const origin = actor.tribeId ?? 'moss';
  const home = world.tribes.find(group => group.id === origin);
  const stock = origin === 'moss' ? world : home;
  const era = origin === 'moss' ? world.civilization.era : home?.era;
  if (!home || !stock || era === 'camp' || (world.communities?.length ?? 0) >= maxCommunities
    || stock.wood < startWood + 5 || actor.life?.communityId) return;
  const residents = world.actors.filter(other =>
    other.kind === 'resident' && (other.tribeId ?? 'moss') === origin && !other.life?.communityId);
  if (residents.length < 5 || stock.food < startFood + residents.length) return;
  const knowledge = Math.max(actor.skills?.survival ?? 0, actor.skills?.craft ?? 0, actor.skills?.farming ?? 0);
  if (knowledge < 17 || (!familyIn(actor, residents) && (era === 'clan' || knowledge < 23))) return;
  return { origin, home, stock, era, knowledge };
}

function joinable(world: World, actor: Actor, site: Community) {
  if (site.damage >= 75 || disasterAt(world, site)) return false;
  const settlers = members(world, site);
  const family = familyIn(actor, settlers);
  if (settlers.length >= site.buildings * 3 && !family) return false;
  if (settlers.length >= 12) return false;
  return family || distance(actor,site) < 17 || (site.origin === actor.tribeId && distance(actor,site) <= 74);
}

export function settlementTarget(world: World, actor: Actor, safe?: SafeSite): Point | undefined {
  if (!actor.life || actor.life.age < 18 || actor.life.communityId || (actor.energy ?? 0) <= 36
    || (actor.wellbeing?.severity ?? 0) > 50 || disasterAt(world,actor)) return;
  const candidates = (world.communities ?? [])
    .filter(site => joinable(world, actor, site) && (!safe || safe(site)))
    .sort((a,b) => distance(actor,a) - distance(actor,b));
  const kin = candidates.find(site => familyIn(actor, members(world,site)));
  const founding = foundingResources(world,actor);
  const known = kin ?? candidates[0];
  if (known && (kin || !founding || candidates.length === 1 && members(world, known).length < 3)) {
    return { x: known.x, z: known.z };
  }
  if (founding) {
    const reach = founding.era === 'clan' ? 79 : 110;
    const possible = clearings(founding.origin).find(site =>
      distance(founding.home, site) <= reach && freshSite(world, site, safe));
    if (possible) return { ...possible };
  }
  return known && { x:known.x, z:known.z };
}

function moveHousehold(world: World, actor: Actor, site: Community): void {
  actor.life!.communityId = site.id;
  for (const child of world.actors) {
    const life = child.life;
    if (!life || life.age >= 18 || life.communityId || !life.parentIds.includes(actor.id)) continue;
    // Dependent children take the next meal and rest at the new camp, walking there normally.
    life.communityId = site.id;
  }
}

export function completeSettlement(world: World, actor: Actor, goal: Point, safe?: SafeSite): string | undefined {
  if (!actor.life || actor.life.age < 18 || actor.life.communityId || distance(actor,goal) > 1.8
    || disasterAt(world, actor) || (safe && !safe(actor))) return;
  const sites = world.communities ??= [];
  const existing = sites.find(site => distance(site, actor) <= 2);
  if (existing) {
    if (!joinable(world,actor,existing)) return;
    moveHousehold(world, actor, existing);
    return `抵达${existing.name}，我在这里安家，今后和当地人共同劳作。`;
  }
  const resources = foundingResources(world,actor);
  if (!resources) return;
  const { origin, home, stock, knowledge, era } = resources;
  const center = clearings(origin).find(site => distance(actor,site) < 1.8);
  if (!center || distance(center, home) > (era === 'clan' ? 79 : 110) || !freshSite(world, center, safe)) return;
  const number = settlementNames.findIndex((_, index) => !sites.some(site => site.id === `hamlet-${index + 1}`));
  if (number < 0) return;
  const site: Community = {
    id: `hamlet-${number + 1}`, name: `${settlementNames[number]}部`, ...center, origin,
    color: settlementColors[number % settlementColors.length], founderId: actor.id, foundedDay: world.day,
    era: 'camp', buildings: 1, knowledge: Math.min(12, Math.floor(knowledge * .35)), damage: 0,
    food: startFood - 3, wood: startWood - 8,
    wellness: { sanitation: 64, cleanWater: 0, preparedMeals: 0, infirm: 0 },
    farm: false, storehouse: false, workshop: false, affectedBy: [],
  };
  stock.food -= startFood;
  stock.wood -= startWood;
  home.food = stock.food;
  home.wood = stock.wood;
  sites.push(site);
  moveHousehold(world, actor, site);
  return `在水边建起${site.name}。从${home.name}带来 ${startFood} 份口粮与 ${startWood} 份木料，搭好第一座住所和营火。`;
}

export function communityRoom(site: Community, resource: Stock): number {
  const max = (site.storehouse ? 71 : 22) + site.buildings * (resource === 'food' ? 8 : 6);
  return Math.max(0, max - site[resource]);
}

export function depositCommunity(world: World, actor: Actor, resource: Stock, amount: number): number {
  const site = communityOf(world,actor);
  if (!site || !Number.isFinite(amount) || amount <= 0) return 0;
  const stored = Math.min(communityRoom(site,resource), Math.floor(amount));
  site[resource] += stored;
  return stored;
}

type Project = { name: string; site: Point; wood: number; food: number; type: 'repair' | 'home' | Facility };

function nextProject(world: World, site: Community): Project | undefined {
  if (disasterAt(world,site)) return;
  const residents = members(world,site).length;
  if (site.damage > 0) return { name: '修复住所', site, wood: 4, food: 0, type: 'repair' };
  if (!site.farm) return { name: '开垦耕地', site: communityLot(site, 'farm'), wood: 5, food: 2, type: 'farm' };
  if (site.buildings < 4 && residents > site.buildings * 2) {
    const [x,z] = tribeHome(site,site.buildings);
    return { name: '搭建新住所', site: { x, z }, wood: 9, food: 2, type: 'home' };
  }
  if (site.era === 'clan' && !site.storehouse) return { name: '建储藏屋', site: communityLot(site, 'storehouse'), wood: 10, food: 2, type: 'storehouse' };
  if (site.era === 'village' && !site.workshop) return { name: '建工坊', site: communityLot(site, 'workshop'), wood: 13, food: 3, type: 'workshop' };
}

function readyProject(world: World, site: Community) {
  const project = nextProject(world,site);
  if (project && site.food >= project.food && site.wood >= project.wood && !disasterAt(world,project.site)) return project;
}

export function buildCommunity(world: World, actor: Actor): string | undefined {
  const site = communityOf(world,actor);
  if (!site) return;
  const project = readyProject(world,site);
  if (!project || distance(actor,project.site) > 3.1) return;
  site.food -= project.food;
  site.wood -= project.wood;
  if (project.type === 'home') site.buildings++;
  else if (project.type === 'repair') site.damage = Math.max(0,site.damage - 36);
  else site[project.type] = true;
  return `在${site.name}完成${project.name}，用了 ${project.wood} 份木材、${project.food} 份粮食。`;
}

export function communityTarget(world: World, actor: Actor, action: ResidentAction): Point | undefined {
  const site = communityOf(world,actor);
  if (!site) return;
  const lane = (actor.variant % 5 - 2) * .33;
  switch (action) {
    case 'rest': return { x:site.x + lane, z:site.z + 1.7 };
    case 'farm': return site.farm ? communityLot(site,'farm') : undefined;
    case 'build': {
      const project = readyProject(world,site);
      if (!project) return;
      if (project.type === 'repair') return { x: site.x - 1.5, z:site.z + lane };
      const length = distance(site,project.site);
      return { x: project.site.x + (site.x - project.site.x) * 2.22 / length,
        z: project.site.z + (site.z - project.site.z) * 2.22 / length };
    }
    case 'craft': {
      if (!site.workshop || site.wood < 1) return;
      const workshop = communityLot(site,'workshop');
      return { x:workshop.x - .7, z:workshop.z - 2.2 };
    }
    case 'forage': return { x:site.x - 8, z:site.z + 1.12 + lane };
    case 'wood': return { x:site.x + 8, z:site.z - 1.8 + lane };
    case 'plant': return { x:site.x - 6.6 + lane, z:site.z - 6.6 };
    case 'fish': return naturalWaterAt(world,site, shore => distance(shore,site) < 22 && !disasterAt(world,shore))?.point;
    default: return;
  }
}

export function communityContext(world: World, actor: Actor): string {
  const site = communityOf(world,actor);
  if (!site) {
    const target = settlementTarget(world,actor);
    if (!target) return '';
    const other = world.communities?.find(other => distance(other,target) < 2);
    return other ? `可以迁居到${other.name}，与那里的家人或乡邻一同生活。`
      : `附近水边有可定居的平地。若选择另建小聚落，可取用本部 ${startFood} 份粮食、${startWood} 份木材，亲自前往安家。`;
  }
  const plan = nextProject(world,site);
  const project = plan ? `可筹备${plan.name}，需木材 ${plan.wood}、口粮 ${plan.food}。` : '';
  return `我住在${site.name}，这里有 ${members(world,site).length} 人，处于${ERA_NAMES[site.era]}，有 ${site.buildings} 间住所${site.farm ? '、耕地' : ''}${site.storehouse ? '、储藏屋' : ''}${site.workshop ? '、工坊' : ''}，余粮 ${site.food}，木料 ${site.wood}。${project}`;
}

export function tickCommunities(world: World, seconds: number, log: Journal): void {
  if (!world.communities?.length || !Number.isFinite(seconds) || seconds <= 0) return;
  for (const site of world.communities) {
    for (const zone of world.disasters) {
      if (zone.phase !== 'active' || distance(zone, site) > zone.radius + 4 || site.affectedBy.includes(zone.id)) continue;
      site.affectedBy.push(zone.id);
      site.damage = Math.min(100, site.damage + (zone.kind === 'quake' ? 48 : 32));
      site.food = Math.max(0, site.food - (zone.kind === 'flood' ? 7 : 3));
      site.wood = Math.max(0, site.wood - (zone.kind === 'fire' ? 7 : 3));
      log('world', `${site.name}遭遇${DISASTERS[zone.kind].name}`, '住所受损，营地储备也有损失。');
    }
    if (site.affectedBy.length) {
      site.affectedBy = site.affectedBy.filter(id => world.disasters.some(zone => zone.id === id && zone.phase === 'active'));
    }
    if (site.damage > 36) continue;
    const prior = site.era;
    if (prior === 'camp' && site.farm && site.knowledge >= 14 && site.food >= 4) site.era = 'clan';
    if (prior === 'clan' && site.storehouse && site.knowledge >= 32 && site.buildings >= 2) site.era = 'village';
    if (prior === 'village' && site.workshop && site.knowledge >= 58 && site.buildings >= 3 && site.food >= 12) site.era = 'town';
    if (site.era !== prior) log('world', `${site.name}进入${ERA_NAMES[site.era]}`, '这里的居民靠自己的劳动改进了生活条件。');
  }
}
