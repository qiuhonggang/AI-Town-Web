import { GOD_POWERS, GOD_POWER_GROUPS } from './god-powers';
import { portraitUrl } from './portrait';
import type { GodPower } from './god-powers';
import type { GroundTool } from './contracts';
import { DISASTERS } from './world-systems';
import type { DisasterKind, DisasterZone, Tribe } from './world-systems';
import type { Community } from './settlements';
import { BIOME_NAMES, biomeAt } from './world-layout';
import { localClimateAt } from './simulation-weather';
import { WILDLIFE_ACTION_NAMES } from './wildlife';
import { AILMENT_NAMES, SEASON_NAMES, SKILL_NAMES, type Skill, type Wellness } from './world-realism';
import {
  ACTION_NAMES,
  BUILDINGS,
  ERA_NAMES,
  type Actor,
  type BuildingType,
  type Era,
  type EventKind,
  type Intervention,
  type JournalEvent,
  type Species,
  type UIHandlers,
  type Weather,
  type World,
} from './contracts';
import './style.css';

const SPECIES_NAMES: Record<Species, string> = {
  resident: '居民',
  deer: '鹿',
  rabbit: '野兔',
  fox: '狐狸',
  bird: '鸟',
};

const WEATHER_INFO: Record<Weather, {name: string; control: string; icon: string; effect: string}> = {
  clear: { name: '晴朗', control: '放晴', icon: '☀︎', effect: '云层散开，视野开阔' },
  overcast: { name: '阴天', control: '阴天', icon: '☁︎', effect: '云层加厚，日照减弱' },
  rain: { name: '降雨', control: '降雨', icon: '☂︎', effect: '补充土壤与地表水分' },
  fog: { name: '浓雾', control: '起雾', icon: '≋', effect: '湿度升高，能见度下降' },
  wind: { name: '大风', control: '大风', icon: '↝', effect: '土壤更快变干，烟尘散去' },
  snow: { name: '降雪', control: '降雪', icon: '✳︎', effect: '地表积雪，作物生长减缓' },
  blizzard: { name: '暴风雪', control: '暴风雪', icon: '❅', effect: '强风卷雪，耕种和捕鱼暂停' },
  storm: { name: '风暴', control: '风暴', icon: 'ϟ', effect: '强风伴雨，影响户外活动' },
  sleet: { name: '雨夹雪', control: '雨夹雪', icon: '⋰', effect: '地表湿冷，低温时结冰' },
  heatwave: { name: '热浪', control: '热浪', icon: '♨︎', effect: '升温，居民更易口渴' },
  cold: { name: '寒潮', control: '寒潮', icon: '❄︎', effect: '气温骤降，住处更重要' },
  drought: { name: '干旱', control: '干旱', icon: '◉', effect: '土壤与地表水逐步减少' },
  dust: { name: '沙尘', control: '沙尘', icon: '⋯', effect: '空气变浑浊，视野缩短' },
};
const WEATHER_ORDER = Object.keys(WEATHER_INFO) as Weather[];
const PROFILE_SECTIONS = { life: '生活', people: '人际关系', memory: '信仰与记忆' } as const;
type ProfileSection = keyof typeof PROFILE_SECTIONS;
type RosterMode = 'settlement' | 'household';
const SKILLS = Object.entries(SKILL_NAMES) as [Skill, string][];
const WIND_DESTINATIONS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
const BUILDING_TYPES = Object.keys(BUILDINGS) as BuildingType[];
const ERA_ORDER = ['camp', 'clan', 'village', 'town'] as const;
const ERA_DETAILS: Record<Era, string> = {
  camp: '依靠采集、捕鱼和营火度过定居前的日子。',
  clan: '从采集转向耕作，开始储藏食物和木材。',
  village: '形成长久住处，使用工坊制作工具。',
  town: '靠稳定的余粮和生产分工维持集镇。',
};

const EVENT_NAMES: Record<EventKind, string> = {
  world: '聚落',
  resident: '居民',
  ecology: '自然',
  god: '上帝干预',
};

const TABS = ['journal', 'residents', 'tribes', 'ecology', 'civilization'] as const;
type Tab = typeof TABS[number];
type ModelStatus = 'connecting' | 'ready' | 'unavailable';

const DISASTER_EFFECTS: Record<DisasterKind, string> = {
  flood: '漫过低地', fire: '烧损植被', quake: '损坏住所',
};
const DISASTER_KINDS = Object.keys(DISASTERS) as DisasterKind[];


function isTab(value: string | undefined): value is Tab {
  return TABS.some(tab => tab === value);
}

function isIntervention(value: string | undefined): value is Intervention {
  return value === 'replant' || Object.keys(WEATHER_INFO).some(weather => weather === value);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function clock(hour: number): string {
  const minutes = ((Math.floor(hour * 60 + 0.00001) % 1440) + 1440) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function actionName(actor: Actor): string {
  if (actor.kind !== 'resident') {
    if (actor.wildlifeAction) return WILDLIFE_ACTION_NAMES[actor.wildlifeAction];
    return actor.walking ? '在附近活动' : '停留';
  }
  if (actor.carrying) return '搬运物资回营';
  const label = actor.action ? ACTION_NAMES[actor.action] : actor.awaitingModel ? '等待模型决策' : '暂无行动';
  return actor.walking ? `前往${label}` : label;
}

function renderEventFeature(event: JournalEvent): string {
  return `<article class="event-feature" data-kind="${event.kind}">
    <div class="event-meta"><span class="event-kind">${EVENT_NAMES[event.kind]}</span><span>第 ${event.day} 日 ${clock(event.hour)}</span></div>
    <h3>${escapeHtml(event.title)}</h3>
    <p>${escapeHtml(event.detail)}</p>
  </article>`;
}

function renderEventEntry(event: JournalEvent): string {
  return `<li data-kind="${event.kind}">
    <div class="event-meta"><span>${EVENT_NAMES[event.kind]}</span><span>第 ${event.day} 日 ${clock(event.hour)}</span></div>
    <h3>${escapeHtml(event.title)}</h3>
    <p>${escapeHtml(event.detail)}</p>
  </li>`;
}

function avatar(actor: Actor): string {
  if (actor.kind === 'resident') {
    return `<img class="avatar portrait" alt="" src="${escapeHtml(portraitUrl(actor))}" draggable="false">`;
  }
  return `<span class="avatar" aria-hidden="true" data-look="${actor.variant % 16}">${SPECIES_NAMES[actor.kind].slice(0, 1)}</span>`;
}

function ageAndSex(actor: Actor): string {
  const life = actor.life;
  if (!life) return '';
  const age = life.age < 1 ? Math.floor(life.age * 12) + ' 个月' : Math.floor(life.age) + ' 岁';
  return `${life.sex === 'female' ? '女' : '男'} · ${age}`;
}

function residentSettlement(world: World, actor: Actor) {
  const communityId = actor.life?.communityId;
  const community = communityId && world.communities?.find(group => group.id === communityId);
  return community || world.tribes.find(group => group.id === (actor.tribeId ?? 'moss'));
}

function renderResidentCondition(actor: Actor): string {
  const { wellbeing, skills, life } = actor;
  return `${life ? `<section class="resident-condition">
    <h3>性格与价值观</h3>
    <p class="personal-traits">${life.traits.map(escapeHtml).join(' · ')}</p>
    <p>${escapeHtml(life.values)}</p>
  </section>` : ''}
  ${wellbeing ? `<section class="resident-condition">
    <h3>身体状态</h3>
    <dl class="condition-grid">
      <div><dt>饥饿</dt><dd>${Math.round(wellbeing.hunger)}%</dd></div>
      <div><dt>口渴</dt><dd>${Math.round(wellbeing.thirst)}%</dd></div>
      <div><dt>遮蔽</dt><dd>${Math.round(wellbeing.shelter)}%</dd></div>
    </dl>
    ${wellbeing.ailment ? `<div class="resident-ailment"><span>${AILMENT_NAMES[wellbeing.ailment]}</span><span>严重度 ${Math.round(wellbeing.severity)}%</span></div>`
      : '<div class="resident-ailment healthy">目前无不适</div>'}
    ${life ? `<p>自然寿命约 ${Math.floor(life.lifespan)} 岁</p>` : ''}
  </section>` : ''}
  ${life ? `<section class="resident-condition">
    <h3>尚未满足的需求</h3>
    <dl class="condition-grid social-needs">
      <div><dt>安全</dt><dd>${Math.round(life.needs.safety)}%</dd></div>
      <div><dt>社交</dt><dd>${Math.round(life.needs.social)}%</dd></div>
      <div><dt>归属</dt><dd>${Math.round(life.needs.belonging)}%</dd></div>
      <div><dt>自我实现</dt><dd>${Math.round(life.needs.purpose)}%</dd></div>
    </dl>
  </section>` : ''}
  ${skills ? `<section class="resident-condition">
    <h3>个人学识</h3>
    <dl class="condition-grid">${SKILLS.map(([key, name]) => `<div><dt>${name}</dt><dd>${Math.round(skills[key])}</dd></div>`).join('')}</dl>
  </section>` : ''}`;
}

function renderRelationships(world: World, actor: Actor): string {
  const life = actor.life;
  if (!life) return '';
  const household = world.actors.filter(person => person.life?.householdId === life.householdId && person.id !== actor.id);
  const kin = new Map<string, string>();
  if (life.partnerId) kin.set(life.partnerId, '伴侣');
  for (const id of life.parentIds) kin.set(id, '父母');
  for (const id of life.childrenIds) kin.set(id, '子女');
  for (const member of household) if (!kin.has(member.id)) kin.set(member.id, '同住');
  const trustByPerson = life.relationships;
  const connections = Object.entries(trustByPerson).filter(([id]) => !kin.has(id) && id !== actor.id)
    .sort(([, a], [, b]) => b - a);
  function memberRow(id: string, relation: string): string {
    const alive = world.actors.find(person => person.id === id);
    const member = alive ?? world.lineage?.deceased.find(entry => entry.actor.id === id)?.actor;
    if (!member) return '';
    const trust = trustByPerson[id];
    const score = trust === undefined ? '' : `信任 ${Math.round(trust)}`;
    if (relation === '父母' && member.life) relation = member.life.sex === 'female' ? '母亲' : '父亲';
    if (relation === '子女' && member.life) relation = member.life.sex === 'female' ? '女儿' : '儿子';
    const info = `${avatar(member)}
      <span class="resident-identity"><strong>${escapeHtml(member.name)}</strong><small>${ageAndSex(member)}${alive ? '' : ' · 已故'}</small></span>
      <span class="resident-activity">${relation}${relation && score ? ' · ' : ''}${score}</span>`;
    return alive ? `<li><button type="button" class="resident-item" data-actor="${escapeHtml(id)}">${info}</button></li>`
      : `<li class="resident-item deceased">${info}</li>`;
  }
  const relations = connections.map(([id]) => memberRow(id, '')).join('');
  const proposals = (world.lineage?.offers ?? []).filter(offer => offer.toId === actor.id || offer.fromId === actor.id)
    .map(offer => {
      const names = [offer.fromId, offer.toId].map(id => world.actors.find(a => a.id === id)?.name);
      if (!names[0] || !names[1]) return '';
      const subject = offer.action === 'family' ? '一起生活' : '一起养育孩子';
      return `<p class="resident-mood">${escapeHtml(names[0])}想和${escapeHtml(names[1])}${subject}，还在等对方答复。</p>`;
    }).join('');
  const expecting = world.lineage?.expecting.find(family => family.motherId === actor.id || family.fatherId === actor.id);
  return `<section class="resident-condition">
      <h3>家庭 · ${household.length + 1} 人</h3>
      ${proposals}
      ${expecting ? `<p class="resident-mood">正在等待孩子出生，预计第 ${Math.floor(expecting.due / 24) + 1} 日。</p>` : ''}
      ${kin.size ? `<ul class="resident-list">${[...kin].map(([id, relation]) => memberRow(id, relation)).join('')}</ul>`
        : '<p>独自生活</p>'}
    </section>
    <section class="resident-condition">
      <h3>日常交往</h3>
      ${relations ? `<ul class="resident-list">${relations}</ul>` : '<p>还没有熟识的人。</p>'}
    </section>`;
}

function renderMemories(actor: Actor): string {
  const life = actor.life;
  if (!life) return '';
  const { belief, memories, longMemory } = life;
  return `<section class="resident-condition">
      <h3>信仰 · ${escapeHtml(belief.creed)}${belief.role ? ' · ' + escapeHtml(belief.role) : ''}</h3>
      ${ecologyMeter('信仰程度', belief.faith, 'belief')}
      <p>${escapeHtml(belief.interpretation)}</p>
    </section>
    <section class="resident-condition"><h3>近期经历</h3>
      ${memories.length ? `<ol class="memory-list">${memories.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ol>` : '<p>还没有新的经历。</p>'}
    </section>
    <section class="resident-condition"><h3>长期记忆</h3>
      <p>${escapeHtml(longMemory || '还在积累经历。')}</p>
    </section>`;
}

function renderSelection(world: World, actor: Actor, following: boolean, location: string, profile: ProfileSection): string {
  const { life } = actor;
  const settlement = actor.kind === 'resident' ? residentSettlement(world, actor) : undefined;
  const source = (actor.action || actor.wildlifeAction) && actor.source === 'model'
    ? '<span class="mind-source model">执行模型决策</span>'
    : `<span class="mind-source">${actor.awaitingModel ? '等待模型决策' : actor.kind === 'resident' ? '暂无模型决定' : '本地行为'}</span>`;
  const distress = actor.distress && actor.distress >= 1
    ? `<span class="resident-distress">遇险 ${Math.round(actor.distress)}%</span>` : '';
  const energy = actor.energy === undefined ? '' : `<span>精力 <strong>${Math.round(actor.energy)}%</strong></span>`;
  const status = actor.action || !actor.awaitingModel ? `<strong>${actionName(actor)}</strong>` : '';
  const identity = [ageAndSex(actor), actor.role ?? SPECIES_NAMES[actor.kind]].filter(Boolean).map(escapeHtml).join(' · ');
  return `<article class="selection">
    <div class="selection-head">
      ${avatar(actor)}
      <div class="profile-heading">
        <strong>${escapeHtml(actor.name)}</strong>
        <span>${identity}</span>
        ${settlement ? `<span>${escapeHtml(settlement.name)} · ${ERA_NAMES[settlement.era]}</span>` : ''}
      </div>
      <button type="button" class="close-selection" data-command="clear" title="关闭观察" aria-label="关闭观察"><span aria-hidden="true">×</span></button>
    </div>
    <div class="selection-data">
      ${life ? `<span class="resident-mood">${escapeHtml(life.emotion)}</span>` : ''}
      ${energy}${distress}<span>${location}</span>
    </div>
    <div class="selection-action">${source}${status}</div>
    ${actor.thought && !(actor.awaitingModel && actor.thought === '等待新的模型决策。') ? `<p>${escapeHtml(actor.thought)}</p>` : ''}
    <button type="button" class="follow-button" data-command="follow" aria-pressed="${following}" title="让镜头跟随这个个体">${following ? '停止跟随' : '镜头跟随'}</button>
    ${life ? `<div class="profile-switch" role="group" aria-label="个人档案">
      ${Object.entries(PROFILE_SECTIONS).map(([id, label]) => `<button type="button" data-profile="${id}" aria-pressed="${id === profile}">${label}</button>`).join('')}
    </div>` : ''}
    ${actor.kind === 'resident'
      ? profile === 'people' ? renderRelationships(world, actor) : profile === 'memory' ? renderMemories(actor) : renderResidentCondition(actor)
      : actor.wildlifeNeeds ? `<dl class="condition-grid">
        <div><dt>饥饿</dt><dd>${Math.round(actor.wildlifeNeeds.hunger)}%</dd></div>
        <div><dt>口渴</dt><dd>${Math.round(actor.wildlifeNeeds.thirst)}%</dd></div>
      </dl>` : ''}
  </article>`;
}

function renderResidentList(actors: readonly Actor[], selectedId: string | null, live = false) {
  if (!actors.length) return '<p class="empty-note">聚落目前没有居民。</p>';
  return `<ul class="resident-list">${actors.map(actor => `
    <li><button type="button" class="${live ? 'activity-item' : 'resident-item'}" data-actor="${escapeHtml(actor.id)}" aria-pressed="${actor.id === selectedId}">
      ${avatar(actor)}
      <span class="resident-identity"><strong>${escapeHtml(actor.name)}</strong>${live ? '' : `<small>${escapeHtml([ageAndSex(actor), actor.role].filter(Boolean).join(' · '))}</small>`}</span>
      <span class="resident-activity">${actionName(actor)}</span>
    </button></li>`).join('')}</ul>`;
}

function groupHouseholds(residents: Actor[]) {
  const households = new Map<string, Actor[]>();
  for (const person of residents) {
    const id = person.life?.householdId ?? person.id;
    const members = households.get(id) ?? [];
    members.push(person);
    households.set(id, members);
  }
  return [...households.values()].sort((a, b) => b.length - a.length);
}

function renderResidentGroups(world: World, selectedId: string | null, mode: RosterMode) {
  const residents = world.actors.filter(actor => actor.kind === 'resident');
  const groups = mode === 'household'
    ? groupHouseholds(residents).map(members => {
      const name = members[0].name + (members.length > 1 ? '一家' : ' · 独居');
      const place = residentSettlement(world, members[0])?.name;
      return { name: place ? name + ' · ' + place : name, members };
    })
    : [...world.tribes, ...world.communities ?? []].map(group => ({
      name: group.name, members: residents.filter(actor => residentSettlement(world, actor)?.id === group.id),
    }));
  return groups.map(({ name, members }) => `<section class="resident-group">
    <h3>${escapeHtml(name)} <span>${members.length} 人</span></h3>${renderResidentList(members, selectedId)}
  </section>`).join('');
}

function renderDisaster(zone: DisasterZone) {
  const name = DISASTERS[zone.kind].name;
  const status = zone.phase === 'active' ? '正在发生' : '灾后恢复';
  const damage = Math.round(zone.damage);
  return `<li><button type="button" class="disaster-row" data-watch-disaster="${escapeHtml(zone.id)}" data-kind="${zone.kind}">
    <span><strong>${name}</strong><small>${status}${damage > 0 ? ` · 待修复 ${damage}%` : ''}</small></span>
    <span class="locate-label">定位 <span aria-hidden="true">↗</span></span>
  </button></li>`;
}

function renderTribes(world: World) {
  const populations = new Map<string, number>();
  for (const actor of world.actors) {
    if (actor.kind !== 'resident') continue;
    const id = residentSettlement(world, actor)?.id ?? 'moss';
    populations.set(id, (populations.get(id) ?? 0) + 1);
  }
  const tribeNames = new Map(world.tribes.map(tribe => [tribe.id, tribe.name]));
  function renderSettlement(site: Tribe | Community) {
    const color = (site.color & 0xffffff).toString(16).padStart(6, '0');
    const damage = Math.round(site.damage);
    const kind = 'founderId' in site ? 'community' : 'tribe';
    let history = '';
    if ('founderId' in site) {
      const founder = world.actors.find(actor => actor.id === site.founderId)
        ?? world.lineage?.deceased.find(entry => entry.actor.id === site.founderId)?.actor;
      history = `<span class="tribe-card-era">第 ${site.foundedDay} 日${founder ? '由' + escapeHtml(founder.name) : ''}建立 · 源自${escapeHtml(tribeNames.get(site.origin) ?? '')}</span>`;
    }
    return `<li><button type="button" class="tribe-card" data-watch-${kind}="${escapeHtml(site.id)}" style="--tribe-color:#${color}">
      <span class="tribe-card-heading"><strong>${escapeHtml(site.name)}</strong><span class="locate-label">定位 <span aria-hidden="true">↗</span></span></span>
      <span class="tribe-card-era">${ERA_NAMES[site.era]} · ${populations.get(site.id) ?? 0} 人${damage > 0 ? ` · 受损 ${damage}%` : ''}</span>
      ${history}
      <span class="tribe-card-stats"><span>粮食 <b>${Math.floor(site.food)}</b></span><span>木材 <b>${Math.floor(site.wood)}</b></span><span>建筑 <b>${site.buildings}</b></span><span>知识 <b>${Math.floor(site.knowledge)}</b></span></span>
    </button></li>`;
  }
  const visibleDisasters = world.disasters.filter(zone => zone.phase !== 'resolved');
  return `<div class="tribe-overview">
    ${visibleDisasters.length ? `<section class="tribe-section">
      <h3>当前灾情</h3>
      <ul class="disaster-list">${visibleDisasters.map(renderDisaster).join('')}</ul>
    </section>` : ''}
    <section class="tribe-section">
      <h3>聚落</h3>
      <ul class="tribe-list">${world.tribes.map(renderSettlement).join('')}</ul>
    </section>
    ${world.communities?.length ? `<section class="tribe-section">
      <h3>新聚落</h3>
      <ul class="tribe-list">${world.communities.map(renderSettlement).join('')}</ul>
    </section>` : ''}
    <section class="tribe-section">
      <h3>部落关系</h3>
      <ul class="relation-list">${world.relations.map(relation => {
        const tension = Math.round(Math.max(0, Math.min(100, relation.tension)));
        const status = tension >= 65 ? '紧张' : tension >= 35 ? '有摩擦' : '平稳';
        const left = escapeHtml(tribeNames.get(relation.left) ?? relation.left);
        const right = escapeHtml(tribeNames.get(relation.right) ?? relation.right);
        return `<li data-tension="${tension >= 65 ? 'high' : tension >= 35 ? 'medium' : 'low'}">
          <div class="relation-heading"><strong>${left} / ${right}</strong><span>${status}</span></div>
          <progress value="${tension}" max="100" aria-label="${left}与${right}的紧张度"></progress>
          <small>物资交换 ${relation.trades} 次 · 资源争议 ${relation.disputes} 次</small>
        </li>`;
      }).join('')}</ul>
    </section>
  </div>`;
}

function ecologyMeter(label: string, value: number, className: string): string {
  const percent = Math.round(Math.max(0, Math.min(100, value)));
  return `<label class="eco-meter ${className}"><span>${label}</span><strong>${percent}%</strong><progress value="${percent}" max="100" aria-label="${label}"></progress></label>`;
}

function wellnessValues(wellness: Wellness): number[] {
  return [Math.round(wellness.sanitation), Math.floor(wellness.cleanWater), Math.floor(wellness.preparedMeals), wellness.infirm];
}

function renderWellness(world: World): string {
  if (!world.wellness) return '';
  const [sanitation, water, meals, infirm] = wellnessValues(world.wellness);
  return `<section class="eco-wildlife settlement-health">
    <h3>聚落健康</h3>
    <dl class="health-grid">
      <div><dt>营地卫生</dt><dd>${sanitation}%</dd></div>
      <div><dt>可用净水</dt><dd>${water} 份</dd></div>
      <div><dt>熟食储备</dt><dd>${meals} 份</dd></div>
      <div><dt>身体不适</dt><dd${infirm ? ' class="health-alert"' : ''}>${infirm} 人</dd></div>
    </dl>
    <ul class="tribe-health">${[...world.tribes, ...world.communities ?? []].map(tribe => {
      if (!tribe.wellness) return '';
      const [cleanliness, availableWater, availableMeals, illness] = wellnessValues(tribe.wellness);
      return `<li><strong>${escapeHtml(tribe.name)}</strong><span>卫生 ${cleanliness}% · 净水 ${availableWater} · 熟食 ${availableMeals} · 不适 ${illness} 人</span></li>`;
    }).join('')}</ul>
  </section>`;
}

function windDestination(radians: number): string {
  const turns = Math.round(radians / (Math.PI / 4));
  return WIND_DESTINATIONS[((turns % 8) + 8) % 8];
}

function renderEcology(world: World, counts: Record<Species, number>): string {
  const moisture = world.ecology.moisture;
  let hint = '水分平稳，居民和野生动物都能从植被中获得食物。';
  if (moisture < 32) hint = '土壤偏干，观察庄稼和野生动物的觅食变化。';
  if (moisture > 72) hint = '土壤水分充足，继续观察植被和农田的恢复。';
  const { climate, atmosphere } = world;
  const { surfaceWater, wildPlants, nutrients, prey, predators } = world.biosphere;
  const air = atmosphere.airQuality >= 75 ? '清新' : atmosphere.airQuality >= 45 ? '一般' : '浑浊';
  return `<section class="ecology-climate">
      ${climate ? `<div class="climate-season"><h3>${SEASON_NAMES[climate.season]}第 ${climate.seasonDay} 日</h3><span>${WEATHER_INFO[world.weather].name}</span></div>` : ''}
      <dl class="climate-grid">
        <div><dt>气温</dt><dd>${Math.round(atmosphere.temperature)}°C</dd></div>
        <div><dt>空气湿度</dt><dd>${Math.round(atmosphere.humidity)}%</dd></div>
        <div><dt>空气质量</dt><dd>${air} <small>${Math.round(atmosphere.airQuality)}</small></dd></div>
        ${climate ? `<div><dt>风速</dt><dd>${Math.round(climate.windSpeed)} <small>km/h</small></dd></div>
        <div><dt>风吹向</dt><dd>${windDestination(climate.windDirection)}</dd></div>
        <div><dt>云量</dt><dd>${Math.round(climate.cloudCover)}%</dd></div>
        <div><dt>能见度</dt><dd>${Math.round(climate.visibility)}%</dd></div>
        <div><dt>积雪</dt><dd>${Math.round(climate.snowpack)}%</dd></div>
        <div><dt>地表结冰</dt><dd>${Math.round(climate.soilIce)}%</dd></div>` : ''}
      </dl>
    </section>
    ${world.miracles?.length ? `<section class="eco-wildlife">
      <h3>地图上的神迹</h3>
      <ul class="disaster-list">${world.miracles.map(item => `<li>
        <button type="button" class="disaster-row" data-watch-miracle="${escapeHtml(item.id)}">
          <span><strong>${GOD_POWERS[item.power].name}</strong><small>${item.seenBy.length ? item.seenBy.length + ' 人发现' : '尚无人发现'}</small></span>
          <span class="locate-label">定位 <span aria-hidden="true">↗</span></span>
        </button>
      </li>`).join('')}</ul>
    </section>` : ''}
    ${renderWellness(world)}
    <section class="eco-wildlife">
      <h3>土壤与植被</h3>
      <p class="ecology-lead">${hint}</p>
      ${ecologyMeter('土壤水分', moisture, 'moisture')}
      ${ecologyMeter('林地覆盖', world.ecology.forest, 'forest')}
      ${ecologyMeter('土壤肥力', world.ecology.fertility, 'fertility')}
    </section>
    <section class="eco-wildlife">
      <h3>生态循环</h3>
      <dl class="eco-cycle">
        <div><dt>地表水</dt><dd>${Math.round(surfaceWater)}%</dd></div>
        <div><dt>野生植物</dt><dd>${Math.round(wildPlants)}%</dd></div>
        <div><dt>养分</dt><dd>${Math.round(nutrients)}%</dd></div>
      </dl>
      <p class="food-web"><span>猎物 ${Math.round(prey)} 只</span><span aria-hidden="true">→</span><span>捕食者 ${Math.round(predators)} 只</span></p>
    </section>
    <div class="eco-wildlife">
      <h3>野生动物</h3>
      <dl class="eco-species">
        ${(['deer', 'rabbit', 'fox', 'bird'] as const).map(kind => `<div><dt>${SPECIES_NAMES[kind]}</dt><dd>${counts[kind]} 只</dd></div>`).join('')}
      </dl>
    </div>`;
}

function renderCivilization(world: World): string {
  const { era, nextEra, knowledge, milestones } = world.civilization;
  const index = ERA_ORDER.indexOf(era);
  return `<section class="era-summary">
      <strong>${ERA_NAMES[era]}</strong>
      <p>文明知识 ${Math.floor(knowledge)}${nextEra ? ` · 下一阶段 ${ERA_NAMES[nextEra]}` : ''}</p>
      ${nextEra && milestones.length ? `<ul class="era-requirements">${milestones.map(item =>
        `<li data-complete="${item.met}">${escapeHtml(item.label)}<span>${item.met ? '已达成' : '未达成'}</span></li>`).join('')}</ul>` : ''}
    </section>
    <ol class="era-route" aria-label="文明发展路线">
      ${ERA_ORDER.map((step, order) => `<li ${step === era ? 'aria-current="step"' : order < index ? 'class="complete"' : ''}>
        <h3>${ERA_NAMES[step]}</h3><p>${ERA_DETAILS[step]}</p>
      </li>`).join('')}
    </ol>`;
}

function renderBuildOptions(world: World): string {
  const eraIndex = ERA_ORDER.indexOf(world.civilization.era);
  return BUILDING_TYPES.map(type => {
    const building = BUILDINGS[type];
    const locked = ERA_ORDER.indexOf(building.era) > eraIndex;
    const cannotPay = world.wood < building.wood || world.food < building.food;
    const reason = locked ? `${ERA_NAMES[building.era]}解锁` : cannotPay ? '材料不足' : '';
    const cost = [`木材 ${building.wood}`, building.food > 0 ? `粮食 ${building.food}` : ''].filter(Boolean).join(' · ');
    return `<button type="button" class="build-option" data-building="${type}" ${reason ? 'disabled' : ''}>
      <strong>${building.name}</strong><span class="build-cost">${cost}</span>
      <small${reason ? ' class="lock-reason"' : ''}>${reason || building.detail}</small>
    </button>`;
  }).join('');
}

function renderWeatherOptions(active?: Weather): string {
  return WEATHER_ORDER.map(id => {
    const weather = WEATHER_INFO[id];
    return `<button type="button" class="weather-option" data-intervention="${id}" aria-label="${weather.control}" aria-describedby="weather-effect-${id}" aria-pressed="${id === active}">
      <span class="glyph" aria-hidden="true">${weather.icon}</span> <strong>${weather.control}</strong><small id="weather-effect-${id}">${weather.effect}</small>
    </button>`;
  }).join('');
}

function renderGodControls() {
  const powers = GOD_POWER_GROUPS.map(({ label, powers }) => `<section class="god-group">
    <h3>${label}</h3>
    <div class="god-options">
      ${powers.map(power => `<button type="button" class="god-option" data-power="${power}"
        aria-label="${GOD_POWERS[power].name}" aria-describedby="power-effect-${power}">
        <strong>${GOD_POWERS[power].name}</strong>
        <small id="power-effect-${power}">${GOD_POWERS[power].detail}</small>
      </button>`).join('')}
    </div>
  </section>`).join('');
  const disasters = `<section class="god-group disaster-controls">
    <h3>自然灾害</h3>
    <div class="disaster-options">
      ${DISASTER_KINDS.map(kind => `<button type="button" class="god-option disaster-option" data-disaster="${kind}" aria-label="${DISASTERS[kind].name}">
        <strong>${DISASTERS[kind].name}</strong>
        <small>${DISASTER_EFFECTS[kind]}</small>
      </button>`).join('')}
    </div>
  </section>`;
  return powers + disasters;
}

function powerInstruction(power: GodPower): string {
  const { name, kind, size } = GOD_POWERS[power];
  if (kind === 'animal') return `点击陆地${name}`;
  if (kind === 'gift') return `点击陆地放下${name}，等待居民发现`;
  if (kind === 'field') return `点击地图选择${name}中心 · 半径 ${size} 米`;
  if (power === 'revive') return `点击安息处附近复活一位逝者 · ${size} 米内`;
  if (power === 'fertility') return `点击成年人附近赐福 · ${size} 米内`;
  return `${name} · 点击居民附近，选择 ${size} 米内最近的人`;
}

function setText(element: HTMLElement, value: string | number): void {
  const next = String(value);
  if (element.textContent !== next) element.textContent = next;
}

export function createUI(root: HTMLElement, handlers: UIHandlers) {
  root.innerHTML = `
    <div class="town-shell">
      <header class="town-top">
        <div class="title-lockup">
          <div class="town-mark" aria-hidden="true"></div>
          <div><h1>苔溪纪元</h1><p>文明沙盘</p></div>
        </div>
        <div class="world-signals">
          <div class="world-signal"><span id="weather-icon" class="glyph sun" aria-hidden="true">☀︎</span><strong id="town-weather">晴朗</strong></div>
          <div class="world-signal"><span id="town-day">第 1 日</span><strong id="town-time">07:20</strong></div>
          <button type="button" class="model-settings-trigger" data-command="model-settings" aria-label="模型设置" aria-haspopup="dialog"><span class="model-settings-full">模型设置</span><span class="model-settings-short" aria-hidden="true">模型</span></button>
          <button type="button" class="new-map-button" data-command="new-map" title="生成一张新地图，保留当前地图的存档"><span aria-hidden="true">◇</span>新地图</button>
        </div>
      </header>
      <main class="town-main">
        <section class="world-frame" aria-label="部落地图">
          <header class="resource-strip">
            <div class="region-heading"><span class="region-name">苔溪部</span><span id="active-era" class="active-era">远古营地</span></div>
            <div class="resource-values" aria-label="苔溪部资源与全图人口">
              <span class="resource" title="全图居民"><span class="glyph" aria-hidden="true">♙</span>居民 <strong id="count-residents">—</strong></span>
              <span class="resource" title="粮食储备"><span class="glyph" aria-hidden="true">✣</span>粮食 <strong id="count-food">—</strong></span>
              <span class="resource" title="木材储备"><span class="glyph" aria-hidden="true">▤</span>木材 <strong id="count-wood">—</strong></span>
              <span class="resource" title="建筑数量"><span class="glyph" aria-hidden="true">⌂</span>建筑 <strong id="count-buildings">—</strong></span>
            </div>
          </header>
          <div class="view-stage" aria-label="可交互的部落地图">
            <div class="stage-ui">
              <div class="stage-badge" id="view-state">世界运行中</div>
              <div id="stage-disasters" class="stage-disasters" hidden></div>
              <p class="stage-help" title="鼠标中键拖动旋转。Mac 可按住 Option 拖动，双指滑动平移，双指捏合缩放。"><span class="pointer-help">左键平移 · 中键旋转 · 滚轮缩放</span><span class="mac-help">中键或 ⌥ 拖动旋转 · 双指平移 · 捏合缩放</span><span class="touch-help">拖动地图 · 点按观察</span></p>
              <div class="cam-controls" role="group" aria-label="镜头">
                <button type="button" class="cam-button fullscreen-button" data-command="fullscreen" aria-label="地图全屏" aria-pressed="false" title="地图全屏"><span aria-hidden="true"></span></button>
                <button type="button" class="cam-button overview-button" data-command="overview" aria-label="查看全域沙盘" title="查看全域沙盘（M）">全域</button>
                <button type="button" class="cam-button" data-command="zoom-in" aria-label="放大镜头" title="放大镜头"><span aria-hidden="true">+</span></button>
                <button type="button" class="cam-button" data-command="zoom-out" aria-label="缩小镜头" title="缩小镜头"><span aria-hidden="true">−</span></button>
                <button type="button" class="cam-button" data-command="reset-camera" aria-label="镜头回到村庄" title="镜头回到村庄"><span aria-hidden="true" class="glyph">⌂</span></button>
              </div>
            </div>
            <section id="build-menu" class="map-menu build-menu" aria-labelledby="build-heading" hidden>
              <header><h2 id="build-heading">选址建造</h2><button type="button" class="menu-close" data-command="close-build" aria-label="关闭建造">×</button></header>
              <div id="build-options" class="build-options"></div>
            </section>
            <div class="build-indicator" id="build-indicator" hidden>
              <span id="build-instruction"></span>
              <button type="button" class="menu-close" data-command="cancel-build" aria-label="取消选址">×</button>
            </div>
            <section id="weather-menu" class="map-menu weather-menu" aria-labelledby="weather-heading" hidden>
              <header><h2 id="weather-heading">环境调控</h2><button type="button" class="menu-close" data-command="close-weather" aria-label="关闭环境调控">×</button></header>
              <div id="weather-options" class="weather-options"></div>
            </section>
            <section id="god-menu" class="map-menu god-menu" aria-labelledby="god-heading" hidden>
              <header><h2 id="god-heading">神迹</h2><span>选中后在地图上指定位置</span><button type="button" class="menu-close" data-command="close-god" aria-label="关闭神迹">×</button></header>
              ${renderGodControls()}
            </section>
            <div id="world-toast" class="world-toast" role="status"></div>
          </div>
          <footer class="world-controls">
            <div class="control-section">
              <span class="control-label">时间流速</span>
              <div class="speed-controls" role="group" aria-label="时间流速">
                <button type="button" data-speed="0" aria-label="暂停" title="暂停" aria-pressed="false"><span class="glyph" aria-hidden="true">Ⅱ</span></button>
                <button type="button" data-speed="1" aria-label="1 倍速" title="1 倍速" aria-pressed="true">1×</button>
                <button type="button" data-speed="2" aria-label="2 倍速" title="2 倍速" aria-pressed="false">2×</button>
                <button type="button" data-speed="4" aria-label="4 倍速" title="4 倍速" aria-pressed="false">4×</button>
              </div>
            </div>
            <div class="control-section">
              <div class="intervention-controls" role="group" aria-label="上帝干预">
                <button type="button" data-intervention="rain" title="让河谷迎来一场雨"><span class="glyph" aria-hidden="true">☂︎</span>降雨</button>
                <button type="button" data-intervention="drought" title="提高干燥程度，观察生态变化"><span class="glyph" aria-hidden="true">☀︎</span>干旱</button>
                <button type="button" data-intervention="replant" title="在河谷补种植被"><span class="glyph" aria-hidden="true">✳︎</span>播种</button>
                <button type="button" data-command="weather" id="weather-toggle" aria-controls="weather-menu" aria-expanded="false"><span class="glyph" aria-hidden="true">◐</span>环境</button>
                <button type="button" data-command="god" id="god-toggle" class="god-toggle" aria-controls="god-menu" aria-expanded="false"><span class="glyph" aria-hidden="true">◇</span>神迹</button>
                <button type="button" data-command="build" id="build-toggle" class="build-toggle" aria-controls="build-menu" aria-expanded="false"><span class="glyph" aria-hidden="true">⌂</span>建造</button>
              </div>
            </div>
          </footer>
        </section>
        <aside class="notebook" aria-label="观察手记">
          <header class="notebook-head"><h2>观察手记</h2></header>
          <div class="tabs" role="tablist" aria-label="手记内容">
            <button type="button" role="tab" data-tab="journal" id="tab-journal" aria-selected="true" aria-controls="panel-journal">纪事</button>
            <button type="button" role="tab" data-tab="residents" id="tab-residents" aria-selected="false" aria-controls="panel-residents" tabindex="-1">居民</button>
            <button type="button" role="tab" data-tab="tribes" id="tab-tribes" aria-selected="false" aria-controls="panel-tribes" tabindex="-1">部落</button>
            <button type="button" role="tab" data-tab="ecology" id="tab-ecology" aria-selected="false" aria-controls="panel-ecology" tabindex="-1">生态</button>
            <button type="button" role="tab" data-tab="civilization" id="tab-civilization" aria-selected="false" aria-controls="panel-civilization" tabindex="-1">文明</button>
          </div>
          <div class="notebook-content">
            <div id="panel-journal" role="tabpanel" aria-labelledby="tab-journal" tabindex="0">
              <div id="journal-entries"><p class="empty-note">等待河谷的第一条记录。</p></div>
              <section class="live-residents" id="live-residents" hidden>
                <h3>居民动向</h3>
                <div id="live-resident-list"></div>
              </section>
            </div>
            <div id="panel-residents" role="tabpanel" aria-labelledby="tab-residents" tabindex="0" hidden>
              <div id="selection"></div>
              <div class="roster-switch" role="group" aria-label="居民分组">
                <button type="button" data-roster="settlement" aria-pressed="true">按聚落</button>
                <button type="button" data-roster="household" aria-pressed="false">按家庭</button>
              </div>
              <div id="resident-list"></div>
              <section id="memorial" class="resident-group" hidden></section>
            </div>
            <div id="panel-tribes" role="tabpanel" aria-labelledby="tab-tribes" tabindex="0" hidden></div>
            <div id="panel-ecology" role="tabpanel" aria-labelledby="tab-ecology" tabindex="0" hidden></div>
            <div id="panel-civilization" role="tabpanel" aria-labelledby="tab-civilization" tabindex="0" hidden></div>
          </div>
          <footer class="notebook-foot">
            <span id="model-light" class="status-light off" aria-hidden="true"></span>
            <span id="model-label" title="正在检查模型连接">正在连接大模型</span>
          </footer>
        </aside>
      </main>
    </div>`;

  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const stage = get('.view-stage');
  const worldFrame = get('.world-frame');
  const fullscreenButton = get<HTMLButtonElement>('.fullscreen-button');
  const nearbyPanels = [get('.town-top'), get('.notebook')];

  function updateFullscreenButton() {
    const active = document.fullscreenElement === worldFrame || worldFrame.classList.contains('map-fullscreen');
    const label = active ? '退出地图全屏' : '地图全屏';
    fullscreenButton.setAttribute('aria-label', label);
    fullscreenButton.setAttribute('aria-pressed', String(active));
    fullscreenButton.title = label;
  }

  function setFullscreenFallback(active: boolean) {
    worldFrame.classList.toggle('map-fullscreen', active);
    document.documentElement.classList.toggle('map-fullscreen-open', active);
    for (const panel of nearbyPanels) panel.inert = active;
    updateFullscreenButton();
    fullscreenButton.focus({ preventScroll: true });
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement === worldFrame) {
      await document.exitFullscreen().catch(() => {});
      return;
    }
    if (worldFrame.classList.contains('map-fullscreen')) {
      setFullscreenFallback(false);
      return;
    }
    if (document.fullscreenEnabled && typeof worldFrame.requestFullscreen === 'function') {
      try {
        await worldFrame.requestFullscreen();
        return;
      } catch {
        // Embedded and mobile browsers can use the same controls at viewport size.
      }
    }
    setFullscreenFallback(true);
  }
  document.addEventListener('fullscreenchange', updateFullscreenButton);
  const toastElement = get('#world-toast');
  const stageBadge = get('#view-state');
  const day = get('#town-day');
  const time = get('#town-time');
  const weather = get('#town-weather');
  const weatherIcon = get('#weather-icon');
  const residentCount = get('#count-residents');
  const food = get('#count-food');
  const wood = get('#count-wood');
  const buildings = get('#count-buildings');
  const notebook = get('.notebook-content');
  const tabList = get('.tabs');
  const journal = get('#journal-entries');
  const liveResidents = get('#live-residents');
  const liveResidentList = get('#live-resident-list');
  const selection = get('#selection');
  const residentList = get('#resident-list');
  const memorial = get('#memorial');
  const rosterButtons = root.querySelectorAll<HTMLButtonElement>('[data-roster]');
  const tribesPanel = get('#panel-tribes');
  const stageDisasters = get('#stage-disasters');
  const ecology = get('#panel-ecology');
  const civilization = get('#panel-civilization');
  const eraLabel = get('#active-era');
  const buildMenu = get('#build-menu');
  const buildOptions = get('#build-options');
  const buildToggle = get<HTMLButtonElement>('#build-toggle');
  const buildIndicator = get('#build-indicator');
  const buildInstruction = get('#build-instruction');
  const weatherMenu = get('#weather-menu');
  const weatherOptions = get('#weather-options');
  const weatherToggle = get<HTMLButtonElement>('#weather-toggle');
  const godMenu = get('#god-menu');
  const godToggle = get<HTMLButtonElement>('#god-toggle');
  const modelLabel = get('#model-label');
  const modelLight = get('#model-light');
  const speedButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-speed]'));
  const tabButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-tab]'));
  let selectedId: string | null = null;
  let followedId: string | null = null;
  let activeTab: Tab = 'journal';
  let profileSection: ProfileSection = 'life';
  let rosterMode: RosterMode = 'settlement';
  let speed = 1;
  let lastRunningSpeed = 1;
  let world: World | undefined;
  let modelStatus: ModelStatus = 'connecting';
  let toastTimeout = 0;
  let journalKey = '';
  let residentKey = '';
  let liveResidentKey = '';
  let selectionKey = '';
  let ecoKey = '';
  let civKey = '';
  let tribeKey = '';
  let disasterKey = '';
  let buildOptionsKey = '';
  let weatherOptionsKey: Weather | undefined;
  let pendingTool: GroundTool | null = null;

  function renderMenus(): void {
    if (!world) return;
    if (!buildMenu.hidden) {
      const key = [world.civilization.era, Math.floor(world.wood), Math.floor(world.food)].join(':');
      if (key !== buildOptionsKey) {
        buildOptionsKey = key;
        replacePreservingFocus(buildOptions, renderBuildOptions(world));
      }
    }
    if (!weatherMenu.hidden && weatherOptionsKey !== world.weather) {
      weatherOptionsKey = world.weather;
      replacePreservingFocus(weatherOptions, renderWeatherOptions(world.weather));
    }
  }

  function toggleBuildMenu(open: boolean, focus = false): void {
    buildMenu.hidden = !open;
    buildToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      toggleWeatherMenu(false);
      toggleGodMenu(false);
      renderMenus();
      if (focus) (buildOptions.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? buildMenu.querySelector<HTMLButtonElement>('.menu-close'))?.focus();
    }
  }

  function toggleWeatherMenu(open: boolean, focus = false): void {
    weatherMenu.hidden = !open;
    weatherToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      toggleBuildMenu(false);
      toggleGodMenu(false);
      renderMenus();
      if (focus) weatherOptions.querySelector<HTMLButtonElement>('button')?.focus();
    }
  }

  function toggleGodMenu(open: boolean, focus = false): void {
    godMenu.hidden = !open;
    godToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      toggleWeatherMenu(false);
      toggleBuildMenu(false);
      renderMenus();
      godMenu.scrollTop = 0;
      if (focus) godMenu.querySelector<HTMLButtonElement>('[data-power]')?.focus({ preventScroll: true });
    }
  }

  function setTool(tool: GroundTool | null): void {
    pendingTool = tool;
    stage.classList.toggle('is-building', tool?.kind === 'build');
    stage.classList.toggle('is-power-targeting', tool?.kind === 'wildlife' || tool?.kind === 'miracle' || tool?.kind === 'disaster');
    stage.classList.toggle('is-disaster-targeting', tool?.kind === 'disaster');
    buildIndicator.hidden = !tool;
    if (tool?.kind === 'build') {
      toggleBuildMenu(false);
      setText(buildInstruction, `点击地面放置${BUILDINGS[tool.type].name}`);
    } else if (tool?.kind === 'disaster') {
      toggleGodMenu(false);
      const disaster = DISASTERS[tool.disaster];
      setText(buildInstruction, `点击地图选择${disaster.name}中心 · 半径 ${disaster.radius} 米`);
    } else if (tool) {
      toggleGodMenu(false);
      setText(buildInstruction, powerInstruction(tool.power));
    }
  }

  function clearTool(): void {
    if (pendingTool?.kind === 'build') handlers.build(null);
    if (pendingTool?.kind === 'wildlife' || pendingTool?.kind === 'miracle') handlers.power(null);
    if (pendingTool?.kind === 'disaster') handlers.disaster(null);
  }

  function cancelTool(): void {
    if (!pendingTool) return;
    const menu = pendingTool.kind === 'build' ? buildToggle : godToggle;
    clearTool();
    menu.focus({ preventScroll: true });
  }

  function renderTab(): void {
    if (!world) return;
    if (activeTab === 'journal') {
      const entries = world.journal.slice(0, 14);
      const nextKey = entries.map(event => event.id).join(',');
      if (nextKey !== journalKey) {
        journalKey = nextKey;
        const [latest, ...earlier] = entries;
        journal.innerHTML = latest
          ? renderEventFeature(latest) + `<ol class="timeline">${earlier.map(renderEventEntry).join('')}</ol>`
          : '<p class="empty-note">等待河谷的第一条记录。</p>';
      }
      const activeResidents = world.actors.filter(actor => actor.kind === 'resident').slice(0, 3);
      liveResidents.hidden = entries.length > 3 || activeResidents.length === 0;
      if (!liveResidents.hidden) {
        const nextLiveKey = JSON.stringify(activeResidents.map(actor => [actor.id, actor.name, actionName(actor)]));
        if (nextLiveKey !== liveResidentKey) {
          liveResidentKey = nextLiveKey;
          replacePreservingFocus(liveResidentList, renderResidentList(activeResidents, null, true));
        }
      }
      return;
    }

    if (activeTab === 'tribes') {
      const residents = world.actors.filter(actor => actor.kind === 'resident');
      const populations = residents.map(actor => actor.life?.communityId ?? actor.tribeId);
      const nextKey = JSON.stringify([
        world.tribes.map(tribe => [tribe.id, tribe.era, Math.floor(tribe.food), Math.floor(tribe.wood), tribe.buildings, Math.floor(tribe.knowledge), Math.round(tribe.damage)]),
        world.relations.map(relation => [relation.left, relation.right, Math.round(relation.tension), relation.trades, relation.disputes]),
        world.disasters.map(disaster => [disaster.id, disaster.phase, Math.round(disaster.damage)]),
        populations,
        world.communities?.map(group => [group.id, group.name, group.era, Math.floor(group.food), Math.floor(group.wood), group.buildings, Math.floor(group.knowledge), Math.round(group.damage)]),
      ]);
      if (nextKey !== tribeKey) {
        tribeKey = nextKey;
        replacePreservingFocus(tribesPanel, renderTribes(world));
      }
      return;
    }

    if (activeTab === 'ecology') {
      const counts: Record<Species, number> = { resident: 0, deer: 0, rabbit: 0, fox: 0, bird: 0 };
      for (const actor of world.actors) counts[actor.kind]++;
      const { climate } = world;
      const ecoValues = [
        world.ecology.moisture, world.ecology.forest, world.ecology.fertility,
        world.atmosphere.temperature, world.atmosphere.humidity, world.atmosphere.airQuality,
        world.biosphere.surfaceWater, world.biosphere.wildPlants, world.biosphere.nutrients,
        world.biosphere.prey, world.biosphere.predators,
      ].map(Math.round);
      const nextKey = JSON.stringify([
        world.weather, ecoValues, Object.values(counts),
        world.miracles?.map(item => [item.id, item.power, item.seenBy.length]),
        climate ? [climate.season, climate.seasonDay, windDestination(climate.windDirection),
          ...[climate.windSpeed, climate.cloudCover, climate.visibility, climate.snowpack, climate.soilIce].map(Math.round)] : null,
        world.wellness ? wellnessValues(world.wellness) : null,
        [...world.tribes, ...world.communities ?? []].map(tribe => tribe.wellness ? [tribe.id, tribe.name, ...wellnessValues(tribe.wellness)] : null),
      ]);
      if (nextKey === ecoKey) return;
      ecoKey = nextKey;
      ecology.innerHTML = renderEcology(world, counts);
      return;
    }

    if (activeTab === 'civilization') {
      const { era, nextEra, knowledge, milestones } = world.civilization;
      const nextKey = JSON.stringify([era, nextEra, Math.floor(knowledge), milestones]);
      if (nextKey !== civKey) {
        civKey = nextKey;
        civilization.innerHTML = renderCivilization(world);
      }
      return;
    }

    const selected = world.actors.find(actor => actor.id === selectedId);
    const tribe = selected?.kind === 'resident' ? residentSettlement(world, selected) : undefined;
    const local = selected && world.climate ? localClimateAt(world, selected.x, selected.z) : undefined;
    const ground = selected ? BIOME_NAMES[local?.biome ?? biomeAt(selected.x, selected.z)] : '';
    const location = local ? `${ground} · ${Math.round(local.temperature)}°C` : ground;
    const wellbeing = selected?.wellbeing;
    const skills = selected?.skills;
    const life = selected?.life;
    const residents = world.actors.filter(actor => actor.kind === 'resident');
    const roster = residents.map(actor => [actor.id, actor.name, actor.role, ageAndSex(actor), actor.tribeId, actor.life?.communityId, actor.life?.householdId]);
    const deceased = world.lineage?.deceased ?? [];
    const nextSelectionKey = selected ? JSON.stringify([
      selected.id, selected.name, selected.role, actionName(selected), selected.thought,
      selected.source, Math.round(selected.energy ?? 0), Math.round(selected.distress ?? 0), selected.awaitingModel, followedId,
      tribe?.id, tribe?.era, tribe?.name, location, profileSection, ageAndSex(selected), life?.emotion,
      life && profileSection === 'life' ? [life.traits, life.values, ...Object.values(life.needs).map(Math.round)] : null,
      life && profileSection === 'people' ? [roster, life.partnerId, life.parentIds, life.childrenIds,
        Object.entries(life.relationships).map(([id, trust]) => [id, Math.round(trust)]), world.lineage?.expecting, world.lineage?.offers] : null,
      life && profileSection === 'memory' ? [Math.round(life.belief.faith), life.belief.creed, life.belief.role, life.belief.interpretation, life.memories, life.longMemory] : null,
      wellbeing ? [wellbeing.ailment, ...[wellbeing.hunger, wellbeing.thirst, wellbeing.shelter, wellbeing.severity].map(Math.round)] : null,
      skills ? SKILLS.map(([key]) => Math.round(skills[key])) : null,
      selected.wildlifeNeeds ? [Math.round(selected.wildlifeNeeds.hunger), Math.round(selected.wildlifeNeeds.thirst)] : null,
    ]) : '';
    if (nextSelectionKey !== selectionKey) {
      selectionKey = nextSelectionKey;
      replacePreservingFocus(selection, selected ? renderSelection(world, selected, followedId === selected.id, location, profileSection) : '');
    }
    const nextResidentKey = JSON.stringify([selectedId, rosterMode, roster, world.communities?.map(group => [group.id, group.name]),
      deceased.map(entry => [entry.actor.id, entry.at])]);
    if (nextResidentKey !== residentKey) {
      residentKey = nextResidentKey;
      replacePreservingFocus(residentList, renderResidentGroups(world, selectedId, rosterMode));
      memorial.hidden = !deceased.length;
      replacePreservingFocus(memorial, deceased.length ? `<h3>安息处<span>${deceased.length} 人</span></h3>
        <ul class="resident-list">${[...deceased].reverse().map(({ actor, cause, at }) => `<li>
          <button type="button" class="resident-item" data-watch-grave="${escapeHtml(actor.id)}">
            ${avatar(actor)}
            <span class="resident-identity"><strong>${escapeHtml(actor.name)}</strong><small>第 ${Math.floor(at / 24) + 1} 日 · ${escapeHtml(typeof cause === 'string' ? cause : '原因不明')}</small></span>
            <span class="locate-label">定位 <span aria-hidden="true">↗</span></span>
          </button>
        </li>`).join('')}</ul>` : '');
    } else {
      const activities = new Map(residents.map(actor => [actor.id, actionName(actor)]));
      for (const row of residentList.querySelectorAll<HTMLButtonElement>('[data-actor]')) {
        const text = activities.get(row.dataset.actor!);
        if (text) setText(row.querySelector<HTMLElement>('.resident-activity')!, text);
      }
    }
  }

  function replacePreservingFocus(container: HTMLElement, html: string): void {
    const active = document.activeElement;
    const target = active instanceof HTMLButtonElement && container.contains(active)
      ? Object.entries(active.dataset).find(([key]) => key !== 'kind')
      : undefined;
    container.innerHTML = html;
    if (!target) return;
    const [key, value] = target;
    for (const button of container.querySelectorAll<HTMLButtonElement>('button')) {
      if (button.dataset[key] === value) {
        button.focus({ preventScroll: true });
        break;
      }
    }
  }

  function changeTab(tab: Tab, focus = false): void {
    activeTab = tab;
    for (const control of tabButtons) {
      const isActive = control.dataset.tab === tab;
      control.setAttribute('aria-selected', String(isActive));
      control.tabIndex = isActive ? 0 : -1;
      if (isActive && focus) control.focus();
      get(`#${control.getAttribute('aria-controls')}`).hidden = !isActive;
    }
    notebook.scrollTop = 0;
    renderTab();
  }

  function setSelection(id: string | null): void {
    if (selectedId === id) return;
    selectedId = id;
    profileSection = 'life';
    if (followedId !== id && followedId !== null) {
      followedId = null;
      handlers.follow(null);
    }
    if (id !== null) {
      changeTab('residents');
    } else {
      renderTab();
    }
  }

  function setSpeed(newSpeed: number): void {
    speed = newSpeed;
    if (newSpeed > 0) lastRunningSpeed = newSpeed;
    stageBadge.classList.toggle('paused', newSpeed === 0);
    setText(stageBadge, newSpeed === 0 ? '世界已暂停' : '世界运行中');
    for (const button of speedButtons) {
      const value = Number(button.dataset.speed);
      button.setAttribute('aria-pressed', String(value === newSpeed));
      if (value === 0) {
        const label = newSpeed === 0 ? '继续' : '暂停';
        button.setAttribute('aria-label', label);
        button.title = label;
        setText(button.firstElementChild as HTMLElement, newSpeed === 0 ? '▶' : 'Ⅱ');
      }
    }
  }

  function updateModelStatus(): void {
    const acting = world?.actors.filter(actor => actor.kind === 'resident' && actor.source === 'model' && actor.action).length ?? 0;
    modelLight.classList.toggle('off', modelStatus !== 'ready');
    let label = '正在连接大模型';
    let title = '正在检查模型连接';
    if (modelStatus === 'ready') {
      label = acting > 0 ? `大模型 · ${acting} 位居民正在行动` : '等待大模型决策';
      title = '居民的行动由各自的大模型决策驱动';
    } else if (modelStatus === 'unavailable') {
      label = acting > 0 ? '模型离线 · 继续已选行动' : '模型未连接 · 居民等待';
      title = '连接恢复后，居民才会开始新的自主行动';
    }
    setText(modelLabel, label);
    modelLabel.title = title;
  }

  function setModel(status: boolean | ModelStatus): void {
    modelStatus = typeof status === 'boolean' ? status ? 'ready' : 'unavailable' : status;
    updateModelStatus();
  }

  function updateDisasters(nextWorld: World): void {
    const active = nextWorld.disasters.filter(disaster => disaster.phase === 'active');
    const tracked = active.length ? active : nextWorld.disasters.filter(disaster => disaster.phase === 'recovery');
    const mostRecent = tracked.at(-1);
    const nextKey = mostRecent ? `${mostRecent.id}:${mostRecent.phase}:${tracked.length}` : '';
    stageDisasters.hidden = !mostRecent;
    if (nextKey === disasterKey) return;
    disasterKey = nextKey;
    if (!mostRecent) {
      stageDisasters.replaceChildren();
      return;
    }
    const extra = tracked.length > 1 ? ` · 另有 ${tracked.length - 1} 处` : '';
    const name = DISASTERS[mostRecent.kind].name;
    const phase = mostRecent.phase === 'active' ? '进行中' : '恢复中';
    replacePreservingFocus(stageDisasters, `<button type="button" data-watch-disaster="${escapeHtml(mostRecent.id)}" data-kind="${mostRecent.kind}" title="定位${name}区域">${name}${phase}${extra} <span aria-hidden="true">↗</span></button>`);
  }

  function update(nextWorld: World): void {
    world = nextWorld;
    const weatherInfo = WEATHER_INFO[nextWorld.weather];
    setText(day, `第 ${nextWorld.day} 日`);
    setText(time, clock(nextWorld.hour));
    setText(weather, weatherInfo.name);
    setText(weatherIcon, nextWorld.weather === 'clear' && (nextWorld.hour < 6 || nextWorld.hour >= 19) ? '☾' : weatherInfo.icon);
    weatherIcon.classList.toggle('sun', ['clear', 'drought', 'heatwave', 'dust'].includes(nextWorld.weather));
    weatherIcon.classList.toggle('water', ['rain', 'fog', 'storm', 'snow', 'blizzard', 'sleet', 'cold'].includes(nextWorld.weather));
    setText(eraLabel, ERA_NAMES[nextWorld.civilization.era]);
    setText(food, Math.floor(nextWorld.food));
    setText(wood, Math.floor(nextWorld.wood));
    setText(buildings, nextWorld.buildings + nextWorld.placed.length);
    setText(residentCount, nextWorld.actors.filter(actor => actor.kind === 'resident').length);
    if (selectedId !== null && !nextWorld.actors.some(actor => actor.id === selectedId)) {
      setSelection(null);
      handlers.select(null);
    }
    renderTab();
    renderMenus();
    updateDisasters(nextWorld);
    updateModelStatus();
  }

  function toast(message: string): void {
    window.clearTimeout(toastTimeout);
    setText(toastElement, message);
    toastTimeout = window.setTimeout(() => setText(toastElement, ''), 3300);
  }

  root.addEventListener('click', event => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button');
    if (!button || !root.contains(button)) return;
    const { actor, building, command, disaster, intervention, power, speed: selectedSpeed, tab,
      watchDisaster, watchTribe, watchCommunity, watchMiracle, watchGrave, profile, roster } = button.dataset;
    if (profile && Object.hasOwn(PROFILE_SECTIONS, profile)) {
      profileSection = profile as ProfileSection;
      renderTab();
      return;
    }
    if (roster === 'settlement' || roster === 'household') {
      rosterMode = roster;
      for (const control of rosterButtons) control.setAttribute('aria-pressed', String(control.dataset.roster === rosterMode));
      renderTab();
      return;
    }
    const selectedDisaster = DISASTER_KINDS.find(kind => kind === disaster);
    if (selectedDisaster) {
      handlers.disaster(selectedDisaster);
      get('#build-indicator .menu-close').focus({ preventScroll: true });
      return;
    }
    if (watchDisaster || watchTribe || watchCommunity || watchMiracle || watchGrave) {
      const area = world?.disasters.find(item => item.id === watchDisaster)
        ?? world?.tribes.find(item => item.id === watchTribe)
        ?? world?.communities?.find(item => item.id === watchCommunity)
        ?? world?.miracles?.find(item => item.id === watchMiracle)
        ?? world?.lineage?.deceased.find(item => item.actor.id === watchGrave)?.actor;
      if (area) handlers.focus(area.x, area.z);
      return;
    }
    if (power && Object.hasOwn(GOD_POWERS, power)) {
      handlers.power(power as GodPower);
      get('#build-indicator .menu-close').focus({ preventScroll: true });
      return;
    }
    const buildType = BUILDING_TYPES.find(type => type === building);
    if (buildType && !button.disabled) {
      handlers.build(buildType);
      return;
    }
    if (isTab(tab)) changeTab(tab);
    if (actor) handlers.select(actor);
    if (isIntervention(intervention)) {
      const fromMenu = weatherMenu.contains(button);
      handlers.intervene(intervention);
      if (fromMenu) {
        toggleWeatherMenu(false);
        weatherToggle.focus({ preventScroll: true });
      }
    }
    if (selectedSpeed !== undefined) {
      const value = Number(selectedSpeed);
      handlers.setSpeed(value === 0 && speed === 0 ? lastRunningSpeed : value);
    }
    if (command === 'clear') handlers.select(null);
    if (command === 'new-map') handlers.newMap();
    if (command === 'model-settings') handlers.modelSettings();
    if (command === 'overview') handlers.overview();
    if (command === 'fullscreen') void toggleFullscreen();
    if (command === 'build') {
      const open = Boolean(buildMenu.hidden);
      clearTool();
      toggleBuildMenu(open, open && event.detail === 0);
    }
    if (command === 'close-build') {
      toggleBuildMenu(false);
      buildToggle.focus({ preventScroll: true });
    }
    if (command === 'cancel-build') cancelTool();
    if (command === 'god') {
      clearTool();
      toggleGodMenu(Boolean(godMenu.hidden), event.detail === 0);
    }
    if (command === 'close-god') {
      toggleGodMenu(false);
      godToggle.focus({ preventScroll: true });
    }
    if (command === 'weather') {
      const open = Boolean(weatherMenu.hidden);
      clearTool();
      toggleWeatherMenu(open, open && event.detail === 0);
    }
    if (command === 'close-weather') {
      toggleWeatherMenu(false);
      weatherToggle.focus({ preventScroll: true });
    }
    if (command === 'zoom-in') handlers.zoom(1);
    if (command === 'zoom-out') handlers.zoom(-1);
    if (command === 'reset-camera') {
      followedId = null;
      handlers.resetCamera();
      renderTab();
    }
    if (command === 'follow' && selectedId) {
      followedId = followedId === selectedId ? null : selectedId;
      handlers.follow(followedId);
      renderTab();
    }
  });

  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (!buildMenu.hidden) {
      event.preventDefault();
      toggleBuildMenu(false);
      buildToggle.focus({ preventScroll: true });
    } else if (!weatherMenu.hidden) {
      event.preventDefault();
      toggleWeatherMenu(false);
      weatherToggle.focus({ preventScroll: true });
    } else if (!godMenu.hidden) {
      event.preventDefault();
      toggleGodMenu(false);
      godToggle.focus({ preventScroll: true });
    } else if (pendingTool) {
      event.preventDefault();
      cancelTool();
    } else if (worldFrame.classList.contains('map-fullscreen')) {
      event.preventDefault();
      setFullscreenFallback(false);
    }
  });

  tabList.addEventListener('keydown', event => {
    const tab = (event.target as HTMLElement | null)?.dataset.tab;
    if (!isTab(tab)) return;
    const current = TABS.indexOf(tab);
    let index = current;
    if (event.key === 'ArrowLeft') index = (current + TABS.length - 1) % TABS.length;
    else if (event.key === 'ArrowRight') index = (current + 1) % TABS.length;
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = TABS.length - 1;
    else return;
    event.preventDefault();
    changeTab(TABS[index], true);
  });

  function setFollow(id: string | null): void {
    if (followedId === id) return;
    followedId = id;
    renderTab();
  }

  return { stage, update, setSelection, setSpeed, setModel, setFollow, setTool, toast };
}
