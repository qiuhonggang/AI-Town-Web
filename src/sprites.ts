import {
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import type { Actor, Species } from './contracts';
import { groundY } from './scenery-terrain';
import { animalSizes, contactShade, observationMarker, pixelFrame, releaseResidentFrames } from './sprite-art';
import { BRIDGE_Z, riverX } from './world-layout';
import { outerBridgeDeck } from './scenery-wilderness';

// Dimensions are in meters, measured over the visible pixels of the idle pose.
const dimensions: Record<Species, {
  length: number; stature: number;
  occupiedWidth: number; occupiedHeight: number; foot: number; shadow: number; gait: number;
}> = {
  resident: {length: .58, stature: 1.68, occupiedWidth: 42, occupiedHeight: 113, foot: 119, shadow: .63, gait: 6.15},
  deer: {length: 1.58, stature: 1.12, occupiedWidth: 60, occupiedHeight: 49, foot: 50, shadow: 1.52, gait: 7.8},
  rabbit: {length: .40, stature: .27, occupiedWidth: 36, occupiedHeight: 35, foot: 36, shadow: .39, gait: 12},
  fox: {length: 1.10, stature: .54, occupiedWidth: 72, occupiedHeight: 37, foot: 39, shadow: 1.04, gait: 9.6},
  bird: {length: .23, stature: .12, occupiedWidth: 37, occupiedHeight: 15, foot: 22, shadow: .23, gait: 8.5},
};

const defaultAzimuth = Math.atan2(31, 47);
type ActorPlane = Mesh<PlaneGeometry, MeshBasicMaterial>;

interface Display {
  actor: Actor;
  sprite: ActorPlane;
  shadow: ActorPlane;
  bodyCenter: number;
  bodyTop: number;
  position: Vector3;
  phase: number;
  offset: number;
  mirror: boolean;
  back: boolean;
}

function groundElevation(x: number, z: number): number {
  const fromCenter = Math.abs(x - riverX(BRIDGE_Z));
  if (Math.abs(z - BRIDGE_Z) <= .85 && fromCenter < 2.5) {
    return .10 + .11 * Math.max(0, Math.cos(fromCenter / 2.5 * Math.PI / 2));
  }
  return outerBridgeDeck(x, z) ?? groundY(x, z);
}

function animationOffset(id: string): number {
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed = Math.imul(seed, 31) + id.charCodeAt(i) | 0;
  return (seed >>> 0) % 100 / 100;
}

export interface ActorRenderer {
  update(actors: readonly Actor[], elapsed: number, dt: number, dayLight?: number, cameraAzimuth?: number): void;
  pickables(): Object3D[];
  getPosition(id: string): Vector3 | undefined;
  getBubbleAnchor(id: string, cameraUp: Vector3, result: Vector3): boolean;
  setSelected(id: string | null): void;
}

export function createActors(scene: Scene): ActorRenderer {
  const instances = new Map<string, Display>();
  const plane = new PlaneGeometry(1, 1);
  const shadowMaterial = new MeshBasicMaterial({
    map: contactShade(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    toneMapped: false,
  });
  const haloMaterial = new MeshBasicMaterial({
    color: 0xffdf85,
    transparent: true,
    opacity: .85,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const halo = new Mesh(new RingGeometry(.90, 1, 48), haloMaterial);
  halo.rotation.x = -Math.PI / 2;
  halo.scale.set(.52, .52, .52);
  halo.visible = false;
  const marker = new Sprite(new SpriteMaterial({
    map: observationMarker(),
    alphaTest: .3,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  }));
  marker.scale.set(.35, .35, 1);
  marker.renderOrder = 60;
  marker.visible = false;
  scene.add(halo, marker);
  let selected: string | null = null;

  function sizeDisplay(item: Display) {
    const { actor, offset, sprite, shadow } = item;
    const size = dimensions[actor.kind];
    const [columns, rows] = actor.kind === 'resident' ? [64, 128] : animalSizes[actor.kind];
    const age = actor.life?.age ?? 30;
    const infant = age < 2;
    const child = age < 15;
    const build = actor.kind === 'resident' ? .93 + offset * .17 : .92 + offset * .16;
    const growth = Math.min(1, .36 + age * .052 - Math.max(0, age - 5) * .019);
    const foot = infant ? 69 : child ? 96 : size.foot;
    const occupiedHeight = infant ? 62 : child ? 90 : size.occupiedHeight;
    const bodyTop = size.stature * build * growth;
    const canvasHeight = bodyTop * rows / occupiedHeight;
    const widthScale = build * (infant ? .62 : Math.sqrt(growth));
    item.bodyTop = bodyTop;
    item.bodyCenter = canvasHeight * (foot / rows - .5);
    sprite.scale.set(size.length * widthScale * columns / size.occupiedWidth, canvasHeight, 1);
    sprite.userData.stature = bodyTop;
    shadow.scale.set(size.shadow * widthScale, size.shadow * widthScale * .62, 1);
  }

  function spawn(actor: Actor): Display {
    const offset = animationOffset(actor.id);
    // Y-axis billboard. The ground contact and top keep their world heights as the camera tilts.
    const sprite = new Mesh(plane, new MeshBasicMaterial({ alphaTest: .45, toneMapped: false }));
    sprite.name = `actor/${actor.id}`;
    sprite.userData.actorId = actor.id;
    sprite.userData.id = actor.id;

    const shade = new Mesh(plane, shadowMaterial);
    shade.rotation.x = -Math.PI / 2;
    scene.add(shade, sprite);

    const result = {
      actor,
      sprite,
      shadow: shade,
      bodyCenter: 0,
      bodyTop: 0,
      position: new Vector3(actor.x, groundElevation(actor.x, actor.z), actor.z),
      phase: offset * 8,
      offset,
      mirror: false,
      back: false,
    };
    sizeDisplay(result);
    instances.set(actor.id, result);
    return result;
  }

  function placeHalo(elapsed: number): void {
    const actor = selected ? instances.get(selected) : undefined;
    halo.visible = marker.visible = !!actor;
    if (!actor) return;
    halo.position.copy(actor.position);
    halo.position.y += .022;
    haloMaterial.opacity = .87 + Math.sin(elapsed * 3) * .08;
    marker.position.copy(actor.sprite.position);
    marker.position.y += actor.bodyTop - actor.bodyCenter + .29;
  }

  return {
    update(actors, elapsed, dt, dayLight = 1, cameraAzimuth = defaultAzimuth) {
      const active = new Set<string>();
      const safeDt = Math.max(0, Math.min(.15, dt));
      const blend = 1 - Math.exp(-safeDt * 26);
      const light = Math.max(0, Math.min(1, dayLight));
      for (const actor of actors) {
        active.add(actor.id);
        const item = instances.get(actor.id) ?? spawn(actor);
        const {position, sprite, shadow} = item;
        const dx = actor.x - position.x;
        const dz = actor.z - position.z;
        const gap = Math.hypot(dx, dz);
        // Large jumps occur after a world load or catch-up and should never animate across the map.
        const smooth = gap > 2.5 ? 1 : blend;
        position.x += dx * smooth;
        position.z += dz * smooth;
        position.y = groundElevation(position.x, position.z);
        const walking = (actor.walking && gap > .003 || gap > .06) && gap < 2.5;
        if (walking) item.phase = (item.phase + gap * smooth * dimensions[actor.kind].gait) % 8;

        const relative = actor.heading - cameraAzimuth;
        const side = Math.sin(relative);
        const depth = Math.cos(relative);
        if (Math.abs(side) > .14) item.mirror = side < 0;
        if (Math.abs(depth) > .19) item.back = depth < 0;

        if (actor.kind === 'resident') sizeDisplay(item);
        sprite.scale.x = Math.abs(sprite.scale.x) * (item.mirror ? -1 : 1);
        const blink = (elapsed + item.offset * 4.1) % 4.1 < .16;
        const flap = Math.floor((elapsed * 35 + item.offset * 16) % 16);
        const frame = actor.kind === 'bird' ? flap : walking ? Math.floor(item.phase * 2) : 16 + Number(blink);
        const next = pixelFrame(actor, frame, item.back);
        if (sprite.material.map !== next) {
          if (!sprite.material.map) sprite.material.needsUpdate = true;
          sprite.material.map = next;
        }
        sprite.material.color.setRGB(.38 + .62 * light, .46 + .54 * light, .64 + .36 * light);
        const animalBounce = actor.kind === 'rabbit' && walking ? Math.abs(Math.sin(item.phase * Math.PI / 4)) * .065 : 0;
        const birdHeight = actor.kind === 'bird' ? 1.8 + Math.sin(elapsed * 2 + item.offset * 6.3) * .38 : 0;
        sprite.rotation.y = cameraAzimuth;
        sprite.position.set(position.x, position.y + .015 + item.bodyCenter + animalBounce + birdHeight, position.z);
        shadow.position.set(position.x, position.y + .014, position.z);
        shadow.rotation.z = -actor.heading;
      }
      for (const [id, item] of instances) {
        if (active.has(id)) continue;
        scene.remove(item.sprite, item.shadow);
        item.sprite.material.dispose();
        releaseResidentFrames(item.actor);
        instances.delete(id);
      }
      placeHalo(elapsed);
    },
    pickables: () => Array.from(instances.values(), ({ sprite }) => sprite),
    getPosition: (id) => instances.get(id)?.position,
    getBubbleAnchor(id, cameraUp, result) {
      const item = instances.get(id);
      if (!item) return false;
      if (id === selected) {
        result.copy(marker.position).addScaledVector(cameraUp, .24);
      } else {
        result.copy(item.sprite.position);
        result.y += item.bodyTop - item.bodyCenter;
        result.addScaledVector(cameraUp, .12);
      }
      return true;
    },
    setSelected(id) {
      selected = id;
      placeHalo(0);
    },
  };
}
