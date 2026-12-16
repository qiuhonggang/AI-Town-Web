import { worldHour, type Actor, type World } from './contracts';
import type { LifeEvent, ResidentLife, SocialNeeds } from './life-types';
import { WEATHER_NAMES } from './simulation-civilization';
import { disasterAt } from './simulation-disasters';
import { OUTPOST_PEOPLE, PEOPLE } from './simulation-people';
import { localClimateAt } from './simulation-weather';
import { DISASTERS } from './world-systems';

// Age and temperament belong to the person, not to the current occupation or outfit.
type Founder = [sex: ResidentLife['sex'], age: number, traits: string, values: string];
const founders: Record<string, Founder> = {
  aster: ['female', 23, '耐心 细致 谨慎', '宁可晚播几天，也要让大家有粮过冬'],
  moss: ['male', 29, '务实 节俭 固执', '柴禾要够用，林子也得有来年'],
  lark: ['female', 21, '好奇 活泼 慷慨', '让没赶上果期的人也尝到果子'],
  ember: ['female', 32, '热心 果断 好胜', '人人都该有一处遮风避雨的家'],
  reed: ['male', 34, '沉静 敏锐 克制', '敬重水势，平安回家'],
  stone: ['female', 58, '豁达 坚定 仁厚', '留一片林子给后辈和野兽'],
  willow: ['female', 26, '细心 坚韧 俭省', '粮再少也要给明年留种'],
  fern: ['male', 25, '温和 细心 勇敢', '最虚弱的人应当先得到照料'],
  silt: ['male', 27, '内向 好奇 耐心', '把失败的缘由找出来，再教给别人'],
  brook: ['female', 20, '机敏 温和 自律', '小鱼长大，大家才有下一网'],
  birch: ['male', 42, '可靠 爽快 勤快', '为迟归的人留一堆干柴'],
  flint: ['male', 31, '谨慎 专注 直率', '一座好房子要经得起大雨'],
  sedge: ['female', 47, '热心 有条理 爽朗', '吃饭时每个人都要分到一份'],
  clover: ['female', 24, '沉静 独立 善察', '林间的路也要留给动物'],
  nut: ['male', 19, '好奇 乐观 爱冒险', '探索林缘，再把收获分享给伙伴'],
  gourd: ['male', 51, '周全 顾家 沉稳', '一个人也不能落在雾里'],
  'pine-ember': ['male', 33, '警觉 果断 灵活', '点起营火，也要看好风向'],
  'pine-fern': ['female', 22, '机敏 热心 节制', '互相照看才能一起走出山林'],
  'pine-cone': ['female', 30, '坚韧 节俭 顾家', '照看好种子，照看好家人'],
  'pine-ash': ['female', 41, '冷静 温和 果断', '先让病弱的人在背风处安顿下来'],
  'pine-rook': ['male', 25, '健谈 大胆 守信', '做买卖也要顾双方的体面'],
  'pine-peak': ['male', 45, '沉稳 慷慨 谨慎', '先安顿好人，再修屋顶'],
  'reed-rush': ['female', 28, '乐观 勤快 慷慨', '受灾的邻居也要有粮可吃'],
  'reed-pearl': ['female', 26, '灵活 勇敢 果断', '熟悉水性的人更该守望相助'],
  'reed-heron': ['male', 35, '敏锐 勇敢 顾家', '沿途照看同行的人'],
  'reed-sand': ['male', 23, '坚韧 克制 独立', '先护住河岸，才守得住家园'],
  'reed-clay': ['female', 39, '务实 专注 勤俭', '从碎片里找到还能再用的东西'],
  'reed-weir': ['male', 55, '周全 自律 尽责', '照看好大家共用的水源'],
};

const origins = new Map<string, string>([...PEOPLE, ...OUTPOST_PEOPLE].map(person => [person.id, person.trait]));
const temperaments = ['沉静', '热心', '果断', '温和', '谨慎', '乐观', '顽强', '敏锐', '谦和', '独立', '好奇', '顽皮'];
const aspirations = ['照顾家人', '跟伙伴分享收获', '看看更远的地方', '学一门好手艺', '让身边的人平安', '了解林子里的变化'];
const creeds = ['溪水有灵', '薪火守望', '敬奉先人', '万物共生'];
const uncommitted = '尚在探寻';
const clamp = (value: number, low = 0, high = 100) => Math.max(low, Math.min(high, value));
const valid = (value: unknown, fallback: number, low = 0, high = 100) =>
  typeof value === 'number' && Number.isFinite(value) ? clamp(value, low, high) : fallback;
const words = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const strings = (value: unknown, max: number, length = 80): string[] => Array.isArray(value)
  ? [...new Set(value.map(item => words(item, length)).filter(Boolean))].slice(0, max) : [];

function signature(id: string): number {
  let result = 2166136261;
  for (const char of id) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
  return result >>> 0;
}

function generatedProfile(seed: number): Founder {
  const traits = [0, 1, 2].map(offset => temperaments[(seed + offset * 5) % temperaments.length]);
  return [seed % 2 ? 'male' : 'female', 20 + seed % 18, traits.join(' '), aspirations[(seed >>> 11) % aspirations.length]];
}

const initialized = new WeakSet<ResidentLife>();

export function hydrateLife(actor: Actor): ResidentLife {
  if (actor.life && initialized.has(actor.life)) return actor.life;
  const seed = signature(actor.id);
  const [sex, age, traits, values] = Object.hasOwn(founders, actor.id) ? founders[actor.id] : generatedProfile(seed);
  const previous = actor.life;
  const knownTraits = strings(previous?.traits, 5, 16);
  const relationships: Record<string, number> = {};
  for (const [id, trust] of Object.entries(previous?.relationships ?? {})) {
    if (id !== actor.id && id !== '__proto__' && id.length <= 80 && Number.isFinite(trust)) {
      relationships[id] = clamp(trust, -100, 100);
    }
  }
  const needs = previous?.needs;
  const belief = previous?.belief;
  const life: ResidentLife = {
    age: valid(previous?.age, age, 0, 125),
    lifespan: valid(previous?.lifespan, Math.max(age + 8, 56 + (seed >>> 5) % 25), 1, 125),
    sex: previous?.sex === 'male' || previous?.sex === 'female' ? previous.sex : sex,
    householdId: words(previous?.householdId, 100) || 'home-' + actor.id,
    communityId: words(previous?.communityId, 100) || undefined,
    partnerId: words(previous?.partnerId, 80) || undefined,
    parentIds: strings(previous?.parentIds, 2),
    childrenIds: strings(previous?.childrenIds, 80),
    traits: knownTraits.length >= 3 ? knownTraits : traits.split(' '),
    values: words(previous?.values, 72) || values,
    needs: {
      safety: valid(needs?.safety, 8 + seed % 18),
      social: valid(needs?.social, 19 + (seed >>> 3) % 33),
      belonging: valid(needs?.belonging, 12 + (seed >>> 6) % 27),
      purpose: valid(needs?.purpose, 22 + (seed >>> 10) % 31),
    },
    emotion: words(previous?.emotion, 32) || '平静',
    relationships,
    belief: {
      faith: valid(belief?.faith, 14 + (seed >>> 8) % 49),
      interpretation: words(belief?.interpretation, 90) || '还没遇到让我信服的征兆。',
      creed: words(belief?.creed, 30) || uncommitted,
      role: belief?.role === '先知' || belief?.role === '追随者' || belief?.role === '异见者' ? belief.role : undefined,
      vision: belief?.vision === true,
    },
    memories: strings(previous?.memories, 6, 100),
    longMemory: previous ? words(previous.longMemory, 210) : origins.get(actor.id) ?? '',
    lastWeather: words(previous?.lastWeather, 30) || undefined,
    lastDisaster: words(previous?.lastDisaster, 100) || undefined,
    lastExperienceAt: valid(previous?.lastExperienceAt, -1, -1, Number.MAX_SAFE_INTEGER),
    lastSpeechAt: valid(previous?.lastSpeechAt, -1, -1, Number.MAX_SAFE_INTEGER),
    emotionUntil: valid(previous?.emotionUntil, 0, 0, Number.MAX_SAFE_INTEGER),
  };
  actor.life = life;
  initialized.add(life);
  return life;
}

export function remember(actor: Actor, world: World, text: string) {
  const content = words(text, 80);
  if (!content || actor.kind !== 'resident') return;
  const life = hydrateLife(actor);
  const memory = `第${world.day}日 · ${content}`;
  if (life.memories[0] === memory || life.memories[0]?.startsWith(memory + '。')) return;
  life.memories.unshift(memory);
  if (life.memories.length <= 6) return;
  const oldest = life.memories.pop()!;
  const scene = oldest.replace(/^第\d+日 · /, '').split(/[。！？，]/, 1)[0].trim().slice(0, 26);
  if (!scene) return;
  const retained = life.longMemory.split('。').filter(item => item && item !== scene);
  retained.push(scene);
  life.longMemory = retained.slice(-6).join('。') + '。';
}

function adjustNeed(needs: SocialNeeds, key: keyof SocialNeeds, change: number) {
  needs[key] = clamp(needs[key] + change);
}

function trust(life: ResidentLife, id: string, delta: number) {
  const previous = life.relationships[id];
  life.relationships[id] = clamp((Number.isFinite(previous) ? previous : 0) + delta, -100, 100);
}

function hearBelief(listener: ResidentLife, speaker: ResidentLife, closeness: number) {
  const their = speaker.belief, own = listener.belief;
  if (listener.age < 6 || speaker.age < 6 || closeness < 25 || their.faith < 64
    || their.creed === uncommitted || own.creed !== uncommitted) return;
  if (own.faith < 30 && their.vision) {
    own.role = '异见者';
    own.interpretation = `我听过“${their.creed}”的说法，还是想亲自找出缘由。`;
    return;
  }
  own.faith = clamp(own.faith + (listener.householdId === speaker.householdId ? 5 : 3));
  if (own.faith < 50) return;
  own.creed = their.creed;
  own.role = '追随者';
  own.interpretation = `听过身边人的经历，我也开始相信“${their.creed}”。`;
  if (their.vision && speaker.age >= 18) {
    their.role = '先知';
    their.interpretation = `已经有人愿意听我讲述所见，我想让大家明白“${their.creed}”的含义。`;
  }
}

export function bond(a: Actor, b: Actor, delta: number) {
  if (a.kind !== 'resident' || b.kind !== 'resident' || a.id === b.id || !Number.isFinite(delta)) return;
  const first = hydrateLife(a), second = hydrateLife(b);
  for (const [life, other, id] of [[first, second, b.id], [second, first, a.id]] as const) {
    trust(life, id, delta);
    adjustNeed(life.needs, 'social', -delta * .92);
    adjustNeed(life.needs, 'belonging', -delta * (life.householdId === other.householdId ? 1.25 : .65));
    if (delta >= 2 && apart(a, b) <= 6) hearBelief(life, other, life.relationships[id]);
  }
}

function emotion(actor: Actor, world: World, label: string, hours: number) {
  const life = hydrateLife(actor);
  life.emotion = label;
  life.emotionUntil = worldHour(world.day, world.hour) + hours;
}

export function interpretEvent(actor: Actor, world: World, kind: LifeEvent, text: string, power?: string) {
  if (actor.kind !== 'resident') return;
  const life = hydrateLife(actor);
  const faith = life.belief;
  const hopeful = life.traits.includes('乐观') || life.traits.includes('热心');
  const skeptical = life.traits.includes('务实') || life.traits.includes('谨慎');
  const dangerous = kind === 'disaster' || kind === 'weather' && ['heatwave','drought','cold','snow','storm','sleet','dust','blizzard'].includes(world.weather);
  const welcome = kind === 'gift' || kind === 'life' || kind === 'blessing' || kind === 'weather' && ['rain','clear'].includes(world.weather);
  const moved = kind === 'weather' ? 2 : kind === 'life' ? 16 : 10;
  const receptive = faith.faith + (hopeful ? 8 : 0) - (skeptical ? 9 : 0) >= 44;
  if (dangerous) {
    adjustNeed(life.needs, 'safety', kind === 'disaster' ? 46 : 14);
    faith.faith = clamp(faith.faith + (receptive ? moved * .5 : -moved * .4));
    faith.interpretation = receptive ? '这也许是一声警示，得赶紧照看身边的人。' : '我宁愿信自己的眼睛，先找安全的地方。';
    emotion(actor, world, life.traits.includes('勇敢') ? '警觉' : '惊惧', 2.5);
  } else if (welcome) {
    adjustNeed(life.needs, 'safety', -8);
    faith.faith = clamp(faith.faith + moved * (receptive ? 1.2 : .42));
    faith.interpretation = receptive ? '像是受到了眷顾，应该把这份幸运分给大家。' : '也许只是我走运了，我想再观察一阵。';
    emotion(actor, world, receptive ? '感恩' : '欣喜', 2);
  } else if (kind === 'mind') {
    if (power === 'forget') {
      faith.vision = false;
      delete faith.role;
      faith.interpretation = '我记不清自己当时为什么会相信。';
    } else if (power === 'dream' || power === 'fervor') {
      faith.faith = clamp(faith.faith + (receptive ? 12 : 2));
      faith.vision = receptive;
      faith.interpretation = receptive ? '也许有谁借梦向我指路。' : '梦里的景象还需要亲眼验证。';
    } else {
      faith.interpretation = receptive ? '刚才的念头，莫非是某种启示？' : '我需要再观察一阵，弄清刚才的感受。';
    }
    emotion(actor, world, '若有所思', 3);
  }
  if (life.age >= 6 && faith.faith >= 64 && faith.creed === uncommitted) {
    faith.creed = creeds[signature(actor.id) % creeds.length];
    if (faith.role === '异见者') delete faith.role;
  }
  remember(actor, world, text);
}

function apart(a: Actor, b: Actor) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function initializeLives(world: World) {
  const residents = world.actors.filter(actor => actor.kind === 'resident');
  for (const actor of residents) {
    const life = hydrateLife(actor);
    if (life.lastWeather) continue;
    life.lastWeather = world.weather;
    if (!Object.hasOwn(founders, actor.id) || Object.keys(life.relationships).length) continue;
    const neighbors = residents.filter(other => other.id !== actor.id && other.tribeId === actor.tribeId)
      .sort((a, b) => apart(actor, a) - apart(actor, b)).slice(0, 3);
    for (const other of neighbors) life.relationships[other.id] = 16 + signature(actor.id + other.id) % 13;
  }
}

function noticeExperience(actor: Actor, world: World, residents: Actor[], life: ResidentLife) {
  const result = actor.lastActionResult;
  if (result && result.at > (life.lastExperienceAt ?? -1)) {
    life.lastExperienceAt = result.at;
    remember(actor, world, result.text);
    const setback = /没能|没有|不足|无法|太远|不够|失败|中断/.test(result.text);
    adjustNeed(life.needs, 'purpose', setback ? 4 : -9);
  }
  const speech = actor.speech;
  if (speech && speech.at > (life.lastSpeechAt ?? -1)) {
    life.lastSpeechAt = speech.at;
    const listener = residents.find(other => other.id === speech.listenerId);
    if (listener && apart(listener, actor) <= 6) {
      bond(actor, listener, 4);
      remember(actor, world, `对${listener.name}说过“${speech.text}”`);
      remember(listener, world, `${actor.name}对我说“${speech.text}”`);
    }
  }
  if (life.lastWeather !== world.weather) {
    if (life.lastWeather) interpretEvent(actor, world, 'weather', `天气转为${WEATHER_NAMES[world.weather]}。`);
    life.lastWeather = world.weather;
  }
  const zone = disasterAt(world, actor);
  if (zone && life.lastDisaster !== zone.id) {
    life.lastDisaster = zone.id;
    interpretEvent(actor, world, 'disaster', `亲历${DISASTERS[zone.kind].name}，身边出现了危险。`);
  }
  return zone;
}

function updateMood(actor: Actor, life: ResidentLife, now: number) {
  const health = actor.wellbeing;
  const { safety, social, belonging, purpose } = life.needs;
  if (safety > 76 || (actor.distress ?? 0) > 30) life.emotion = '恐惧';
  else if ((life.emotionUntil ?? 0) > now) return;
  else if ((health?.severity ?? 0) > 30) life.emotion = '难受';
  else if (Math.max(health?.hunger ?? 0, health?.thirst ?? 0) > 70) life.emotion = '焦躁';
  else if ((actor.energy ?? 100) < 20) life.emotion = '疲惫';
  else if (safety > 48) life.emotion = '不安';
  else if (life.age < 2) life.emotion = belonging > 48 ? '想念家人' : '依恋';
  else if (Math.max(social, belonging) > 64) life.emotion = '孤独';
  else if (purpose > 70) life.emotion = '迷茫';
  else if (social < 20 && belonging < 28 && purpose < 30) life.emotion = '满足';
  else life.emotion = '平静';
}

function updateNeeds(actor: Actor, world: World, residents: Actor[], seconds: number, life: ResidentLife) {
  const zone = noticeExperience(actor, world, residents, life);
  let company = 0;
  let family = 0;
  for (const other of residents) {
    if (other.id === actor.id || apart(actor, other) > 4.8) continue;
    const kin = other.life?.householdId === life.householdId;
    if (kin) family++;
    company++;
    if ((life.relationships[other.id] ?? 0) < (kin ? 60 : 34)) {
      trust(life, other.id, seconds * (kin ? .12 : .055));
    }
  }
  const local = localClimateAt(world, actor.x, actor.z);
  const exposure = local.temperature < 2 || local.temperature > 34 || local.windSpeed > 38 || local.airQuality < 47;
  const shelter = (actor.wellbeing?.shelter ?? 0) / 100;
  const safetyTarget = zone ? 100 : clamp(8 + (actor.distress ?? 0) + (exposure ? 54 : 9) * (1 - shelter) - family * 3);
  const socialWeight = life.traits.includes('内向') || life.traits.includes('独立') ? .55 : 1;
  const hasFamily = !!life.partnerId || !!life.parentIds.length || !!life.childrenIds.length;
  const missesFamily = hasFamily && !family && life.age < 6;
  adjustNeed(life.needs, 'safety', (safetyTarget - life.needs.safety) * (1 - Math.exp(-seconds / (zone ? 4 : 18))));
  adjustNeed(life.needs, 'social', seconds * (company ? -.16 : .31 * socialWeight));
  const isolation = missesFamily ? .43 : company ? (hasFamily ? .045 : -.04) : .16;
  adjustNeed(life.needs, 'belonging', seconds * (family ? -.31 : isolation));
  adjustNeed(life.needs, 'purpose', seconds * (actor.action ? .075 : .21));
  updateMood(actor, life, worldHour(world.day, world.hour));
}

// Needs change slowly. Keep neighborhood scans independent of the browser's frame rate.
const socialTime = new WeakMap<World, number>();
export function updateLives(world: World, seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  const elapsed = (socialTime.get(world) ?? 0) + seconds;
  if (elapsed < .5) {
    socialTime.set(world, elapsed);
    return;
  }
  socialTime.set(world, 0);
  const residents = world.actors.filter(actor => actor.kind === 'resident');
  for (const actor of residents) updateNeeds(actor, world, residents, elapsed, hydrateLife(actor));
}

export function lifeSummary(actor: Actor, world: World): string {
  const life = hydrateLife(actor);
  const { safety, social, belonging, purpose } = life.needs;
  const people = new Map(world.actors.filter(other => other.kind === 'resident').map(other => [other.id, other.name]));
  const relatives = (ids: string[]) => ids.map(id => people.get(id)).filter(Boolean).join('、');
  const household = [
    life.partnerId && people.has(life.partnerId) ? '伴侣' + people.get(life.partnerId) : '',
    relatives(life.parentIds) ? '父母' + relatives(life.parentIds) : '',
    relatives(life.childrenIds) ? '子女' + relatives(life.childrenIds) : '',
  ].filter(Boolean).join('，');
  const relations = Object.entries(life.relationships).filter(([id, score]) => people.has(id) && Math.abs(score) >= 1)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 4)
    .map(([id, score]) => `${people.get(id)} ${Math.round(score)}`).join('、');
  const origin = world.tribes.find(tribe => tribe.id === actor.tribeId)?.name;
  const community = world.communities?.find(site => site.id === life.communityId);
  const values = life.age < 6 ? '和家人待在一起' : life.values;
  return [
    `${actor.name}，${Math.floor(life.age)}岁，${life.sex === 'female' ? '女' : '男'}，${actor.role ?? '居民'}。${origin ? '来自' + origin + '。' : ''}`,
    community ? `现在住在${community.name}。` : '',
    household ? `你的家庭里有${household}。` : '目前独自一户。',
    `性格${life.traits.join('、')}。看重的事是${values}。此刻感到${life.emotion}。`,
    `缺口越大越迫切。饥饿${Math.round(actor.wellbeing?.hunger ?? 0)}，安全${Math.round(safety)}，社交${Math.round(social)}，归属${Math.round(belonging)}，自我实现${Math.round(purpose)}。`,
    relations ? `你对熟人的信任度为${relations}。负数表示不信任。` : '',
    `信仰${life.belief.creed}，信念${Math.round(life.belief.faith)}/100。${life.belief.role ? '身边人称你为' + life.belief.role + '。' : ''}${life.belief.interpretation}`,
    life.longMemory ? '一直以来，' + life.longMemory : '',
    life.memories.length ? '你最近经历过' + life.memories.slice(0, 3).join(' / ') : '',
  ].filter(Boolean).join('\n').slice(0, 920);
}
