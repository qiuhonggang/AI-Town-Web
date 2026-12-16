export const PEOPLE = [
  { id: 'aster', name: '小禾', role: '农人', vocation: 'farm', trait: '耐心，留意土壤和粮仓' },
  { id: 'moss', name: '木墩', role: '木匠', vocation: 'wood', trait: '务实，喜欢储备木料' },
  { id: 'lark', name: '阿葵', role: '采集者', vocation: 'forage', trait: '好奇，熟悉树林与浆果' },
  { id: 'ember', name: '红豆', role: '营造师', vocation: 'build', trait: '热心，总想着多盖一间房' },
  { id: 'reed', name: '青芦', role: '渔人', vocation: 'fish', trait: '沉静，懂得河水涨落' },
  { id: 'stone', name: '岩婆', role: '护林人', vocation: 'plant', trait: '看得长远，关注动物与幼苗' },
  { id: 'willow', name: '柳芽', role: '育种人', vocation: 'farm', trait: '细心留种，从潮湿土里挑出最结实的谷粒' },
  { id: 'fern', name: '阿蓬', role: '林间照料者', vocation: 'care', trait: '认得林下草木，遇到病弱的人会先安排歇息、避风和洁水' },
  { id: 'silt', name: '陶生', role: '陶匠', vocation: 'craft', trait: '记得第一只泥罐裂开的样子，做事喜欢先试一小件' },
  { id: 'brook', name: '小汀', role: '网渔人', vocation: 'fish', trait: '擅长修网，看到鱼群太小便主动歇网' },
  { id: 'birch', name: '白榆', role: '拾薪人', vocation: 'wood', trait: '喜欢给营火备干料，也会在树丛中留开一条通道' },
  { id: 'flint', name: '砾子', role: '石作匠', vocation: 'build', trait: '观察雨后的泥坑，认为搭新屋先得找好干燥地面' },
  { id: 'sedge', name: '蒲姨', role: '营火炊事者', vocation: 'cook', trait: '常按人数分批烹煮口粮，下雨时先准备干薪护火' },
  { id: 'clover', name: '苔青', role: '林地巡护者', vocation: 'plant', trait: '记下坡地径流和兽迹，偏爱修复靠水的林带' },
  { id: 'nut', name: '栗子', role: '果匣看护人', vocation: 'forage', trait: '爱比较果实成熟的节气，把长得好的果子留给后续回访' },
  { id: 'gourd', name: '瓜叔', role: '水边向导', vocation: 'fish', trait: '熟悉前往河岸的路，起雾时优先守住营地补给' },
] as const;

export const FOUNDING_RESIDENTS = 6;

export const OUTPOST_PEOPLE = [
  { tribeId: 'pine', id: 'pine-ember', name: '松炭', role: '守火人', vocation: 'wood', trait: '记得山风转向后的火舌。干燥时避开松针堆，愿意带人沿裸岩下山。' },
  { tribeId: 'pine', id: 'pine-fern', name: '蕨芽', role: '高坡采集者', vocation: 'forage', trait: '认识避风的凹地与蕨根。资源紧张时喜欢和别部交换，不想把一处坡地挖空。' },
  { tribeId: 'pine', id: 'pine-cone', name: '松果', role: '山地种植者', vocation: 'farm', trait: '用护坡沟保住种子。常先备下口粮，再考虑扩种。' },
  { tribeId: 'pine', id: 'pine-ash', name: '灰枝', role: '山地照料者', vocation: 'care', trait: '会记录背风的路和避寒处，习惯先安顿受伤或抱病的人。' },
  { tribeId: 'pine', id: 'pine-rook', name: '黑羽', role: '换货人', vocation: 'wood', trait: '擅长用山木换口粮。被拒绝后先谈清数量和边界，欠下的人情会记很久。' },
  { tribeId: 'pine', id: 'pine-peak', name: '山梁', role: '石径营造师', vocation: 'build', trait: '搭建时重视地基，愿意用木料修复受损住所，地震时会绕开坡壁。' },
  { tribeId: 'reed', id: 'reed-rush', name: '芦芽', role: '湿地耕种者', vocation: 'farm', trait: '知道田地被淹后先清理排水口，愿意留部分粮食给失去储备的邻居。' },
  { tribeId: 'reed', id: 'reed-pearl', name: '珠蚌', role: '浅滩采集者', vocation: 'forage', trait: '依靠露滩找食物。听到水涨，先沿熟悉的芦苇边寻找高地。' },
  { tribeId: 'reed', id: 'reed-heron', name: '白鹭', role: '湿地向导', vocation: 'fish', trait: '记得谁上回被困在浅滩。遇险会考虑体力和路线，再选择救援或撤离。' },
  { tribeId: 'reed', id: 'reed-sand', name: '沙禾', role: '护岸人', vocation: 'plant', trait: '珍惜固住河泥的树。缺木料时倾向交换，而不是把护岸全砍掉。' },
  { tribeId: 'reed', id: 'reed-clay', name: '泥罐', role: '泥工', vocation: 'craft', trait: '会用灶泥和陶罐储粮。修建时先检查材料，也会帮忙修复别人的屋子。' },
  { tribeId: 'reed', id: 'reed-weir', name: '堰伯', role: '营地净水人', vocation: 'clean', trait: '会上下游巡看积水和污物，留意取水点是否被污染，知道该在哪里挖排水沟。' },
] as const;
