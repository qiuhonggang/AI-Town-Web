import { MathUtils, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { World } from './contracts';
import { localClimateAt } from './simulation-weather';

export function createSurfaceWeather(terrain: readonly Object3D[]) {
  const fields: { x: number; z: number; snow: {value:number}; wet:{value:number} }[] = [];
  const materials = new Set<MeshStandardMaterial>();
  const center = new Vector3();
  let nextUpdate = -Infinity;
  let lastKey = '';

  for (const tile of terrain) {
    if (!(tile instanceof Mesh) || !(tile.material instanceof MeshStandardMaterial) || materials.has(tile.material)) continue;
    const material = tile.material;
    materials.add(material);
    tile.getWorldPosition(center);
    const snow = { value: 0 };
    const wet = { value: 0 };
    fields.push({ x:center.x, z:center.z, snow, wet });
    const baseCompile = material.onBeforeCompile.bind(material);
    const baseCacheKey = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      baseCompile(shader, renderer);
      shader.uniforms.mossSnowCover = snow;
      shader.uniforms.mossWetGround = wet;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          varying vec3 mossGround;
          varying float mossSlope;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          mossGround = (modelMatrix * vec4(position, 1.0)).xyz;
          mossSlope = abs(normalize(mat3(modelMatrix) * normal).y);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 mossGround;
          varying float mossSlope;
          uniform float mossSnowCover;
          uniform float mossWetGround;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 square = floor(mossGround.xz * 2.2);
          float grain = fract(sin(dot(square, vec2(34.598, 71.329))) * 43286.75);
          float patches = 0.53 + 0.18 * sin(mossGround.x * 0.8) * cos(mossGround.z * 1.03) + 0.19 * grain;
          float thawLine = clamp((mossGround.y - 3.0) * 0.012, 0.0, 0.25);
          float settles = smoothstep(0.43, 0.83, mossSlope);
          float cover = smoothstep(patches - 0.16, patches + 0.18, (mossSnowCover + thawLine) * 1.65)
                       * settles * smoothstep(0.0, 0.13, mossSnowCover)
                       * smoothstep(-0.12, 0.23, mossGround.y + 0.18);
          diffuseColor.rgb *= 1.0 - mossWetGround * mix(0.12, 0.28, grain);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.55, .69, .73), vec3(.89, .93, .89), grain), cover * 0.84);`);
    };
    material.customProgramCacheKey = () => baseCacheKey() + '/surface-weather';
    material.needsUpdate = true;
  }

  return (world: World, wallSeconds: number) => {
    const key = `${world.weather}/${Math.round(world.climate.snowpack)}/${Math.round(world.ecology.moisture)}`;
    if (key === lastKey && wallSeconds < nextUpdate) return;
    lastKey = key;
    nextUpdate = wallSeconds + .65;
    const precipitation = world.weather === 'rain' || world.weather === 'storm' || world.weather === 'sleet';
    const soilWater = world.ecology.moisture;
    const snowCoverage = 1 - Math.exp(-world.climate.snowpack / 14);
    for (const field of fields) {
      const area = localClimateAt(world, field.x, field.z);
      const retention = 1 - MathUtils.smoothstep(area.temperature, -1, 10);
      field.snow.value = snowCoverage * retention;
      const humidity = (area.humidity - world.atmosphere.humidity) * .35;
      field.wet.value = MathUtils.clamp(Math.max(precipitation ? .36 : 0, (soilWater + humidity - 61) / 39), 0, 1);
    }
  };
}
