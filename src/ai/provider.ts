import { AIConfig } from '../store';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface AIResult {
  text: string;
  model: string;
}

/** نقطة النهاية الفعلية لكل مزوّد */
export function endpointOf(cfg: AIConfig): string {
  const base = cfg.endpoint.trim().replace(/\/+$/, '');
  switch (cfg.provider) {
    case 'ollama':
      return `${base}/api/chat`;
    case 'claude':
      return `${base}/v1/messages`;
    case 'openai':
      return `${base}/v1/chat/completions`;
    case 'openrouter':
      return `${base}/api/v1/chat/completions`;
    default:
      return base;
  }
}

function headers(cfg: AIConfig): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cfg.provider === 'claude') {
    if (cfg.key.trim()) h['x-api-key'] = cfg.key.trim();
    h['anthropic-version'] = '2023-06-01';
    return h;
  }
  if (cfg.key.trim()) h.Authorization = `Bearer ${cfg.key.trim()}`;
  if (cfg.provider === 'openrouter') {
    h['HTTP-Referer'] = location.origin;
    h['X-Title'] = 'Cafe POS';
  }
  return h;
}

function body(cfg: AIConfig, messages: ChatMessage[], stream: boolean, json = false): string {
  if (cfg.provider === 'ollama') {
    const payload: Record<string, unknown> = { model: cfg.model, messages, stream, options: { temperature: cfg.temperature } };
    if (json) payload.format = 'json';
    return JSON.stringify(payload);
  }
  if (cfg.provider === 'claude') {
    // Anthropic: النظام منفصل، والرسائل الباقية فقط
    const system = messages.find((m) => m.role === 'system')?.content ?? '';
    const rest = messages.filter((m) => m.role !== 'system');
    return JSON.stringify({ model: cfg.model, max_tokens: 1024, temperature: cfg.temperature, system, messages: rest });
  }
  const payload: Record<string, unknown> = { model: cfg.model, messages, stream, temperature: cfg.temperature };
  if (json) payload.response_format = { type: 'json_object' };
  return JSON.stringify(payload);
}

/** يقرأ الرد من Ollama (سطر JSON لكل رسالة) أو من OpenAI/OpenRouter */
function parse(res: Response, data: unknown, provider: AIConfig['provider']): string {
  if (provider === 'ollama') {
    const msg = (data as { message?: { content?: string } }).message;
    return msg?.content?.trim() ?? '';
  }
  if (provider === 'claude') {
    const content = (data as { content?: Array<{ text?: string }> }).content;
    return content?.[0]?.text?.trim() ?? '';
  }
  const choice = (data as { choices?: { message?: { content?: string } }[] }).choices?.[0];
  return choice?.message?.content?.trim() ?? '';
}

export async function chat(cfg: AIConfig, messages: ChatMessage[], json = false): Promise<AIResult> {
  const url = endpointOf(cfg);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60_000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: headers(cfg),
      body: body(cfg, messages, false, json),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`${res.status} ${res.statusText} ${detail.slice(0, 200)}`);
    }
    const data: unknown = await res.json();
    const text = parse(res, data, cfg.provider);
    if (!text) throw new Error('رد فارغ من المزوّد');
    return { text, model: cfg.model };
  } finally {
    clearTimeout(timer);
  }
}

/** هل المزوّد مهيّأ بما يكفي للاتصال؟ */
export function isConfigured(cfg: AIConfig): boolean {
  if (cfg.provider === 'off') return false;
  if (!cfg.model.trim()) return false;
  if (cfg.provider !== 'ollama' && !cfg.key.trim()) return false;
  return true;
}