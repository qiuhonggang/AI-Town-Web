const instincts = {
  deer: '你是鹿。用听觉、嗅觉和较开阔的视野辨别烟、风、附近的水和植被。取食草叶。受惊会跑向便于通行的林缘。附近赤狐通常不是成年鹿的天敌。',
  rabbit: '你是野兔。大耳朵能发现附近动静，贴着地面辨别短距离危险。赤狐靠近时会短距离疾跑到草丛或石隙，离开遮蔽前衡量风险。取食嫩草。',
  fox: '你是赤狐。主要凭嗅觉和听觉定位附近的野兔，捕食前需靠近。风大、烟浓、猎物跑远时，寻找遮蔽物或移动到新的猎场。草叶不能解决你的饥饿。',
  bird: '你是小型野鸟。用视野观察附近树冠、水面和开阔地，感受风和降水。可以飞往林缘和新栖地，雨雪大或风强时倾向有遮风的地点，平时取食种子等小食物。',
};

const cueNames = {
  danger: '感到附近危险', water: '口渴或水边缩小', weather: '当地天气转坏', prey: '察觉附近猎物', food: '食物不足',
};
const actionNames = {
  forage: '到附近有食物处觅食', flee: '立即远离当前危险', hunt: '追踪附近这只可感知的猎物',
  migrate: '移动到感知范围内的另一片栖地', drink: '抵达能接近的水边饮水', shelter: '到附近安全处避风或躲藏',
};

const allowedForSpecies = {
  deer: ['forage', 'flee', 'migrate', 'drink', 'shelter'],
  rabbit: ['forage', 'flee', 'migrate', 'drink', 'shelter'],
  fox: ['flee', 'hunt', 'migrate', 'drink', 'shelter'],
  bird: ['forage', 'flee', 'migrate', 'drink', 'shelter'],
};

export function wildlifeContext(value, knownWeather) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { species, cue, weather, hunger, thirst, observation, options } = value;
  if (typeof species !== 'string' || !Object.hasOwn(instincts, species)
    || typeof cue !== 'string' || !Object.hasOwn(cueNames, cue) || !knownWeather.has(weather)
    || [hunger, thirst].some(level => !Number.isFinite(level) || level < 0 || level > 100)
    || typeof observation !== 'string' || !observation.trim() || observation.length > 480
    || !Array.isArray(options) || options.length < 1 || options.length > allowedForSpecies[species].length
    || options.some(option => !option || !allowedForSpecies[species].includes(option.action)
      || typeof option.observation !== 'string' || option.observation.length > 100)
    || new Set(options.map(option => option.action)).size !== options.length) return null;
  const cleanOptions = options.map(option => ({ action: option.action, observation: option.observation }));
  return { species, cue, weather, hunger, thirst, observation, options: cleanOptions, actions: cleanOptions.map(option => option.action) };
}

export function wildlifeMessages(input) {
  return [
    { role: 'system', content: [
      instincts[input.species],
      '根据身体需求和附近能感知的情况选一个当前行动。面临近距离天敌，先避开袭击；恶劣天气先衡量遮蔽；渴时优先判断能否抵达水边；无迫切危险时才追猎或觅食。只依据观察和行动列表，不推断远处发生了什么。',
      '返回单个 JSON 对象，只包含 action 和 reason。action 必须是行动列表中的英文编号，reason 用一条简短的中文理由。不要说话、假装已抵达，或给出路线坐标。',
    ].join('\n') },
    { role: 'user', content: JSON.stringify({
      触发: cueNames[input.cue], 饥饿: input.hunger, 口渴: input.thirst, 附近感知: input.observation,
      可选行动: input.options.map(({ action, observation }) => ({ action, 行动: actionNames[action], 现场: observation })),
    }) },
  ];
}

export function wildlifeFormat(actions) {
  return {
    type: 'json_schema',
    json_schema: {
      name: 'wildlife_action', strict: true,
      schema: {
        type: 'object', properties: { action: { type: 'string', enum: actions }, reason: { type: 'string' } },
        required: ['action', 'reason'], additionalProperties: false,
      },
    },
  };
}
