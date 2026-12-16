import './model-settings.css';

type Preset = 'deepseek' | 'ollama' | 'custom';

const PRESETS = {
  deepseek: { baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash' },
  ollama: { baseUrl: 'http://127.0.0.1:11435/v1', model: 'qwen2.5:1.5b' },
} as const;

interface PublicModelConfig {
  baseUrl: string;
  model: string;
  hasKey: boolean;
  source: 'settings' | 'environment' | 'default';
}

interface ModelConfigInput {
  baseUrl: string;
  model: string;
  apiKey?: string;
}

type Notice = 'neutral' | 'success' | 'error';

function readConfig(value: unknown): PublicModelConfig | undefined {
  if (typeof value !== 'object' || value === null) return;
  const { baseUrl, model, hasKey, source } = value as Partial<PublicModelConfig>;
  if (typeof baseUrl !== 'string' || typeof model !== 'string' || typeof hasKey !== 'boolean'
    || !['settings', 'environment', 'default'].includes(source ?? '')) return;
  return { baseUrl, model, hasKey, source: source as PublicModelConfig['source'] };
}

function canonicalAddress(address: string): string {
  try {
    return new URL(address).href.replace(/\/+$/, '');
  } catch {
    return address.trim().replace(/\/+$/, '');
  }
}

function identifyPreset(baseUrl: string, model: string): Preset {
  for (const preset of ['deepseek', 'ollama'] as const) {
    if (canonicalAddress(baseUrl) === PRESETS[preset].baseUrl && model === PRESETS[preset].model) return preset;
  }
  return 'custom';
}

function safeNotice(body: unknown, fallback: string, secret?: string): string {
  const message = (body as { message?: unknown } | null)?.message;
  if (typeof message !== 'string' || !message.trim()) return fallback;
  const clean = secret ? message.split(secret).join('••••') : message;
  return clean.slice(0, 360);
}

export function createModelSettings(onSaved: () => void) {
  const dialog = document.createElement('dialog');
  dialog.className = 'model-settings';
  dialog.setAttribute('aria-labelledby', 'model-settings-title');
  dialog.innerHTML = `
    <form autocomplete="off" class="model-form">
      <header class="model-settings-header">
        <div><h2 id="model-settings-title">模型设置</h2><p>选择为居民作出决策的大模型服务。</p></div>
        <button type="button" class="menu-close" data-model-close aria-label="关闭模型设置">×</button>
      </header>

      <fieldset id="model-setting-fields">
        <legend class="model-settings-visually-hidden">模型接口接入</legend>
        <div class="model-preset-row" role="group" aria-label="服务预设">
          <button type="button" data-model-preset="deepseek" aria-pressed="true">DeepSeek Flash</button>
          <button type="button" data-model-preset="ollama" aria-pressed="false">本机 Ollama</button>
          <button type="button" data-model-preset="custom" aria-pressed="false">自定义</button>
        </div>
        <label class="model-field"><span>接口地址</span>
          <input name="baseUrl" type="url" placeholder="https://api.deepseek.com" required maxlength="500" autocapitalize="off" spellcheck="false">
        </label>
        <label class="model-field"><span>模型名称</span>
          <input name="model" type="text" placeholder="deepseek-flash" required maxlength="200" spellcheck="false" autocapitalize="off">
        </label>
        <label class="model-field"><span>API Key</span>
          <input name="apiKey" type="password" maxlength="2048" placeholder="按服务商要求填写" aria-describedby="model-key-hint" autocomplete="off" spellcheck="false" autocapitalize="off">
        </label>
        <p id="model-key-hint" class="model-key-hint"></p>
        <label class="model-key-remove" hidden><input name="removeKey" type="checkbox">移除此地址的已配置密钥</label>
      </fieldset>

      <div class="model-settings-feedback">
        <p class="model-settings-status" role="status" aria-live="polite"></p>
      </div>
      <footer class="model-settings-footer">
        <button type="button" data-model-test>测试连接</button>
        <button type="submit" data-model-save>保存并使用</button>
      </footer>
    </form>`;
  document.body.append(dialog);

  const get = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const form = get<HTMLFormElement>('form');
  const fields = get<HTMLFieldSetElement>('fieldset');
  const url = get<HTMLInputElement>('input[name=baseUrl]');
  const model = get<HTMLInputElement>('input[name=model]');
  const key = get<HTMLInputElement>('input[name=apiKey]');
  const remove = get<HTMLInputElement>('input[name=removeKey]');
  const removeRow = get<HTMLLabelElement>('.model-key-remove');
  const hint = get<HTMLElement>('#model-key-hint');
  const feedback = get<HTMLElement>('.model-settings-status');
  const test = get<HTMLButtonElement>('[data-model-test]');
  const save = get<HTMLButtonElement>('[data-model-save]');
  const presets = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-model-preset]'));
  let current: PublicModelConfig | undefined;
  let active: AbortController | undefined;
  let preset: Preset = 'deepseek';
  let draftKeyAddress = '';

  function notice(text: string, tone: Notice = 'neutral') {
    feedback.textContent = text;
    feedback.dataset.tone = tone;
  }

  function busy(value: boolean) {
    fields.disabled = value;
    test.disabled = value;
    save.disabled = value;
    dialog.setAttribute('aria-busy', String(value));
  }

  function updateFields() {
    const storedHere = Boolean(current?.hasKey && canonicalAddress(current.baseUrl) === canonicalAddress(url.value));
    for (const button of presets) button.setAttribute('aria-pressed', String(button.dataset.modelPreset === preset));
    removeRow.hidden = !storedHere;
    if (!storedHere) remove.checked = false;
    key.placeholder = storedHere ? '已配置 · 留空继续使用' : '按服务商要求填写';
    hint.textContent = storedHere ? '密钥保留在本地服务中。填写新密钥即可替换。'
      : preset === 'deepseek' ? 'DeepSeek 需要 API Key。密钥只由本地服务保存。'
      : '本机 Ollama 通常无需密钥。其他服务按要求填写。';
  }

  function choosePreset(next: Preset) {
    if (next !== 'custom') {
      const selection = PRESETS[next];
      if (canonicalAddress(url.value) !== selection.baseUrl) key.value = '';
      remove.checked = false;
      url.value = selection.baseUrl;
      model.value = selection.model;
    }
    preset = next;
    updateFields();
  }

  function configInput(): ModelConfigInput | undefined {
    if (!form.reportValidity()) return;
    const baseUrl = url.value.trim();
    const name = model.value.trim();
    try {
      const parsed = new URL(baseUrl);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
        notice('请输入 HTTP 或 HTTPS 接口地址，地址中请勿嵌入账号与密码。', 'error');
        return;
      }
    } catch {
      notice('请输入完整的模型接口地址。', 'error');
      return;
    }
    if (!name) {
      notice('请填写实际模型名称。', 'error');
      return;
    }
    const input: ModelConfigInput = { baseUrl, model: name };
    const secret = key.value.trim();
    if (secret) input.apiKey = secret;
    else if (remove.checked && !removeRow.hidden) input.apiKey = '';
    return input;
  }

  async function loadConfig() {
    const controller = new AbortController();
    active = controller;
    busy(true);
    notice('正在读取当前配置…');
    try {
      const response = await fetch('/api/model/config', {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('读取设置失败');
      const data = readConfig(await response.json());
      if (!data) throw new Error('配置格式错误');
      if (active !== controller) return;
      current = data;
      url.value = data.baseUrl || PRESETS.deepseek.baseUrl;
      model.value = data.model || PRESETS.deepseek.model;
      preset = identifyPreset(url.value, model.value);
      updateFields();
      notice(data.source === 'environment' ? '当前读取本机已有的环境配置。' : '');
    } catch {
      if (active === controller) notice('无法读取当前配置，请确认本地服务已启动。', 'error');
    } finally {
      if (active === controller) {
        active = undefined;
        busy(false);
      }
    }
  }

  async function submit(operation: 'test' | 'save') {
    if (active) return;
    const input = configInput();
    if (!input) return;
    const controller = new AbortController();
    active = controller;
    busy(true);
    notice(operation === 'test' ? '正在请求模型返回一条测试消息…' : '正在保存模型配置…');
    try {
      const response = await fetch(operation === 'test' ? '/api/model/test' : '/api/model/config', {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(operation === 'test' ? 19000 : 8000)]),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const body = await response.json().catch(() => null);
      if (active !== controller) return;
      if (operation === 'test') {
        const ok = response.ok && body?.ok === true;
        const fallback = ok ? '连接成功，模型已正常响应。' : response.ok
          ? '模型没有正常返回测试消息，请检查模型名称。'
          : `连接失败（HTTP ${response.status}）。请检查地址、模型名和密钥。`;
        notice(safeNotice(body, fallback, input.apiKey), ok ? 'success' : 'error');
        return;
      }
      const config = readConfig(body);
      if (!response.ok || !config) {
        notice(safeNotice(body, '保存失败，请检查配置或重试。', input.apiKey), 'error');
        return;
      }
      current = config;
      close();
      onSaved();
    } catch (error) {
      if (active !== controller) return;
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      notice(timedOut ? '等待超时，请检查模型服务后重试。' : '无法完成请求，请确认本地服务可用。', 'error');
    } finally {
      if (active === controller) {
        active = undefined;
        busy(false);
      }
    }
  }

  function discardInputs() {
    active?.abort();
    active = undefined;
    key.value = '';
    draftKeyAddress = '';
    remove.checked = false;
    busy(false);
  }

  function close() {
    discardInputs();
    dialog.close();
  }

  dialog.addEventListener('close', () => {
    if (!dialog.open) discardInputs();
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  get('[data-model-close]').addEventListener('click', close);
  test.addEventListener('click', () => void submit('test'));
  form.addEventListener('submit', event => {
    event.preventDefault();
    void submit('save');
  });
  for (const button of presets) {
    button.addEventListener('click', () => choosePreset(button.dataset.modelPreset as Preset));
  }
  for (const field of [url, model]) {
    field.addEventListener('input', () => {
      if (field === url && key.value && draftKeyAddress !== canonicalAddress(url.value)) {
        key.value = '';
        draftKeyAddress = '';
        notice('接口地址已更改，请重新填写该服务的密钥。');
      }
      preset = identifyPreset(url.value, model.value);
      updateFields();
    });
  }
  key.addEventListener('input', () => {
    draftKeyAddress = key.value ? canonicalAddress(url.value) : '';
    if (key.value) remove.checked = false;
  });
  remove.addEventListener('change', () => {
    if (remove.checked) key.value = '';
  });

  function open() {
    if (dialog.open) return;
    current = undefined;
    choosePreset('deepseek');
    dialog.showModal();
    void loadConfig();
  }

  return { open };
}
