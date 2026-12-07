import { AIConfig, PROVIDER_PRESETS } from '../store';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface AIResult {
  text: string;
  model: string;
}

/** مسار كل مزوّد الذي يُلحق بالقاعدة */
const PROVIDER_PATH: Partial<Record<AIConfig['provider'], string>> = {
  ollama: '/api/chat',
  claude: '/v1/messages',
  openai: '/v1/chat/completions',
  openrouter: '/api/v1/chat/completions',
};

/**
 * قاعدة المزوّد بعد تعقيم ما أدخله المستخدم: المزودات المعروفة تستخدم الأصل فقط
 * (scheme://host:port) حتى لا يتكرر المسار إن لصق الرابط الكامل أو القاعدة الموثقة،
 * بينما custom يُستخدم رابطه كما هو (قد يكون رابطاً كاملاً بخادم متوافق).
 */
function baseOrigin(cfg: AIConfig): string {
  const raw = cfg.endpoint.trim().replace(/\/+$/, '');
  if (!raw) {
    const key = cfg.provider === 'off' ? 'ollama' : cfg.provider;
    return PROVIDER_PRESETS[key]?.endpoint ?? '';
  }
  if (cfg.provider === 'custom') return raw;
  const withScheme = /^https?:\/\//i.test(raw)
    ? raw
    : `${/^(localhost|127\.0\.0\.1)([:/]|$)/i.test(raw) ? 'http' : 'https'}://${raw}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return raw;
  }
}

/** نقطة النهاية الفعلية لكل مزوّد */
export function endpointOf(cfg: AIConfig): string {
  const base = baseOrigin(cfg);
  const path = PROVIDER_PATH[cfg.provider];
  return path ? `${base}${path}` : base;
}

function headers(cfg: AIConfig): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cfg.provider === 'claude') {
    if (cfg.key.trim()) h['x-api-key'] = cfg.key.trim();
    h['anthropic-version'] = '2023-06-01';
    // يسمح بطلبات المتصفح مباشرة (وإلا حجب Anthropic الطلب بسبب CORS)
    h['anthropic-dangerous-direct-browser-access'] = 'true';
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

/** رمز خطأ HTTP مستقر (http-401|تفاصيل) تترجمه الواجهة إلى نص مفهوم */
export function describeHttpError(status: number, detail: string): string {
  const d = detail.trim().slice(0, 200);
  return d ? `http-${status}|${d}` : `http-${status}`;
}

/** ترجمة فشل fetch (شبكة/CORS أو انتهاء مهلة) إلى رمز */
export function describeFetchError(e: unknown): string {
  return (e as { name?: string })?.name === 'AbortError' ? 'timeout' : 'network';
}

export async function chat(cfg: AIConfig, messages: ChatMessage[], json = false): Promise<AIResult> {
  const url = endpointOf(cfg);
  if (!url) throw new Error('endpoint-empty');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60_000);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: headers(cfg),
      body: body(cfg, messages, false, json),
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new Error(describeFetchError(e));
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(describeHttpError(res.status, detail));
  }
  const data: unknown = await res.json().catch(() => null);
  const text = parse(res, data, cfg.provider);
  if (!text) throw new Error('empty-response');
  return { text, model: cfg.model };
}

/**
 * مشكلة الإعداد الأولى إن وجدت (off/model/endpoint/key) أو null عند الاكتمال.
 * المفتاح إلزامي للمزودات السحابية فقط؛ Ollama وcustom (خوادم محلية متوافقة) لا يحتاجانه.
 */
export function configProblem(cfg: AIConfig): 'off' | 'model' | 'endpoint' | 'key' | null {
  if (cfg.provider === 'off') return 'off';
  if (!cfg.model.trim()) return 'model';
  if (cfg.provider === 'custom' && !cfg.endpoint.trim()) return 'endpoint';
  if (cfg.provider !== 'ollama' && cfg.provider !== 'custom' && !cfg.key.trim()) return 'key';
  return null;
}

/** هل المزوّد مهيّأ بما يكفي للاتصال؟ */
export function isConfigured(cfg: AIConfig): boolean {
  return configProblem(cfg) === null;
}