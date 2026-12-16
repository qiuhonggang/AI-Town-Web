import { constants } from 'node:fs';
import { closeSync, fstatSync, openSync, readFileSync, realpathSync } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';

const defaultBaseUrl = 'https://api.deepseek.com';
const defaultModel = 'deepseek-flash';
const maxSettingsBytes = 8192;
const testTimeoutMs = 15_000;
const configurationPath = '/api/model/config';
const testPath = '/api/model/test';

function isLoopbackHost(hostname) {
  return hostname === 'localhost' || hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(hostname);
}

function isLocalRequest(request) {
  const address = request.socket.remoteAddress?.replace(/^::ffff:/,'');
  if (!address || address !== '::1' && !isLoopbackHost(address)) return false;
  try {
    const host = new URL(`http://${request.headers.host ?? ''}`);
    return isLoopbackHost(host.hostname) && !host.username && !host.password
      && !host.search && !host.hash && host.pathname === '/';
  } catch {
    return false;
  }
}

function normalizeBaseUrl(input) {
  if (typeof input !== 'string' || !input.trim() || input.length > 750) return null;
  // Disallow even empty query or fragment markers. Credentials never go into URL components.
  if (/[?#]/.test(input)) return null;
  try {
    const url = new URL(input.trim());
    const local = isLoopbackHost(url.hostname);
    if (url.username || url.password || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) return null;
    const path = url.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
    return { baseUrl: url.origin + path, local, deepseek: url.hostname === 'api.deepseek.com' };
  } catch {
    return null;
  }
}

function validApiKey(value) {
  return typeof value === 'string' && value.length <= 4096 && /^[!-~]*$/.test(value);
}

function normalizeModel(input) {
  return typeof input === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:/@+-]{0,127}$/.test(input.trim())
    ? input.trim() : null;
}

function makeConfiguration(address, model, key, source, preference) {
  const format = address.deepseek ? 'json' : preference === 'schema' || preference === 'plain'
    ? preference : address.local ? 'schema' : 'plain';
  return { ...address, endpoint: address.baseUrl + '/chat/completions', model, key, source, format,
    enabled: source !== 'default' && (address.local || Boolean(key)) };
}

function inside(file, directory) {
  const path = relative(directory, file);
  return path === '' || path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

function realParent(file) {
  try { return resolve(realpathSync(dirname(file)), basename(file)); }
  catch { return file; }
}

function privateSettingsPath(override) {
  const fallback = resolve(process.cwd(), '.model-settings.json');
  if (typeof override !== 'string' || !isAbsolute(override)) return fallback;
  const proposed = resolve(override);
  for (const directory of ['public','dist'].map(name => resolve(process.cwd(), name))) {
    if (inside(proposed,directory) || inside(realParent(proposed),realParent(directory))) return fallback;
    try {
      if (inside(realParent(proposed),realpathSync(directory))) return fallback;
    } catch { /* A static directory that doesn't exist cannot have a symlink target. */ }
  }
  return proposed;
}

function loadFile(file) {
  let handle;
  try {
    handle = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const metadata = fstatSync(handle);
    if (!metadata.isFile() || metadata.size > maxSettingsBytes) return { available: false };
    return { available: true, data: JSON.parse(readFileSync(handle,'utf8')) };
  } catch (error) {
    return { available: false, missing: error?.code === 'ENOENT' };
  } finally {
    if (handle !== undefined) closeSync(handle);
  }
}

export function modelResponseOptions(config, schema) {
  if (config.deepseek) return { thinking: { type: 'disabled' }, response_format: { type: 'json_object' } };
  return config.format === 'schema' ? { response_format: schema } : {};
}

export function createModelSettings(env, { readIncomingJson, writeJson, validOrigin, readModelJson,
  file: proposedFile = env.AI_TOWN_MODEL_SETTINGS_PATH, fetchModel = fetch } = {}) {
  const file = privateSettingsPath(proposedFile);
  const preference = env.AI_TOWN_MODEL_FORMAT?.trim();
  const defaultAddress = normalizeBaseUrl(defaultBaseUrl);
  const environmentalAddress = normalizeBaseUrl(env.AI_TOWN_MODEL_BASE_URL);
  const environmentalModel = normalizeModel(env.AI_TOWN_MODEL_NAME);
  const suppliedKey = env.AI_TOWN_MODEL_API_KEY;
  const environmentalKey = typeof suppliedKey === 'string' && validApiKey(suppliedKey.trim()) ? suppliedKey.trim() : '';
  const environmental = environmentalAddress && environmentalModel
    ? makeConfiguration(environmentalAddress, environmentalModel, environmentalKey, 'environment', preference)
    : null;
  const defaults = makeConfiguration(defaultAddress, defaultModel, '', 'default', preference);
  let lastWrite = Promise.resolve();

  function current() {
    const record = loadFile(file);
    if (record.missing) return environmental ?? defaults;
    const source = 'settings';
    const data = record.data;
    const address = normalizeBaseUrl(data?.baseUrl);
    const model = normalizeModel(data?.model);
    if (!record.available || !address || !model || !validApiKey(data.apiKey)) {
      return { ...defaults, source };
    }
    return makeConfiguration(address, model, data.apiKey, source, preference);
  }

  function publicSettings(config) {
    return { baseUrl:config.baseUrl, model:config.model, hasKey:Boolean(config.key), source:config.source };
  }

  function draft(value, previous) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { error: '请填写接口地址和模型名称。' };
    }
    const address = normalizeBaseUrl(value.baseUrl);
    if (!address) return { error:'请输入 HTTPS 接口地址。本机接口支持 HTTP。地址内不能包含凭据、查询参数或锚点。' };
    const model = normalizeModel(value.model);
    if (!model) return { error:'模型名称为空或格式有误。' };
    if (value.apiKey !== undefined && typeof value.apiKey !== 'string') return { error:'API Key 格式有误。' };
    const key = value.apiKey !== undefined ? value.apiKey.trim()
      : previous.baseUrl === address.baseUrl ? previous.key : '';
    if (!validApiKey(key)) return { error:'API Key 格式有误，请重新检查。' };
    return { config:makeConfiguration(address, model, key, 'settings', preference) };
  }

  async function save(body, response) {
    const task = lastWrite.then(async () => {
      const { config, error } = draft(body, current());
      if (error) return writeJson(response, 400, { message:error });
      const fileBody = JSON.stringify({ baseUrl:config.baseUrl, model:config.model, apiKey:config.key });
      const temporary = `${file}.${randomUUID()}.tmp`;
      let ownsTemporary = false;
      try {
        const handle = await open(temporary,'wx',0o600);
        ownsTemporary = true;
        try {
          await handle.writeFile(fileBody);
          await handle.sync();
        } finally {
          await handle.close();
        }
        await rename(temporary, file);
        ownsTemporary = false;
      } catch {
        if (ownsTemporary) await rm(temporary, { force:true }).catch(() => {});
        return writeJson(response, 500, { message:'设置未保存，请检查项目目录权限。' });
      }
      return writeJson(response, 200, publicSettings(config));
    });
    lastWrite = task.catch(() => {});
    return task;
  }

  async function test(body, response) {
    const { config, error } = draft(body, current());
    if (error) return writeJson(response, 400, { ok:false, message:error });
    if (!config.enabled) return writeJson(response, 200, { ok:false, message:'这个接口需要 API Key 才能测试。' });
    const controller = new AbortController();
    const cancel = () => controller.abort();
    response.once('close', cancel);
    try {
      const headers = { 'Content-Type':'application/json' };
      if (config.key) headers.Authorization = `Bearer ${config.key}`;
      const messages = [
        { role:'system', content:'Respond in JSON only. Return exactly {"ok":true}.' },
        { role:'user', content:'This is a connection check. Return the JSON object.' },
      ];
      const schema = { type:'json_schema', json_schema:{ name:'connection_check', strict:true,
        schema:{ type:'object', properties:{ ok:{type:'boolean'} }, required:['ok'], additionalProperties:false } } };
      const res = await fetchModel(config.endpoint, {
        method:'POST', headers, redirect:'error',
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(testTimeoutMs)]),
        body:JSON.stringify({ model:config.model, messages, max_tokens:48, temperature:0,
          ...modelResponseOptions(config,schema) }),
      });
      if (!res.ok) {
        void res.body?.cancel().catch(() => {});
        const message = res.status === 401 || res.status === 403 ? '认证未通过，请检查 API Key 或模型权限。'
          : res.status === 404 ? '接口或模型未找到，请核对地址和模型名称。'
          : res.status === 429 ? '模型接口当前请求受限，请稍后重试。'
          : '模型接口未接受测试请求，请检查配置。';
        return writeJson(response,200,{ok:false,message});
      }
      const data = await readModelJson(res);
      const content = data?.choices?.[0]?.message?.content;
      try {
        if (typeof content === 'string' && JSON.parse(content.trim().replace(/^\x60\x60\x60(?:json)?\s*([\s\S]+?)\s*\x60\x60\x60$/i,'$1'))?.ok === true) {
          return writeJson(response,200,{ok:true,message:'连接成功，模型返回了结构化响应。'});
        }
      } catch { /* Report a generic failure without returning provider output. */ }
      return writeJson(response,200,{ok:false,message:'模型有响应，请检查是否支持游戏所需的 JSON 输出。'});
    } catch (error) {
      return writeJson(response,200,{ok:false,message:error?.name === 'TimeoutError'
        ? '连接测试超时，请确认接口可访问后重试。'
        : '无法连接模型接口，请确认地址和网络。'});
    } finally {
      response.off('close',cancel);
    }
  }

  function handle(request, response, path) {
    if (!isLocalRequest(request) || !validOrigin(request)) {
      return writeJson(response,403,{ ok:false,message:'模型设置只在本机和同源页面可用。' });
    }
    if (path === configurationPath && request.method === 'GET') return writeJson(response,200,publicSettings(current()));
    if (request.method !== 'POST') return writeJson(response,405,{ok:false,message:'该请求方式不可用。'});
    if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
      return writeJson(response,415,{ok:false,message:'请用 JSON 发送模型设置。'});
    }
    return void (async () => {
      let body;
      try { body = await readIncomingJson(request); }
      catch (status) {
        return writeJson(response,status,{ok:false,message:status === 413 ? '设置内容过长。' : '设置格式有误。'});
      }
      if (path === testPath) return test(body,response);
      return save(body,response);
    })().catch(() => writeJson(response,500,{ok:false,message:'模型设置暂不可用。'}));
  }

  return { current, handle, handles:path => path === configurationPath || path === testPath };
}
