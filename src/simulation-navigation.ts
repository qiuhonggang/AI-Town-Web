import { BRIDGES, HOMES, INLET, LAKE, MAP_EDGE, MARSH, RIVER_HALF_WIDTH, TARN, TRAILS,
  homeShape, inBasin, lakeDistance, riverWidth, riverX, waterRisk } from './world-layout';

export interface Point { x: number; z: number }
export interface Obstacle extends Point { radius: number }

const EDGE = MAP_EDGE - 2;
const clamp = (coordinate: number) => Math.max(-EDGE, Math.min(EDGE, coordinate));
const footprints = HOMES.map(([x, z], index) => {
  const { width, depth, rotation } = homeShape(index);
  return { x, z, width, depth, cos: Math.cos(rotation), sin: Math.sin(rotation) };
});
const offsets = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const;

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function insideHome(point: Point, count: number, padding = .07): boolean {
  for (let i = 0; i < count; i++) {
    const { x, z, width, depth, cos, sin } = footprints[i];
    const dx = point.x - x, dz = point.z - z;
    if (Math.abs(dx * cos - dz * sin) < width / 2 + padding
      && Math.abs(dx * sin + dz * cos) < depth / 2 + padding) return true;
  }
  return false;
}

export function landNear(point: Point, origin: Point): Point {
  let z = clamp(point.z);
  let x = clamp(point.x);
  const basin = [LAKE, MARSH, TARN, INLET].find(body => inBasin(x, z, body, .14));
  if (basin) {
    const [cx, cz] = basin.center;
    let dx = x - cx, dz = z - cz;
    if (Math.hypot(dx, dz) < .15) {
      dx = origin.x - cx || 1;
      dz = origin.z - cz;
    }
    const length = Math.hypot(dx, dz);
    const limit = Math.max(24, Math.ceil(Math.max(basin.width, basin.depth) * 1.4));
    for (let i = 0; i < limit && lakeDistance(x, z, basin) <= .14; i++) {
      x += dx / length;
      z += dz / length;
    }
  }
  const east = origin.x >= riverX(origin.z);
  const bank = (x: number, z: number): Point => {
    z = clamp(z);
    const center = riverX(z);
    const width = Math.abs(z) < 32 ? RIVER_HALF_WIDTH + .36 : riverWidth(z) + .4;
    return { x: clamp(east ? Math.max(center + width, x) : Math.min(center - width, x)), z };
  };
  const shore = bank(x, z);
  if (basin !== INLET || !waterRisk(shore.x, shore.z)) return shore;
  const [cx, cz] = INLET.center;
  return [bank(cx - INLET.width * 1.4, z), bank(cx + INLET.width * 1.4, z), bank(x, cz - INLET.depth * 1.4)]
    .filter(candidate => !waterRisk(candidate.x, candidate.z))
    .sort((a, b) => distance(a, point) - distance(b, point))[0] ?? shore;
}

export function onFoot(point: Point, buildings: number, obstacles: readonly Obstacle[] = []): boolean {
  if (Math.abs(point.x) > EDGE || Math.abs(point.z) > EDGE || waterRisk(point.x, point.z)
    || insideHome(point, buildings)) return false;
  return !obstacles.some(({ x, z, radius }) => (x - point.x) ** 2 + (z - point.z) ** 2 < radius ** 2);
}

function clearLine(origin: Point, end: Point, buildings: number, obstacles: readonly Obstacle[]): boolean {
  const length = distance(origin, end);
  const steps = Math.max(1, Math.ceil(length / .23));
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    if (!onFoot({ x: origin.x + (end.x - origin.x) * t, z: origin.z + (end.z - origin.z) * t }, buildings, obstacles)) return false;
  }
  return true;
}

function nearestWalkable(point: Point, buildings: number, obstacles: readonly Obstacle[]): Point | undefined {
  const rounded = { x: Math.round(point.x), z: Math.round(point.z) };
  if (onFoot(rounded, buildings, obstacles)) return rounded;
  for (let radius = 1; radius <= 4; radius++) {
    for (const [dx, dz] of offsets) {
      const candidate = { x: rounded.x + dx * radius, z: rounded.z + dz * radius };
      if (onFoot(candidate, buildings, obstacles)) return candidate;
    }
  }
}

export function spawnOnLand(point: Point, buildings: number): Point {
  if (onFoot(point, buildings)) return point;
  return nearestWalkable(landNear(point, point), buildings, []) ?? { x: 0, z: 0 };
}

interface RouteNode {
  point: Point;
  previous?: RouteNode;
  distance: number;
  rank: number;
}

class RouteQueue {
  private items: RouteNode[] = [];
  get size() { return this.items.length; }
  push(node: RouteNode) {
    let index = this.items.push(node) - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.items[parent].rank <= node.rank) break;
      this.items[index] = this.items[parent];
      index = parent;
    }
    this.items[index] = node;
  }
  pop(): RouteNode {
    const root = this.items[0];
    const tail = this.items.pop()!;
    if (this.items.length === 0) return root;
    let index = 0;
    while (index * 2 + 1 < this.items.length) {
      let child = index * 2 + 1;
      if (child + 1 < this.items.length && this.items[child + 1].rank < this.items[child].rank) child++;
      if (tail.rank <= this.items[child].rank) break;
      this.items[index] = this.items[child];
      index = child;
    }
    this.items[index] = tail;
    return root;
  }
}

const key = ({ x, z }: Point) => (x + EDGE) * (EDGE * 2 + 1) + z + EDGE;

function shortenPath(origin: Point, route: readonly Point[], buildings: number, obstacles: readonly Obstacle[]) {
  const shortened: Point[] = [];
  let previous = origin;
  for (let index = 0; index < route.length; index++) {
    let next = index;
    while (next + 1 < route.length && clearLine(previous, route[next + 1], buildings, obstacles)) next++;
    const { x, z } = route[next];
    previous = { x, z };
    shortened.push(previous);
    index = next;
  }
  return shortened;
}

function localPath(origin: Point, destination: Point, buildings: number, obstacles: readonly Obstacle[]): Point[] {
  if (clearLine(origin, destination, buildings, obstacles)) return [destination];
  const start = nearestWalkable(origin, buildings, obstacles);
  const end = nearestWalkable(destination, buildings, obstacles);
  if (!start || !end) return [];
  const queue = new RouteQueue();
  queue.push({ point: start, distance: 0, rank: distance(start, end) });
  const best = new Map<number, number>([[key(start), 0]]);
  let visited = 0;
  while (queue.size && visited++ < 4200) {
    const current = queue.pop();
    if (current.distance > best.get(key(current.point))!) continue;
    if (key(current.point) === key(end)) {
      const route = [destination];
      let node: RouteNode | undefined = current;
      while (node) {
        route.unshift(node.point);
        node = node.previous;
      }
      return shortenPath(origin, route, buildings, obstacles);
    }
    for (const [dx, dz] of offsets) {
      const next = { x: current.point.x + dx, z: current.point.z + dz };
      if (!clearLine(current.point, next, buildings, obstacles)) continue;
      const cost = current.distance + Math.hypot(dx, dz);
      const hash = key(next);
      if ((best.get(hash) ?? Infinity) <= cost) continue;
      best.set(hash, cost);
      queue.push({ point: next, previous: current, distance: cost, rank: cost + distance(next, end) });
    }
  }
  return [];
}

interface TrailPoint extends Point { links: TrailPoint[] }

const trailNodes = new Map<string, TrailPoint>();
function trailNode(x: number, z: number) {
  const id = `${x.toFixed(4)},${z.toFixed(4)}`;
  let node = trailNodes.get(id);
  if (!node) {
    node = { x, z, links: [] };
    trailNodes.set(id, node);
  }
  return node;
}

for (const trail of TRAILS) {
  for (const [i, [endX, endZ]] of trail.slice(1).entries()) {
    const [x, z] = trail[i];
    let previous = trailNode(x, z);
    const spans = Math.max(1, Math.ceil(Math.hypot(endX - x, endZ - z) / 16));
    for (let j = 1; j <= spans; j++) {
      const next = trailNode(x + (endX - x) * j / spans, z + (endZ - z) * j / spans);
      if (next !== previous && !next.links.includes(previous)) {
        previous.links.push(next);
        next.links.push(previous);
      }
      previous = next;
    }
  }
}

function trailConnections(point: Point, buildings: number, obstacles: readonly Obstacle[], reverse = false) {
  const candidates = [...trailNodes.values()].filter(node => distance(point, node) < 66)
    .sort((a, b) => distance(point, a) - distance(point, b));
  const connections = new Map<Point, { path: Point[]; length: number }>();
  for (const candidate of candidates) {
    const from = reverse ? candidate : point;
    const to = reverse ? point : candidate;
    if (!onFoot(candidate, buildings, obstacles)) continue;
    const path = clearLine(from, to, buildings, obstacles) ? [to]
      : distance(from, to) < 12 ? localPath(from, to, buildings, obstacles) : [];
    if (!path.length) continue;
    const length = path.reduce((total, step, index) => total + distance(index ? path[index - 1] : from, step), 0);
    connections.set(candidate, { path, length });
    if (connections.size === 5) break;
  }
  return connections;
}

function trailPath(origin: Point, destination: Point, buildings: number, obstacles: readonly Obstacle[]): Point[] {
  const entry = trailConnections(origin, buildings, obstacles);
  const exit = trailConnections(destination, buildings, obstacles, true);
  if (!entry.size || !exit.size) return [];
  const queue = new RouteQueue();
  const best = new Map<Point, number>();
  for (const [point, { length }] of entry) {
    best.set(point, length);
    queue.push({ point, distance: length, rank: length + distance(point, destination) });
  }
  while (queue.size) {
    const current = queue.pop();
    if (current.distance > best.get(current.point)!) continue;
    if (current.point === destination) {
      const end = current.previous!;
      const route = [...exit.get(end.point)!.path];
      let position = end;
      while (position.previous) {
        route.unshift(position.point);
        position = position.previous;
      }
      return shortenPath(origin, [...entry.get(position.point)!.path, ...route], buildings, obstacles);
    }
    const final = exit.get(current.point);
    if (final) {
      const length = current.distance + final.length;
      if (length < (best.get(destination) ?? Infinity)) {
        best.set(destination, length);
        queue.push({ point: destination, previous: current, distance: length, rank: length });
      }
    }
    for (const next of (current.point as TrailPoint).links) {
      const length = current.distance + distance(current.point, next);
      if (length >= (best.get(next) ?? Infinity) || !clearLine(current.point, next, buildings, obstacles)) continue;
      best.set(next, length);
      queue.push({ point: next, previous: current, distance: length, rank: length + distance(next, destination) });
    }
  }
  return [];
}

export function chooseWaypoints(origin: Point, target: Point, buildings: number, obstacles: readonly Obstacle[] = []): Point[] {
  const destination = onFoot(target, buildings, obstacles)
    ? { x: target.x, z: target.z } : nearestWalkable(target, buildings, obstacles);
  if (!destination) return [];
  if (distance(origin, destination) >= 68) {
    if (clearLine(origin, destination, buildings, obstacles)) return [destination];
    const trail = trailPath(origin, destination, buildings, obstacles);
    if (trail.length) return trail;
  }
  const fromSide = Math.sign(origin.x - riverX(origin.z));
  const toSide = Math.sign(destination.x - riverX(destination.z));
  if (fromSide === toSide || distance(origin, destination) < 15) return localPath(origin, destination, buildings, obstacles);

  const bridges = [...BRIDGES].sort((a, b) => {
    const total = (z: number) => distance(origin, { x: riverX(z), z }) + distance(destination, { x: riverX(z), z });
    return total(a) - total(b);
  });
  for (const z of bridges) {
    const width = Math.max(RIVER_HALF_WIDTH + .45, riverWidth(z) + .5);
    const entry = { x: riverX(z) + fromSide * width, z };
    const exit = { x: riverX(z) + toSide * width, z };
    const crossing = localPath(entry, exit, buildings, obstacles);
    if (!crossing.length) continue;
    const toBridge = localPath(origin, entry, buildings, obstacles);
    if (!toBridge.length) continue;
    const fromBridge = localPath(exit, destination, buildings, obstacles);
    if (fromBridge.length) return [...toBridge, ...crossing, ...fromBridge];
  }
  return [];
}
