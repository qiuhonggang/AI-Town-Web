import { worldHour, DAY_SECONDS, DAYS_PER_YEAR, type Actor, type Era, type ResidentAction, type World } from './contracts';
import type { GroundPoint } from './world-systems';
import { SKILL_NAMES, type Skill } from './world-realism';
import { mapHash } from './world-layout';
import { createWellbeing } from './simulation-health';
import { disasterAt } from './simulation-disasters';
import { bond, hydrateLife, interpretEvent, remember } from './resident-life';
import { communityOf } from './settlements';

export type LineageAction = 'bond' | 'family' | 'child';

interface Offer {
  action: 'family' | 'child';
  fromId: string;
  toId: string;
  expires: number;
}

interface Expecting {
  motherId: string;
  fatherId: string;
  due: number;
}

export interface LineageState {
  deceased: { actor: Actor; at: number; cause: string; vocation?: ResidentAction }[];
  expecting: Expecting[];
  offers: Offer[];
  blessings: Record<string, number>;
  frailty: Record<string, number>;
  serial: number;
}

export interface LineageCallbacks {
  add(actor: Actor, vocation?: ResidentAction): void;
  remove(actor: Actor): void;
  safe(point: GroundPoint): boolean;
  log(title: string, detail: string, actorId?: string): void;
  vocation?(actor: Actor): ResidentAction;
  mature?(actor: Actor, vocation: ResidentAction): void;
}

const MAX_RESIDENTS = 96;
const now = (world: World) => worldHour(world.day, world.hour);
const distance = (a: GroundPoint, b: GroundPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const living = (world: World, id?: string) => id ? world.actors.find(a => a.kind === 'resident' && a.id === id) : undefined;
const person = (world: World, id: string) => living(world, id) ?? world.lineage?.deceased.find(d => d.actor.id === id)?.actor;

export function initializeLineage(world: World): LineageState {
  if (!world.lineage || typeof world.lineage !== 'object' || Array.isArray(world.lineage)) {
    world.lineage = { serial: 0, deceased: [], expecting: [], offers: [], blessings: {}, frailty: {} };
  }
  const history = world.lineage;
  if (!Number.isSafeInteger(history.serial) || history.serial < 0 || history.serial > 1e9) history.serial = 0;
  history.deceased = Array.isArray(history.deceased) ? history.deceased.filter(d =>
    d?.actor?.kind === 'resident' && typeof d.actor.id === 'string' && typeof d.actor.name === 'string'
    && Number.isFinite(d.actor.x) && Number.isFinite(d.actor.z) && Number.isFinite(d.at) && !living(world, d.actor.id)) : [];
  history.expecting = Array.isArray(history.expecting) ? history.expecting.filter(e =>
    e && typeof e.fatherId === 'string' && Number.isFinite(e.due) && living(world, e.motherId)) : [];
  history.offers = Array.isArray(history.offers) ? history.offers.filter(offer =>
    (offer?.action === 'family' || offer?.action === 'child') && Number.isFinite(offer.expires)
    && offer.expires > now(world) && living(world, offer.fromId) && living(world, offer.toId)) : [];
  if (!history.blessings || typeof history.blessings !== 'object') history.blessings = {};
  if (!history.frailty || typeof history.frailty !== 'object') history.frailty = {};
  return history;
}

const youthActivities = new Set(['eat', 'drink', 'rest', 'evacuate', 'bond']);
const learnerActivities = new Set(['farm', 'craft', 'cook', 'clean', 'care']);

export function youthAllows(actor: Actor, action: ResidentAction): boolean {
  const age = actor.life?.age ?? 18;
  return age >= 18 || youthActivities.has(action)
    || age >= 6 && (action === 'plant' || action === 'forage')
    || age >= 12 && learnerActivities.has(action);
}

function closeKin(world: World, a: Actor, b: Actor): boolean {
  const ancestors = (actor: Actor) => {
    const parents = actor.life?.parentIds ?? [];
    return [actor.id, ...parents, ...parents.flatMap(id => person(world, id)?.life?.parentIds ?? [])];
  };
  const first = new Set(ancestors(a));
  return ancestors(b).some(id => first.has(id));
}

function sameSettlement(a: Actor, b: Actor): boolean {
  return (a.life?.communityId ?? a.tribeId ?? 'moss') === (b.life?.communityId ?? b.tribeId ?? 'moss');
}

function householdResources(world: World, actor: Actor) {
  const local = communityOf(world, actor);
  if (local) return local;
  if (!actor.tribeId || actor.tribeId === 'moss') {
    return {
      era: world.civilization.era,
      buildings: world.buildings,
      wellness: world.tribes.find(t => t.id === 'moss')?.wellness,
      get food() { return world.food; },
      set food(value: number) { world.food = value; },
    };
  }
  return world.tribes.find(t => t.id === actor.tribeId);
}

// The same amount of space can support more dependants once dwellings and stores improve.
const householdLimits: Record<Era, { children: number; places: number; reserve: number }> = {
  camp: { children: 1, places: 9, reserve: 9 },
  clan: { children: 2, places: 10, reserve: 8 },
  village: { children: 3, places: 11, reserve: 7 },
  town: { children: 4, places: 12, reserve: 6 },
};

function childPossible(world: World, a: Actor, b: Actor): boolean {
  const one = a.life!, two = b.life!;
  if (one.partnerId !== b.id || two.partnerId !== a.id || one.sex === two.sex) return false;
  const mother = one.sex === 'female' ? a : b;
  if (mother.life!.age >= 46 || one.age < 18 || two.age < 18) return false;
  const history = world.lineage!;
  if (history.expecting.some(e => e.motherId === mother.id)) return false;
  const supplies = householdResources(world, a);
  if (!supplies) return false;
  const limits = householdLimits[supplies.era];
  const ages = mother.life!.childrenIds.map(id => living(world, id)?.life?.age ?? Infinity);
  if (ages.some(age => age < 1.5) || ages.filter(age => age < 18).length >= limits.children) return false;
  const residents = world.actors.filter(other => other.kind === 'resident');
  const localCount = residents.filter(other => sameSettlement(a, other)).length;
  const coming = history.expecting.filter(entry => {
    const parent = living(world, entry.motherId);
    return parent && sameSettlement(parent, a);
  }).length;
  return residents.length + history.expecting.length < MAX_RESIDENTS
    && localCount + coming < supplies.buildings * limits.places
    && supplies.food >= Math.ceil(localCount * .75) + limits.reserve
    && (supplies.wellness?.sanitation ?? 60) >= 30
    && [a,b].every(parent => (parent.wellbeing?.severity ?? 0) < 45
      && (parent.wellbeing?.hunger ?? 0) < 75 && (parent.wellbeing?.thirst ?? 0) < 75);
}

function canPair(world: World, actor: Actor, other: Actor) {
  const a = actor.life!, b = other.life!;
  return !a.partnerId && !b.partnerId && a.age >= 18 && b.age >= 18
    && a.householdId !== b.householdId && a.sex !== b.sex
    && (a.relationships[other.id] ?? 0) >= 22 && (b.relationships[actor.id] ?? 0) >= 22
    && !closeKin(world, actor, other);
}

function isOffer(world: World, fromId: string, toId: string, action: LineageAction) {
  return world.lineage?.offers.some(o => o.fromId === fromId && o.toId === toId && o.action === action && o.expires > now(world));
}

export function lineageTarget(world: World, actor: Actor, action: LineageAction, targetId?: string): Actor | undefined {
  const life = actor.life;
  if (!life || actor.kind !== 'resident' || !world.lineage || disasterAt(world, actor)) return;
  if (action === 'family' && (life.partnerId || life.age < 18)) return;
  if (action === 'child' && (!life.partnerId || life.age < 18)) return;
  let best: Actor | undefined;
  let bestScore = -Infinity;
  for (const other of world.actors) {
    if (other.kind !== 'resident' || !other.life || actor.id === other.id || targetId && targetId !== other.id
      || !sameSettlement(actor, other) || disasterAt(world, other)) continue;
    const gap = distance(actor, other);
    if (gap > (life.age < 6 ? 6 : 16)) continue;
    if (action === 'family' && !canPair(world, actor, other)) continue;
    if (action === 'child' && (life.partnerId !== other.id || !childPossible(world, actor, other))) continue;
    const answersOffer = isOffer(world, other.id, actor.id, action);
    if (!answersOffer && isOffer(world, actor.id, other.id, action)) continue;
    const ownChild = life.childrenIds.includes(other.id) && other.life.age < 18;
    const urgent = ownChild && Math.max(other.wellbeing?.thirst ?? 0, other.wellbeing?.hunger ?? 0) > 45;
    const parent = life.parentIds.includes(other.id);
    const affinity = life.relationships[other.id] ?? 0;
    const care = life.age < 6 && other.life.age >= 18 ? (parent ? 150 : 35) : 0;
    const score = (answersOffer ? 500 : 0) + (urgent ? 120 : 0) + care
      + Math.min(35, affinity) * (action === 'bond' ? .18 : .55) - gap;
    if (score > bestScore) {
      bestScore = score;
      best = other;
    }
  }
  return best;
}

function shareWithChild(world: World, adult: Actor, child: Actor): string {
  if (!adult.life || !child.life || !child.wellbeing || adult.life.age < 18 || child.life.age >= 18
    || adult.life.householdId !== child.life.householdId) return '';
  const stock = householdResources(world, adult);
  if (!stock) return '';
  const meals = stock.wellness;
  const help: string[] = [];
  if (child.wellbeing.hunger > 35 && ((meals?.preparedMeals ?? 0) >= 1 || stock.food >= 1)) {
    if (meals && meals.preparedMeals >= 1) meals.preparedMeals--;
    else stock.food--;
    child.wellbeing.hunger = Math.max(0, child.wellbeing.hunger - 44);
    help.push('一份食物');
  }
  if (child.wellbeing.thirst > 35 && meals && meals.cleanWater >= 1) {
    meals.cleanWater--;
    child.wellbeing.thirst = Math.max(0, child.wellbeing.thirst - 49);
    help.push('一份净水');
  }
  const care = help.length ? `${adult.name}给${child.name}留了${help.join('和')}。` : '';
  if (child.life.age < 6 || !adult.skills || !child.skills) return care;
  // Children can only learn skills their family has practised with the tools available locally.
  const teachable: Skill[] = ['survival', 'foraging', 'care'];
  if (stock.era !== 'camp') teachable.push('farming');
  if (child.life.age >= 12 && (stock.era === 'village' || stock.era === 'town')) teachable.push('craft');
  const teacher = adult.skills, novice = child.skills;
  const gap = (skill: Skill) => teacher[skill] - novice[skill];
  const lesson = teachable.reduce((best, key) => gap(key) > gap(best) ? key : best);
  if (gap(lesson) < 2) return care;
  novice[lesson] += Math.min(2, gap(lesson) * .1);
  return care + `${child.name}从${adult.name}那里学到了一点${SKILL_NAMES[lesson]}。`;
}

export function completeLineage(world: World, actor: Actor, action: LineageAction, targetId?: string): string {
  const other = targetId && lineageTarget(world, actor, action, targetId);
  if (!other || !actor.life || !other.life || distance(actor, other) > 3) return '没能在附近见到合适的人，等下次再谈。';
  const history = world.lineage!;
  const first = actor.life, second = other.life;
  let result: string;
  if (action === 'bond') {
    const shared = shareWithChild(world, actor, other) || shareWithChild(world, other, actor);
    bond(actor, other, 12);
    for (const member of [first, second]) {
      member.needs.social = Math.max(0, member.needs.social - 35);
      member.needs.belonging = Math.max(0, member.needs.belonging - 16);
    }
    result = `${actor.name}和${other.name}一起聊了近况。${shared}`;
  } else if (!isOffer(world, other.id, actor.id, action)) {
    history.offers = history.offers.filter(o => o.fromId !== actor.id);
    history.offers.push({action, fromId: actor.id, toId: other.id, expires: now(world) + 48});
    result = `${actor.name}和${other.name}谈起${action === 'family' ? '一起成家' : '共同养育孩子'}的打算，正在等对方答复。`;
  } else {
    const pair = [actor.id, other.id];
    history.offers = history.offers.filter(o => !pair.includes(o.fromId) && !pair.includes(o.toId));
    bond(actor, other, 20);
    if (action === 'family') {
      const household = 'house-' + pair.sort().join('-');
      for (const childId of [...first.childrenIds, ...second.childrenIds]) {
        const child = living(world, childId);
        if (child?.life && child.life.age < 18 && [first.householdId, second.householdId].includes(child.life.householdId)) {
          child.life.householdId = household;
        }
      }
      first.partnerId = other.id;
      second.partnerId = actor.id;
      first.householdId = second.householdId = household;
      first.needs.belonging = second.needs.belonging = 5;
      result = `${actor.name}和${other.name}都愿意共同生活，组成了一个家庭。`;
    } else {
      const [mother, father] = first.sex === 'female' ? [actor, other] : [other, actor];
      const blessed = pair.some(id => history.blessings[id] > now(world));
      history.expecting.push({motherId: mother.id, fatherId: father.id, due: now(world) + (blessed ? 1 : 24) * 24});
      for (const id of pair) delete history.blessings[id];
      result = `${mother.name}和${father.name}共同决定养育孩子，开始为新生命准备住所与口粮。`;
    }
  }
  remember(other, world, result);
  remember(actor, world, result);
  return result;
}

export function lineageContext(world: World, actor: Actor): string {
  const history = world.lineage;
  if (!history || !actor.life) return '';
  const details: string[] = [];
  const expecting = history.expecting.find(e => e.motherId === actor.id || e.fatherId === actor.id);
  if (expecting) details.push('家庭正准备迎接孩子，要留意住所、饮水和口粮。');
  if (history.blessings[actor.id] > now(world)) details.push('最近做过关于新生命的梦，是否成家育儿仍由你自己决定。');
  for (const action of ['bond', 'family', 'child'] as const) {
    const target = lineageTarget(world, actor, action);
    if (!target) continue;
    if (action === 'bond') {
      const dependent = actor.life.childrenIds.includes(target.id) && (target.life?.age ?? 18) < 18;
      details.push(dependent ? `可陪伴孩子${target.name}，留意是否需要食物和水。` : `可与附近的${target.name}交谈。`);
    } else {
      const subject = action === 'family' ? '组建家庭' : '一起养育孩子';
      details.push(isOffer(world, target.id, actor.id, action)
        ? `${target.name}想和你${subject}，只有愿意时才选${action}答应。`
        : `若愿意，可向${target.name}提议${subject}，须等对方答复。`);
    }
  }
  return details.join('');
}

export function childBlessing(world: World, actor: Actor): string | undefined {
  if (actor.kind !== 'resident' || !actor.life || actor.life.age < 18) return;
  const history = world.lineage ?? initializeLineage(world);
  const expecting = history.expecting.find(entry => entry.motherId === actor.id || entry.fatherId === actor.id);
  if (expecting) {
    expecting.due = Math.min(expecting.due, now(world) + 24);
    return `${actor.name}梦见新生命将至，家人开始准备迎接孩子。`;
  }
  history.blessings[actor.id] = now(world) + DAYS_PER_YEAR * 24;
  return `${actor.name}梦见了摇篮，是否养育孩子仍由家庭共同商量。`;
}

function nearbySpace(world: World, position: GroundPoint, callbacks: LineageCallbacks): GroundPoint | undefined {
  for (const radius of [.8, 1.55, 2.4, 3.6]) {
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      const point = { x: position.x + radius * Math.cos(angle), z: position.z + radius * Math.sin(angle) };
      if (callbacks.safe(point) && !world.actors.some(other => distance(other, point) < .48)) return point;
    }
  }
}

const childPrefixes = '山溪阿朝小南青云星雨松岩沐禾秋麦岚';
const childSuffixes = '棠满谷泉安栗石芽来林岑舟兰果野晴燕白杏鹿鸣茵梅冬池原禾夏榆';

function childName(serial: number, world: World) {
  const names = new Set(world.actors.map(a => a.name));
  for (const d of world.lineage?.deceased ?? []) names.add(d.actor.name);
  const count = childPrefixes.length * childSuffixes.length;
  const start = Math.floor(mapHash(serial, 362) * count);
  for (let step = 0; step < count; step++) {
    const index = (start + step) % count;
    const name = childPrefixes[index % childPrefixes.length] + childSuffixes[Math.floor(index / childPrefixes.length)];
    if (!names.has(name)) return name;
  }
  return '新芽' + serial;
}

function welcomeChild(world: World, entry: Expecting, callbacks: LineageCallbacks): boolean {
  const mother = living(world, entry.motherId), father = person(world, entry.fatherId);
  if (!mother?.life || !father?.life) return true;
  if (disasterAt(world, mother)) return false;
  const site = nearbySpace(world, mother, callbacks);
  if (!site) return false;
  const history = world.lineage!;
  do { history.serial++; } while (person(world, 'child-' + history.serial));
  const id = 'child-' + history.serial;
  const variant = 28 + history.serial;
  const newborn: Actor = {
    id, kind: 'resident', name: childName(history.serial, world), role: '婴儿',
    tribeId: mother.tribeId ?? 'moss', ...site, variant, heading: 0, energy: 80, walking: false,
    awaitingModel: true, wellbeing: createWellbeing(variant),
    skills: { foraging: 0, farming: 0, craft: 0, care: 0, survival: 0 },
  };
  const life = hydrateLife(newborn);
  life.age = 0;
  life.householdId = mother.life.householdId;
  life.communityId = mother.life.communityId;
  life.parentIds = [mother.id, father.id];
  life.emotion = '依恋';
  const note = `${mother.name}和${father.name}的孩子${newborn.name}出生了。`;
  for (const parent of [mother, father]) {
    parent.life!.childrenIds.push(id);
    if (living(world, parent.id)) {
      bond(newborn, parent, 65);
      remember(parent, world, note);
    }
  }
  remember(newborn, world, note);
  callbacks.add(newborn, 'forage');
  callbacks.log('家里迎来新生命', note, id);
  return true;
}

export function passAway(world: World, actor: Actor, callbacks: LineageCallbacks, cause = '寿终'): void {
  if (actor.kind !== 'resident' || !actor.life || living(world, actor.id) !== actor) return;
  const history = world.lineage ?? initializeLineage(world);
  if (history.deceased.some(entry => entry.actor.id === actor.id)) return;
  const archive = structuredClone(actor);
  archive.walking = false;
  delete archive.action;
  delete archive.carrying;
  delete archive.source;
  delete archive.awaitingModel;
  delete archive.speech;
  delete archive.lastActionResult;
  delete archive.thought;
  history.deceased.push({ actor: archive, at: now(world), cause, vocation: callbacks.vocation?.(actor) });
  history.offers = history.offers.filter(offer => offer.toId !== actor.id && offer.fromId !== actor.id);
  history.expecting = history.expecting.filter(entry => entry.motherId !== actor.id);
  delete history.blessings[actor.id];
  delete history.frailty[actor.id];
  const note = `${actor.name}因${cause}离世，享年${Math.floor(actor.life.age)}岁。`;
  for (const other of world.actors) {
    if (other.kind !== 'resident' || !other.life || other === actor) continue;
    const partner = other.life.partnerId === actor.id;
    if (partner) delete other.life.partnerId;
    if (partner || actor.life.householdId === other.life.householdId || distance(actor, other) <= 5
      || other.life.parentIds.includes(actor.id) || other.life.childrenIds.includes(actor.id)) {
      remember(other, world, note);
      other.life.emotion = '悲伤';
      other.life.emotionUntil = now(world) + (partner ? 48 : 12);
      other.life.needs.belonging = Math.min(100, other.life.needs.belonging + (partner ? 35 : 12));
    }
  }
  callbacks.remove(actor);
  callbacks.log(`${actor.name}离世`, note, actor.id);
}

export function deceasedNear(world: World, point: GroundPoint): Actor | undefined {
  let best: Actor | undefined;
  let gap = 8;
  for (const {actor} of world.lineage?.deceased ?? []) {
    const candidate = distance(point, actor);
    if (candidate <= gap) {
      gap = candidate;
      best = actor;
    }
  }
  return best;
}

export function resurrectAt(world: World, point: GroundPoint, callbacks: LineageCallbacks): string | undefined {
  const history = world.lineage;
  const archived = deceasedNear(world, point);
  if (!history || !archived || living(world, archived.id)) return;
  const site = nearbySpace(world, archived, callbacks);
  if (!site) return;
  const entry = history.deceased.find(d => d.actor === archived)!;
  const actor: Actor = {
    ...structuredClone(archived), ...site, energy: 62, distress: 0, walking: false,
    awaitingModel: true, wellbeing: createWellbeing(archived.variant),
  };
  const life = hydrateLife(actor);
  life.age = Math.min(life.age, 120);
  life.lifespan = Math.max(life.lifespan, life.age + 5);
  const partner = living(world, life.partnerId);
  if (partner?.life && !partner.life.partnerId && partner.life.householdId === life.householdId) {
    partner.life.partnerId = actor.id;
  } else delete life.partnerId;
  const note = `${actor.name}醒来，重返了熟悉的世界。`;
  interpretEvent(actor, world, 'life', note);
  for (const other of world.actors) {
    if (other.kind === 'resident' && distance(other, actor) <= 9) interpretEvent(other, world, 'life', note);
  }
  history.deceased.splice(history.deceased.indexOf(entry), 1);
  callbacks.add(actor, entry.vocation);
  callbacks.log(`${actor.name}重返人间`, note, actor.id);
  return note;
}

const professions: Record<Skill, { role: string; vocation: ResidentAction }> = {
  foraging: { role: '采集者', vocation: 'forage' },
  farming: { role: '农人', vocation: 'farm' },
  survival: { role: '林地巡护人', vocation: 'plant' },
  care: { role: '照料者', vocation: 'care' },
  craft: { role: '营造学徒', vocation: 'build' },
};

function growUp(world: World, actor: Actor, before: number, callbacks: LineageCallbacks) {
  const life = actor.life!;
  const age = Math.floor(life.age);
  if (age === before || age > 18) return;
  if (age < 18) {
    actor.role = age < 2 ? '婴儿' : age < 6 ? '幼童' : age < 12 ? '孩童' : '少年学徒';
    if (age !== 6 && age !== 12) return;
    const note = age === 6 ? '可以跟着家人学习辨认果实和幼苗。' : '开始学习照护家人、种田和做饭。';
    callbacks.log(`${actor.name}满${age}岁`, note, actor.id);
    remember(actor, world, note);
    return;
  }
  const experience = actor.skills;
  const learned = (Object.keys(professions) as Skill[]).sort((a, b) => (experience?.[b] ?? 0) - (experience?.[a] ?? 0))[0];
  const job = professions[learned];
  actor.role = job.role;
  callbacks.mature?.(actor, job.vocation);
  const note = `${actor.name}已满十八岁，凭借以往的经验成为${job.role}。`;
  remember(actor, world, note);
  callbacks.log(`${actor.name}成年`, note, actor.id);
}

export function agePopulation(world: World, seconds: number, callbacks: LineageCallbacks) {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  const history = world.lineage ?? initializeLineage(world);
  const currentHour = now(world);
  // Work on the original roster. A death or birth updates both the world and the scheduler.
  for (const actor of [...world.actors]) {
    if (actor.kind !== 'resident' || !actor.life) continue;
    const life = actor.life;
    const previous = Math.floor(life.age);
    life.age += seconds / (DAY_SECONDS * DAYS_PER_YEAR);
    if (life.age >= life.lifespan) {
      passAway(world, actor, callbacks);
      continue;
    }
    growUp(world, actor, previous, callbacks);
    const health = actor.wellbeing;
    if (!health) continue;
    const danger = disasterAt(world, actor);
    const crisis = !!danger && (actor.distress ?? 0) >= 90;
    const hunger = health.hunger >= 99;
    const thirst = health.thirst >= 99;
    const severe = health.severity >= 93;
    // An extended lack of care is harmful. Normal model latency cannot cause immediate deaths.
    const pressure = (crisis ? 5 : 0) + (thirst ? 1 : 0) + (hunger ? .48 : 0) + (severe ? 1.1 : 0);
    const past = history.frailty[actor.id] ?? 0;
    if (pressure === 0 && past === 0) continue;
    const strain = Math.max(0, past + (pressure || -1.5) * seconds);
    if (strain >= DAY_SECONDS * 3) {
      passAway(world, actor, callbacks, crisis ? '灾难中受困' : severe ? '久病虚弱' : thirst ? '长期缺水' : '长期饥饿');
    } else history.frailty[actor.id] = strain;
  }
  for (let i = history.expecting.length - 1; i >= 0; i--) {
    const entry = history.expecting[i];
    if (currentHour >= entry.due && welcomeChild(world, entry, callbacks)) history.expecting.splice(i, 1);
  }
  if (history.offers.some(offer => offer.expires <= currentHour)) {
    history.offers = history.offers.filter(offer => offer.expires > currentHour);
  }
  for (const id of Object.keys(history.blessings)) {
    if (history.blessings[id] <= currentHour) delete history.blessings[id];
  }
}
