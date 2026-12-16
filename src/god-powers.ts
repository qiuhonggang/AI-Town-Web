export const GOD_POWERS = {
  supplies: { name: '补给堆', detail: '留下粮食、木料和净水，居民发现后可分次搬走。', size: 1.1, kind: 'gift' },
  food: { name: '食物篮', detail: '放下 20 份口粮，供路过的人拾取。', size: .8, kind: 'gift' },
  wood: { name: '木料堆', detail: '留下 18 份干木料，可用于营火和营造。', size: 1.05, kind: 'gift' },
  water: { name: '净水罐', detail: '留下 12 份净水，居民可带回营地。', size: .75, kind: 'gift' },
  object: { name: '凭空造物', detail: '留下 3 套石制器具，拾取者可从中学习。', size: .85, kind: 'gift' },
  soil: { name: '滋养土地', detail: '让周围 12 米的地块更适合耕作和采集。', size: 12, kind: 'field' },
  harvest: { name: '丰收祝福', detail: '提升周围 12 米的收成，仍要有人前来收获。', size: 12, kind: 'field' },
  blight: { name: '枯萎', detail: '周围 12 米的草木和谷物逐渐枯萎。', size: 12, kind: 'field' },
  plague: { name: '瘟疫', detail: '进入这片区域的居民会感到不适，可能需要休息和照护。', size: 10, kind: 'field' },
  locust: { name: '蝗灾', detail: '蝗群啃食附近的植被，降低收成和采集量。', size: 12, kind: 'field' },
  rabbits: { name: '引入兔群', detail: '在选定的陆地放入 3 只野兔。', size: 1.8, kind: 'animal' },
  fox: { name: '引入赤狐', detail: '在选定的陆地放入 1 只赤狐，会捕猎附近野兔。', size: 1.2, kind: 'animal' },
  heal: { name: '治愈', detail: '缓解选点附近一位居民的伤病和困境。', size: 4, kind: 'life' },
  vigor: { name: '恢复体力', detail: '为离选点最近的居民补充体力。', size: 4, kind: 'life' },
  fertility: { name: '赐子祝福', detail: '祝福一位成年人，家庭仍会自行决定是否养育孩子。', size: 4, kind: 'life' },
  revive: { name: '复活', detail: '在安息处附近选择一位逝者，令其重返人间。', size: 8, kind: 'life' },
  dream: { name: '神谕托梦', detail: '给一位居民留下与当下生活有关的梦境，由其自行解读。', size: 4, kind: 'mind' },
  inspiration: { name: '灵感', detail: '启发一位居民钻研其熟悉的手艺。', size: 4, kind: 'mind' },
  fervor: { name: '狂信', detail: '增强一位居民对所见神迹的确信。', size: 4, kind: 'mind' },
  madness: { name: '疯狂', detail: '让一位居民暂时感到不安和迷惘。', size: 4, kind: 'mind' },
  forget: { name: '遗忘', detail: '抹去一位居民的经历记忆，保留身份、亲属与技能。', size: 4, kind: 'mind' },
} as const;

export type GodPower = keyof typeof GOD_POWERS;
export type WildlifePower = 'rabbits' | 'fox';
export type MiraclePower = Exclude<GodPower, WildlifePower>;
export const isWildlifePower = (power: GodPower): power is WildlifePower => GOD_POWERS[power].kind === 'animal';

export const GOD_POWER_GROUPS: readonly { label: string; powers: readonly GodPower[] }[] = [
  { label: '物资与造物', powers: ['supplies', 'food', 'wood', 'water', 'object'] },
  { label: '丰饶与灾祸', powers: ['soil', 'harvest', 'blight', 'plague', 'locust'] },
  { label: '生命', powers: ['rabbits', 'fox', 'heal', 'vigor', 'fertility', 'revive'] },
  { label: '心智', powers: ['dream', 'inspiration', 'fervor', 'madness', 'forget'] },
];
