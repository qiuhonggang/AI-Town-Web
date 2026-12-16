import type { Actor } from './contracts';

type Point = [number, number];

// Draw on integral scan lines so that a hand-placed pixel stays sharp at any zoom.
export function pixelBrush(context: CanvasRenderingContext2D, cx = 0, cy = 0) {
  function rect(color: string, x: number, y: number, width = 1, height = 1) {
    context.fillStyle = color;
    context.fillRect(cx + Math.round(x), cy + Math.round(y), width, height);
  }
  function oval(color: string, x: number, y: number, width: number, height: number) {
    const radius = height / 2;
    for (let i = 0; i < height; i++) {
      const slice = Math.round(Math.sqrt(1 - ((i + .5 - radius) / radius) ** 2) * width / 2);
      rect(color, x - slice, y + i - Math.floor(radius), slice * 2);
    }
  }
  function line(color: string, width: number, ...points: Point[]) {
    const offset = Math.floor(width / 2);
    for (let index = 1; index < points.length; index++) {
      const [x, y] = points[index - 1];
      const dx = points[index][0] - x, dy = points[index][1] - y;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      for (let j = 0; j <= steps; j++) {
        rect(color, x + j * dx / steps - offset, y + j * dy / steps - offset, width, width);
      }
    }
  }
  function polygon(color: string, ...vertices: Point[]) {
    const ys = vertices.map(point => point[1]);
    const bottom = Math.ceil(Math.max(...ys));
    for (let row = Math.floor(Math.min(...ys)); row < bottom; row++) {
      const cuts: number[] = [];
      const y = row + .5;
      for (let i = 0; i < vertices.length; i++) {
        const [ax, ay] = vertices[i];
        const [bx, by] = vertices[(i + 1) % vertices.length];
        if ((ay <= y) !== (by <= y)) cuts.push(Math.round(ax + (y - ay) * (bx - ax) / (by - ay)));
      }
      cuts.sort((a, b) => a - b);
      for (let i = 0; i < cuts.length; i += 2) rect(color, cuts[i], row, cuts[i + 1] - cuts[i]);
    }
  }
  return { rect, oval, line, polygon };
}

const textiles = [
  ['#9b482d','#ce6330','#f39146','#ffdf89'],
  ['#43533b','#637446','#99a860','#f6c95b'],
  ['#31536e','#427aa0','#7cacc3','#e8c789'],
  ['#633c52','#914b62','#bc7b79','#f3c086'],
  ['#225252','#2d7b77','#60a597','#f8c470'],
  ['#664042','#ac6051','#cf8460','#f6dc95'],
  ['#543858','#855986','#b77897','#f5b07c'],
  ['#60402e','#966644','#c48b57','#a9d9ad'],
  ['#364661','#4e6283','#8493af','#f0b266'],
  ['#7c3935','#a94435','#c76543','#fad477'],
  ['#45586b','#677f89','#8eaea6','#ffd566'],
  ['#66643d','#968348','#bbad67','#eddeac'],
  ['#78492c','#a35e2d','#d89542','#a5d4bb'],
  ['#4d426a','#695a8e','#9e86b0','#f2c695'],
  ['#3a5443','#538265','#83ae75','#f7c481'],
  ['#643d37','#875548','#bd8159','#9cc9ba'],
] as const;
const skins = [
  ['#874936','#b86544','#e3905b','#f8b77b'],
  ['#754036','#a8543b','#c9774d','#e89b61'],
  ['#a15942','#c97951','#e7a170','#ffd197'],
  ['#643b34','#8a4b37','#b66c47','#d98f5a'],
  ['#965446','#c36c51','#e19468','#ffbf88'],
] as const;
const hairTones = [
  ['#2b232c','#4d302d','#86503c'],
  ['#3a282b','#76432f','#a9633c'],
  ['#2d2734','#413340','#6c5150'],
  ['#39282c','#674036','#915840'],
  ['#382629','#824630','#ba6d3e'],
  ['#2b2630','#41363a','#695046'],
] as const;
const hairdos = [
  'braid', 'knotted', 'crop', 'bun', 'band', 'wrap', 'double', 'feather', 'tuft', 'hat',
] as const;
type Hairdo = typeof hairdos[number];

// Founders have individual headdresses. Descendants derive a stable look from their ID.
const founders: Record<string, Hairdo> = {
  aster: 'braid', moss: 'knotted', lark: 'double', ember: 'bun', reed: 'hat', stone: 'wrap',
  willow: 'feather', fern: 'band', silt: 'crop', brook: 'hat', birch: 'tuft', flint: 'band',
  sedge: 'wrap', clover: 'braid', nut: 'crop', gourd: 'band',
  'pine-ember': 'crop', 'pine-fern': 'braid', 'pine-cone': 'hat', 'pine-ash': 'wrap',
  'pine-rook': 'feather', 'pine-peak': 'knotted', 'reed-rush': 'double', 'reed-pearl': 'bun',
  'reed-heron': 'feather', 'reed-sand': 'band', 'reed-clay': 'tuft', 'reed-weir': 'hat',
};

export const ink = '#29212b';
export const leather = '#603b32';
const looks = new WeakMap<Actor, ResidentLook>();
type Stage = 'infant' | 'child' | 'adult' | 'elder';
type ResidentLook = ReturnType<typeof createLook>;
type Expression = 'calm' | 'joy' | 'alert' | 'weary';

function expressionFor(feeling: string | undefined): Expression {
  switch (feeling) {
    case '感恩': case '欣喜': case '满足': case '依恋': return 'joy';
    case '惊惧': case '恐惧': case '警觉': case '焦躁': return 'alert';
    case '不安': case '难受': case '疲惫': case '孤独': case '迷茫': case '想念家人': return 'weary';
    default: return 'calm';
  }
}

function createLook(actor: Actor, stage: Stage, female: boolean, expression: Expression) {
  let id = 2166136261;
  for (const char of actor.id) id = Math.imul(id ^ char.charCodeAt(0), 16777619) >>> 0;
  const index = Math.abs(Math.floor(actor.variant));
  const [deep, cloth, light, trim] = textiles[index % textiles.length];
  const [shade, tan, skin, glow] = skins[(id >>> 10) % skins.length];
  const [shadow, hair, shine] = stage === 'elder'
    ? ['#51484b','#92847a','#d2c6a9'] : hairTones[(id >>> 14) % hairTones.length];
  const style = stage === 'infant' ? 'tuft' : founders[actor.id] ?? hairdos[(id >>> 5) % hairdos.length];
  const beard = !female && (stage === 'elder' || stage === 'adult' && id % 3 !== 0 && actor.id !== 'nut');
  const sash = textiles[(index + 4 + id % 6) % textiles.length][1];
  const pattern = (id >>> 18) % 4;
  const face = (id >>> 8) % 3;
  return { stage, female, expression, style, beard, pattern, face, deep, cloth, light, trim, shade, tan, skin, glow, shadow, hair, shine, sash };
}

export function residentLook(actor: Actor): ResidentLook {
  const age = actor.life?.age ?? 25;
  const stage = age < 2 ? 'infant' : age < 15 ? 'child' : age < 53 ? 'adult' : 'elder';
  const female = actor.life?.sex === 'female';
  const expression = expressionFor(actor.life?.emotion);
  const current = looks.get(actor);
  if (current?.stage === stage && current.female === female && current.expression === expression) return current;
  const look = createLook(actor, stage, female, expression);
  looks.set(actor, look);
  return look;
}

// The same layered head is used for the portrait and every world animation frame.
export function drawHead(context: CanvasRenderingContext2D, look: ResidentLook, x: number, y: number, back = false, blink = false) {
  const { rect, line, oval, polygon } = pixelBrush(context, x, y);
  const { female, style, stage, beard, face, pattern, hair, shadow, shine, shade, tan, skin, glow, trim, deep, cloth, light, sash } = look;
  const young = stage === 'child' || stage === 'infant';
  const hood = style === 'wrap';
  const width = young || face === 0 ? 22 : face === 1 ? 20 : 21;
  const crown = hood ? deep : shadow;
  const locks = hood ? cloth : hair;
  const gleam = hood ? light : shine;
  if (style === 'bun' || style === 'knotted' || style === 'double') {
    for (const dx of style === 'double' ? [-9, 8] : [style === 'bun' ? -5 : -2]) {
      const dy = style === 'double' ? -9 : -13;
      oval(ink, dx, dy, 10, 9);
      oval(hair, dx, dy, 8, 7);
      line(shine, 1, [dx - 3,dy], [dx - 2,dy - 2], [dx + 1,dy - 2]);
      line(trim, 2, [dx - 3,dy + 2], [dx + 3,dy + 1]);
    }
  }
  oval(ink, 0, -1, width + 4, 25);
  oval(crown, 0, -2, width + 2, 22);
  oval(locks, 0, -4, width, 18);
  oval(gleam, -2, -7, width - 7, 9);
  line(locks, 2, [-7,-6], [-4,-8], [2,-9], [6,-7]);
  rect(gleam, -7,-9, 4);
  if (style === 'tuft' || style === 'crop') {
    line(shadow, 3, [-6,-13], [-2,-11], [2,-14], [5,-11], [8,-11]);
    line(hair, 2, [-5,-12], [-1,-10], [2,-13], [4,-11]);
    rect(shine, 1,-12, 2);
  }
  if (back) {
    oval(locks, 0, 2, width, 14);
    for (const dx of [-8,-4,0,5]) line(crown, 1, [dx,1], [dx + 2,5], [dx + 1,8]);
    line(crown, 2, [-9,6], [-4,9], [4,9], [9,5]);
    rect(gleam, -9,-3, 1,5);
  } else {
    oval(ink, 1, 2, width, 22);
    oval(shade, 1, 2, width - 2, 20);
    oval(tan, 2, 2, width - 3, 18);
    oval(skin, 3, 2, width - 5, 17);
    oval(glow, 2,-1, width - 9, 9);
    oval(skin, 2, 2, width - 10, 7);
    oval(shade, -9, 3, 5, 6);
    rect(skin, -10,1, 3,3);
    rect(tan, -9,2, 2,2);
    if (female || style === 'feather') {
      rect(ink, -10,5, 3,4);
      rect(trim, -10,5, 2,3);
      rect('#fff5d3', -10,5);
    }
    // Forehead and fringe, with a directional highlight from the upper left.
    polygon(hair, [-10,-7], [7,-10], [11,-4], [7,-5], [4,-6], [0,-3], [-4,-2], [-7,1], [-8,4], [-11,-2]);
    line(shadow, 1, [-7,1], [-6,-1], [-1,-3], [3,-6]);
    line(shine, 1, [-8,-4], [-6,-6], [-1,-7]);
    if (face === 2) line(hair, 2, [5,-6], [5,-3], [7,-2]);
    const brow = beard || !female ? shadow : shade;
    const eyeY = young ? 3 : 2;
    const { expression } = look;
    for (const eye of [-2, 6]) {
      const inner = eye < 0 ? 1 : -1;
      const browY = expression === 'alert' ? eyeY - 4 : eyeY - 3;
      line(brow, 1, [eye - 2 * inner,browY + 1], [eye - inner,browY], [eye + inner,browY - Number(expression === 'weary')]);
      if (blink) {
        rect(ink, eye - 1,eyeY + 1, 3);
      } else {
        rect('#ffe1b3', eye - 2,eyeY, 4,2);
        rect(ink, eye - 1,eyeY - 1, 3,3);
        rect('#87513d', eye,eyeY + 1, 1,1);
        rect('#fff9d6', eye,eyeY - 1);
        if (female) rect(ink, eye - 2,eyeY - 1);
        if (expression === 'weary') {
          rect(tan,eye - 2,eyeY - 1,4);
          rect(shade,eye - 1,eyeY + 2,3);
        } else if (expression === 'joy') {
          rect(tan,eye - 2,eyeY + 1,4);
          rect('#e78467',eye - 2,eyeY + 2,4);
        }
      }
    }
    rect(tan, 2,3, 1,2);
    rect(shade, 3,5, 2);
    rect(glow, 3,3, 1,2);
    rect(tan, -5,5, 3,1);
    rect(tan, 7,5, 2);
    if (stage === 'elder') {
      rect(shade, -6,4, 2);
      rect(shade, -4,6, 2);
    }
    if (beard) {
      line(shadow, 3, [-7,4], [-5,8], [0,11], [5,10], [8,7]);
      line(hair, 2, [-7,5], [-4,8], [0,10], [5,9], [8,7]);
      line(hair, 2, [-2,7], [2,6], [5,7]);
      rect(shine, -5,7, 2);
      rect(shine, -1,9, 1,2);
    }
    const lip = beard ? ink : '#883f36';
    if (expression === 'joy') {
      line(lip,1,[-1,6],[1,8],[3,8],[5,6]);
      rect('#ffedbe',0,7,5);
    } else if (expression === 'alert') {
      oval(ink,2,8,4,4);
      rect('#b65949',1,9,2);
    } else if (expression === 'weary') {
      line(lip,1,[-1,8],[1,7],[3,7],[5,8]);
    } else {
      rect(lip, 0,7, 5);
      if (face === 1 || young) rect(shade, -1,6);
      if (!beard) rect(glow, 1,8, 2);
    }
  }

  if (stage === 'elder' && !back) {
    line(shine, 2, [-9,-2], [-8,2]);
    rect('#e9d2a8',-9,1, 1,2);
  }
  if (style === 'hat') {
    polygon('#513a2e', [-16,-3], [-12,-6], [-6,-14], [2,-16], [8,-12], [12,-7], [16,-4], [15,-2], [3,-1], [-13,-1]);
    polygon('#bc7c39', [-14,-4], [-7,-11], [-3,-14], [3,-14], [13,-4], [5,-3]);
    line('#edbd63', 2, [-13,-4], [-5,-11], [-2,-13], [3,-13]);
    for (let dx = -6; dx <= 8; dx += 4) line('#dfa64c', 1, [Math.round(dx * .4),-11], [dx,-6]);
    line(sash, 2, [-9,-6], [2,-7], [10,-6]);
    line('#f3c467', 1, [-14,-3], [2,-4], [14,-3]);
  } else if (style === 'band' || style === 'feather' || style === 'braid' || hood) {
    const ribbon = hood ? light : sash;
    line(deep, 4, [-10,-3], [-5,-5], [2,-6], [10,-5]);
    line(ribbon, 2, [-10,-4], [-5,-6], [2,-7], [10,-6]);
    for (let i = -7; i <= 9; i += 4) rect(trim, i, i < -4 ? -4 : -5, 2);
    if (style === 'feather') {
      polygon('#5b4e38', [-10,-3], [-16,-15], [-16,-18], [-11,-16], [-8,-10], [-8,-5]);
      line('#e9cb87', 2, [-10,-5], [-12,-11], [-15,-16]);
      line('#fff1bb', 1, [-11,-6], [-12,-12]);
    }
  }

  if (style === 'braid' || style === 'double' || style === 'wrap' || style === 'feather') {
    for (const side of style === 'double' ? [-1,1] : [-1]) {
      const start = side * (back ? 5 : 10);
      const end = start + side * (back ? 1 : 2);
      const length = style === 'braid' ? 19 : 14;
      line(ink, 5, [start,7], [end,12], [end + side,length]);
      line(locks, 3, [start,7], [end,12], [end + side,length]);
      for (let n = 8; n < length; n += 3) rect(gleam, n < 11 ? start - 1 : end - 1, n, 2);
      rect(trim, end - 1 + side, length - 2, 3,2);
    }
  }
  if (female && pattern === 1 || style === 'bun') {
    rect(ink,-11,-4, 5,5);
    rect(trim,-10,-5, 3,6);
    rect(trim,-12,-3, 7,2);
    rect(cloth,-10,-3, 2,2);
    rect('#fff4d4',-10,-4);
  }
}

const portraits = new WeakMap<ResidentLook, string>();

export function portraitUrl(actor: Actor): string {
  const look = residentLook(actor);
  const cached = portraits.get(look);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 44;
  const context = canvas.getContext('2d')!;
  const { rect, line, oval, polygon } = pixelBrush(context, 22, 19);
  const { deep, light, cloth, sash, trim, tan, pattern } = look;
  rect('#293f42', -22,-19, 44,44);
  oval('#466767', 0,3, 48,46);
  oval('#729184', -1,3, 41,40);
  polygon('#678678', [-22,6], [-13,-2], [-7,7], [7,2], [17,-3], [23,3], [23,23], [-23,23]);
  polygon('#385857', [-22,9], [-10,5], [0,11], [14,8], [21,3], [22,22], [-22,22]);
  rect('#b8bc88', -19,-6, 3);
  rect('#b8bc88', 16,1, 3);
  polygon(ink, [-21,25], [-17,16], [-7,11], [7,11], [16,15], [21,25]);
  polygon(deep, [-19,25], [-15,16], [-5,12], [5,12], [15,16], [19,25]);
  polygon(cloth, [-17,25], [-14,16], [-4,13], [5,13], [14,17], [16,25]);
  polygon(light, [-17,25], [-14,17], [-8,15], [0,19], [-4,25]);
  rect(tan, -4,8, 9,8);
  line(deep, 6, [-10,14], [0,19], [9,14]);
  line(sash, 4, [-10,13], [0,18], [9,13]);
  line(trim, 1, [-10,12], [0,17], [9,12]);
  if (pattern < 2) line(leather, 4, [-12,16], [1,25]);
  oval(ink, 0,20, 6,6);
  oval(trim, 0,20, 4,4);
  rect('#fff6bf', -1,19, 2,1);
  drawHead(context, look, 22, 19);
  const url = canvas.toDataURL();
  portraits.set(look, url);
  return url;
}
