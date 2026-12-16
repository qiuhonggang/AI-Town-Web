import { Vector3 } from 'three';
import type { OrthographicCamera } from 'three';
import { ACTION_NAMES, worldHour } from './contracts';
import type { Actor, ResidentMessage, World } from './contracts';
import type { ActorRenderer } from './sprites';
import './resident-bubbles.css';

type BubbleKind = 'action' | 'result' | 'speech' | 'distress';

interface BubbleContent {
  kind: BubbleKind;
  text: string;
}

interface BubbleNode {
  root: HTMLDivElement;
  label: HTMLSpanElement;
  visible: boolean;
}

interface Candidate {
  id: string;
  content: BubbleContent;
  x: number;
  y: number;
  width: number;
  height: number;
  priority: number;
}

function isRecent(message: ResidentMessage | undefined, now: number, duration: number): message is ResidentMessage {
  return Boolean(message && now >= message.at && now - message.at <= duration);
}

function limit(text: string, size: number) {
  const chars = Array.from(text.trim());
  return chars.length > size ? chars.slice(0, size - 1).join('') + '…' : chars.join('');
}

function contentFor(actor: Actor, now: number, pace: number): BubbleContent {
  if (isRecent(actor.speech, now, .76 * pace)) {
    return { kind: 'speech', text: limit(actor.speech.text, 28) };
  }
  if (isRecent(actor.lastActionResult, now, .44 * pace)) {
    return { kind: 'result', text: limit(actor.lastActionResult.text, 21) };
  }
  if ((actor.distress ?? 0) >= 65 && !actor.walking) return { kind: 'distress', text: '需要帮助' };
  if (actor.awaitingModel && !actor.action) return { kind: 'action', text: '等待决策' };
  if (actor.carrying) return { kind: 'action', text: '搬运物资回营' };
  if (!actor.action) return { kind: 'action', text: '观察周围' };
  const action = actor.action === 'craft' ? '制具' : ACTION_NAMES[actor.action];
  return { kind: 'action', text: actor.walking ? `去${action}` : `正在${action}` };
}

export function createResidentBubbles(stage: HTMLElement, sprites: ActorRenderer) {
  const layer = document.createElement('div');
  layer.className = 'resident-bubble-layer';
  layer.setAttribute('aria-hidden', 'true');
  stage.append(layer);

  const nodes = new Map<string, BubbleNode>();
  const up = new Vector3();
  const anchor = new Vector3();

  function bubble(id: string) {
    const existing = nodes.get(id);
    if (existing) return existing;
    const root = document.createElement('div');
    const label = document.createElement('span');
    root.className = 'resident-bubble';
    root.dataset.actorId = id;
    root.append(label);
    layer.append(root);
    const node = { root, label, visible: false };
    nodes.set(id, node);
    return node;
  }

  return (
    world: World,
    camera: OrthographicCamera,
    { width, height }: { width: number; height: number },
    selectedId: string | null,
    playSpeed: number,
    placing: boolean,
  ) => {
    const pixelsPerUnit = height * camera.zoom / (camera.top - camera.bottom);
    layer.hidden = placing || pixelsPerUnit < 10;
    if (layer.hidden) return;

    up.setFromMatrixColumn(camera.matrixWorld, 1);
    const now = worldHour(world.day, world.hour);
    const pace = Math.sqrt(Math.max(1, playSpeed));
    const narrow = width < 520;
    const maxWidth = narrow ? 132 : 164;
    const maxVisible = narrow ? 5 : 8;
    const candidates: Candidate[] = [];

    for (const actor of world.actors) {
      if (actor.kind !== 'resident' || !sprites.getBubbleAnchor(actor.id, up, anchor)) continue;
      if (actor.awaitingModel && !actor.action && (actor.distress ?? 0) < 65 && !actor.lastActionResult && actor.id !== selectedId) continue;
      anchor.project(camera);
      if (Math.abs(anchor.x) > 1 || Math.abs(anchor.y) > 1 || Math.abs(anchor.z) > 1) continue;
      const content = contentFor(actor, now, pace);
      const x = (anchor.x + 1) * width * .5;
      const y = (1 - anchor.y) * height * .5 - 5;
      const textWidth = Array.from(content.text).reduce((total, char) => total + (/[\x00-\x7F]/u.test(char) ? 7 : 12), 0);
      const bubbleWidth = Math.min(maxWidth, textWidth + 20);
      const bubbleHeight = textWidth + 20 > maxWidth ? 39 : 24;
      if (x < bubbleWidth / 2 + 7 || x > width - bubbleWidth / 2 - 7 || y < bubbleHeight + 7 || y > height - 14) continue;
      // Leave the minimap and camera controls clear in the lower corners.
      if (y > height - 133 && (x - bubbleWidth / 2 < 140 || x + bubbleWidth / 2 > width - 53)) continue;
      const priority = (actor.id === selectedId ? 100 : 0)
        + (content.kind === 'distress' ? 45 : content.kind === 'speech' ? 30 : content.kind === 'result' ? 15 : 0)
        + (nodes.get(actor.id)?.visible ? 3 : 0)
        - Math.abs(anchor.x) - Math.abs(anchor.y);
      candidates.push({ id: actor.id, content, x, y, width: bubbleWidth, height: bubbleHeight, priority });
    }

    candidates.sort((a, b) => b.priority - a.priority);
    const visible: Candidate[] = [];
    for (const candidate of candidates) {
      if (visible.some(other =>
        Math.abs(candidate.x - other.x) < (candidate.width + other.width) * .5 + 5
        && candidate.y - candidate.height < other.y + 8
        && other.y - other.height < candidate.y + 8)) continue;

      const { id, content, x, y } = candidate;
      const node = bubble(id);
      if (node.label.textContent !== content.text) node.label.textContent = content.text;
      if (node.root.dataset.kind !== content.kind) node.root.dataset.kind = content.kind;
      node.root.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0) translate(-50%,-100%)`;
      node.root.hidden = false;
      node.visible = true;
      visible.push(candidate);
      if (visible.length >= maxVisible) break;
    }

    for (const [id, node] of nodes) {
      if (visible.some(candidate => candidate.id === id)) continue;
      node.root.hidden = true;
      node.visible = false;
    }
  };
}
