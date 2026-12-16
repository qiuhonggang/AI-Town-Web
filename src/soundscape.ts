import type { Actor, World } from './contracts';
import type { GroundPoint } from './world-systems';
import { INLET, LAKE, MARSH, TARN, lakeDistance, riverWidth, riverX } from './world-layout';
import { localClimateAt } from './simulation-weather';
import { createSoundEngine } from './sound-synthesis';
import './soundscape.css';

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const random = (low: number, high: number) => low + (high - low) * Math.random();
const distance = (a: GroundPoint, b: GroundPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const preferenceKey = 'mossbrook-listening-volume';

function nearbyWater(focus: GroundPoint) {
  let source = { x: riverX(focus.z), z: focus.z };
  let gap = Math.abs(focus.x - source.x) - riverWidth(focus.z);
  for (const basin of [LAKE, MARSH, TARN, INLET]) {
    const shore = lakeDistance(focus.x, focus.z, basin) * Math.min(basin.width, basin.depth);
    if (shore >= gap) continue;
    source = { x: basin.center[0], z: basin.center[1] };
    gap = shore;
  }
  return { source, gap: Math.max(0, gap) };
}

function createMixer(context: AudioContext) {
  const sound = createSoundEngine(context);
  const wind = sound.bed('lowpass', 210, .52);
  const leaves = sound.bed('bandpass', 1580, .85);
  const rain = sound.bed('bandpass', 2780, .64);
  const water = sound.bed('bandpass', 620, .78);
  const fire = sound.bed('bandpass', 490, .63);
  const rumble = sound.bed('lowpass', 115, 1.45);
  const swarm = sound.bed('bandpass', 1330, 2.5);

  let nextMix = 0, nextThunder = 0, nextCrackle = 0, nextInsect = 0, nextSplash = 0;
  let nextMovement = 0, nextVoice = 0, nextCreature = 0;
  let lastVoice = '', lastCreature = '';
  let previousFocus: GroundPoint | undefined;

  function mix(world: World, focus: GroundPoint, zoom: number, angle: number) {
    const now = context.currentTime;
    if (now < nextMix) return;
    nextMix = now + .095;
    const local = localClimateAt(world, focus.x, focus.z);
    const proximity = clamp((zoom - .12) / .56);
    const range = Math.max(8, Math.min(35, 19 / zoom));
    const pan = (point: GroundPoint) => {
      const lateral = (point.x - focus.x) * Math.cos(angle) - (point.z - focus.z) * Math.sin(angle);
      return Math.max(-.88, Math.min(.88, lateral / (range * .82)));
    };
    const gust = .8 + .18 * Math.sin(now * 1.23) + .14 * Math.sin(now * .49 + .6);
    const blizzard = world.weather === 'blizzard';
    const exposure = Math.min(1, local.windSpeed / 47 + (blizzard ? .31 : 0));
    const windSide = Math.sin(world.climate.windDirection + angle) * .43;
    const wet = world.weather === 'rain' || world.weather === 'storm' || world.weather === 'sleet';
    const storm = world.weather === 'storm';
    const night = world.hour < 5.7 || world.hour > 19;
    const woodland = local.biome === 'woodland';
    const foliage = woodland ? world.ecology.forest / 80 : .2;
    const grit = local.biome === 'desert' || world.weather === 'dust' || blizzard;
    const silence = world.weather === 'snow' || world.weather === 'fog' ? .62 : 1;
    wind((.18 + exposure * .48) * gust * silence, windSide, 148 + exposure * 265);
    leaves((.012 + foliage * .060 + (grit ? .04 : 0)) * gust * silence * (.28 + proximity),
      -.7 * windSide, (grit ? 2450 : 1260) + exposure * 565);
    const precipitation = blizzard ? .095 * gust : wet ? (storm ? .22 : .11) * (.86 + .14 * gust) : 0;
    rain(precipitation, blizzard ? windSide : -.12 * windSide, blizzard ? 1160 : 2780);

    const shore = nearbyWater(focus);
    const wave = .91 + .12 * Math.sin(.71 * now) + .11 * Math.sin(1.48 * now);
    let flow = clamp(1 - shore.gap / 17) * clamp(.24 + world.biosphere.surfaceWater / 95);
    let waterSource = shore.source;
    let quake = 0, burning = 0;
    let fireSource: GroundPoint = focus, quakeSource: GroundPoint = focus;
    function includeHearth(point: GroundPoint) {
      const warmth = (wet ? .25 : .43) * clamp(1 - distance(focus, point) / 10);
      if (warmth > burning) { fireSource = point; burning = warmth; }
    }
    for (const item of world.placed) {
      if (item.type === 'campfire') includeHearth(item);
    }
    for (const site of world.communities ?? []) {
      if (site.damage < 75 && world.actors.some(actor => actor.life?.communityId === site.id)) includeHearth(site);
    }
    let buzzing = 0, swarmSide = 0;
    for (const patch of world.miracles ?? []) {
      if (patch.power !== 'locust' || patch.remaining <= 0) continue;
      const intensity = clamp(1 - (distance(focus, patch) - patch.radius) / 12);
      if (intensity > buzzing) { buzzing = intensity; swarmSide = pan(patch); }
    }
    swarm(buzzing * proximity * (.16 + Math.sin(now * 13) * .06), swarmSide, 1270 + Math.sin(now * 4.3) * 290);
    for (const zone of world.disasters) {
      if (zone.phase !== 'active') continue;
      const strength = clamp(1 - (distance(focus, zone) - zone.radius) / 19);
      if (zone.kind === 'fire' && strength > burning) { fireSource = zone; burning = strength; }
      if (zone.kind === 'flood' && strength > flow) { waterSource = zone; flow = strength; }
      if (zone.kind === 'quake' && strength > quake) { quakeSource = zone; quake = strength; }
    }
    water(.25 * wave * flow * proximity, pan(waterSource), local.biome === 'coast' ? 435 : 750);
    fire(.19 * burning * gust * proximity, pan(fireSource));
    rumble(1.13 * quake * proximity * gust, pan(quakeSource), 98 + Math.sin(now * 5) * 21);
    if (storm && now >= nextThunder) {
      const side = random(-.74, .74);
      sound.rustle(now, 3.9, 94, 1.48, side, .12);
      sound.rustle(now + .27, 2.6, 155, .74, -side, .21);
      nextThunder = now + random(8, 15);
    }
    if (proximity < .08) {
      previousFocus = undefined;
      return;
    }
    if (!previousFocus || distance(previousFocus, focus) > range) {
      nextMovement = now + .24;
      nextCreature = now + .42;
      nextVoice = now + 1.2;
    }
    previousFocus = { x: focus.x, z: focus.z };
    if (burning > .03 && now >= nextCrackle) {
      sound.rustle(now, random(.07, .21), random(800, 2850), burning * proximity * .28, pan(fireSource), .032);
      nextCrackle = now + random(.13, .64);
    }
    if (now >= nextSplash && (flow > .12 || wet)) {
      const position = wet ? random(-.89, .89) : pan(waterSource);
      const volume = proximity * (wet ? .085 : flow * .12);
      const pitch = random(480, 1390);
      sound.rustle(now, .18, pitch * 1.6, volume, position);
      sound.tone(now, .087, pitch, pitch * 1.46, volume * .17, position);
      nextSplash = now + random(.14, wet ? .49 : 1.12);
    }
    if (night && !wet && !blizzard && (woodland || local.biome === 'wetland' || local.biome === 'grassland')
      && local.temperature > 9 && now >= nextInsect) {
      const side = random(-.8, .8);
      const pitch = random(2930, 3670);
      for (let i = 0; i < 4; i++) sound.tone(now + i * .074, .082, pitch, pitch * .98, .019 * proximity, side, .35);
      nextInsect = now + random(1.9, 5.8);
    }

    if (now < Math.min(nextVoice, nextCreature, nextMovement)) return;
    const neighbors = world.actors.filter(actor => distance(focus, actor) < range);
    const residents = neighbors.filter(actor => actor.kind === 'resident');
    const wildlife = neighbors.filter(actor => actor.kind !== 'resident');
    const level = (actor: Actor) => proximity * (1 - distance(focus, actor) / range) ** 1.4;
    function pick(pool: Actor[], previous = '') {
      let best: Actor | undefined;
      let score = 0;
      for (const actor of pool) {
        const weight = level(actor) * Math.random() * (previous === actor.id ? .12 : 1);
        if (weight > score) { best = actor; score = weight; }
      }
      return best;
    }
    if (now >= nextMovement) {
      const actor = pick(residents.filter(person => person.walking || person.action && person.action !== 'rest'));
      if (actor) sound.movement(actor, now, level(actor) * .34, pan(actor), wet || flow > .8);
      nextMovement = now + random(.76, 1.42);
    }
    if (now >= nextCreature) {
      const actor = pick(wildlife.filter(animal => animal.kind !== 'bird' || (!night && !storm && !blizzard)), lastCreature);
      if (actor) {
        sound.creature(actor, now, level(actor) * .26, pan(actor));
        lastCreature = actor.id;
      }
      nextCreature = now + (actor ? random(2.05, 5.35) : .7);
    }
    if (now >= nextVoice) {
      const actor = pick(residents.filter(person => person.action !== 'rest'), lastVoice);
      if (actor) {
        sound.voice(actor, now, level(actor) * .39, pan(actor));
        lastVoice = actor.id;
      }
      nextVoice = now + (actor ? random(2.7, 5.5) : .8);
    }
  }
  return { mix, volume: sound.output.gain };
}

export function createSoundscape(stage: HTMLElement) {
  const controls = document.createElement('div');
  controls.className = 'soundscape';
  controls.innerHTML = `<button class="cam-button sound-switch" type="button" aria-label="环境音" aria-pressed="false">
      <span aria-hidden="true"></span></button>
    <label class="sound-volume"><input type="range" min="0" max="100" step="1" aria-label="环境音量"></label>`;
  const button = controls.querySelector('button')!;
  const slider = controls.querySelector('input')!;
  stage.querySelector('.cam-controls')?.prepend(controls);

  let context: AudioContext | undefined;
  let mixer: ReturnType<typeof createMixer> | undefined;
  let volume = 58, lastVolume = volume;
  let paused = false;
  let sleepTimer = 0;
  try {
    const saved = localStorage.getItem(preferenceKey);
    if (saved !== null && Number.isFinite(Number(saved))) volume = Math.round(clamp(Number(saved) / 100) * 100);
  } catch { /* The scene also works with storage disabled. */ }
  if (volume) lastVolume = volume;

  function listening() {
    return !!context && volume > 0 && (context.state === 'running' || paused || document.hidden);
  }

  function reflectState() {
    const enabled = listening();
    button.setAttribute('aria-pressed', String(enabled));
    button.title = enabled ? '关闭环境音' : '开启环境音';
    slider.value = String(volume);
  }

  function sync() {
    clearTimeout(sleepTimer);
    reflectState();
    if (!context || !mixer) return;
    const quiet = paused || document.hidden || volume === 0;
    mixer.volume.setTargetAtTime(quiet ? 0 : volume / 100, context.currentTime, .032);
    if (quiet) {
      sleepTimer = window.setTimeout(() => {
        if (context?.state === 'running') void context.suspend().catch(reflectState);
      }, 250);
    } else if (context.state !== 'running') {
      void context.resume().catch(reflectState);
    }
  }

  function start() {
    if (context || !volume || controls.hidden) return;
    try {
      context = new AudioContext();
      mixer = createMixer(context);
      context.addEventListener('statechange', reflectState);
    } catch {
      if (context) void context.close();
      controls.hidden = true;
    }
  }

  function setVolume(value: number) {
    volume = value;
    if (volume) lastVolume = volume;
    try { localStorage.setItem(preferenceKey, String(volume)); } catch { /* Optional preference. */ }
    start();
    sync();
  }
  button.addEventListener('click', () => {
    setVolume(listening() ? 0 : lastVolume);
    button.focus({ preventScroll: true });
  });
  slider.addEventListener('input', () => setVolume(slider.valueAsNumber));
  function unlock(event: Event) {
    if (!volume || !event.isTrusted || listening()
      || event.target instanceof Node && controls.contains(event.target)) return;
    start();
    sync();
  }
  document.addEventListener('pointerup', unlock);
  document.addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', sync);
  reflectState();

  return (world: World, focus: GroundPoint, zoom: number, cameraAzimuth: number, isPaused: boolean) => {
    if (isPaused !== paused) {
      paused = isPaused;
      sync();
    }
    if (volume > 0 && !paused && !document.hidden && context?.state === 'running') {
      mixer?.mix(world, focus, zoom, cameraAzimuth);
    }
  };
}
