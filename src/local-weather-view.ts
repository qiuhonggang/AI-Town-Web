import type { World } from './contracts';
import { localClimateAt } from './simulation-weather';
import { BIOME_NAMES } from './world-layout';
import './local-weather-view.css';

const rounded = (value: number) => Math.round(value);

export function createLocalWeatherView(stage: HTMLElement) {
  const panel = document.createElement('div');
  panel.className = 'local-weather';
  panel.hidden = true;
  panel.setAttribute('aria-label', '当前位置的环境');
  const place = document.createElement('strong');
  const measurements = document.createElement('span');
  panel.append(place, measurements);
  stage.append(panel);

  return (world: World, x: number, z: number, show: boolean) => {
    panel.hidden = !show;
    if (!show) return;
    const area = localClimateAt(world, x, z);
    const biome = BIOME_NAMES[area.biome];
    const temperature = rounded(area.temperature) + '°';
    const humidity = rounded(area.humidity) + '%';
    const wind = rounded(area.windSpeed) + ' km/h';
    const summary = `${temperature} · 湿度 ${humidity}`;
    if (panel.dataset.biome !== area.biome) panel.dataset.biome = area.biome;
    if (place.textContent !== biome) place.textContent = biome;
    if (measurements.textContent !== summary) measurements.textContent = summary;
    const detail = `${biome}，气温 ${temperature}，湿度 ${humidity}，风速 ${wind}，能见度 ${rounded(area.visibility)}%`;
    if (panel.title !== detail) panel.title = detail;
  };
}
