import { Preferences } from '@capacitor/preferences';

/**
 * مخزن الأسرار المحلي المشفّر (AES-GCM عبر WebCrypto).
 *
 * الهدف: لا تُحفظ مفتاحات الذكاء/شهادة ZATCA/كلمات سر الربط نصّاً صريحاً داخل وثيقة
 * الإعدادات `cfg` التي تُصدَّر في النسخة الاحتياطية، بل منفصلة ومشفّرة بمفتاح جهاز
 * يُولَّد مرة واحدة ويُحفظ في `secrets:key`. هذا يمنع تسريب الأسرار عبر ملف النسخة
 * الاحتياطية، لكنه ليس حماية ضد مهاجم يملك الجهاز نفسه (المفتاح على الجهاز أيضاً).
 */

const KEY_STORE = 'secrets:v1:key';
const DATA_STORE = 'secrets:v1:data';

export interface SecretFields {
  aiKey: string;
  zatcaCsid: string;
  zatcaPrivateKey: string;
  zatcaOtp: string;
  zatcaCsidSecret: string;
  supabasePassword: string;
}

export const EMPTY_SECRETS: SecretFields = {
  aiKey: '',
  zatcaCsid: '',
  zatcaPrivateKey: '',
  zatcaOtp: '',
  zatcaCsidSecret: '',
  supabasePassword: '',
};

const b64 = (bytes: Uint8Array): string => {
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin);
};

const unb64 = (s: string): Uint8Array => {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

function subtle(): SubtleCrypto | null {
  const c = globalThis.crypto as Crypto | undefined;
  return c?.subtle ?? null;
}

let cachedKey: CryptoKey | null = null;

async function deviceKey(create: boolean): Promise<CryptoKey | null> {
  const sub = subtle();
  if (!sub) return null;
  if (cachedKey) return cachedKey;
  const { value } = await Preferences.get({ key: KEY_STORE });
  if (value) {
    try {
      cachedKey = await sub.importKey('raw', unb64(value) as BufferSource, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
      return cachedKey;
    } catch {
      cachedKey = null;
    }
  }
  if (!create) return null;
  const key = await sub.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const raw = new Uint8Array(await sub.exportKey('raw', key));
  await Preferences.set({ key: KEY_STORE, value: b64(raw) });
  cachedKey = key;
  return key;
}

async function encryptText(key: CryptoKey, plain: string): Promise<string> {
  const sub = subtle()!;
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const data = await sub.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain));
  return `${b64(iv)}.${b64(new Uint8Array(data))}`;
}

async function decryptText(key: CryptoKey, packed: string): Promise<string> {
  const sub = subtle()!;
  const [ivB64, dataB64] = packed.split('.');
  if (!ivB64 || !dataB64) throw new Error('صيغة مشفرة غير صالحة');
  const plain = await sub.decrypt({ name: 'AES-GCM', iv: unb64(ivB64) as BufferSource }, key, unb64(dataB64) as BufferSource);
  return new TextDecoder().decode(plain);
}

/** قراءة الأسرار المحفوظة (فك التشفير). عند غيابها أو فشلها تُعاد فارغة. */
export async function loadSecrets(): Promise<SecretFields> {
  const key = await deviceKey(false);
  if (!key) return { ...EMPTY_SECRETS };
  const { value } = await Preferences.get({ key: DATA_STORE });
  if (!value) return { ...EMPTY_SECRETS };
  try {
    const parsed = JSON.parse(value) as Partial<Record<keyof SecretFields, string>>;
    const out: SecretFields = { ...EMPTY_SECRETS };
    for (const k of Object.keys(EMPTY_SECRETS) as Array<keyof SecretFields>) {
      const packed = parsed[k];
      out[k] = packed ? await decryptText(key, packed) : pulledFallback(parsed[k]);
    }
    return out;
  } catch {
    return { ...EMPTY_SECRETS };
  }
}

function pulledFallback(v: unknown): string {
  return typeof v === 'string' && v && !v.includes('.') ? v : '';
}

/**
 * حفظ الأسرار مشفّرة. القيم الفارغة تُحذف من المخزن (تبقى فارغة عند القراءة)،
 * والبيئة/المتصفحات بلا WebCrypto تحفظ نصاً صريحاً كملاذ أخير (لا تُصدَّر أبداً).
 */
export async function saveSecrets(s: SecretFields): Promise<void> {
  const key = await deviceKey(true);
  const packed: Record<string, string> = {};
  for (const k of Object.keys(EMPTY_SECRETS) as Array<keyof SecretFields>) {
    const v = s[k] ?? '';
    if (!v) continue;
    packed[k] = key ? await encryptText(key, v) : v;
  }
  await Preferences.set({ key: DATA_STORE, value: JSON.stringify(packed) });
}

/** هل توجد أسرار محفوظة حالياً؟ */
export async function hasSecrets(): Promise<boolean> {
  const { value } = await Preferences.get({ key: DATA_STORE });
  return !!value;
}
