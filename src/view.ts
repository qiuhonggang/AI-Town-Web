import { createMiracleView } from './scenery-miracles';
import { createSettlementView } from './scenery-settlements';
import { createSoundscape } from './soundscape';
import * as THREE from 'three';
import { BUILDINGS } from './contracts';
import { GOD_POWERS } from './god-powers';
import type { GroundTool, World } from './contracts';
import { createScenery } from './scenery';
import { groundY } from './scenery-terrain';
import { createActors } from './sprites';
import { MAP_EDGE } from './world-layout';
import { createAtlas } from './atlas';
import { bindCameraInput } from './camera-input';
import { createResidentBubbles } from './resident-bubbles';
import { DISASTERS } from './world-systems';
import { createWorldEvents } from './scenery-events';
import { createSky } from './scenery-sky';
import { createSurfaceWeather } from './surface-weather';
import { createLocalWeatherView } from './local-weather-view';
import { localClimateAt } from './simulation-weather';

const eyeLength = Math.hypot(31, 47);
const eyeDistance = Math.hypot(eyeLength, 39);
const startPitch = Math.atan2(39, eyeLength);
const minPitch = 26 * Math.PI / 180;
const maxPitch = 68 * Math.PI / 180;
const startAngle = Math.atan2(31, 47);
const daySky = new THREE.Color('#819c9d');
const nightSky = new THREE.Color('#263448');
const tabletop = new THREE.Color('#324b4b');
const sunWhite = new THREE.Color('#fff2cd');
const sunGold = new THREE.Color('#ffc184');
const sunBlue = new THREE.Color('#aebeff');
const lowMotion = matchMedia('(prefers-reduced-motion: reduce)');

function precipitation(scene: THREE.Scene) {
  const count = 590;
  const points = new Float32Array(count * 6);
  const bases = Array.from({ length: count }, () => [Math.random(), Math.random(), Math.random() * 17]);
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(points, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  const material = new THREE.LineBasicMaterial({ color: '#d1edf6', transparent: true, opacity: .44, depthWrite: false });
  const streaks = new THREE.LineSegments(geometry, material);
  streaks.frustumCulled = false;
  scene.add(streaks);
  return (time: number, world: World, focus: THREE.Vector3, zoom: number) => {
    const { weather, climate } = world;
    const rain = weather === 'rain' || weather === 'storm';
    const snow = weather === 'snow' || weather === 'blizzard' || weather === 'sleet';
    const airborne = weather === 'dust' || weather === 'wind';
    streaks.visible = (rain || snow || airborne) && !lowMotion.matches;
    if (!streaks.visible) return;

    const zoomedExtent = Math.min(MAP_EDGE, 46 / Math.sqrt(zoom));
    const strong = weather === 'blizzard' || weather === 'storm' || weather === 'dust';
    const total = Math.floor(count * (strong ? 1 : weather === 'wind' ? .34 : .72));
    const directionX = Math.sin(climate.windDirection);
    const directionZ = -Math.cos(climate.windDirection);
    const localWind = localClimateAt(world, focus.x, focus.z).windSpeed;
    const breeze = .10 + Math.min(1.1, localWind * .013);
    material.color.set(weather === 'dust' ? '#e6c493' : weather === 'wind' ? '#ede3a6' : snow ? '#e5edf4' : '#c9e4f1');
    material.opacity = weather === 'wind' ? .38 : airborne ? .48 : snow ? .81 : strong ? .54 : .43;
    geometry.setDrawRange(0, total * 2);
    for (let i = 0; i < total; i++) {
      const [u, v, offset] = bases[i];
      const ice = snow && (weather !== 'sleet' || i % 3 !== 0);
      const fall = airborne ? .42 : weather === 'blizzard' ? 5.4 : ice ? 2.55 : strong ? 16 : 11.8;
      let h = 16 - ((offset + time * fall) % 16);
      const length = airborne ? .36 : ice ? .13 : .58;
      let travel = (8 - h) * breeze;
      if (airborne) {
        h *= .29;
        travel = ((offset + time * (3 + localWind * .13)) % 28) - 14;
      }
      const flutter = ice ? Math.sin(time + offset) * .6 : 0;
      const x = focus.x + (u - .5) * zoomedExtent + travel * directionX + flutter;
      const z = focus.z + (v - .5) * zoomedExtent + travel * directionZ;
      const y = groundY(x, z) + h + .08;
      const p = i * 6;
      points[p] = x;
      points[p + 1] = y;
      points[p + 2] = z;
      const streak = length * (airborne ? 1 : breeze * .5);
      points[p + 3] = x - streak * directionX;
      points[p + 4] = y + (airborne ? .02 : length);
      points[p + 5] = z - streak * directionZ;
    }
    position.needsUpdate = true;
  };
}

export function createView(
  stage: HTMLElement,
  onSelect: (id: string | null) => void,
  onPan: () => void,
  onPlace: (tool: GroundTool, x: number, z: number) => void,
  checkPlacement: (tool: GroundTool, x: number, z: number) => string | null,
) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement;
  canvas.className = 'scene-canvas';
  canvas.setAttribute('aria-label', '苔溪谷生物圈三维沙盘');
  canvas.style.touchAction = 'none';
  stage.prepend(canvas);

  const scene = new THREE.Scene();
  const atmosphere = daySky.clone();
  scene.background = atmosphere;
  const fog = new THREE.Fog(atmosphere, 59, 104);
  scene.fog = fog;
  const camera = new THREE.OrthographicCamera(-20, 20, 13, -13, .1, MAP_EDGE * 3.6 + 100);
  const home = new THREE.Vector3(-1.4, .45, .8);
  const target = new THREE.Vector3(0, 1.5, 0);
  const visible = target.clone();
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const offset = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();
  const down = new THREE.Vector3();
  const hemisphere = new THREE.HemisphereLight('#edfff5', '#577159', 1.75);
  const sunlight = new THREE.DirectionalLight('#fff0c6', 2.7);
  sunlight.position.set(-22, 28, 13);
  sunlight.castShadow = true;
  sunlight.shadow.camera.far = 132;
  sunlight.shadow.camera.left = sunlight.shadow.camera.bottom = -33;
  sunlight.shadow.camera.right = sunlight.shadow.camera.top = 33;
  sunlight.shadow.mapSize.set(2048, 2048);
  sunlight.shadow.normalBias = .046;
  sunlight.shadow.bias = -.00023;
  const fill = new THREE.DirectionalLight('#b5d4ff', .32);
  fill.position.set(9, 8, -13);
  scene.add(hemisphere, sunlight, sunlight.target, fill);
  const scenery = createScenery(scene);
  const events = createWorldEvents(scene);
  const sky = createSky(scene);
  const updateMiracles = createMiracleView(scene);
  const updateSettlements = createSettlementView(scene);
  const updateSoundscape = createSoundscape(stage);
  const groundMeshes: THREE.Object3D[] = [];
  scene.traverse(object => { if (object.userData.terrain) groundMeshes.push(object); });
  const updateSurfaceWeather = createSurfaceWeather(groundMeshes);
  const actors = createActors(scene);
  const bubbles = createResidentBubbles(stage, actors);
  const weatherEffect = precipitation(scene);
  const showLocalWeather = createLocalWeatherView(stage);

  const footprintMaterial = new THREE.MeshBasicMaterial({
    color: '#ffe395', transparent: true, opacity: .72, depthWrite: false, side: THREE.DoubleSide,
  });
  const footprint = new THREE.Mesh(new THREE.RingGeometry(.94, 1, 32), footprintMaterial);
  footprint.rotation.x = -Math.PI / 2;
  footprint.visible = false;
  scene.add(footprint);
  const perimeter = new THREE.BufferGeometry();
  const perimeterPoints = new THREE.BufferAttribute(new Float32Array(64 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  perimeter.setAttribute('position', perimeterPoints);
  const perimeterMaterial = new THREE.LineBasicMaterial({ color: '#ffce7a', transparent: true, opacity: .94, depthTest: false });
  const areaOutline = new THREE.LineLoop(perimeter, perimeterMaterial);
  areaOutline.frustumCulled = false;
  areaOutline.renderOrder = 81;
  areaOutline.visible = false;
  scene.add(areaOutline);

  function showArea(x: number, z: number, radius: number, error: string | null) {
    const points = perimeterPoints;
    for (let i = 0; i < points.count; i++) {
      const angle = i * Math.PI * 2 / points.count;
      const px = x + Math.cos(angle) * radius, pz = z + Math.sin(angle) * radius;
      points.setXYZ(i, px, groundY(px, pz) + .3, pz);
    }
    points.needsUpdate = true;
    perimeterMaterial.color.set(error ? '#eb7769' : '#ffc366');
    areaOutline.visible = true;
  }
  function clearGroundPreview() {
    footprint.visible = areaOutline.visible = false;
  }
  const pulseMaterial = footprintMaterial.clone();
  pulseMaterial.color.set('#ffe4a1');
  const pulse = new THREE.Mesh(footprint.geometry, pulseMaterial);
  pulse.rotation.copy(footprint.rotation);
  pulse.visible = false;
  scene.add(pulse);
  let pulseAt = -Infinity;

  function flashIntervention(x: number, z: number) {
    if (lowMotion.matches) return;
    pulse.position.set(x, groundY(x, z) + .21, z);
    pulseAt = performance.now() / 1000;
  }

  let halfHeight = 12.3, zoom = 1, fullZoom = .16, follow: string | null = null;
  let angle = startAngle, wantedAngle = startAngle;
  let pitch = startPitch, wantedPitch = startPitch;
  let selectedId: string | null = null;
  let isOverview = true, placement: GroundTool | null = null;
  let dimensions = { width: 1, height: 1 };
  let lost = false;
  let lastShadow = -1, shadowLayout = '';

  function fit() {
    const ratio = dimensions.width / dimensions.height;
    const radius = MAP_EDGE * Math.SQRT2;
    const height = radius * Math.sin(pitch) + 18 + MAP_EDGE * .055;
    return halfHeight / Math.max(height, (radius + 9) / ratio);
  }
  function size() {
    const width = Math.max(1, stage.clientWidth), height = Math.max(1, stage.clientHeight);
    const ratio = width / height;
    halfHeight = ratio < 1.2 ? 13.8 : 12.3;
    dimensions = { width, height };
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.left = -halfHeight * ratio;
    camera.right = halfHeight * ratio;
    fullZoom = fit();
    if (isOverview) zoom = fullZoom;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  const resizeObserver = new ResizeObserver(size);
  resizeObserver.observe(stage);
  size();
  camera.zoom = zoom;
  camera.updateProjectionMatrix();

  function magnify(factor: number, origin?: { x: number; y: number }) {
    if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return;
    isOverview = false;
    const next = THREE.MathUtils.clamp(zoom * factor, fullZoom * .87, 6.8);
    if (origin && !follow && next !== zoom) {
      const rect = canvas.getBoundingClientRect();
      const scale = 2 * halfHeight * (1 / zoom - 1 / next) / dimensions.height;
      const dx = origin.x - rect.left - rect.width * .5;
      const dy = origin.y - rect.top - rect.height * .5;
      right.set(1, 0, 0).applyAxisAngle(axis, wantedAngle);
      down.set(0, 0, 1).applyAxisAngle(axis, wantedAngle);
      target.addScaledVector(right, dx * scale);
      target.addScaledVector(down, dy * scale / Math.sin(wantedPitch));
      clampTarget();
    }
    zoom = next;
  }
  function adjustZoom(delta: number) { magnify(delta > 0 ? 1.25 : .8); }
  function followActor(id: string | null) {
    follow = id;
    if (id && zoom < .72) { zoom = .83; isOverview = false; }
  }
  function reset() {
    follow = null;
    target.copy(home);
    zoom = 1;
    isOverview = false;
    wantedAngle = startAngle;
    angle = startAngle;
    wantedPitch = startPitch;
    pitch = startPitch;
  }
  function overview() {
    onPan();
    follow = null;
    target.set(0, 1.5, 0);
    zoom = fullZoom;
    isOverview = true;
  }
  function focus(x: number, z: number) {
    onPan();
    follow = null;
    target.set(x, Math.max(.45, groundY(x, z)) + .35, z);
    zoom = Math.max(.57, zoom);
    isOverview = false;
  }
  function orbit(yaw: number, tilt: number) {
    if (yaw) wantedAngle += yaw;
    if (tilt) wantedPitch = THREE.MathUtils.clamp(wantedPitch + tilt, minPitch, maxPitch);
    if (Math.abs(wantedAngle) > 4 * Math.PI) {
      const fullTurns = Math.trunc(wantedAngle / (2 * Math.PI)) * 2 * Math.PI;
      angle -= fullTurns;
      wantedAngle -= fullTurns;
    }
  }
  function rotate() { orbit(Math.PI / 2, 0); }
  function startPlacement(tool: GroundTool | null) {
    placement = tool;
    canvas.classList.toggle('is-building', tool?.kind === 'build');
    canvas.classList.toggle('is-power-targeting', !!tool && tool.kind !== 'build');
    clearGroundPreview();
    if (!tool) return;
    if (tool.kind === 'build') {
      if (zoom < .43) reset();
    } else {
      onPan();
      follow = null;
      isOverview = false;
      if (tool.kind === 'wildlife' || tool.kind === 'miracle') zoom = Math.max(zoom, .70);
    }
  }
  const atlas = createAtlas(stage, focus, rotate);

  function move(dx: number, dy: number) {
    follow = null;
    isOverview = false;
    const units = (2 * halfHeight) / (dimensions.height * camera.zoom);
    right.set(1, 0, 0).applyAxisAngle(axis, angle);
    down.set(0, 0, 1).applyAxisAngle(axis, angle);
    target.addScaledVector(right, -dx * units);
    target.addScaledVector(down, -dy * units / Math.sin(pitch));
    clampTarget();
    target.y = zoom > .36 ? Math.max(.45, groundY(target.x,target.z)) : 1.3;
    onPan();
  }
  function clampTarget() {
    target.x = THREE.MathUtils.clamp(target.x, -MAP_EDGE, MAP_EDGE);
    target.z = THREE.MathUtils.clamp(target.z, -MAP_EDGE, MAP_EDGE);
  }
  function pointRay(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    ndc.set((event.clientX - rect.left) / rect.width * 2 - 1,
      -(event.clientY - rect.top) / rect.height * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  function placementPoint(event: PointerEvent) {
    pointRay(event);
    const hit = ray.intersectObjects(groundMeshes, false)[0];
    if (!hit) return null;
    const x = Math.round(hit.point.x * 2) / 2, z = Math.round(hit.point.z * 2) / 2;
    return { x, z };
  }
  bindCameraInput(canvas, {
    pan: move, orbit, magnify,
    clearHover: clearGroundPreview,
    hover(event) {
      if (!placement) return;
      const p = placementPoint(event);
      if (!p) return clearGroundPreview();
      const error = checkPlacement(placement, p.x, p.z);
      if (placement.kind === 'disaster') {
        footprint.visible = false;
        showArea(p.x, p.z, DISASTERS[placement.disaster].radius, error);
        return;
      }
      if (placement.kind === 'miracle' && GOD_POWERS[placement.power].size > 2) {
        footprint.visible = false;
        showArea(p.x, p.z, GOD_POWERS[placement.power].size, error);
        return;
      }
      areaOutline.visible = false;
      const size = placement.kind === 'build' ? BUILDINGS[placement.type].size : GOD_POWERS[placement.power].size;
      footprint.visible = true;
      footprint.scale.setScalar(size);
      footprint.position.set(p.x, groundY(p.x, p.z) + .15, p.z);
      footprintMaterial.color.set(error ? '#f08c76' : '#ffe395');
    },
    click(event) {
      if (placement) {
        const p = placementPoint(event);
        if (p) onPlace(placement, p.x, p.z);
        return;
      }
      pointRay(event);
      const hit = ray.intersectObjects(actors.pickables(), false)[0];
      onSelect(hit?.object.userData.actorId ?? null);
    },
  });

  const message = document.createElement('div');
  message.className = 'view-error';
  message.setAttribute('role', 'status');
  message.textContent = '绘图暂时中断，正在等待浏览器恢复 WebGL。';
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    stage.append(message);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    message.remove();
    shadowLayout = '';
  });

  return {
    adjustZoom, followActor, reset, move, overview, focus, startPlacement, flashIntervention, rotate,
    select(id: string | null) {
      selectedId = id;
      actors.setSelected(id);
    },
    render(world: World, elapsed: number, dt: number, animationDt: number, wallSeconds: number, playSpeed: number) {
      if (lost) return;
      const season = world.climate.season;
      const daylightHours = season === 'summer' ? 15.2 : season === 'winter' ? 10.3 : season === 'autumn' ? 12.5 : 13.6;
      const sunrise = 12.2 - daylightHours / 2;
      const timeInLight = (world.hour - sunrise) / daylightHours;
      const daylight = timeInLight > 0 && timeInLight < 1 ? Math.sin(Math.PI * timeInLight) : 0;
      const light = .22 + .78 * daylight;
      const alpha = lowMotion.matches ? 1 : 1 - Math.exp(-Math.min(.1, dt) * 8);
      angle = THREE.MathUtils.lerp(angle, wantedAngle, alpha);
      pitch = THREE.MathUtils.lerp(pitch, wantedPitch, alpha);
      fullZoom = fit();
      if (isOverview) zoom = fullZoom;
      actors.update(world.actors, elapsed, animationDt, light, angle);
      const tracked = follow && actors.getPosition(follow);
      if (tracked) target.set(tracked.x, tracked.y + .6, tracked.z);
      visible.lerp(target, alpha);
      const nextZoom = THREE.MathUtils.lerp(camera.zoom, zoom, alpha);
      if (Math.abs(nextZoom - camera.zoom) > .00015) {
        camera.zoom = nextZoom;
        camera.updateProjectionMatrix();
      }
      const wide = 1 - THREE.MathUtils.smoothstep(camera.zoom, .16, .67);
      const distance = eyeDistance + wide * MAP_EDGE * 1.35;
      const level = Math.cos(pitch) * distance;
      offset.set(Math.sin(angle) * level, Math.sin(pitch) * distance, Math.cos(angle) * level);
      camera.position.copy(visible).add(offset);
      camera.lookAt(visible);
      camera.updateMatrixWorld();

      const weather = world.weather;
      const rain = weather === 'rain' || weather === 'storm' || weather === 'sleet';
      const dust = weather === 'dust';
      const foggy = weather === 'fog' || weather === 'blizzard';
      const local = localClimateAt(world, visible.x, visible.z);
      const cloud = THREE.MathUtils.lerp(local.cloudCover, world.climate.cloudCover, wide) / 100;
      const visibility = Math.max(.10, THREE.MathUtils.lerp(local.visibility, world.climate.visibility, wide) / 100);
      const twilight = 1 - Math.min(1, Math.abs(light - .49) * 3.7);
      const haze = (100 - THREE.MathUtils.lerp(local.airQuality, world.atmosphere.airQuality, wide)) / 100;
      atmosphere.copy(nightSky).lerp(daySky, light * (1 - cloud * .30));
      if (dust) atmosphere.lerp(sunGold, light * .22);
      fog.color.copy(atmosphere);
      atmosphere.lerp(tabletop, wide * .86);
      const cameraDistance = offset.length();
      fog.near = cameraDistance - 9 - (1 - visibility) * 32 + wide * MAP_EDGE * .80 - haze * 5;
      fog.far = cameraDistance + 9 + 47 * visibility + wide * MAP_EDGE * (1.05 + visibility * .35);
      sunlight.color.copy(sunWhite).lerp(sunGold, (weather === 'drought' || weather === 'heatwave' || dust ? .22 : 0) + twilight * .58)
        .lerp(sunBlue, (1 - light) ** 3 + (weather === 'snow' || weather === 'blizzard' || weather === 'sleet' || weather === 'cold' ? .17 : 0));
      const flash = weather === 'storm' && !lowMotion.matches && Math.sin(elapsed * 1.37) > .998 ? .72 : 0;
      const daylightAngle = Math.PI * THREE.MathUtils.clamp(timeInLight, 0, 1);
      const focusX = wide > .76 ? 0 : Math.round(visible.x / 5) * 5;
      const focusZ = wide > .76 ? 0 : Math.round(visible.z / 5) * 5;
      const focusY = Math.max(0, groundY(focusX, focusZ));
      sunlight.target.position.set(focusX, focusY, focusZ);
      sunlight.position.set(focusX - Math.cos(daylightAngle) * 36,
        focusY + 12 + daylight * (season === 'winter' ? 30 : 42), focusZ + 24);
      sunlight.intensity = (.16 + 2.24 * light) * (1 - cloud * .36) * (rain ? .76 : foggy || dust ? .79 : 1) + flash;
      hemisphere.intensity = .82 + .83 * light;

      scenery.update(elapsed, light, world);
      events.update(world, elapsed);
      updateMiracles(world, elapsed);
      updateSettlements(world, elapsed, light);
      updateSoundscape(world, visible, camera.zoom, angle, animationDt === 0);
      sky.update(world, elapsed, visible, wide, light);
      updateSurfaceWeather(world, wallSeconds);
      showLocalWeather(world, visible.x, visible.z, camera.zoom > .25 && !placement);
      weatherEffect(elapsed, world, visible, camera.zoom);
      const layout = `${focusX},${focusZ},${Math.floor(world.hour*5)}/` + world.tribes.map(tribe => `${tribe.era}:${tribe.buildings}:${Math.floor(tribe.damage / 24)}`).join('/')
        + `/${world.placed.length}/${Math.round(world.ecology.forest)}`;
      if (layout !== shadowLayout || animationDt && wallSeconds - lastShadow > .28) {
        renderer.shadowMap.needsUpdate = true;
        shadowLayout = layout;
        lastShadow = wallSeconds;
      }
      const phase = (wallSeconds - pulseAt) / .85;
      pulse.visible = phase >= 0 && phase < 1;
      if (pulse.visible) {
        pulse.scale.setScalar(.85 + phase * 2.9);
        pulseMaterial.opacity = (1 - phase) * .72;
      }
      renderer.render(scene, camera);
      bubbles(world, camera, dimensions, selectedId, playSpeed, !!placement);
      atlas(camera, camera.zoom < .38, !!placement, wallSeconds, dimensions, world.disasters);
    },
  };
}
