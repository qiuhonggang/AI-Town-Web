import './style.css';
import type { BuildingType, GroundTool } from './contracts';
import { isWildlifePower } from './god-powers';
import type { GodPower } from './god-powers';
import type { DisasterKind } from './world-systems';
import { createSimulation } from './simulation';
import { createUI } from './ui';
import { createView } from './view';
import { createModelSettings } from './model-settings';
import { getModelStatus, requestModelDecision, requestWildlifeDecision } from './model';

import { randomSeed, retainSeed, WORLD_SEED } from './world-layout';

retainSeed();
const SAVE_KEY = `mossbrook-world-v1-${WORLD_SEED}`;
const app = document.querySelector<HTMLElement>('#app')!;
const sim = createSimulation(readSave());
sim.setModelDriven(true);

function readSave(): unknown {
  try {
    const value = localStorage.getItem(SAVE_KEY);
    return value === null ? undefined : JSON.parse(value);
  } catch {
    return undefined;
  }
}

function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(sim.snapshot())); }
  catch { /* Private browsing may disallow persistence. Play can continue. */ }
}

let view: ReturnType<typeof createView> | undefined;
let speed = 1;
let previousSpeed = 1;
let activeModel = false;
let modelPending = 0;
let modelFailures = 0;
let modelCheckAt = Infinity;
let modelGeneration = 0;
const modelRequests = new Set<AbortController>();
let plannedTool: GroundTool | null = null;
let nextModelAt = 0;
let nextWildlifeAt = 0;
let wildlifeInFlight = false;
const ui = createUI(app, {
  newMap() {
    save();
    const url = new URL(location.href);
    url.searchParams.set('seed', String(randomSeed()));
    location.assign(url);
  },
  setSpeed,
  overview: () => view?.overview(),
  build: setBuild,
  power: usePower,
  disaster: setDisaster,
  focus: (x, z) => view?.focus(x, z),
  modelSettings() {
    setTool(null);
    settings.open();
  },
  intervene(action) {
    const message = sim.intervene(action);
    ui.toast(message);
    ui.update(sim.world);
    save();
  },
  select(id) {
    select(id);
    follow(id);
  },
  zoom: (delta) => view?.adjustZoom(delta),
  resetCamera,
  follow,
});
const settings = createModelSettings(() => {
  modelGeneration++;
  activeModel = false;
  modelFailures = 0;
  for (const request of modelRequests) request.abort();
  ui.setModel('connecting');
  void refreshModel();
});

function setTool(tool: GroundTool | null) {
  plannedTool = tool;
  view?.startPlacement(tool);
  ui.setTool(tool);
}

function setBuild(type: BuildingType | null) {
  setTool(type ? { kind: 'build', type } : null);
}

function usePower(power: GodPower | null) {
  if (!power) return setTool(null);
  if (isWildlifePower(power)) return setTool({ kind: 'wildlife', power });
  setTool({ kind: 'miracle', power });
}

function setDisaster(disaster: DisasterKind | null) {
  setTool(disaster ? { kind: 'disaster', disaster } : null);
}

function finishPlacement(tool: GroundTool, x: number, z: number) {
  const point = { x, z };
  const result = tool.kind === 'build' ? sim.place(tool.type, x, z)
    : tool.kind === 'wildlife' || tool.kind === 'miracle' ? sim.usePower(tool.power, point)
    : sim.triggerDisaster(tool.disaster, point);
  ui.toast(result.message);
  if (result.ok) {
    if (tool.kind === 'wildlife' || tool.kind === 'miracle') view?.flashIntervention(x, z);
    if (tool.kind === 'disaster') nextModelAt = 0;
    setTool(null);
    ui.update(sim.world);
    save();
  }
}

function follow(id: string | null) {
  view?.followActor(id);
  ui.setFollow(id);
}

function resetCamera() {
  view?.reset();
  ui.setFollow(null);
}

function select(id: string | null) {
  view?.select(id);
  ui.setSelection(id);
  ui.update(sim.world);
}

function setSpeed(value: number) {
  if (![0, 1, 2, 4].includes(value)) return;
  speed = value;
  if (value > 0) previousSpeed = value;
  ui.setSpeed(value);
}

try {
  view = createView(ui.stage, (id) => {
    select(id);
    if (id === null) follow(null);
  }, () => ui.setFollow(null), finishPlacement, (tool, x, z) =>
    tool.kind === 'build' ? sim.checkPlacement(tool.type, x, z)
      : tool.kind === 'wildlife' ? sim.checkWildlifePlacement(tool.power, x, z)
      : tool.kind === 'miracle' ? sim.checkMiraclePlacement(tool.power, { x, z })
      : sim.checkDisasterPlacement(tool.disaster, { x, z }));
} catch (error) {
  const status = document.createElement('p');
  status.className = 'view-error';
  status.textContent = '当前浏览器无法启动 WebGL 2。请启用硬件加速后刷新页面。';
  status.setAttribute('role', 'alert');
  ui.stage.append(status);
  console.warn('地图渲染初始化失败', error);
}

window.addEventListener('keydown', (event) => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented
    || document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape' && plannedTool) {
    setTool(null);
    event.preventDefault();
    return;
  }
  const element = event.target;
  if (element instanceof HTMLElement && (element.isContentEditable || element.closest('button, input, textarea, select, a'))) return;
  switch (event.key) {
    case ' ': setSpeed(speed ? 0 : previousSpeed); break;
    case '+': case '=': view?.adjustZoom(1); break;
    case '-': view?.adjustZoom(-1); break;
    case '0': resetCamera(); break;
    case 'm': case 'M': view?.overview(); break;
    case 'q': case 'Q': view?.rotate(); break;
    case 'ArrowLeft': view?.move(40, 0); break;
    case 'ArrowRight': view?.move(-40, 0); break;
    case 'ArrowUp': view?.move(0, 40); break;
    case 'ArrowDown': view?.move(0, -40); break;
    case 'Escape': select(null); follow(null); break;
    default: return;
  }
  event.preventDefault();
});

async function refreshModel() {
  modelCheckAt = Infinity;
  const generation = modelGeneration;
  const {enabled} = await getModelStatus(AbortSignal.timeout(3500));
  if (modelGeneration !== generation) return;
  activeModel = enabled;
  ui.setModel(enabled ? 'ready' : 'unavailable');
  if (enabled) nextModelAt = performance.now();
  else modelCheckAt = performance.now() + 15_000;
}

async function considerDecision(now: number) {
  if (!activeModel && now >= modelCheckAt) void refreshModel();
  if (!activeModel || !speed || modelPending >= 2 || now < nextModelAt) return;
  const wildlife = !wildlifeInFlight && now >= nextWildlifeAt ? sim.nextWildlifeDecision() : undefined;
  const resident = wildlife ? undefined : sim.nextDecision();
  if (!wildlife && !resident) {
    nextModelAt = now + 900;
    return;
  }
  nextModelAt = now + 360;
  if (wildlife) {
    wildlifeInFlight = true;
    nextWildlifeAt = now + 3500;
  }
  const controller = new AbortController();
  const generation = modelGeneration;
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(39000)]);
  modelRequests.add(controller);
  modelPending++;
  try {
    if (wildlife) {
      const result = await requestWildlifeDecision(wildlife.context, signal);
      if (generation === modelGeneration && result && sim.applyWildlifeDecision(wildlife.id, wildlife.token, result)) {
        ui.update(sim.world);
        save();
      }
      return;
    }
    if (!resident) return;
    const result = await requestModelDecision(resident.context, signal);
    if (generation !== modelGeneration) return;
    if (result) {
      modelFailures = 0;
      ui.setModel('ready');
      if (sim.applyDecision(resident.id, resident.token, result)) {
        ui.update(sim.world);
        save();
      }
    } else if (++modelFailures >= 4) {
      ui.setModel('unavailable');
    }
  } finally {
    if (resident) sim.releaseDecision(resident.id, resident.token);
    if (wildlife) {
      sim.releaseWildlifeDecision(wildlife.id, wildlife.token);
      wildlifeInFlight = false;
    }
    modelRequests.delete(controller);
    modelPending--;
  }
}

ui.setSpeed(speed);
ui.update(sim.world);
ui.setModel('connecting');
void refreshModel();

let lastFrame = performance.now();
let lastHud = 0;
let lastSave = 0;
let accumulator = 0;
let animationTime = 0;
const simulationStep = 1 / 30;

function loop(now: number) {
  const dt = Math.min(.12, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  accumulator += dt * speed;
  while (accumulator >= simulationStep) {
    sim.step(simulationStep);
    accumulator -= simulationStep;
  }
  const animationDt = speed > 0 ? dt * Math.min(speed, 1.55) : 0;
  animationTime += animationDt;
  view?.render(sim.world, animationTime, dt, animationDt, now / 1000, speed || previousSpeed);
  if (now - lastHud > 270) {
    ui.update(sim.world);
    lastHud = now;
  }
  if (now - lastSave > 4500) {
    save();
    lastSave = now;
  }
  void considerDecision(now);
  requestAnimationFrame(loop);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) save();
  else lastFrame = performance.now();
});
window.addEventListener('pagehide', save);
requestAnimationFrame(loop);
