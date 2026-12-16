import type { Actor, World } from './contracts';
import { storageLimit } from './simulation-civilization';
import { TRIBE_SITES, waterRisk } from './world-layout';
import type { GroundPoint, Tribe, TribeId, TribeRelation } from './world-systems';

type ContactAction = 'trade' | 'negotiate' | 'contest';
type Stock = 'food' | 'wood';
const MAIN: TribeId = 'moss';
const stockName: Record<Stock, string> = { food: '粮食', wood: '木料' };
const floor = (amount: number, max: number) => Math.max(0, Math.min(max, amount));

const openingStock: Record<TribeId, { food: number; wood: number }> = {
  moss: { food: 0, wood: 0 },
  pine: { food: 24, wood: 32 },
  reed: { food: 35, wood: 20 },
};
const startTensions = [23, 29, 18];

export function createTribes(world: World) {
  for (const site of TRIBE_SITES) {
    if (world.tribes.some(tribe => tribe.id === site.id)) continue;
    const stock = openingStock[site.id];
    world.tribes.push({ ...site, ...stock, buildings: 2, knowledge: 0, era: 'camp', damage: 0 });
  }
  let relationIndex = 0;
  for (const [index, site] of TRIBE_SITES.entries()) {
    for (const other of TRIBE_SITES.slice(index + 1)) {
      const tension = startTensions[relationIndex++];
      if (relationFor(world, site.id, other.id)) continue;
      world.relations.push({ left: site.id, right: other.id, tension, trades: 0, disputes: 0 });
    }
  }
  refreshTribes(world);
}

export function refreshTribes(world: World) {
  for (const tribe of world.tribes) {
    if (tribe.id === MAIN) {
      tribe.food = world.food;
      tribe.wood = world.wood;
      tribe.buildings = world.buildings;
      tribe.knowledge = world.civilization.knowledge;
      tribe.era = world.civilization.era;
      continue;
    }
    if (tribe.damage >= 53) continue;
    // A second settlement advances only through knowledge and houses earned
    // by its own residents, even if the main village is already a town.
    if (tribe.era === 'camp' && tribe.knowledge >= 14 && tribe.food >= 9) tribe.era = 'clan';
    if (tribe.era === 'clan' && tribe.knowledge >= 31 && tribe.buildings >= 3 && tribe.food >= 10) tribe.era = 'village';
    if (tribe.era === 'village' && tribe.knowledge >= 58 && tribe.buildings >= 5 && tribe.food >= 16) tribe.era = 'town';
  }
}

function relationFor(world: World, a: TribeId, b: TribeId): TribeRelation | undefined {
  return world.relations.find(relation => (relation.left === a && relation.right === b)
    || (relation.left === b && relation.right === a));
}

function stockOf(world: World, tribe: Tribe, resource: Stock) {
  return tribe.id === MAIN ? world[resource] : tribe[resource];
}

function setStock(world: World, tribe: Tribe, resource: Stock, value: number) {
  tribe[resource] = Math.max(0, value);
  if (tribe.id === MAIN) world[resource] = tribe[resource];
}

function spareCapacity(world: World, tribe: Tribe, resource: Stock) {
  const facilities = world.placed.filter(item => world.tribes.every(other => other === tribe
    || Math.hypot(item.x - tribe.x, item.z - tribe.z) <= Math.hypot(item.x - other.x, item.z - other.z)));
  const residents = world.actors.filter(actor => actor.kind === 'resident' && !actor.life?.communityId && (actor.tribeId ?? MAIN) === tribe.id).length;
  return Math.max(0, storageLimit(facilities, resource, residents) - stockOf(world, tribe, resource));
}

interface Exchange {
  give: Stock;
  get: Stock;
  units: number;
}

function exchangeFor(world: World, own: Tribe, other: Tribe): Exchange | undefined {
  const exchanges = [
    { give: 'food', get: 'wood' },
    { give: 'wood', get: 'food' },
  ] as const;
  let best: Exchange | undefined;
  let score = -Infinity;
  for (const { give, get } of exchanges) {
    const sell = stockOf(world, own, give);
    const otherSale = stockOf(world, other, get);
    const units = Math.min(5, Math.floor(sell - 8), Math.floor(otherSale - 8),
      Math.floor(spareCapacity(world, own, get)), Math.floor(spareCapacity(world, other, give)));
    if (units < 2) continue;
    const preference = (sell - stockOf(world, own, get)) + .44 * (otherSale - stockOf(world, other, give));
    if (preference > score) {
      best = { give, get, units };
      score = preference;
    }
  }
  return best;
}

function contestResource(world: World, own: Tribe, other: Tribe): Stock | undefined {
  const offeredFood = stockOf(world, other, 'food') >= 9 && spareCapacity(world, own, 'food') >= 1;
  const offeredWood = stockOf(world, other, 'wood') >= 9 && spareCapacity(world, own, 'wood') >= 1;
  if (!offeredFood && !offeredWood) return;
  return offeredWood && (!offeredFood || stockOf(world, own, 'wood') < stockOf(world, own, 'food') * .64) ? 'wood' : 'food';
}

function feasible(world: World, own: Tribe, other: Tribe, relation: TribeRelation, action: ContactAction) {
  switch (action) {
    case 'trade': return relation.tension <= 72 && !!exchangeFor(world, own, other);
    case 'negotiate': return relation.tension >= 12;
    case 'contest': return relation.tension >= 23 && !!contestResource(world, own, other);
  }
}

function meetingPoint(a: Tribe, b: Tribe): GroundPoint {
  const ordered = a.id < b.id ? [a,b] : [b,a];
  const x = (a.x + b.x) * .5;
  const z = (a.z + b.z) * .5;
  const length = Math.max(1, Math.hypot(a.x - b.x, a.z - b.z));
  // Use the same point for both sides. If the midpoint is wet, trace
  // along its perpendicular until a mutually accessible land point is found.
  const dx = (ordered[0].z - ordered[1].z) / length;
  const dz = (ordered[1].x - ordered[0].x) / length;
  for (let index = 0; index < 18; index++) {
    const shift = index === 0 ? 0 : Math.ceil(index / 2) * (index % 2 ? 3 : -3);
    const point = { x: x + dx * shift, z: z + dz * shift };
    if (!waterRisk(point.x, point.z)) return point;
  }
  return { x: ordered[0].x, z: ordered[0].z };
}

export function tradeTarget(
  world: World, actor: Actor, action?: ContactAction,
): { point: GroundPoint; otherId: TribeId } | undefined {
  const own = world.tribes.find(tribe => tribe.id === (actor.tribeId ?? MAIN));
  if (!own) return;
  let chosen: { point: GroundPoint; otherId: TribeId } | undefined;
  let score = Infinity;
  for (const other of world.tribes) {
    if (other.id === own.id) continue;
    const relation = relationFor(world, own.id, other.id);
    if (!relation || action && !feasible(world, own, other, relation, action)) continue;
    const point = meetingPoint(own, other);
    const distance = Math.hypot(point.x - actor.x, point.z - actor.z);
    const priority = action === 'negotiate' || action === 'contest' ? relation.tension * .28 : 0;
    if (distance - priority < score) {
      chosen = { point, otherId: other.id };
      score = distance - priority;
    }
  }
  return chosen;
}

export function tribalOutcome(action: ContactAction, world: World, actor: Actor, otherId: TribeId): string {
  const own = world.tribes.find(tribe => tribe.id === (actor.tribeId ?? MAIN));
  const other = world.tribes.find(tribe => tribe.id === otherId);
  if (!own || !other || own === other) return '这次没有找到可以会合的部落。';
  const relation = relationFor(world, own.id, other.id);
  if (!relation) return '双方还没有建立往来。';
  if (!feasible(world, own, other, relation, action)) {
    return action === 'trade' ? '边界的物资或关系已经变化，没能达成交换。' : '抵达后局势已经变化，没有继续争执。';
  }
  switch (action) {
    case 'trade': {
      const exchange = exchangeFor(world, own, other)!;
      const { give, get, units } = exchange;
      setStock(world, own, give, stockOf(world, own, give) - units);
      setStock(world, other, give, stockOf(world, other, give) + units);
      setStock(world, own, get, stockOf(world, own, get) + units);
      setStock(world, other, get, stockOf(world, other, get) - units);
      relation.trades++;
      relation.tension = floor(relation.tension - 8, 100);
      return `和${other.name}用 ${units} 份${stockName[give]}换回 ${units} 份${stockName[get]}，边界紧张度下降。`;
    }
    case 'negotiate':
      relation.tension = floor(relation.tension - 17, 100);
      return `和${other.name}约定轮流使用边界资源，紧张度降至 ${relation.tension}。`;
    case 'contest': {
      const resource = contestResource(world, own, other)!;
      const units = Math.min(4, Math.floor(stockOf(world, other, resource) - 7), Math.floor(spareCapacity(world, own, resource)));
      setStock(world, other, resource, stockOf(world, other, resource) - units);
      setStock(world, own, resource, stockOf(world, own, resource) + units);
      relation.disputes++;
      relation.tension = floor(relation.tension + 16, 100);
      return `与${other.name}争用边界补给，带回 ${units} 份${stockName[resource]}，紧张度升至 ${relation.tension}。`;
    }
  }
}

export function diplomacySummary(world: World, actor: Actor): string {
  const own = world.tribes.find(tribe => tribe.id === (actor.tribeId ?? MAIN));
  if (!own) return '';
  const contacts = world.tribes.flatMap(other => {
    const relation = relationFor(world, own.id, other.id);
    return relation ? [`${other.name}紧张度${relation.tension}，交换${relation.trades}次，争执${relation.disputes}次`] : [];
  });
  return contacts.join('；');
}
