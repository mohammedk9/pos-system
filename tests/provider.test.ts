import { afterEach, describe, expect, it, vi } from 'vitest';
import { configProblem, describeFetchError, describeHttpError, endpointOf, isConfigured } from '../src/ai/provider';
import { aiErrorText } from '../src/ai-actions';
import { DEFAULT_SETTINGS, mergeSettings, migrateAI, presetMatch, providerPreset } from '../src/store';
import type { AIConfig } from '../src/store';

const cfg = (patch: Partial<AIConfig>): AIConfig => ({
  provider: 'ollama',
  endpoint: 'http://localhost:11434',
  model: 'llama3.2',
  key: '',
  temperature: 0.4,
  ...patch,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('provider presets', () => {
  it('off falls back to the ollama preset', () => {
    expect(providerPreset('off')).toEqual({ endpoint: 'http://localhost:11434', model: 'llama3.2' });
  });

  it('each cloud provider has its own base and model example', () => {
    expect(providerPreset('openai').endpoint).toBe('https://api.openai.com');
    expect(providerPreset('claude').endpoint).toBe('https://api.anthropic.com');
    expect(providerPreset('openrouter').endpoint).toBe('https://openrouter.ai');
    expect(providerPreset('openrouter').model).toContain('/');
  });

  it('presetMatch flags untouched defaults only', () => {
    expect(presetMatch('http://localhost:11434', 'llama3.2')).toEqual({ endpoint: true, model: true });
    expect(presetMatch('https://openrouter.ai/', 'openai/gpt-4o-mini')).toEqual({ endpoint: true, model: true });
    expect(presetMatch('http://192.168.1.20:11434', 'mistral')).toEqual({ endpoint: false, model: false });
    expect(presetMatch('', '')).toEqual({ endpoint: false, model: false });
  });
});

describe('migrateAI (settings migration)', () => {
  it('repairs a cloud provider stuck on the ollama defaults', () => {
    const ai = migrateAI({ provider: 'openrouter', endpoint: 'http://localhost:11434', model: 'llama3.2', key: 'sk-or-x', temperature: 0.4 });
    expect(ai.endpoint).toBe('https://openrouter.ai');
    expect(ai.model).toBe('openai/gpt-4o-mini');
    expect(ai.key).toBe('sk-or-x'); // المفتاح يُحفظ كما هو
  });

  it('keeps user-customized endpoint and model', () => {
    const ai = migrateAI({ provider: 'openai', endpoint: 'https://proxy.example.com', model: 'my-fine-tune', key: 'k', temperature: 0.4 });
    expect(ai.endpoint).toBe('https://proxy.example.com');
    expect(ai.model).toBe('my-fine-tune');
  });

  it('keeps ollama defaults untouched', () => {
    const ai = migrateAI({ provider: 'ollama', endpoint: 'http://localhost:11434', model: 'llama3.2', key: '', temperature: 0.4 });
    expect(ai.endpoint).toBe('http://localhost:11434');
    expect(ai.model).toBe('llama3.2');
  });

  it('mergeSettings applies the migration', () => {
    const s = mergeSettings({ ai: { provider: 'openai', endpoint: 'http://localhost:11434', model: 'llama3.2', key: 'sk-x', temperature: 0.4 } });
    expect(s.ai.endpoint).toBe('https://api.openai.com');
    expect(s.ai.model).toBe('gpt-4o-mini');
    expect(s.ai.key).toBe('sk-x');
  });

  it('defaults stay off + local ollama', () => {
    expect(DEFAULT_SETTINGS.ai.provider).toBe('off');
    expect(DEFAULT_SETTINGS.ai.endpoint).toBe('http://localhost:11434');
  });

describe('endpointOf (URL building)', () => {
  it('appends the right path per provider', () => {
    expect(endpointOf(cfg({ provider: 'ollama' }))).toBe('http://localhost:11434/api/chat');
    expect(endpointOf(cfg({ provider: 'openai', endpoint: 'https://api.openai.com', model: 'gpt-4o-mini' }))).toBe('https://api.openai.com/v1/chat/completions');
    expect(endpointOf(cfg({ provider: 'claude', endpoint: 'https://api.anthropic.com', model: 'claude-sonnet-4-5' }))).toBe('https://api.anthropic.com/v1/messages');
    expect(endpointOf(cfg({ provider: 'openrouter', endpoint: 'https://openrouter.ai', model: 'openai/gpt-4o-mini' }))).toBe('https://openrouter.ai/api/v1/chat/completions');
  });

  it('strips a pasted full URL or documented API base (no duplicated path)', () => {
    expect(endpointOf(cfg({ provider: 'openrouter', endpoint: 'https://openrouter.ai/api/v1/chat/completions' }))).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(endpointOf(cfg({ provider: 'openrouter', endpoint: 'https://openrouter.ai/api/v1/' }))).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(endpointOf(cfg({ provider: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions' }))).toBe('https://api.openai.com/v1/chat/completions');
    expect(endpointOf(cfg({ provider: 'claude', endpoint: 'https://api.anthropic.com/v1/' }))).toBe('https://api.anthropic.com/v1/messages');
  });

  it('falls back to the provider preset when the endpoint is empty', () => {
    expect(endpointOf(cfg({ provider: 'openrouter', endpoint: '' }))).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(endpointOf(cfg({ provider: 'ollama', endpoint: '' }))).toBe('http://localhost:11434/api/chat');
  });

  it('custom uses the entered URL as-is', () => {
    expect(endpointOf(cfg({ provider: 'custom', endpoint: 'http://localhost:1234/v1/chat/completions', model: 'local-model' }))).toBe('http://localhost:1234/v1/chat/completions');
    expect(endpointOf(cfg({ provider: 'custom', endpoint: '' }))).toBe('');
  });

  it('adds a missing scheme (localhost → http, remote → https)', () => {
    expect(endpointOf(cfg({ provider: 'ollama', endpoint: 'localhost:11434' }))).toBe('http://localhost:11434/api/chat');
    expect(endpointOf(cfg({ provider: 'openrouter', endpoint: 'openrouter.ai' }))).toBe('https://openrouter.ai/api/v1/chat/completions');
  });
});

describe('isConfigured / configProblem', () => {
  it('off and empty model are reported distinctly', () => {
    expect(configProblem(cfg({ provider: 'off' }))).toBe('off');
    expect(isConfigured(cfg({ provider: 'off' }))).toBe(false);
    expect(configProblem(cfg({ model: '  ' }))).toBe('model');
  });

  it('cloud providers require a key; ollama and custom do not', () => {
    expect(configProblem(cfg({ provider: 'openai', model: 'gpt-4o-mini' }))).toBe('key');
    expect(configProblem(cfg({ provider: 'openrouter', model: 'openai/gpt-4o-mini', key: 'sk-or-x' }))).toBeNull();
    expect(configProblem(cfg({ provider: 'ollama' }))).toBeNull();
    expect(configProblem(cfg({ provider: 'custom', endpoint: 'http://localhost:1234/v1/chat/completions', model: 'm' }))).toBeNull();
  });

  it('custom requires an endpoint', () => {
    expect(configProblem(cfg({ provider: 'custom', endpoint: ' ', model: 'm' }))).toBe('endpoint');
  });
});

});


describe('error codes', () => {
  it('describeHttpError embeds status and detail', () => {
    expect(describeHttpError(401, '{"error":"bad key"}')).toBe('http-401|{"error":"bad key"}');
    expect(describeHttpError(404, '  ')).toBe('http-404');
  });

  it('describeFetchError separates timeout from network', () => {
    expect(describeFetchError({ name: 'AbortError' })).toBe('timeout');
    expect(describeFetchError(new TypeError('Failed to fetch'))).toBe('network');
  });

  it('aiErrorText maps codes to readable messages', () => {
    expect(aiErrorText(new Error('http-401|{"error":"bad key"}'))).toContain('401');
    expect(aiErrorText(new Error('http-401|{"error":"bad key"}'))).toContain('bad key');
    expect(aiErrorText(new Error('http-404'))).toContain('404');
    expect(aiErrorText(new Error('network'))).toContain('CORS');
    expect(aiErrorText(new Error('timeout'))).toContain('60');
  });
});

describe('chat()', () => {
  it('sends the claude browser-access header', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({ content: [{ text: 'مرحباً' }] }),
      text: async () => '',
    }));
    vi.stubGlobal('fetch', fetchMock);
    const { chat } = await import('../src/ai/provider');
    const res = await chat(cfg({ provider: 'claude', endpoint: 'https://api.anthropic.com', model: 'claude-sonnet-4-5', key: 'sk-ant-x' }), [
      { role: 'system', content: 's' },
      { role: 'user', content: 'u' },
    ]);
    expect(res.text).toBe('مرحباً');
    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const init = call[1];
    const url = String(call[0]);
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect((init.headers as Record<string, string>)['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('sk-ant-x');
  });

  it('throws a coded error on HTTP failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({}),
      text: async () => '{"error":"Invalid API key"}',
    })));
    const { chat } = await import('../src/ai/provider');
    await expect(
      chat(cfg({ provider: 'openai', endpoint: 'https://api.openai.com', model: 'gpt-4o-mini', key: 'bad' }), [{ role: 'user', content: 'u' }]),
    ).rejects.toThrow('http-401');
  });

  it('throws network code when fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }));
    const { chat } = await import('../src/ai/provider');
    await expect(chat(cfg({}), [{ role: 'user', content: 'u' }])).rejects.toThrow('network');
  });
});
