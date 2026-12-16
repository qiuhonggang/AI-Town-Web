import * as THREE from 'three';
import type { Weather, World } from './contracts';
import { groundY } from './scenery-terrain';
import { MAP_EDGE, mapHash } from './world-layout';

type Ellipse = readonly [x: number, y: number, width: number, height: number, depth: number];
type Layer = 'cumulus' | 'stratus' | 'cirrus';
type Sky = {
  cover: number; ceiling: number; opacity: number; haze: number; tint: number;
};

const SPECTRA: Record<Weather, Sky> = {
  clear:    { cover: .27, ceiling: 1,   opacity: .76, haze: .02, tint: 0xfff6e4 },
  rain:     { cover: .73, ceiling: .8,  opacity: .68, haze: .13, tint: 0xc2d8df },
  drought:  { cover: .12, ceiling: 1.2, opacity: .54, haze: .10, tint: 0xffe6b8 },
  fog:      { cover: .49, ceiling: .71, opacity: .48, haze: .65, tint: 0xe3eee5 },
  storm:    { cover: .94, ceiling: .64, opacity: .79, haze: .18, tint: 0xa7bccb },
  snow:     { cover: .77, ceiling: .78, opacity: .67, haze: .23, tint: 0xe0eaf6 },
  overcast: { cover: .84, ceiling: .78, opacity: .68, haze: .10, tint: 0xd2dfe5 },
  wind:     { cover: .33, ceiling: 1.1, opacity: .69, haze: .04, tint: 0xe6edf2 },
  heatwave: { cover: .08, ceiling: 1.3, opacity: .43, haze: .12, tint: 0xffe6b8 },
  cold:     { cover: .47, ceiling: 1.1, opacity: .66, haze: .14, tint: 0xd5e4f9 },
  blizzard: { cover: .98, ceiling: .62, opacity: .76, haze: .55, tint: 0xd6e2ee },
  sleet:    { cover: .83, ceiling: .73, opacity: .69, haze: .31, tint: 0xc5dbe9 },
  dust:     { cover: .30, ceiling: .95, opacity: .53, haze: .43, tint: 0xe3c49c },
};

const POLAR_NIGHT = new THREE.Color('#7f99bc');
const WINTER_SKY = new THREE.Color('#a5c1dc');

const SHAPES: Record<Layer, Ellipse[]> = {
  cumulus: [
    [-.54, -.20, .35, .42, .65], [-.25, -.15, .40, .54, .84],
    [-.04, .13, .39, .70, 1], [.24, -.03, .40, .56, .90], [.56, -.15, .36, .41, .66],
    [.70, -.25, .22, .32, .58], [-.40, -.37, .42, .29, .55], [.28, -.43, .49, .28, .47],
  ],
  stratus: [
    [-.59, .10, .37, .30, .62], [-.38, -.09, .38, .37, .78], [-.11, .13, .40, .48, 1],
    [.17, -.08, .40, .42, .85], [.47, .06, .42, .35, .75], [.71, -.15, .26, .29, .50],
  ],
  cirrus: [
    [-.57, -.26, .35, .21, .40], [-.29, -.16, .43, .22, .65],
    [.02, -.06, .47, .22, .82], [.27, .11, .41, .20, .70], [.57, .27, .37, .18, .50],
  ],
};

function unit(value: number) { return THREE.MathUtils.clamp(value, 0, 1); }

function cloudDepth(lobes: Ellipse[], x: number, y: number, crease: number) {
  let height = -1;
  for (const [cx, cy, width, tall, depth] of lobes) {
    const surface = 1 - ((x - cx) / width) ** 2 - ((y - cy) / tall) ** 2 + crease;
    if (surface > 0) {
      const lobe = Math.sqrt(surface) * depth;
      // A soft maximum avoids outline seams where nearby puffs overlap.
      const blend = Math.max(0, .19 - Math.abs(lobe - height)) / .19;
      height = Math.max(lobe, height) + .035 * blend ** 2;
    }
  }
  return Math.max(0, height);
}

function cloudTexture(kind: Layer, variant: number) {
  const width = 144, height = 72;
  const lobes = SHAPES[kind].map(([x,y,w,h,d], i): Ellipse => [
    x + (mapHash(i + 741, variant * 37 + 1) - .5) * .115,
    y + (mapHash(i + 742, variant * 37 + 2) - .5) * .21,
    w * (.93 + mapHash(i + 743, variant * 37 + 3) * .16),
    h * (.87 + mapHash(i + 744, variant * 37 + 4) * .25),
    d,
  ]);
  const textureData = new Uint8Array(width * height * 4);
  const depthData = new Float32Array(width * height);

  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sx = (x + .5) / width * 2 - 1, sy = (y + .5) / height * 2 - 1;
    const texture = .074 * Math.sin(sx * 25 - sy * 21)
      * Math.cos(sy * 23 + sx * 12) + .036 * Math.cos(sx * 65 + sy * 58);
    depthData[y * width + x] = cloudDepth(lobes, sx, sy, texture);
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, d = depthData[i];
    if (d <= 0) continue;
    const above = depthData[Math.min(height - 1, y + 2) * width + x];
    const left = depthData[y * width + Math.max(0, x - 2)];
    const formLight = unit(.55 + .62 * (d - above) + .52 * (d - left));
    const light = unit(.09 + .74 * (y / height) + .33 * formLight + .15 * d);
    const steps = Math.round(light * 13) / 13;
    const scatter = (mapHash(x + 845, y + variant * 83) - .5) * 5;
    textureData[i * 4] = unit(.32 + steps * .72 + scatter / 255) * 255;
    textureData[i * 4 + 1] = unit(.42 + steps * .60 + scatter / 255) * 255;
    textureData[i * 4 + 2] = unit(.51 + steps * .48 + scatter / 255) * 255;
    textureData[i * 4 + 3] = 255 * THREE.MathUtils.smoothstep(d, 0, kind === 'cirrus' ? .55 : .45);
  }
  const materialMap = new THREE.DataTexture(textureData, width, height);
  materialMap.colorSpace = THREE.SRGBColorSpace;
  materialMap.magFilter = THREE.NearestFilter;
  materialMap.minFilter = THREE.LinearMipmapLinearFilter;
  materialMap.generateMipmaps = true;
  materialMap.needsUpdate = true;
  return materialMap;
}

function mistTexture() {
  const width = 96, height = 32;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const along = x / (width - 1) * 2 - 1, across = y / (height - 1) * 2 - 1;
    const curl = .13 * Math.sin(along * 5);
    const edge = unit(1 - along ** 2 - ((across - curl) / .65) ** 2);
    const density = .71 + .22 * Math.cos(along * 6 + across * 5) + .06 * Math.sin(across * 24 - along * 9);
    const i = (y * width + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = edge ** 1.9 * density * 255;
  }
  const map = new THREE.DataTexture(data, width, height);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

interface Formation {
  readonly sprite: THREE.Sprite;
  readonly x: number;
  readonly z: number;
  readonly altitude: number;
  readonly size: number;
  readonly weight: number;
  readonly phase: number;
  readonly advection: number;
  readonly layer: Layer;
}

function wrap(value: number, period: number) {
  const half = period * .5;
  return value - Math.floor((value + half) / period) * period;
}

/** Weather cues control the render only; authoritative wind and humidity live in the simulation. */
export function createSky(scene: THREE.Scene) {
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const root = new THREE.Group();
  root.name = 'weather-cloud-layers';
  scene.add(root);

  const formations: Formation[] = [];
  const meshes: Record<Layer, THREE.Texture[]> = {
    cumulus: [cloudTexture('cumulus', 1), cloudTexture('cumulus', 2), cloudTexture('cumulus', 3)],
    stratus: [cloudTexture('stratus', 4), cloudTexture('stratus', 5)],
    cirrus: [cloudTexture('cirrus', 6)],
  };
  const period = 2 * (MAP_EDGE + 42);

  function createFormation(
    layer: Layer, index: number, x: number, z: number, altitude: number, size: number,
  ) {
    const choices = meshes[layer];
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: choices[index % choices.length], color: 0xffffff,
      depthWrite: false, opacity: 0, transparent: true, fog: false, toneMapped: false,
    }));
    sprite.name = layer;
    sprite.visible = false;
    sprite.material.rotation = (mapHash(index + 91, 179) - .5) * (layer === 'cirrus' ? .5 : .17);
    root.add(sprite);
    formations.push({
      sprite, x, z, altitude, size, layer,
      weight: mapHash(index + 18, 137), phase: mapHash(index + 47, 104) * Math.PI * 2,
      advection: .56 + altitude * .018,
    });
  }

  function createLayer(layer: Layer, spacing: number, baseY: number, variance: number, scale: number, salt: number) {
    const count = Math.ceil(period / spacing);
    for (let zi = 0; zi < count; zi++) for (let xi = 0; xi < count; xi++) {
      const step = period / count, index = salt + zi * count + xi;
      const x = -period * .5 + (xi + .50 + (mapHash(index, 116) - .5) * .72) * step;
      const z = -period * .5 + (zi + .50 + (mapHash(index, 117) - .5) * .72) * step;
      const altitude = baseY + mapHash(index, 129) * variance;
      const size = scale * (.63 + mapHash(index, 136) * .74);
      createFormation(layer, index, x, z, altitude, size);
    }
  }

  createLayer('cumulus', 65, 30, 22, 36, 100);
  createLayer('stratus', 94, 44, 19, 70, 500);
  createLayer('cirrus', 132, 73, 28, 83, 800);
  const mistMap = mistTexture();
  const mist = Array.from({ length: 8 }, (_, i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mistMap, color: 0xffffff, fog: false, toneMapped: false,
      depthWrite: false, transparent: true, opacity: 0,
    }));
    sprite.name = 'low-mist';
    sprite.visible = false;
    root.add(sprite);
    return {
      sprite,
      x: (mapHash(i + 883, 129) - .5) * 114,
      z: (mapHash(i + 883, 130) - .5) * 114,
      width: 22 + mapHash(i, 885) * 24,
      altitude: 1.7 + mapHash(i, 886) * 5,
    };
  });
  const skyColor = new THREE.Color();
  const mistColor = new THREE.Color();
  let shiftX = 0, shiftZ = 0, lastElapsed = 0;
  let coverage = .27;
  let ceiling = 1;
  let initialized = false;

  return {
    update(world: World, elapsed: number, viewFocus: THREE.Vector3, wide: number, light: number) {
      const design = SPECTRA[world.weather] ?? SPECTRA.clear;
      const climate = world.climate;
      const targetCover = climate ? unit(climate.cloudCover / 100) : design.cover;
      const dt = motion?.matches ? 0 : THREE.MathUtils.clamp(elapsed - lastElapsed, 0, .15);
      lastElapsed = elapsed;
      const direction = climate?.windDirection ?? 1.08;
      const strength = .45 + (climate?.windSpeed ?? 11) * .055;
      shiftX += Math.sin(direction) * strength * dt;
      shiftZ -= Math.cos(direction) * strength * dt;
      const blend = initialized && dt > 0 ? 1 - Math.exp(-dt * 3.4) : 1;
      initialized = true;
      coverage += (targetCover - coverage) * blend;
      ceiling += (design.ceiling - ceiling) * blend;
      const winter = climate?.season === 'winter' ? .17 : 0;
      skyColor.setHex(design.tint).lerp(WINTER_SKY, winter)
        .lerp(POLAR_NIGHT, (1 - light) * .62).multiplyScalar(.60 + light * .42);
      const showDetailed = 1 - wide;
      const bob = motion?.matches ? 0 : elapsed * .12;

      for (const cloud of formations) {
        const threshold = cloud.layer === 'cirrus' ? .47 + coverage * .10
          : cloud.layer === 'stratus' ? (coverage - .40) * 1.22
            : .12 + coverage * .77;
        const visible = unit((threshold - cloud.weight) * 8);
        const sprite = cloud.sprite;
        if (visible < .002) {
          sprite.visible = false;
          continue;
        }
        const x = wrap(cloud.x + shiftX * cloud.advection, period);
        const z = wrap(cloud.z + shiftZ * cloud.advection, period);
        const farEdge = Math.max(Math.abs(x), Math.abs(z));
        const edgeFade = 1 - THREE.MathUtils.smoothstep(farEdge, MAP_EDGE + 3, MAP_EDGE + 40);
        const away = Math.hypot(x - viewFocus.x, z - viewFocus.z);
        const closeFade = .12 + THREE.MathUtils.smoothstep(away, 7, 45) * .40;
        const opacity = design.opacity * visible * edgeFade
          * (wide + showDetailed * closeFade) * (cloud.layer === 'cirrus' ? .43 : cloud.layer === 'stratus' ? .63 : 1);
        sprite.visible = opacity > .025;
        if (!sprite.visible) continue;
        const altitude = cloud.altitude * ceiling + 1.4 * Math.sin(bob + cloud.phase);
        const expansion = 1 + (coverage - .30) * (cloud.layer === 'cumulus' ? .25 : .41);
        const shapeHeight = cloud.layer === 'cumulus' ? .50 : cloud.layer === 'stratus' ? .29 : .19;
        sprite.position.set(x, altitude, z);
        sprite.scale.set(cloud.size * expansion, cloud.size * shapeHeight * expansion, 1);
        sprite.material.opacity = opacity;
        sprite.material.color.copy(skyColor).lerp(POLAR_NIGHT, cloud.layer === 'stratus' ? .15 : .04);
      }

      mistColor.setHex(design.tint).lerp(WINTER_SKY, winter).lerp(POLAR_NIGHT, 1 - light);
      const obscurity = climate ? 1 - unit(climate.visibility / 100) : design.haze;
      const lowHaze = (design.haze + .14 * obscurity) * Math.max(0, showDetailed - .12);
      for (const ribbon of mist) {
        const localX = wrap(ribbon.x + shiftX * .58 - viewFocus.x, 114);
        const localZ = wrap(ribbon.z + shiftZ * .58 - viewFocus.z, 114);
        const rim = Math.max(Math.abs(localX), Math.abs(localZ));
        const opacity = lowHaze * .61 * (1 - THREE.MathUtils.smoothstep(rim, 42, 55));
        ribbon.sprite.visible = opacity > .018;
        if (!ribbon.sprite.visible) continue;
        const x = viewFocus.x + localX, z = viewFocus.z + localZ;
        if (Math.abs(x) > MAP_EDGE || Math.abs(z) > MAP_EDGE) {
          ribbon.sprite.visible = false;
          continue;
        }
        ribbon.sprite.position.set(x, groundY(x, z) + ribbon.altitude, z);
        ribbon.sprite.scale.set(ribbon.width, ribbon.width * .18, 1);
        ribbon.sprite.material.opacity = opacity;
        ribbon.sprite.material.color.copy(mistColor);
      }
    },
  };
}
