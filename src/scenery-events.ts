import type * as THREE from 'three';
import type { World } from './contracts';
import type { TribeId } from './world-systems';
import { makeDisasterEffect } from './scenery-event-disasters';
import { makeRemoteTribe } from './scenery-event-tribes';
import { TRIBE_SITES } from './world-layout';

export function createWorldEvents(scene: THREE.Scene) {
  const disasters = new Map<string, ReturnType<typeof makeDisasterEffect>>();
  const settlements = new Map<TribeId, ReturnType<typeof makeRemoteTribe>>();
  return {
    update(world: World, elapsed: number): void {
      const daylight = .22 + .78 * Math.max(0, Math.sin((world.hour - 5.4) * Math.PI / 13.8));
      const wet = world.weather === 'rain' || world.weather === 'storm' || world.weather === 'snow' || world.weather === 'blizzard' || world.weather === 'sleet';
      for (const tribe of world.tribes ?? []) {
        if (tribe.id === 'moss') continue; // The founding settlement is rendered by the main scenery.
        let camp = settlements.get(tribe.id);
        if (!camp) {
          const site = TRIBE_SITES.find(entry => entry.id === tribe.id);
          if (!site) continue;
          camp = makeRemoteTribe(site);
          settlements.set(tribe.id,camp);
          scene.add(camp.root);
        }
        camp.update(tribe, elapsed, daylight, wet);
      }
      const visible = new Set<string>();
      for (const zone of world.disasters ?? []) {
        if (zone.phase === 'resolved') continue;
        visible.add(zone.id);
        let effect = disasters.get(zone.id);
        if (!effect) {
          effect = makeDisasterEffect(zone);
          disasters.set(zone.id, effect);
          scene.add(effect.root);
        }
        effect.update(zone, elapsed);
      }
      for (const [id, effect] of disasters) {
        if (visible.has(id)) continue;
        scene.remove(effect.root);
        effect.dispose();
        disasters.delete(id);
      }
    },
  };
}
