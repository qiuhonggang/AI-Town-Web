import * as THREE from 'three';
import { DISTRICTS, MAP_EDGE, RIVER_PATH, TRAILS } from './world-layout';
import { groundY, sampleTerrainColor } from './scenery-terrain';
import type { DisasterZone } from './world-systems';
import './atlas.css';

const SIDE = 192;
const SCALE_METRES = 100;
const mapUnit = (value: number) => (value + MAP_EDGE) * SIDE / (2 * MAP_EDGE);

export function createAtlas(
  stage: HTMLElement,
  focus: (x: number, z: number) => void,
  rotate: () => void,
) {
  const panel = document.createElement('div');
  panel.className = 'atlas-mini';
  const map = document.createElement('canvas');
  map.width = map.height = SIDE;
  map.className = 'atlas-image';
  map.setAttribute('aria-hidden', 'true');
  const context = map.getContext('2d')!;
  const art = document.createElement('canvas');
  art.width = art.height = SIDE;
  const painter = art.getContext('2d')!;
  const pixels = painter.createImageData(SIDE, SIDE);
  for (let row = 0; row < SIDE; row++) {
    for (let col = 0; col < SIDE; col++) {
      const x = (col / SIDE * 2 - 1) * MAP_EDGE;
      const z = (row / SIDE * 2 - 1) * MAP_EDGE;
      const [r,g,b] = sampleTerrainColor(x, z);
      const index = (row * SIDE + col) * 4;
      pixels.data[index] = r;
      pixels.data[index + 1] = g;
      pixels.data[index + 2] = b;
      pixels.data[index + 3] = 255;
    }
  }
  painter.putImageData(pixels, 0, 0);

  function line(points: readonly (readonly [number, number])[]) {
    painter.beginPath();
    points.forEach(([x,z], i) => painter[i ? 'lineTo' : 'moveTo'](mapUnit(x), mapUnit(z)));
    painter.stroke();
  }
  painter.lineWidth = .9;
  painter.strokeStyle = '#c6ad79a7';
  TRAILS.forEach(line);
  painter.lineWidth = 2;
  painter.strokeStyle = '#6dbda9';
  line(RIVER_PATH);
  for (const { position: [x,z], id } of DISTRICTS) {
    painter.fillStyle = id === 'village' ? '#f7cf82' : '#d9e6c4';
    painter.beginPath();
    painter.arc(mapUnit(x), mapUnit(z), id === 'village' ? 3 : 1.9, 0, Math.PI * 2);
    painter.fill();
  }
  painter.fillStyle = '#e1edd4';
  painter.font = 'bold 16px system-ui';
  painter.fillText('N', 8, 20);

  const slide = document.createElement('button');
  slide.type = 'button';
  slide.className = 'atlas-jump';
  slide.title = '点击小地图移动镜头';
  slide.setAttribute('aria-label', '小地图，确认键回到村庄');
  slide.setAttribute('aria-describedby', 'atlas-scale');
  const scale = document.createElement('span');
  scale.id = 'atlas-scale';
  scale.className = 'atlas-scale';
  scale.textContent = `${SCALE_METRES} 米`;
  scale.style.setProperty('--atlas-scale-fraction', String(SCALE_METRES / (2 * MAP_EDGE)));
  slide.append(map, scale);
  slide.addEventListener('click', event => {
    if (event.detail === 0) return focus(0, 0);
    const rect = slide.getBoundingClientRect();
    focus(((event.clientX - rect.left) / rect.width * 2 - 1) * MAP_EDGE,
      ((event.clientY - rect.top) / rect.height * 2 - 1) * MAP_EDGE);
  });
  const turn = document.createElement('button');
  turn.type = 'button';
  turn.className = 'atlas-turn';
  turn.title = '顺时针旋转视角';
  turn.setAttribute('aria-label', turn.title);
  turn.textContent = '↷';
  turn.addEventListener('click', rotate);
  panel.append(slide, turn);

  const pins = document.createElement('div');
  pins.className = 'map-regions';
  const points = DISTRICTS.map(({ id,name,position: [x,z] }) => {
    const leader = document.createElement('span');
    leader.className = 'map-pin-leader';
    leader.setAttribute('aria-hidden', 'true');
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'map-region';
    pin.dataset.district = id;
    pin.textContent = name;
    pin.setAttribute('aria-label', `前往${name}`);
    pin.addEventListener('click', () => focus(x,z));
    pins.append(leader, pin);
    return { pin, leader, name, anchor: new THREE.Vector3(x, groundY(x,z) + 4.4, z) };
  });
  stage.append(pins, panel);
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0,1,0));
  const hit = new THREE.Vector3();
  const projection = new THREE.Vector3();
  const corners = [new THREE.Vector2(-1,1), new THREE.Vector2(1,1), new THREE.Vector2(1,-1), new THREE.Vector2(-1,-1)];
  let lastPoll = -1;
  const offsets: { dx: number; dy: number }[] = [];
  for (let y = -3; y <= 3; y++) for (let x = -2; x <= 2; x++) {
    offsets.push({ dx: x * 33, dy: y * 29 });
  }
  offsets.sort((a,b) => Math.hypot(a.dx,a.dy) - Math.hypot(b.dx,b.dy));

  return (
    camera: THREE.OrthographicCamera, showPins: boolean, building: boolean, now: number,
    { width, height }: { width: number; height: number },
    disasters: readonly DisasterZone[],
  ) => {
    pins.hidden = building || !showPins;
    if (!pins.hidden) {
      const compact = width < 650;
      const occupied: { x: number; y: number; w: number }[] = [];
      for (const { pin, leader, anchor, name } of points) {
        projection.copy(anchor).project(camera);
        pin.hidden = Math.abs(projection.x) > .98 || Math.abs(projection.y) > .88;
        leader.hidden = true;
        if (pin.hidden) continue;
        const px = (projection.x + 1) * width * .5, py = (1 - projection.y) * height * .5;
        const w = name.length * (compact ? 10.8 : 12.8) + (compact ? 29 : 34);
        let x = px, y = py;
        if (compact) {
          const slot = offsets.map(({ dx, dy }) => ({
            x: THREE.MathUtils.clamp(px + dx, w / 2 + 3, width - w / 2 - 3),
            y: THREE.MathUtils.clamp(py + dy, 46, height - 62),
          })).find(candidate => occupied.every(other =>
            Math.abs(candidate.x - other.x) >= (w + other.w) / 2 + 5 ||
            Math.abs(candidate.y - other.y) >= 30));
          if (!slot) { pin.hidden = true; continue; }
          ({ x,y } = slot);
          occupied.push({ x,y,w });
        }
        pin.style.left = `${x}px`;
        pin.style.top = `${y}px`;
        const length = Math.hypot(x - px, y - py);
        if (length >= 11) {
          leader.hidden = false;
          leader.style.left = `${px}px`;
          leader.style.top = `${py}px`;
          leader.style.width = `${length}px`;
          leader.style.transform = `rotate(${Math.atan2(y - py, x - px)}rad)`;
        }
      }
    }
    if (now - lastPoll < .075) return;
    lastPoll = now;
    context.drawImage(art, 0, 0);
    for (const zone of disasters) {
      if (zone.phase === 'resolved') continue;
      context.beginPath();
      context.arc(mapUnit(zone.x), mapUnit(zone.z), zone.radius * SIDE / (MAP_EDGE * 2), 0, Math.PI * 2);
      context.fillStyle = zone.kind === 'fire' ? '#ea66485c' : zone.kind === 'flood' ? '#83cfff67' : '#e9bb6760';
      context.strokeStyle = zone.kind === 'fire' ? '#ff9c6b' : zone.kind === 'flood' ? '#c4ebfc' : '#ffd38a';
      context.lineWidth = zone.phase === 'active' ? 1.5 : .8;
      context.fill();
      context.stroke();
    }
    context.beginPath();
    corners.forEach((corner,i) => {
      ray.setFromCamera(corner, camera);
      if (ray.ray.intersectPlane(ground, hit)) context[i ? 'lineTo' : 'moveTo'](mapUnit(hit.x), mapUnit(hit.z));
    });
    context.closePath();
    context.fillStyle = '#e8f4c22a';
    context.strokeStyle = '#fff1ad';
    context.lineWidth = 1.8;
    context.fill();
    context.stroke();
  };
}
