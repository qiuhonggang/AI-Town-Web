import { CanvasTexture, LinearMipmapLinearFilter, NearestFilter, SRGBColorSpace } from 'three';
import type { Actor } from './contracts';
import { drawHead, ink, leather, pixelBrush, residentLook } from './portrait';

type Pixel = (color: string, x: number, y: number, w?: number, h?: number) => void;
type Look = ReturnType<typeof residentLook>;
type ResidentFrames = { look: Look; cargo: Actor['carrying']; frames: Map<number, CanvasTexture> };
const residentFrames = new WeakMap<Actor, ResidentFrames>();
const animalFrames = new Map<string, CanvasTexture>();
let shadeTexture: CanvasTexture | undefined;

function paint(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable.');
  draw(context);
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function textureSurface(width: number, height: number, draw: (p: Pixel) => void) {
  return paint(width, height, context => draw(pixelBrush(context).rect));
}

export function releaseResidentFrames(actor: Actor) {
  const pool = residentFrames.get(actor);
  if (!pool) return;
  for (const frame of pool.frames.values()) frame.dispose();
  residentFrames.delete(actor);
}

function drawInfant(context: CanvasRenderingContext2D, look: Look, blink: boolean) {
  const { polygon, line, oval } = pixelBrush(context, 32, 21);
  const { deep, cloth, light, trim, sash } = look;
  oval(ink, 0,1, 32,34);
  oval(deep, 0,1, 30,32);
  oval(light, 0,0, 28,30);
  polygon(ink, [-15,6], [16,6], [15,29], [10,43], [5,48], [-6,48], [-12,40], [-16,24]);
  polygon(cloth, [-14,7], [14,7], [13,29], [7,43], [1,46], [-8,43], [-14,25]);
  polygon(light, [-13,9], [4,17], [-10,31], [-14,25]);
  line(deep, 4, [-13,18], [11,33]);
  line(sash, 3, [-13,18], [11,33]);
  line(trim, 2, [13,13], [-10,28]);
  line(trim, 1, [-9,37], [-2,42], [6,42]);
  drawHead(context, look, 32, 21, false, blink);
}

function drawBasket(context: CanvasRenderingContext2D, x: number, y: number, sway: number, cargo: NonNullable<Actor['carrying']>) {
  // The loop is fixed in the palm. The loaded base trails the arm by part of a step.
  const { line, rect, polygon, oval } = pixelBrush(context, 32 + x + sway, y);
  const reed = '#dd9e4b', straw = '#ffda87', wicker = '#935335';
  for (const side of [-1, 1]) {
    line(ink, 4, [-sway,1], [side * 6,3], [side * 9,10]);
    line(reed, 2, [-sway,1], [side * 6,3], [side * 9,10]);
  }
  oval(ink, 0,11, 23,8);
  oval(leather, 0,11, 21,6);
  if (cargo.wood) {
    for (const [a,b] of [[-9,-1],[-5,3],[8,1]]) {
      line(ink, 6, [a,b], [a * .6,13]);
      line('#a85a35', 4, [a,b], [a * .6,13]);
      oval('#ffd084', a,b, 4,3);
      rect('#bb6637', a,b);
    }
  }
  if (cargo.object) {
    polygon(ink, [-8,12], [-7,4], [-3,2], [1,5], [6,4], [9,9], [7,14]);
    polygon('#8c8b90', [-7,11], [-6,5], [-3,3], [1,6], [5,5], [8,9], [6,13]);
    polygon('#ded7bc', [-6,9], [-6,5], [-3,3], [0,6], [-4,6]);
    line('#5c5960', 2, [0,10], [2,6], [5,6]);
  }
  if (cargo.water) {
    const jug = cargo.food ? 4 : 0;
    oval(ink, jug,10, 12,12);
    oval('#358089', jug,10, 10,10);
    rect(ink, jug - 4,2, 8,4);
    rect('#a9e4cf', jug - 3,3, 6,2);
    rect('#6fcfc5', jug - 4,7, 7,3);
    rect('#efffdb', jug - 3,7, 2,2);
  }
  if (cargo.food) {
    line('#334928', 4, [-5,7], [-8,3]);
    line('#aac952', 2, [-5,7], [-8,3]);
    for (const dx of cargo.water ? [-5] : [-5,3]) {
      oval(ink, dx,9, 9,8);
      oval(dx < 0 ? '#d9442e' : '#ffa836', dx,9, 7,6);
      rect('#ffe790', dx - 2,7, 2,2);
    }
  }
  polygon(ink, [-12,11], [12,11], [8,24], [-8,24]);
  polygon(wicker, [-10,13], [10,13], [7,22], [-7,22]);
  for (let i = 0; i < 4; i++) {
    const edge = 9 - Math.floor(i / 2);
    for (let x = -edge + i % 2; x < edge - 1; x += 4) {
      rect(x < 1 ? straw : reed, x,14 + i * 2, 3,1);
    }
  }
  rect(ink, -12,10, 24,4);
  rect(reed, -11,11, 22,2);
  rect(straw, -10,11, 15);
}

function drawTownsfolk(context: CanvasRenderingContext2D, look: Look, frame: number, back: boolean, cargo: Actor['carrying']) {
  const { deep, cloth, trim, light, tan, shade, skin, glow, sash, pattern, female, stage } = look;
  const blink = frame === 17;
  if (stage === 'infant') {
    drawInfant(context, look, blink);
    return;
  }
  const child = stage === 'child';
  const walking = frame < 16;
  const swing = walking ? Math.sin(frame * Math.PI / 8) : 0;
  const step = walking ? Math.cos(frame * Math.PI / 8) : 0;
  const bob = walking ? Math.round(1.45 * Math.abs(step)) : blink ? 1 : 0;
  const shoulder = child ? 11 : female ? 13 : 14;
  const hip = child ? 54 : 64;
  const hem = hip + (female ? 12 : 6) + pattern;
  const sole = child ? 96 : 119;
  const waist = hip - 6;
  const { line, rect, polygon, oval } = pixelBrush(context, 32, 0);

  function leg(side: number) {
    const phase = swing * side;
    const lift = Math.round(Math.max(0, step * side) * (child ? 5 : 7));
    const kneeX = side * 6 + Math.round(4 * phase + lift * .45);
    const kneeY = Math.round((hip + sole) / 2 - 2 - lift * .6);
    const ankleX = side * 7 + Math.round((child ? 8 : 11) * phase);
    const heelY = sole - 5 - lift;
    const legShade = side === 1 ? '#453338' : '#554048';
    const boot = side === 1 ? '#704032' : '#8a5036';
    line(ink, 11, [side * 5,hip + bob], [kneeX,kneeY], [ankleX,heelY]);
    line(legShade, 9, [side * 5,hip + bob], [kneeX,kneeY], [ankleX,heelY]);
    line('#78524a', 2, [side * 5 - 2,hem - 1], [kneeX - 3,kneeY], [ankleX - 2,heelY]);
    line(ink, 10, [ankleX,heelY - 10], [ankleX,heelY]);
    line(boot, 8, [ankleX,heelY - 11], [ankleX,heelY]);
    rect('#aa7044', ankleX - 4,heelY - 13, 8,2);
    line('#c48853', 1, [ankleX - 3,heelY - 10], [ankleX + 2,heelY - 7], [ankleX - 3,heelY - 5]);
    rect(ink, ankleX - 5,heelY - 1, 12,6);
    rect(ink, ankleX + 6,heelY, 3,5);
    rect(boot, ankleX - 3,heelY, 10,3);
    rect('#b47952', ankleX + 2,heelY, 4);
    rect('#422e30', ankleX - 5,heelY + 3, 14);
  }

  function arm(side: number) {
    const shoulderX = side * shoulder;
    const shoulderY = 36 + bob;
    const elbowX = side * (shoulder + 3) - Math.round(side * swing * 4);
    const elbowY = (child ? 45 : 51) + bob;
    const load = side < 0 ? cargo : undefined;
    const handX = load ? -16 + Math.round(swing * 2) : shoulderX + side * 2 - Math.round(side * swing * 9);
    const handY = (child ? 55 : 65) + bob - (load ? 3 : Math.round(Math.abs(swing) * 3));
    line(ink, 10, [shoulderX,shoulderY], [elbowX,elbowY], [handX,handY]);
    line(shade, 7, [elbowX,elbowY], [handX,handY]);
    line(skin, 5, [elbowX - 1,elbowY], [handX - 1,handY]);
    line(glow, 1, [elbowX - 3,elbowY], [handX - 2,handY - 1]);
    if (load) drawBasket(context, handX, handY, -Math.round(step * 1.4), load);
    oval(ink, handX,handY, 9,11);
    oval(tan, handX,handY, 7,9);
    oval(skin, handX - 1,handY, 5,7);
    rect(glow, handX - 3,handY - 2, 3,1);
    rect(shade, handX - 1,handY + 1, 3);
    rect(leather, handX - 4,handY - 5, 8,3);
    rect(trim, handX - 3,handY - 5, 4);
    line(ink, 12, [shoulderX,shoulderY], [elbowX,elbowY - 3]);
    line(side === 1 ? deep : cloth, 10, [shoulderX,shoulderY], [elbowX,elbowY - 3]);
    line(side === 1 ? cloth : light, 3, [shoulderX - 2,shoulderY - 2], [elbowX - 3,elbowY - 4]);
    rect(deep, elbowX - 5,elbowY - 4, 10,5);
    rect(trim, elbowX - 5,elbowY - 3, 9,2);
    rect(light, elbowX - 4,elbowY - 1, 3);
  }

  leg(1);
  leg(-1);
  arm(1);
  const h = hem + bob;
  const w = waist + bob;
  const base = 31 + bob;
  const flare = shoulder + (female ? 3 : 0);
  polygon(ink, [-shoulder - 2,base + 1], [-6,base - 4], [7,base - 4], [shoulder + 2,base + 1],
    [shoulder - 2,w], [flare + 2,h], [7,h + 2], [-4,h + 2], [-flare - 2,h], [-shoulder + 2,w]);
  polygon(deep, [-shoulder,base + 2], [-5,base - 3], [6,base - 3], [shoulder,base + 2],
    [shoulder - 3,w], [flare,h - 1], [5,h + 1], [-5,h + 1], [-flare,h - 1], [-shoulder + 3,w]);
  polygon(cloth, [-shoulder + 1,base + 2], [-2,base - 2], [8,base + 1], [8,w],
    [flare - 5,h - 2], [-flare + 1,h - 3], [-shoulder + 4,w]);
  polygon(light, [-shoulder + 1,base + 3], [-6,base + 1], [2,base + 7], [-5,w], [-shoulder + 5,w]);
  line(trim, 2, [-flare + 1,h - 3], [-5,h - 1], [6,h - 1], [flare - 1,h - 3]);
  const apron = pattern === 0 || pattern === 2;
  if (apron) {
    polygon(sash, [-8,w], [6,w], [8,h], [-3,h + 4], [-10,h - 1]);
    line(trim, 1, [-8,w + 1], [-9,h - 2], [-3,h + 2], [6,h - 1]);
    line(trim, 1, [-5,h - 5], [-2,h - 8], [1,h - 5], [-2,h - 2], [-5,h - 5]);
  } else {
    for (const dx of [-9,-4,2,7]) line(light, 1, [dx,w + 4], [dx * 1.3,h - 5]);
  }
  if (back) {
    line(leather, 3, [-10,base + 2], [-5,base + 9]);
    line(leather, 3, [10,base + 2], [6,base + 10]);
    rect(ink, -11,base + 6, 21,19);
    rect(leather, -10,base + 7, 19,17);
    rect('#956440', -9,base + 7, 17,15);
    rect('#c68a54', -9,base + 7, 17,6);
    rect('#643b32', -10,base + 13, 19,2);
    rect(trim, -3,base + 11, 5,5);
    rect(deep, -2,base + 13, 3);
  } else {
    line(leather, 5, [10,base + 2], [-8,w]);
    line('#b77b49', 2, [10,base + 2], [-8,w]);
    rect(ink, -shoulder + 2,w - 2, shoulder * 2 - 4,6);
    rect(leather, -shoulder + 2,w - 1, shoulder * 2 - 4,4);
    rect(trim, -3,w - 1, 6,4);
    rect(deep, -1,w, 3,2);
    rect(ink, -shoulder - 1,w - 1, 10,12);
    rect('#955537', -shoulder,w, 8,9);
    rect('#c4874e', -shoulder,w, 8,4);
    rect(trim, -shoulder + 3,w + 3, 2,2);
  }
  arm(-1);
  rect(tan, -5,base - 6, 10,9);
  line(deep, 6, [-11,base], [0,base + 6], [11,base]);
  line(sash, 4, [-11,base - 1], [0,base + 4], [11,base - 1]);
  line(trim, 1, [-10,base - 2], [0,base + 3], [10,base - 2]);
  if (!back) {
    oval(ink, 0,base + 6, 6,6);
    oval(trim, 0,base + 6, 4,4);
    rect('#fff5c3', -1,base + 5, 2,1);
  }
  drawHead(context, look, 32 + (walking && !back ? 1 : 0), 19 + bob, back, blink);
}

export const animalSizes = {
  deer: [64, 52], rabbit: [40, 38], fox: [76, 42], bird: [40, 30],
} as const;

export function pixelFrame(actor: Actor, frame: number, back: boolean) {
  if (actor.kind === 'resident') {
    const look = residentLook(actor);
    let pool = residentFrames.get(actor);
    const cargo = actor.carrying;
    if (pool?.look !== look || pool.cargo !== cargo) {
      releaseResidentFrames(actor);
      pool = { look, cargo, frames: new Map() };
      residentFrames.set(actor, pool);
    }
    const index = frame + (back ? 18 : 0);
    let texture = pool.frames.get(index);
    if (!texture) {
      texture = paint(64, 128, context => drawTownsfolk(context, look, frame, back, cargo));
      pool.frames.set(index, texture);
    }
    return texture;
  }
  const kind = actor.kind;
  const pale = actor.name === '白兔' || actor.name === '海鸥' || actor.name === '水鸟';
  const key = `${kind}:${frame}:${pale}`;
  let texture = animalFrames.get(key);
  if (!texture) {
    const [width, height] = animalSizes[kind];
    texture = paint(width, height, context => {
      const phase = frame * Math.PI / 8;
      const stride = frame < 16 ? Math.sin(phase) : 0;
      const lift = frame < 16 ? Math.cos(phase) : 0;
      if (kind === 'deer') deer(context, stride, lift, frame === 17);
      else if (kind === 'rabbit') rabbit(context, stride, pale, frame === 17);
      else if (kind === 'fox') fox(context, stride, lift, frame === 17);
      else bird(context, phase, pale);
    });
    animalFrames.set(key, texture);
  }
  return texture;
}

function deer(context: CanvasRenderingContext2D, stride: number, lift: number, blink: boolean) {
  const { rect, oval, line, polygon } = pixelBrush(context);
  const bob = Math.round(Math.abs(lift) * 1.5);
  for (const side of [-1, 1]) {
    for (const hip of [14, 38]) {
      const front = hip === 38;
      const direction = side * (front ? 1 : -1);
      const knee = hip + (front ? -2 : -4) + side * 2 + Math.round(stride * direction * 3);
      const ankle = hip + side * 3 + Math.round(stride * direction * 7);
      const foot = 47 - Math.round(Math.max(0, lift * direction) * 4);
      line(ink, 4, [hip,26 + bob], [knee,37], [ankle,foot]);
      line(side === 1 ? '#ae6945' : '#744134', 2, [hip,26 + bob], [knee,37], [ankle,foot - 2]);
      rect(ink, ankle - 2,foot, 5,3);
      rect('#654239', ankle,foot, 2,1);
    }
  }
  oval('#4a3131', 25,26 + bob, 39,18);
  oval('#9a4e34', 25,26 + bob, 37,16);
  oval('#c47943', 24,24 + bob, 34,12);
  oval('#e0994f', 20,22 + bob, 24,6);
  polygon('#eed3a2', [16,30 + bob], [26,31 + bob], [41,28 + bob], [39,33 + bob], [21,34 + bob]);
  line('#5d3931', 5, [9,23 + bob], [5,19 + bob]);
  line('#fff0c1', 3, [8,23 + bob], [5,20 + bob]);
  for (const [x,y] of [[12,22],[16,20],[19,24],[13,26],[23,21],[29,23],[26,26],[34,26]]) {
    rect('#f6cc85', x,y + bob, 3,2);
    rect('#fff4be', x,y + bob);
  }
  const head = pixelBrush(context, 0, bob);
  head.polygon('#613b31', [32,23], [43,9], [51,11], [42,31], [37,33]);
  head.polygon('#ad5e38', [33,24], [44,11], [49,12], [41,29], [38,31]);
  head.line('#e8ae70', 3, [46,16], [40,28]);
  head.polygon('#493034', [44,11], [37,8], [35,3], [42,5], [47,9], [48,3], [51,1], [53,6], [50,12]);
  head.line('#d59172', 2, [38,5], [43,9]);
  head.line('#efb887', 2, [50,4], [49,8]);
  head.oval('#59332e', 49,12, 15,11);
  head.oval('#b96439', 49,12, 13,9);
  head.polygon('#c37a42', [50,9], [60,14], [58,18], [48,16]);
  head.line('#fbe0a6', 2, [48,16], [56,17], [59,16]);
  head.rect('#30262f', 58,14, 4,3);
  head.rect('#ffdc9e', 48,9, 5,1);
  head.rect(ink, 49,10, 3,blink ? 1 : 3);
  if (!blink) head.rect('#fff4cf',49,10);
}

function rabbit(context: CanvasRenderingContext2D, stride: number, pale: boolean, blink: boolean) {
  const { rect, oval, line, polygon } = pixelBrush(context);
  const fur = pale ? '#e8e1cf' : '#9a8373';
  const light = pale ? '#fff4de' : '#c0aa87';
  const dark = pale ? '#a69d96' : '#725446';
  const stretch = Math.round(stride * 3);
  oval('#584141', 7,26, 10,10);
  oval('#fff0cc', 7,26, 8,7);
  oval('#4e3937', 17,26, 25,19);
  oval(dark, 17,26, 23,17);
  oval(fur, 17,24, 22,14);
  oval(light, 14,22, 13,8);
  oval(fur, 13,27, 11,12);
  line('#574140', 4, [13,33], [19 - stretch,34]);
  line(light, 2, [13,33], [19 - stretch,34]);
  line('#574140', 4, [24,31], [28 + stretch,34]);
  line(light, 2, [24,31], [28 + stretch,34]);
  const rear = 15 - stretch;
  const front = 27 - stretch;
  polygon('#563f3e', [23,18], [rear - 1,6], [rear,2], [rear + 5,5], [25,11], [front - 2,4], [front + 1,1], [front + 4,4], [29,18]);
  line(fur, 4, [rear + 2,6], [24,15]);
  line('#d38975', 2, [rear + 2,5], [24,14]);
  line(light, 4, [front + 1,5], [27,15]);
  line('#e6a487', 2, [front + 1,5], [27,13]);
  oval('#583e3a', 27,21, 19,16);
  oval(fur, 27,21, 17,14);
  oval(light, 26,18, 13,7);
  oval('#f9e5bc', 31,25, 9,5);
  rect('#795146', 35,22, 3,2);
  rect('#5e413a', 31,26, 4);
  rect(ink, 29,18, 4,blink ? 1 : 4);
  if (!blink) rect('#fff1cc', 29,18, 2,1);
  rect('#cc8369', 26,23, 3);
}

function fox(context: CanvasRenderingContext2D, stride: number, lift: number, blink: boolean) {
  const { rect, oval, line, polygon } = pixelBrush(context);
  const sweep = Math.round(stride * 4);
  polygon('#503137', [27,20], [15,19], [1,13 + sweep], [4,23 + sweep], [12,29], [18,30], [27,25]);
  polygon('#c15b2b', [27,21], [15,20], [2,15 + sweep], [6,23 + sweep], [13,28], [18,29], [27,24]);
  line('#f59342', 2, [25,21], [16,21], [8,18 + sweep]);
  polygon('#ffdfac', [2,15 + sweep], [10,18 + sweep], [8,20 + sweep], [11,23 + sweep], [9,25 + sweep], [5,22 + sweep]);
  for (const [hip,side] of [[30,-1],[49,1],[25,1],[51,-1]]) {
    const x = hip + Math.round(stride * side * 5);
    const foot = 37 - Math.round(Math.max(0, lift * side) * 4);
    line('#382830', 5, [hip,23], [x,foot]);
    line('#80513a', 3, [hip,23], [x,foot - 3]);
    rect(ink, x - 2,foot, 6,2);
  }
  oval('#532f2c', 39,22, 39,18);
  oval('#ab4727', 39,22, 37,16);
  oval('#d9652e', 40,20, 35,11);
  oval('#ef8338', 34,18, 23,6);
  polygon('#f8daa0', [35,26], [46,26], [54,19], [52,27], [44,29]);
  polygon('#412a30', [49,15], [46,3], [54,7], [57,11], [61,3], [64,2], [63,16]);
  polygon('#ef833b', [50,14], [48,6], [55,10], [60,11], [63,6], [61,16]);
  line('#985040', 2, [50,8], [53,13]);
  oval('#d55e27', 57,16, 20,15);
  polygon('#eb7832', [55,10], [62,11], [71,19], [57,21]);
  polygon('#ffe2ae', [49,15], [56,19], [71,18], [69,22], [59,24], [51,27], [53,22]);
  line('#af4d29', 2, [55,12], [63,18]);
  rect(ink, 59,13, 4,blink ? 1 : 3);
  if (!blink) rect('#ffe9b2',59,13);
  rect(ink,70,18,4,3);
  rect('#764139', 63,21, 6);
}

function bird(context: CanvasRenderingContext2D, phase: number, pale: boolean) {
  const { rect, oval, line, polygon } = pixelBrush(context);
  const wing = Math.round(Math.sin(phase) * 11);
  const shade = pale ? '#929b98' : '#4c5a66';
  const feather = pale ? '#f3e7ce' : '#a2a694';
  line('#374455', 4, [15,16], [3,20]);
  line(shade, 2, [15,15], [3,19]);
  oval('#303344', 19,16, 23,12);
  oval(pale ? '#f4e6c7' : '#dfa948', 19,16, 21,10);
  oval('#ffe4a1', 21,18, 11,5);
  oval('#2f3440', 28,13, 12,12);
  oval(feather, 27,14, 9,6);
  line('#e9ac49', 2, [33,13], [37,14]);
  rect(ink, 29,10, 3,3);
  rect('#ffefcb',29,10);
  polygon('#34404e', [21,17], [12,18], [5,15 + wing], [15,13 + wing], [23,14]);
  polygon(shade, [22,15], [12,16], [6,14 + wing], [15,14 + wing], [23,15]);
  line(feather, 2, [9,15 + wing], [15,14 + wing], [21,15]);
  line('#f2dab5', 1, [11,16 + Math.round(wing * .55)], [18,15]);
}

export function contactShade(): CanvasTexture {
  if (shadeTexture) return shadeTexture;
  shadeTexture = textureSurface(24, 16, (p) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 24; x++) {
        const d = ((x - 11.5) / 12) ** 2 + ((y - 7.5) / 8) ** 2;
        if (d < 1) p(`rgba(34,25,36,${.40 * (1 - d)})`, x, y);
      }
    }
  });
  return shadeTexture;
}

export function observationMarker(): CanvasTexture {
  return textureSurface(10, 10, (p) => {
    p('#40352a', 4, 1, 2, 8);
    p('#40352a', 2, 3, 6, 4);
    p('#40352a', 3, 2, 4, 6);
    p('#f7ce79', 4, 2, 2, 6);
    p('#ffedaf', 3, 4, 4, 2);
    p('#f9df9e', 4, 3, 2, 2);
    p('#d99d4c', 4, 6, 2, 1);
  });
}
