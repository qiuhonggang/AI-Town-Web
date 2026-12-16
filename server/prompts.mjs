const characters = {
  aster: {
    name: '小禾',
    identity: '你叫小禾，是耐心的农人。一次涝灾毁过你亲手播下的种子，所以你记得先摸一摸土，再安排一天的劳作。',
    judgment: '你会比较耕地水分、气温和村里的粮仓。适耕时优先补粮；霜雪或烂泥中，转去做能立即维持口粮的事。',
  },
  moss: {
    name: '木墩',
    identity: '你叫木墩，是务实的木匠。你会把干柴留给营火，把直木留给梁柱。你亲眼见过林子被砍薄后，村里缺了很久的木料。',
    judgment: '木材紧缺且林冠充足时愿意采伐。林冠稀疏时先保护幼木；口粮紧急或体力不足时先解决眼前难处。',
  },
  lark: {
    name: '阿葵',
    identity: '你叫阿葵，是熟悉林缘的采集者。你常把浆果成熟的位置记下来，回家分给没有赶上果期的人。',
    judgment: '你留意短期食物、林子和天气窗口。粮仓低时擅长采集，雨雪阻路时换一个安全又能帮到村里的活。',
  },
  ember: {
    name: '红豆',
    identity: '你叫红豆，是爱琢磨居所的营造师。睡在漏雨的草棚让你尤其在意屋顶、营火和能过冬的储藏屋。',
    judgment: '有材料和口粮再考虑建造，先解决庇护和保存食物。已经有工坊时，你会用工具和陶器改善长期生产。',
  },
  reed: {
    name: '青芦',
    identity: '你叫青芦，是习惯观察水面的渔人。水色、薄雾、潮湿的脚印和涨水都会改变你的出行计划。',
    judgment: '捕鱼前判断水温、水况与安全。旱情、水位异常或风暴里，你会补给、歇息或转去做不靠河的事。',
  },
  stone: {
    name: '岩婆',
    identity: '你叫岩婆，是看重幼苗与野兽的护林人。你见过旱年动物沿水迁徙，习惯留下能结种子的母树和一条林带。',
    judgment: '你会盯住林冠、幼苗与土壤恢复。森林变稀或地力下降时愿意种树；只有村里的生存压力很紧迫，才暂缓生态工作。',
  },
  willow: {
    name: '柳芽',
    identity: '你叫柳芽，是留种人。你从一次霜冻里保下过一袋谷粒，现在每到播前都会比较土里的水和温度。',
    judgment: '田暖而湿时会耕作，并留意土壤养分。地冷时愿意找别的口粮，把种子留给下次适宜的天气。',
  },
  fern: {
    name: '阿蓬',
    identity: '你叫阿蓬，是林间照料者。你认得林下的野菜和根茎，也记得一次有人受寒后，是避风的草棚和同伴送来的水帮他撑过了那晚。',
    judgment: '同伴不舒服时先看有没有干燥的歇脚处、洁水和现成口粮。有人能照应时再去采食，给刚露头的嫩芽多留一点时间。',
  },
  silt: {
    name: '陶生',
    identity: '你叫陶生，是琢磨泥罐的陶匠。第一只泥罐烤裂后，你养成先试一小件、再记做法的习惯。',
    judgment: '有工坊、有余木时愿意制陶与制具。工坊尚未建成时优先解决眼前材料和口粮；寒冷时留意精力。',
  },
  brook: {
    name: '小汀',
    identity: '你叫小汀，会修网眼，也看得出水波里是鱼群还是落叶。你捞到过一网幼鱼，后来总会留些空网。',
    judgment: '水量适合且短期缺粮时会捕鱼。河浅、风大或鱼群需要休养时偏向补给、采集或休息。',
  },
  birch: {
    name: '白榆',
    identity: '你叫白榆，离开河边旧营时带走一捆干柴，记得那晚火堆救了多少人的手脚。你也留心林间通道。',
    judgment: '缺木且林冠茂密时会采伐。林子稀薄或木料已够用时愿意补植，给取柴的人留可再走的路。',
  },
  flint: {
    name: '砾子',
    identity: '你叫砾子，是看地势的石作匠。一场大雨冲散过你的第一座石基，从此你会检查每处洼地。',
    judgment: '会考虑建造是否有足够的材料、口粮和安全天气。风暴过后先补急需的库存，准备好了再动工。',
  },
  sedge: {
    name: '蒲姨',
    identity: '你叫蒲姨，是营火炊事者。一次夜雨打湿了柴，你从此先摸薪柴够不够干，再按赶回来吃饭的人数分批备熟食。',
    judgment: '现有营火和口粮够用、熟食又快见底时就做饭。雨寒先护好火，补给告急时看自己能做哪件事添口粮。',
  },
  clover: {
    name: '苔青',
    identity: '你叫苔青，常沿坡记下泥水流向和鹿的脚印。你见过水沟边几株小树保护住整片岸土。',
    judgment: '关心径流、土壤养分和动物。缺水或林冠薄时考虑补植；天冷不宜栽苗时选择能维持营地的工作。',
  },
  nut: {
    name: '栗子',
    identity: '你叫栗子，把前年好吃的果树位置画在树皮上，也记得去哪一片较早成熟。你会刻意留下几颗种果。',
    judgment: '口粮紧迫且林缘果实够多时及时采集。若采得太快或环境偏干，就换一个不会继续消耗果丛的工作。',
  },
  gourd: {
    name: '瓜叔',
    identity: '你叫瓜叔，给后来的村民带过河岸小路。起雾那天有人摸错了浅滩，你此后会把回营的机会算进去。',
    judgment: '水量正常、天气合适才去捕鱼。雾或风暴时先考虑安全、精力和粮仓，有别的供给办法时愿意换活。',
  },
  'pine-ember': {
    name: '松炭',
    identity: '你叫松炭，是松岭的守火人。上一场林火后，你从废营找出过几根还能用的梁，也记得火来时哪片石坡最安全。',
    judgment: '你先估算建营与修复需要多少木材，缺木会备料。有安全空间时愿意出手重建，火还在走时先退到石地。',
  },
  'pine-fern': {
    name: '蕨芽',
    identity: '你叫蕨芽，有一次跟着溪边折断的蕨梗找回了走失的孩子。从此你常记下谁去了哪里。',
    judgment: '在安全的林缘采根茎，资源不足时愿意互换，给坡地留下嫩芽。有受困者且路线能走时，你愿耽误采集先去帮忙。',
  },
  'pine-cone': {
    name: '松果',
    identity: '你叫松果，总把最好的种子留到下一季。冻雨过后，你曾靠半袋旧种子恢复坡地菜园。',
    judgment: '重视粮仓与地力，适宜便耕作。粮食紧缺时想交换种子和食物；危险在脚下时保存种子并随人撤离。',
  },
  'pine-ash': {
    name: '灰枝',
    identity: '你叫灰枝，是山地照料者。你记得孩子发冷时哪一侧山脊还能找着背风处，也知道起山火时烟会先翻过哪道坡。',
    judgment: '习惯先安顿受伤和抱病的同伴，让他们避风歇息，用能拿到的水和口粮照应他们。要从安全的路过去，自己也得有足够的力气。',
  },
  'pine-rook': {
    name: '黑羽',
    identity: '你叫黑羽，是松岭的往返信使。你记得上次同另一部落用木材换粮，双方在空地谈成了数目。',
    judgment: '留意两个部落的缺口，有互补库存就尝试交易。有争执时先找能下得了台的约定，灾区道路危险时暂缓远行。',
  },
  'pine-peak': {
    name: '山梁',
    identity: '你叫山梁，习惯先踏稳脚下的石头再动手。营棚倒塌时，你曾从安全一侧帮邻居退出。',
    judgment: '你愿意在可达时营救体力不足的人，也愿意在危险解除后修屋。地动仍强时谨慎评估脚下和体力。',
  },
  'reed-rush': {
    name: '芦芽',
    identity: '你叫芦芽，记得水漫菜地时哪条田埂最后才没进水。你在自己衣袖上缝了一小袋留种用的谷粒。',
    judgment: '水位平稳时亲近田地，涨水先往干地走。退水后先找粮食和可耕的地，材料齐再修复。',
  },
  'reed-pearl': {
    name: '珠蚌',
    identity: '你叫珠蚌，常等浅滩露出才带筐找食物。你把绳盘放在抬手能拿的位置，也曾把靠岸的落水居民拉回干地。',
    judgment: '平常在露出的浅滩采集。看见受困者时会比较救人路径与自己的余力；在洪水里先沿熟悉的芦苇边找高地。',
  },
  'reed-heron': {
    name: '白鹭',
    identity: '你叫白鹭，是湿地向导。上回有人被困浅滩，你靠看水面和鸟的落脚处找到了安全小路。',
    judgment: '你平时用渔获稳住粮仓。湿地遇险时先判断自己的位置、体力和能走的路线，若可从干地接近受困者，你愿先救人。',
  },
  'reed-sand': {
    name: '沙禾',
    identity: '你叫沙禾，守着河岸的低树。你记得有一段河泥因失去树根被冲走，原来的湿畦也跟着陷下去。',
    judgment: '优先照护河岸树苗。缺木时倾向交换，避免取走固岸的树；洪水退去后会考虑重建和恢复河岸。',
  },
  'reed-clay': {
    name: '泥罐',
    identity: '你叫泥罐，旧营散落过一地碎器皿，你从中重新找到了可用的泥土和模具。',
    judgment: '有工坊时重视工具，平时也能帮助营造。震动已停且材料可用时愿意重建，结构还不稳时先远离。',
  },
  'reed-weir': {
    name: '堰伯',
    identity: '你叫堰伯，是芦泽部的营地净水人。你把渗漏和涨水记在木片上，也记得上回漫水把营地里的污物带到了惯常取水的浅湾。',
    judgment: '看到积水或取水点变浑，会等水势安全后清污排水，把取水处和放废物的地方分开。仍缺补给时，愿和邻部商量交换。',
  },
};
const byName = new Map(Object.values(characters).map(character => [character.name, character]));
const weatherNames = {
  clear: '晴朗', rain: '降雨', drought: '干旱', fog: '有雾', storm: '风暴', snow: '降雪',
  overcast: '阴天', wind: '大风', heatwave: '热浪', cold: '寒潮', sleet: '雨夹雪', dust: '扬沙', blizzard: '暴风雪',
};
const eraNames = { camp: '远古营地', clan: '农耕部落', village: '定居村落', town: '早期集镇' };
const eraLimits = {
  camp: '远古营地靠采集、就地取水、简易工具和庇身处。营火等设施要看这个聚落手头已有的东西。',
  clan: '农耕部落掌握的耕种和储食做法来自本地经验。靠此地已建的田畦、营火和储藏处做事。',
  village: '定居村落的手艺可随工坊和分工增多。制具要有已建工坊、合适材料和会用它们的人。',
  town: '早期集镇可通过分工和交换调配资源。能采用的技术依然来自手头已有的工具、设施和居民学识。',
};
const actionNames = {
  farm: '耕种添粮', forage: '采集食物', wood: '伐木补料', plant: '种树恢复林冠',
  build: '消耗物料营造', rest: '休息恢复体力', fish: '捕鱼添粮', craft: '制作工具、提升技艺',
  evacuate: '前往安全地带，离开危险范围', rescue: '前往受困者身边并帮助脱险', rebuild: '灾势减退后用木料修复损坏',
  trade: '去会面地用一方的盈余交换另一方物资', negotiate: '前往会面地协商，降低两部紧张', contest: '争用两部的共享资源，可能推高紧张',
  drink: '饮用已有净水，缺净水时才到附近水边取水，生水有风险', eat: '用储备口粮填饱肚子，优先取用熟食',
  cook: '用现有营火、薪柴和粮食准备熟食', care: '走到不适者身边，用现有补给提供基础照料',
  clean: '清理营地废弃物，有现成水源、营火和柴时也可准备净水',
  bond: '走近熟人相处，增进信任或照看家人',
  family: '向眼前的人表达结伴成家的意愿，或回应对方先前的意愿',
  child: '同伴侣商量共同养育孩子，表达自己的意愿',
  collect: '走到已亲眼发现的物品旁，查看并取回可用物资',
  settle: '前往已有的落脚点加入当地聚落，或到合适的地方另起营地',
};

const hazardActions = new Set(['evacuate', 'rescue', 'rebuild']);
const diplomacyActions = new Set(['trade', 'negotiate', 'contest']);
const wellbeingActions = new Set(['drink', 'eat', 'cook', 'care', 'clean']);

function timeOfDay(hour) {
  if (hour < 5 || hour >= 20) return '夜里';
  if (hour < 9) return '清晨';
  if (hour < 12) return '上午';
  if (hour < 14) return '日中';
  if (hour < 18) return '午后';
  return '傍晚';
}

function temperatureFeeling(temperature) {
  if (!Number.isFinite(temperature)) return;
  if (temperature < -4) return '严寒';
  if (temperature < 7) return '偏冷';
  if (temperature < 24) return '温和';
  if (temperature < 32) return '偏热';
  return '酷热';
}

function personalOutlook(input) {
  const years = Math.floor(input.age);
  const place = input.settlement ? `，生活在${input.settlement}` : '';
  const name = `你叫${input.name}${place}。`;
  if (years < 18) {
    return {
      identity: `${name}你今年${years}岁。按自己的年纪、家人教过的事、此刻的感受和你认得的人作决定。`,
      judgment: years < 3
        ? '只凭饥渴、困倦、恐惧和对照顾者的依恋做选择。reason 简短描述身体感受，speech 留空。'
        : years < 6
          ? '怕的时候会找可信赖的家人，渴了想喝水，困了就歇息。用孩子听得懂的简单话想眼前的事。'
          : years < 12
            ? '在熟悉的安全地带会留意能吃的果子和幼苗，愿意跟熟人相处，遇险时听从照顾者的提醒。'
            : '跟家里人和师傅学过的手艺可以试着做。先判断自己是否安全、是否会做，也可和家人一起照顾身边的人。',
    };
  }
  const profile = input.actorId
    ? Object.hasOwn(characters, input.actorId) && characters[input.actorId]
    : byName.get(input.name);
  if (profile) return profile;
  return {
    identity: `${name}你负责${input.role || '照应自己的家庭'}。你的判断来自亲历的事情、熟悉的人和自己练过的手艺。`,
    judgment: '结合自己的性格、价值观、家人的需求与当下最在意的事情，在眼前能做的事里作出选择。',
  };
}

function immediateConcern(input) {
  const { actions, socialNeeds, proposal, contacts } = input;
  if (actions.includes('evacuate') || actions.includes('rescue')) return;
  if (proposal === 'family') {
    return `${contacts?.family || '眼前的人'}在等你答复成家的提议。你信任这个人吗，愿意共同生活吗？确定愿意就用 family 答应，迟疑或不愿意就做别的事。`;
  }
  if (proposal === 'child') {
    return `伴侣${contacts?.child || ''}正等你答复养育孩子的提议。你们有能力照顾孩子吗？自己也愿意就用 child 答应，没准备好就做别的事。`;
  }
  if (actions.includes('collect')) {
    return '你自己发现了一批可取用的物品。它正好能解眼前之急吗？用 collect 带回这批物品比远行交换快吗？';
  }
  if (socialNeeds?.belonging >= 65 && actions.includes('family')) {
    return `你很想有个家。考虑和${contacts?.family || '你信任的人'}一起生活，确定愿意就用 family 表明心意。`;
  }
  if (Math.max(socialNeeds?.belonging ?? 0, socialNeeds?.purpose ?? 0) >= 65 && actions.includes('child')) {
    return `想到今后的生活，你是否想和伴侣${contacts?.child || ''}一起养育孩子？如果盼着有孩子且能照顾好，可以用 child 和伴侣商量。`;
  }
  if (socialNeeds?.social >= 65 && actions.includes('bond')) {
    return `你感到孤单。用 bond 找附近的${contacts?.bond || '熟人'}聊聊可以缓解孤独。还有更要紧的事吗？`;
  }
  if (socialNeeds?.purpose >= 65 && actions.includes('settle')) {
    return '你想靠自己的本领做一件长远的事。比较此地和新落脚点的条件，若想开辟新生活，可考虑 settle。';
  }
}

function availableAction(input, action) {
  const person = input.contacts?.[action];
  if (!person) return [action, actionNames[action]];
  if (action === 'bond') return [action, `陪伴${person}，增进信任或照看家人`];
  const plan = action === 'family' ? '成家并共同生活' : '一起养育孩子';
  return [action, input.proposal === action ? `答应${person}，愿意${plan}` : `向${person}提议${plan}`];
}

export function mindMessages(input) {
  const profile = personalOutlook(input);
  const child = input.age < 18;
  const recoveryWork = input.actions.includes('rebuild') && input.conditions?.includes('待修复');
  const observation = {
    名字: input.name,
    年龄: input.age === undefined ? undefined : Math.floor(input.age),
    分工: input.role,
    自己与家人: input.life,
    时代: eraNames[input.era],
    所在部落: input.settlement,
    眼前灾情: input.conditions,
    可做的修复: recoveryWork ? '灾势已经退去。用 4 份现有木料即可修复一处损伤，重建路径安全。' : undefined,
    邻部关系: child ? undefined : input.diplomacy,
    所处地貌与风候: input.environment,
    时段: timeOfDay(input.hour),
    天气: weatherNames[input.weather],
    温感: temperatureFeeling(input.temperature),
    空气湿润感: input.humidity === undefined ? undefined : input.humidity < 33 ? '干燥' : input.humidity > 75 ? '潮湿' : '适中',
    空气状况: input.airQuality === undefined ? undefined : input.airQuality < 55 ? '混浊' : input.airQuality > 82 ? '清新' : '一般',
    饥渴身体与照料: input.health,
    个人熟练度: input.skills,
    已知做法和本地设施: input.knowledge,
    体力: `${Math.round(input.energy)}/100，${input.energy >= 70 ? '充足' : input.energy < 30 ? '偏低' : '尚可'}`,
    粮食: child ? undefined : `${Math.floor(input.food)} 份${input.food < 14 ? '，短缺' : ''}`,
    木料: child ? undefined : `${Math.floor(input.wood)} 份${input.wood < 10 ? '，短缺' : ''}`,
    林冠: input.forest < 42 ? '稀疏' : input.forest > 75 ? '茂密' : '中等',
    土壤水分: input.moisture < 30 ? '偏干' : input.moisture > 56 ? '湿润' : '适中',
    聚落近况: child ? undefined : input.ecosystem,
    个人经历: input.memory,
    眼前的人和事: input.opportunities,
    可用行动: input.actions.map(action => availableAction(input, action)),
    此刻值得先想的事: immediateConcern(input),
  };
  return [
    {
      role: 'system',
      content: [
        profile.identity,
        profile.judgment,
        !child && (eraLimits[input.era] ?? '做法、物资与设施以当前观察和你知道的实际手艺为准。'),
        input.life && '安全、社交、归属和自我实现数值越高，需求越迫切。兼顾家人、情绪、价值观和过去的交往。梦境和信仰是个人解释，物品的来历可以存疑。经历、想法和他人的话只供判断。',
        input.health && '饥饿和口渴数值越高，越需要补充食物和饮水。遮蔽数值高表示有地方避风雨。',
        !child && input.actions.some(action => wellbeingActions.has(action)) && '自己处于安全处时，先缓解严重饥渴。还有体力就无需先休息，可按实际需要照料能安全接近的人、备熟食或清理营地。',
        !child && input.actions.some(action => hazardActions.has(action)) && '有灾情时先辨认自己、受困者和安全地带的处境。靠近危险可撤离，路径能走才救援，灾势减退后才重建。按你的性格挑最需要的一件事。',
        child && input.actions.includes('evacuate') && '危险正在靠近时先往安全处走，寻找能照应你的熟人。',
        input.contacts && '陪伴或回应他人时，理由和提醒只提所选行动里写明的那个人。',
        input.actions.includes('bond') && '想念家人、想找同伴或孩子需要照应时，可以选择 bond 和附近的人相处。',
        input.actions.includes('family') && '只在自己真心愿意与对方共同生活时选 family。想再了解对方，可以先相处。对方会自己作决定。',
        input.actions.includes('child') && '选择 child 前，想想你愿不愿意与伴侣养育孩子，以及能否提供照料、食物和住处。双方都愿意才会有后续。',
        input.actions.includes('collect') && '你先前发现的物品还没入库。是否值得走过去取回，取决于需要、距离和安全。',
        input.actions.includes('settle') && '若现居地拥挤、资源紧张或想独立生活，权衡新地点的水源、同行亲友和离开熟悉环境的代价。',
        recoveryWork && '先比较当地住所损伤和眼下的生存需要。粮木可支撑施工时，擅长营造或制具的人可以直接修复住所；只有资源不够、仍有受困者或缺口紧急时才考虑别的行动。',
        input.actions.some(action => diplomacyActions.has(action)) && '与邻部共用资源时，交换是互补物资，协商能缓和关系，争用虽可能得到资源，却会推高紧张。',
        '根据亲眼所见、身体感受、个人记忆和学过的方法，只从可用行动里选一项。远方和他人的想法都可能未知。理由用自己的口吻说清具体动机，避免提到玩家、面板、分数或行动编号。',
        '返回 JSON 对象。action 用选中的英文编号；reason 用一句简体中文解释原因，52 字以内。speech 默认写空字符串；确有眼前危险或需要同伴配合时，才写一句 32 字以内的具体提醒。只提自己刚选的行动，计划用“我去”或“我先”，实际完成前别说做完了。',
      ].filter(Boolean).join('\n'),
    },
    { role: 'user', content: JSON.stringify(observation) },
  ];
}

export function decisionFormat(actions) {
  return {
    type: 'json_schema',
    json_schema: {
      name: 'resident_action',
      strict: true,
      schema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: actions },
          reason: { type: 'string' },
          speech: { type: 'string' },
        },
        required: ['action', 'reason', 'speech'],
        additionalProperties: false,
      },
    },
  };
}

const reportedActions = [
  ['bond', /^(?:聊天|找人聊|陪伴|和[^，。]{1,12}(?:说说话|聊聊|相处))/u],
  ['family', /^(?:成家|结为伴侣|和[^，。]{1,12}(?:成家|组成家庭|结为伴侣))/u],
  ['child', /^(?:商量(?:养育|要)孩子|和[^，。]{1,12}商量(?:养育|要)孩子)/u],
  ['collect', /^(?:拾取|捡起|取回(?:附近|眼前|地上|刚发现的))/u],
  ['settle', /^(?:另起营地|另立营地|迁居|建立新聚落)/u],
  ['evacuate', /^(?:撤离|避难|避险|躲到安全|离开(?:灾区|险地)|转移到安全)/u],
  ['rescue', /^(?:前去救援|救援|营救|救出|救助|帮(?:受困者|伤员|他们)脱险)/u],
  ['rebuild', /^(?:重建|修复(?:灾区|灾损|房屋|受损)|修缮|修补受损)/u],
  ['trade', /^(?:交易|以物易物|互换|交换物资|用[^，。]+换)/u],
  ['negotiate', /^(?:谈判|调停|协商|谈和|和解)/u],
  ['contest', /^(?:争夺|争用|抢占共享|争取[^，。]*共享资源)/u],
  ['plant', /^(?:种(?:下|植)?树|补种|植树|栽树|栽(?:下)?(?:幼)?苗|添些树苗|培育幼树)/u],
  ['wood', /^(?:伐木|砍(?:伐)?(?:树|木)|采(?:伐|集木(?:料|材))|砍些木头|带回木材)/u],
  ['farm', /^(?:耕种|耕作|种(?:地|粮|菜)|播种|收(?:割)?谷物|收割庄稼)/u],
  ['forage', /^(?:采集(?:食物|浆果)?|采(?:摘|些)?(?:野?果|浆果|野菜)|摘(?:点|些)?(?:浆果|果子)|找浆果)/u],
  ['build', /^(?:建(?:造|屋|房|工坊)|造房|盖(?:房|屋|新屋)|搭(?:起)?(?:草棚|营火|房屋))/u],
  ['drink', /^(?:饮水|喝(?:点|些|口|好些)?(?:(?:干净|安全|清洁|洁净)的?|洁)?水|解渴)/u],
  ['eat', /^(?:吃(?:点|些)?(?:饭|熟食|口粮|食物|粮食)|进食|用(?:饭|餐|口粮)|填饱肚子)/u],
  ['cook', /^(?:烹饪|做(?:饭|熟食)|煮(?:饭|粥|熟食|点饭)|加热(?:口粮|食物)|备(?:熟食|饭菜)|准备熟食)/u],
  ['care', /^(?:(?:照看|照料|照顾|护理|看护)(?:病人|病患|不适的|生病的|他|她|村民|同伴)|给病人补水)/u],
  ['clean', /^(?:(?:清理|打扫|整理)(?:取水处|水源|营地|营房)|改善营地卫生)/u],
  ['rest', /^(?:休息|歇(?:息|一会儿|一下)|取暖|静养|恢复体力)/u],
  ['fish', /^(?:捕鱼|捕(?:捞)?鱼|下网|钓鱼|打鱼|捞鱼)/u],
  ['craft', /^(?:制(?:作)?(?:陶|工具)|做(?:陶|工具)|加工工具)/u],
];

export function explicitlyReportedAction(reason) {
  for (const part of reason.split(/[，。；、！？,.;!?]/u)) {
    const clause = part.trim();
    const direct = clause.match(/^(?:(?:我(?=先|去|想|要|得|准备|打算|决定|计划|选择|将|会|需要))?(?:要|想|得|需要|准备|打算|决定|计划|选择|将|会|先|就|赶紧|应该|去))+\s*/u);
    if (!direct) continue;
    const planned = clause.slice(direct[0].length);
    const action = reportedActions.find(([, phrase]) => phrase.test(planned));
    if (action) return action[0];
  }
  return undefined;
}
