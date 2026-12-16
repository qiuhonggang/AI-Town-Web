import * as THREE from 'three';
import { groundY } from './scenery-terrain';
import { waterRisk } from './world-layout';
import type { DisasterZone } from './world-systems';

const CLEARING_COLORS = {
  flood: { earth: 0x537c6c, line: 0x9ee9e4 },
  fire: { earth: 0x412d22, line: 0xffb25e },
  quake: { earth: 0x72594a, line: 0xffdc9d },
};

interface Effect {
  root: THREE.Group;
  update(zone: DisasterZone, elapsed: number): void;
  dispose(): void;
}

// Integer hash makes disaster placement independent of its draw order.
function noise(index: number, salt: number): number {
  let seed = (Math.imul(index + 1, 374761393) ^ Math.imul(salt + 1, 668265263)) >>> 0;
  seed = Math.imul(seed ^ (seed >>> 13), 1274126177) >>> 0;
  return ((seed ^ (seed >>> 16)) >>> 0) / 0x100000000;
}

function geography(zone: DisasterZone, followingGround: boolean) {
  const geometry = new THREE.PlaneGeometry(zone.radius * 2, zone.radius * 2, 29, 29).rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  const elevation = new Float32Array(positions.count);
  for (let i = 0; i < positions.count; i++) {
    const y = groundY(positions.getX(i) + zone.x, positions.getZ(i) + zone.z);
    elevation[i] = y;
    positions.setY(i, followingGround ? y + .075 : 0);
  }
  geometry.setAttribute('terrainHeight', new THREE.BufferAttribute(elevation, 1));
  return geometry;
}

const surfaceVertex = `
  attribute float terrainHeight;
  varying vec2 spot;
  varying float height;
  void main() {
    spot = uv * 2.0 - 1.0;
    height = terrainHeight;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

function groundMark(root: THREE.Group, zone: DisasterZone) {
  const material = new THREE.ShaderMaterial({
    vertexShader: surfaceVertex,
    fragmentShader: `
      uniform vec3 tint;
      uniform float strength;
      varying vec2 spot;
      float hash(vec2 xy) {
        return fract(sin(dot(xy, vec2(17.12, 83.17))) * 4519.971);
      }
      void main() {
        float grain = hash(floor(spot * 68.));
        float radial = length(spot) + .055 * sin(spot.x * 13. + spot.y * 19.);
        float alpha = (1. - smoothstep(.72, .96, radial)) * strength;
        if (alpha < .004) discard;
        float mosaic = .81 + grain * .28 + .08 * cos(spot.x * 37. + spot.y * 19.);
        gl_FragColor = vec4(tint * mosaic, alpha);
        #include <colorspace_fragment>
      }
    `,
    uniforms: {
      tint: { value: new THREE.Color(CLEARING_COLORS[zone.kind].earth) },
      strength: { value: .55 },
    },
    depthWrite: false,
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geography(zone, true), material);
  mesh.renderOrder = 2;
  root.add(mesh);
  return material.uniforms.strength;
}

function perimeter(root: THREE.Group, zone: DisasterZone) {
  const coords: number[] = [];
  for (let dot = 0; dot < 64; dot++) {
    const a = dot * Math.PI / 32;
    const turn = a + .057;
    const radius = zone.radius;
    const vertex = (angle: number, r: number) => {
      const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
      return [x, groundY(zone.x + x, zone.z + z) + .11, z] as const;
    };
    const p = vertex(a, radius - .175);
    const q = vertex(turn, radius - .175);
    const r = vertex(a, radius + .175);
    const s = vertex(turn, radius + .175);
    coords.push(...p, ...q, ...r, ...q, ...s, ...r);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
  const material = new THREE.MeshBasicMaterial({
    color: CLEARING_COLORS[zone.kind].line, opacity: .8, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 5;
  root.add(mesh);
  return material;
}

function flood(root: THREE.Group, zone: DisasterZone) {
  const material = new THREE.ShaderMaterial({
    vertexShader: surfaceVertex,
    fragmentShader: `
      uniform float level;
      uniform float phase;
      uniform float coverage;
      uniform vec3 water;
      uniform vec3 foam;
      varying vec2 spot;
      varying float height;

      void main() {
        float d = length(spot);
        float ripple = .036 * sin(spot.x * 38.5 + spot.y * 23. - phase * 2.62)
                     + .023 * sin(spot.y * 44.7 - phase * 3.84);
        float edge = d + .035 * sin(spot.x * 13.7 + spot.y * 18.) + ripple;
        float depth = level + ripple - height;
        if (depth < 0. || edge > coverage) discard;
        float shallows = 1. - smoothstep(.015, .45, depth);
        float rim = 1. - smoothstep(.013, .069, coverage - edge);
        vec2 cell = floor(spot * 94.) / 94.;
        float swell = sin((cell.x + .44 * cell.y) * 129.0 + sin(cell.y * 13.) * 1.9 - phase * 3.7);
        float riffle = sin(cell.y * 237. + cell.x * 22. + phase * 4.9);
        float highlight = max(rim, .65 * step(.86, swell) * step(.45, riffle));
        vec3 tint = mix(water * (.85 + .12 * swell), foam, min(.88, highlight * .65 + shallows * .29));
        gl_FragColor = vec4(tint, mix(.55, .81, smoothstep(.04, .45, depth)));
        #include <colorspace_fragment>
      }
    `,
    uniforms: {
      level: { value: .15 },
      phase: { value: 0 },
      coverage: { value: .88 },
      water: { value: new THREE.Color('#267f8d') },
      foam: { value: new THREE.Color('#9ddede') },
    },
    depthWrite: false,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const water = new THREE.Mesh(geography(zone, false), material);
  water.renderOrder = 4;
  root.add(water);
  const elevation = Math.max(-.34, groundY(zone.x, zone.z));
  return (state: DisasterZone, time: number) => {
    const active = state.phase === 'active';
    const flow = active ? .70 + .25 * Math.min(1, state.progress * 3) : .44;
    material.uniforms.coverage.value = flow;
    water.position.y = elevation + (active ? .34 + .22 * flow : .11);
    material.uniforms.level.value = water.position.y;
    material.uniforms.phase.value = time;
  };
}

interface Disturbance {
  x: number;
  y: number;
  z: number;
  phase: number;
  scale: number;
}

function scattered(zone: DisasterZone, count: number, salt: number, openGround = false): Disturbance[] {
  const items: Disturbance[] = [];
  for (let i = 0; i < count; i++) {
    const angle = i * 2.399963 + noise(i, salt) * .37;
    const radius = Math.sqrt(noise(i, salt + 10)) * zone.radius * .93;
    const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    if (openGround && waterRisk(zone.x + x, zone.z + z)) continue;
    items.push({
      x, y: groundY(zone.x + x, zone.z + z),
      z, phase: noise(i, salt + 34), scale: .55 + noise(i, salt + 18) * .7,
    });
  }
  return items;
}

function plume(root: THREE.Group, particles: readonly Disturbance[], fiery: boolean) {
  const pos = new Float32Array(particles.length * 3);
  const scale = new Float32Array(particles.length);
  const density = new Float32Array(particles.length);
  const buffer = new THREE.BufferGeometry();
  buffer.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  buffer.setAttribute('cloudSize', new THREE.BufferAttribute(scale, 1).setUsage(THREE.DynamicDrawUsage));
  buffer.setAttribute('density', new THREE.BufferAttribute(density, 1).setUsage(THREE.DynamicDrawUsage));

  const size = new THREE.Vector2();
  const material = new THREE.ShaderMaterial({
    vertexShader: `
      uniform float pixels;
      attribute float cloudSize;
      attribute float density;
      varying float vapor;
      void main() {
        vapor = density;
        gl_PointSize = clamp(cloudSize * pixels, 1.0, 94.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying float vapor;
      uniform vec3 tint;
      void main() {
        vec2 cell = floor(gl_PointCoord * 15.) / 15.;
        float ellipsoid = length((cell - vec2(.5)) * vec2(1.0, 1.13));
        float opacity = (1. - smoothstep(.17, .46, ellipsoid)) * vapor;
        if (opacity < .009) discard;
        gl_FragColor = vec4(tint * (1.09 - .32 * ellipsoid - cell.y * .11), opacity);
        #include <colorspace_fragment>
      }
    `,
    uniforms: {
      tint: { value: new THREE.Color(fiery ? '#625957' : '#b4ab92') },
      pixels: { value: 20 },
    },
    depthWrite: false,
    transparent: true,
  });
  const clouds = new THREE.Points(buffer, material);
  clouds.renderOrder = 20;
  clouds.frustumCulled = false;
  clouds.onBeforeRender = (renderer, _scene, camera) => {
    material.uniforms.pixels.value = renderer.getDrawingBufferSize(size).y * camera.projectionMatrix.elements[5] / 2;
  };
  root.add(clouds);

  return (time: number, vigor: number) => {
    clouds.visible = vigor > .013;
    if (!clouds.visible) return;
    particles.forEach((point, i) => {
      const age = (time * (fiery ? .24 : .32) + point.phase) % 1;
      const at = i * 3;
      pos[at] = point.x + age * age * (fiery ? 4.2 : 1.9);
      pos[at + 1] = point.y + (fiery ? .95 + age * 5.5 : .28 + age * 2.3);
      pos[at + 2] = point.z + age * 2.4 - Math.sin(age * 5.8 + point.phase) * .65;
      scale[i] = (fiery ? 1.22 + age * 2.85 : 1 + age * 2.65) * point.scale;
      density[i] = Math.sin(Math.PI * age) * vigor * (fiery ? .42 : .28);
    });
    for (const name of ['position', 'cloudSize', 'density']) buffer.getAttribute(name).needsUpdate = true;
  };
}

function flameGeometry() {
  const sides = 5;
  const zones = [
    { height: -.88, radius: .58, lean: -.03 },
    { height: -.32, radius: .91, lean: 0 },
    { height: .24, radius: .65, lean: .14 },
    { height: 1.32, radius: 0, lean: .47 },
  ];
  const vertices: number[] = [];
  function vertex(row: number, side: number) {
    const angle = side * Math.PI * 2 / sides + row * .37;
    const zone = zones[row];
    return [
      Math.cos(angle) * zone.radius + zone.lean,
      zone.height,
      Math.sin(angle) * zone.radius * .78,
    ];
  }
  for (let row = 0; row < zones.length - 1; row++) {
    for (let side = 0; side < sides; side++) {
      const a = vertex(row, side);
      const b = vertex(row + 1, side);
      const c = vertex(row, side + 1);
      vertices.push(...a, ...c, ...b);
      if (row + 1 < zones.length - 1) vertices.push(...b, ...c, ...vertex(row + 1, side + 1));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geometry;
}

function wildfire(root: THREE.Group, zone: DisasterZone) {
  const particles = scattered(zone, 34, 813, true);
  const flameColumns = particles.filter((_, i) => i % 2 !== 1);
  const fireColor = [0xff663c, 0xffd97b, 0xff8740, 0xffe394];
  const renderFire = new THREE.InstancedMesh(
    flameGeometry(),
    new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }),
    flameColumns.length * 2,
  );
  const dummy = new THREE.Object3D();
  const shade = new THREE.Color();
  renderFire.frustumCulled = false;
  renderFire.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < flameColumns.length * 2; i++) renderFire.setColorAt(i, shade.setHex(fireColor[i % 4]));
  root.add(renderFire);
  const smoke = plume(root, particles, true);

  return (state: DisasterZone, time: number) => {
    const active = state.phase === 'active';
    renderFire.visible = active;
    if (active) {
      const front = zone.radius * (.59 + Math.min(.40, state.progress * .9));
      for (const [i, point] of flameColumns.entries()) {
        const advancing = Math.hypot(point.x,point.z) <= front;
        for (let tip = 0; tip < 2; tip++) {
          const sway = 1 + .28 * Math.sin(time * (6.5 + i % 4) + point.phase * 12 + tip);
          const reach = advancing ? point.scale * sway * (tip ? .94 : 1.61) : 0;
          dummy.position.set(point.x + tip * .20,
            point.y + reach * (tip ? .58 : .62), point.z - tip * .19);
          dummy.scale.set(reach * (tip ? .29 : .48), reach * .82, reach * (tip ? .31 : .52));
          dummy.rotation.set(.12 * sway, point.phase * 3, -.19 + .22 * Math.sin(time * 7 + i * 1.57));
          dummy.updateMatrix();
          renderFire.setMatrixAt(i * 2 + tip, dummy.matrix);
        }
      }
      renderFire.instanceMatrix.needsUpdate = true;
    }
    smoke(time, active ? 1 : .27);
  };
}

function quake(root: THREE.Group, zone: DisasterZone) {
  const vertices: number[] = [];
  function strip(line: readonly { x: number; z: number; width: number }[]) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1];
      const length = Math.hypot(a.x - b.x, a.z - b.z) || 1;
      const dx = (b.z - a.z) / length, dz = (a.x - b.x) / length;
      const edge = ({x, z, width}: typeof a, side: number) => {
        x += dx * width * side;
        z += dz * width * side;
        return [x, groundY(zone.x + x, zone.z + z) + .14, z] as const;
      };
      const left = edge(a, 1), right = edge(a, -1);
      const nextLeft = edge(b, 1), nextRight = edge(b, -1);
      vertices.push(...left, ...right, ...nextLeft, ...right, ...nextRight, ...nextLeft);
    }
  }
  for (let branch = 0; branch < 5; branch++) {
    const axis = branch * 1.254 + noise(branch, 32) * .40;
    const line = Array.from({ length: 10 }, (_, i) => {
      const d = i / 9, r = d * zone.radius * (.72 + noise(branch, 58) * .24);
      const angle = axis + (noise(i, branch * 31 + 19) - .5) * d * .52;
      return { x: Math.cos(angle) * r, z: Math.sin(angle) * r, width: (.21 + noise(i, branch) * .20) * (1 - .8 * d) };
    });
    strip(line);
  }
  const cracks = new THREE.BufferGeometry();
  cracks.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const material = new THREE.MeshBasicMaterial({
    color: 0x322822, opacity: .84, depthWrite: false, transparent: true, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(cracks, material);
  mesh.renderOrder = 6;
  root.add(mesh);
  const stones = scattered(zone, 23, 1161).filter((_, i) => i % 2 === 0);
  const pebble = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x97816e, roughness: .93 }), stones.length,
  );
  const dummy = new THREE.Object3D();
  pebble.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pebble.frustumCulled = false;
  root.add(pebble);
  const dust = plume(root, scattered(zone, 24, 1011), false);
  return (state: DisasterZone, time: number) => {
    material.opacity = state.phase === 'active' ? .82 : .60;
    for (const [i, stone] of stones.entries()) {
      const bounce = state.phase === 'active' ? Math.abs(Math.sin(time * 9 + i * 2.41)) * .37 : 0;
      const size = .35 + stone.scale * .48;
      dummy.position.set(stone.x, stone.y + .19 + bounce, stone.z);
      dummy.scale.set(size, size * .56, size * .72);
      dummy.rotation.set(i * .19, stone.phase * 3.14 + bounce * .2, stone.phase * 2);
      dummy.updateMatrix();
      pebble.setMatrixAt(i, dummy.matrix);
    }
    pebble.instanceMatrix.needsUpdate = true;
    dust(time, state.phase === 'active' ? .82 : 0);
  };
}

const effects = { flood, fire: wildfire, quake };

export function makeDisasterEffect(zone: DisasterZone): Effect {
  const root = new THREE.Group();
  root.position.set(zone.x, 0, zone.z);
  root.name = `disaster:${zone.kind}:${zone.id}`;
  const mark = groundMark(root, zone);
  const edge = perimeter(root, zone);
  const animate = effects[zone.kind](root, zone);
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse(object => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
      geometries.add(object.geometry);
      if (!Array.isArray(object.material)) materials.add(object.material);
    }
  });
  return {
    root,
    update(state, elapsed) {
      mark.value = state.kind === 'fire' ? (state.phase === 'active' ? .72 : .50)
        : state.phase === 'active' ? .38 : .24;
      edge.opacity = state.phase === 'active' ? .78 + Math.sin(elapsed * 3) * .16 : .36;
      animate(state, elapsed);
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
