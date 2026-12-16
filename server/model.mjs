import { decisionFormat, explicitlyReportedAction, mindMessages } from './prompts.mjs';
import { wildlifeContext, wildlifeFormat, wildlifeMessages } from './wildlife-prompts.mjs';
import { createModelSettings, modelResponseOptions } from './model-settings.mjs';

const maxRequestBytes = 12 * 1024;
// Resident requests include UTF-8 personal history, relationships and nearby observations.
const maxResidentRequestBytes = 32 * 1024;
const maxResponseBytes = 64 * 1024;
const modelDeadlineMs = 36_000;
const maxConcurrentDecisions = 2;
const knownActions = new Set([
  'farm', 'forage', 'wood', 'plant', 'build', 'rest', 'fish', 'craft',
  'evacuate', 'rescue', 'rebuild', 'trade', 'negotiate', 'contest',
  'drink', 'eat', 'cook', 'care', 'clean', 'bond', 'family', 'child', 'collect', 'settle',
]);
const youngChildActions = new Set(['eat', 'drink', 'rest', 'evacuate', 'bond']);
const olderChildActions = new Set([...youngChildActions, 'forage', 'plant']);
const adolescentActions = new Set([...olderChildActions, 'farm', 'craft', 'cook', 'clean', 'care']);
const adultChoices = new Set(['family', 'child', 'settle']);
const contactActions = new Set(['bond', 'family', 'child']);
const knownWeather = new Set([
  'clear', 'rain', 'drought', 'fog', 'storm', 'snow', 'overcast', 'wind', 'heatwave', 'cold', 'sleet', 'dust', 'blizzard',
]);
const knownEras = new Set(['camp', 'clan', 'village', 'town']);

function writeJson(response, status, payload) {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(payload));
}

function readIncomingJson(request, limit = maxRequestBytes) {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > limit) {
        if (chunks.length) chunks.length = 0;
        reject(413);
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (bytes > limit) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(400);
      }
    });
    request.on('error', () => reject(400));
    request.on('aborted', () => reject(400));
  });
}

async function readModelJson(response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty model response');
  const decoder = new TextDecoder();
  let raw = '';
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(raw + decoder.decode());
      bytes += value.byteLength;
      if (bytes > maxResponseBytes) throw new Error('Model response too large');
      raw += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

function validNumber(value, maximum = Number.MAX_SAFE_INTEGER) {
  return Number.isFinite(value) && value >= 0 && value <= maximum;
}

function allowedAtAge(action, age) {
  if (age === undefined) return knownActions.has(action) && !adultChoices.has(action);
  if (age < 6) return youngChildActions.has(action);
  if (age < 12) return olderChildActions.has(action);
  if (age < 18) return adolescentActions.has(action);
  return knownActions.has(action);
}

function decisionContext(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { actorId, name, role, hour, weather, food, wood, forest, moisture, energy, memory, actions,
    era, temperature, humidity, airQuality, ecosystem, settlement, conditions, diplomacy,
    health, skills, environment, knowledge, age, life, opportunities, socialNeeds, proposal, contacts } = value;
  if (typeof name !== 'string' || !name.trim() || name.length > 64
    || typeof role !== 'string' || role.length > 120
    || typeof memory !== 'string' || memory.length > 2048
    || !knownWeather.has(weather)
    || !validNumber(hour, 24)
    || !validNumber(food) || !validNumber(wood)
    || !validNumber(forest, 100) || !validNumber(moisture, 100) || !validNumber(energy, 100)
    || !Array.isArray(actions) || !actions.length || actions.length > knownActions.size
    || (age !== undefined && !validNumber(age, 150))
    || !actions.every(action => allowedAtAge(action, age))
    || (life !== undefined && (typeof life !== 'string' || life.length > 1550))
    || (opportunities !== undefined && (typeof opportunities !== 'string' || opportunities.length > 1300))
    || (proposal !== undefined && (!['family', 'child'].includes(proposal) || !actions.includes(proposal)))
    || (contacts !== undefined && (!contacts || typeof contacts !== 'object' || Array.isArray(contacts)
      || Object.entries(contacts).some(([action, person]) => !contactActions.has(action) || !actions.includes(action)
        || typeof person !== 'string' || !person.trim() || person.length > 64)))
    || (socialNeeds !== undefined && ['safety','social','belonging','purpose']
      .some(key => !validNumber(socialNeeds?.[key], 100)))
    || (actorId !== undefined && (typeof actorId !== 'string' || !/^[a-z0-9-]{1,60}$/i.test(actorId)))
    || (actorId?.startsWith('child-') && age === undefined)
    || (era !== undefined && !knownEras.has(era))
    || (temperature !== undefined && (!Number.isFinite(temperature) || temperature < -120 || temperature > 120))
    || (humidity !== undefined && !validNumber(humidity, 100))
    || (airQuality !== undefined && !validNumber(airQuality, 500))
    || (ecosystem !== undefined && (typeof ecosystem !== 'string' || ecosystem.length > 360))
    || [settlement, conditions, diplomacy].some(field =>
      field !== undefined && (typeof field !== 'string' || field.length > 320))
    || [health, skills, environment, knowledge].some(field =>
      field !== undefined && (typeof field !== 'string' || field.length > 420))) return null;
  return { actorId, name, role, hour, weather, food, wood, forest, moisture, energy,
    memory: memory.slice(-360), actions: [...new Set(actions)], era, temperature, humidity, airQuality, ecosystem,
    settlement, conditions, diplomacy, health, skills, environment, knowledge, age, life, opportunities, socialNeeds, proposal, contacts };
}

function limitLine(line, limit) {
  if (line.length <= limit) return line;
  const prefix = line.slice(0, limit - 1);
  const end = Math.max(prefix.lastIndexOf('。'), prefix.lastIndexOf('！'),
    prefix.lastIndexOf('？'), prefix.lastIndexOf('；'));
  return end >= 10 ? prefix.slice(0, end + 1) : prefix + '…';
}

// Small local models sometimes append instructions from the menu to their
// own explanation. Keep only their own sentences, including in speech bubbles.
function withoutMenuText(line) {
  return line.split(/(?<=[。！？])/u).filter(sentence => {
    const words = sentence.match(/[a-z]+/giu) || [];
    return !words.some(word => knownActions.has(word.toLowerCase()));
  }).join('').trim();
}

function parseDecision(content, allowed, canSpeak) {
  if (typeof content !== 'string') return null;
  try {
    const output = JSON.parse(content.trim().replace(/^\x60\x60\x60(?:json)?\s*([\s\S]+?)\s*\x60\x60\x60$/i, '$1'));
    if (!allowed.includes(output?.action) || typeof output?.reason !== 'string') return null;
    const reason = output.reason.replace(/[\t\r\n]+/g, ' ').trim();
    if (!reason) return null;
    const decision = { action: output.action, reason };
    if (canSpeak && typeof output.speech === 'string') {
      const line = output.speech.replace(/[\t\r\n]+/g, ' ').trim()
        .replace(/^(?:大家好|各位好)[，。！、,!\s]*/u, '')
        .replace(/^我(?:先去|去|先)(?:[，。！、,!\s]+|$)/u, '');
      const spokenAction = explicitlyReportedAction(line);
      if (line && (!spokenAction || spokenAction === decision.action)) decision.speech = line;
    }
    return decision;
  } catch {
    return null;
  }
}

// If the explanation disagrees with the chosen person or expresses refusal,
// ask the resident to decide again. Never silently substitute a new choice.
function residentCorrection(input, decision) {
  const { action, reason, speech = '' } = decision;
  const reported = explicitlyReportedAction(reason);
  if (reported && reported !== action) {
    return `所选行动是 ${action}，理由说要做 ${reported}。重新选择一项可用行动，理由只解释最终所选行动。`;
  }
  const explanation = reason + '。' + speech;
  const target = input.contacts?.[action];
  if (target && Object.values(input.contacts).some(name => name !== target && explanation.includes(name) && !target.includes(name))) {
    return `你选的 ${action} 对象是${target}。重新选择一项可用行动，理由与提醒只说该行动对应的人。`;
  }
  if (action === 'family' || action === 'child') {
    const unsure = /我(?:自己|现在|暂时|还|并)?(?:不愿意|不想(?!让|错过|辜负)|不同意|不答应)|没(?:有)?准备好|不太?确定是否愿意|还在犹豫|还没想好|正在考虑是否|需要时间思考/u;
    const answering = input.proposal === action;
    const agrees = /(?:我|^|[，。！])(?:自己|也|很|真心)?(?:愿意|同意|答应|接受|期待|(?:想|希望)能?[和与])/u;
    if (unsure.test(explanation) || (answering && !agrees.test(explanation))) {
      return '成家或共同养育孩子要有自己的明确意愿。如果还没想好，请选别的事。若已经决定，理由请明确表达自己的选择和缘由。';
    }
  }
  if (!withoutMenuText(reason)) {
    return '用自己的话说说你现在打算做什么，为什么想做这件事。理由和提醒中不说英文编号，也不要复述规则。';
  }
}

function validOrigin(request) {
  if (request.headers['sec-fetch-site'] === 'cross-site') return false;
  if (!request.headers.origin) return true;
  try {
    return new URL(request.headers.origin).host === request.headers.host;
  } catch {
    return false;
  }
}

export function modelMiddleware(env, settingsOptions = {}) {
  const settings = createModelSettings(env, { writeJson, readIncomingJson, validOrigin, readModelJson, ...settingsOptions });
  let inFlight = 0;
  return (request, response, next) => {
    const path = request.url?.split('?')[0];
    if (settings.handles(path)) return settings.handle(request, response, path);
    const wildlife = path === '/api/model/wildlife';
    if (path !== '/api/model/status' && path !== '/api/model/decision' && !wildlife) return next();
    if (!validOrigin(request)) return writeJson(response, 403, { error: 'forbidden' });
    const config = settings.current();
    if (path === '/api/model/status') {
      if (request.method !== 'GET') return writeJson(response, 405, { error: 'method' });
      return writeJson(response, 200, { enabled: config.enabled });
    }
    if (request.method !== 'POST') return writeJson(response, 405, { error: 'method' });
    if (!config.enabled) return writeJson(response, 503, { error: 'disabled' });
    if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
      return writeJson(response, 415, { error: 'content-type' });
    }
    if (inFlight >= maxConcurrentDecisions) return writeJson(response, 429, { error: 'busy' });
    inFlight += 1;
    void (async () => {
      let context;
      try {
        context = await readIncomingJson(request, wildlife ? maxRequestBytes : maxResidentRequestBytes);
      } catch (status) {
        writeJson(response, status, { error: status === 413 ? 'size' : 'json' });
        return;
      }
      const input = wildlife ? wildlifeContext(context, knownWeather) : decisionContext(context);
      if (!input) return writeJson(response, 400, { error: 'invalid-context' });
      const controller = new AbortController();
      const cancel = () => controller.abort();
      response.once('close', cancel);
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (config.key) headers.Authorization = `Bearer ${config.key}`;
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(modelDeadlineMs)]);
        const messages = wildlife ? wildlifeMessages(input) : mindMessages(input);
        if (config.deepseek) {
          const example = { action: 'ACTION_FROM_LIST', reason: '简短原因', ...(wildlife ? {} : { speech: '' }) };
          messages[0].content += '\nJSON 格式示例 ' + JSON.stringify(example) + '。按现场情况从列表选择行动编号。';
        }
        const format = wildlife ? wildlifeFormat(input.actions) : decisionFormat(input.actions);
        for (let attempt = 0; attempt < 2; attempt++) {
          const upstream = await fetch(config.endpoint, {
            method: 'POST',
            headers,
            redirect: 'error',
            signal,
            body: JSON.stringify({
              model: config.model,
              messages,
              ...modelResponseOptions(config, format),
              temperature: 0.36,
              max_tokens: 148,
            }),
          });
          if (!upstream.ok) {
            void upstream.body?.cancel().catch(() => {});
            return writeJson(response, 502, { error: 'model-unavailable' });
          }
          const data = await readModelJson(upstream);
          const content = data?.choices?.[0]?.message?.content;
          const decision = parseDecision(content, input.actions, !wildlife && (input.age === undefined || input.age >= 3));
          const correction = !wildlife && decision && residentCorrection(input, decision);
          if (decision && !correction) {
            decision.reason = wildlife ? decision.reason.slice(0, 72) : limitLine(withoutMenuText(decision.reason), 72);
            if (decision.speech) decision.speech = limitLine(withoutMenuText(decision.speech), 32);
            return writeJson(response, 200, decision);
          }
          if (attempt === 0) {
            if (decision) messages.push({ role: 'assistant', content: JSON.stringify(decision) });
            messages.push({ role: 'user', content: correction ||
              `请只返回 JSON 对象，包含 action 和 reason。action 只可从 ${input.actions.join('、')} 选择一项。` });
          }
        }
        return writeJson(response, 502, { error: 'invalid-decision' });
      } catch (error) {
        const timedOut = error?.name === 'TimeoutError';
        writeJson(response, timedOut ? 504 : 502, { error: timedOut ? 'timeout' : 'model-unavailable' });
      } finally {
        response.off('close', cancel);
      }
    })().finally(() => { inFlight -= 1; });
  };
}

export function createModelPlugin(env) {
  const middleware = modelMiddleware(env);
  return {
    name: 'ai-town-model',
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}
