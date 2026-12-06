// توقيع ECDSA نقي لمنحنى secp256k1 (BigInt) — WebCrypto لا يدعم secp256k1.
// يُنتج توقيع DER (SEQUENCE { INTEGER r, INTEGER s }) كما تطلبه الهيئة.

const P = BigInt('0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f');
const N = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141');
const GX = BigInt('0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798');
const GY = BigInt('0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8');

function mod(a: bigint, m: bigint): bigint {
  const r = a % m;
  return r < 0n ? r + m : r;
}
function modInv(a: bigint, m: bigint): bigint {
  let [oldR, r] = [mod(a, m), m];
  let [oldS, s] = [1n, 0n];
  while (r !== 0n) {
    const q = oldR / r;
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
  }
  return mod(oldS, m);
}
function modPow(base: bigint, exp: bigint, m: bigint): bigint {
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return result;
}

interface Pt { x: bigint; y: bigint; inf: boolean }
const INF: Pt = { x: 0n, y: 0n, inf: true };

function add(a: Pt, b: Pt): Pt {
  if (a.inf) return b;
  if (b.inf) return a;
  let lam: bigint;
  if (a.x === b.x) {
    if (mod(a.y + b.y, P) === 0n) return INF;
    lam = mod((3n * a.x * a.x) * modInv(2n * a.y, P), P);
  } else {
    lam = mod((b.y - a.y) * modInv(b.x - a.x, P), P);
  }
  const x = mod(lam * lam - a.x - b.x, P);
  const y = mod(lam * (a.x - x) - a.y, P);
  return { x, y, inf: false };
}

function mul(kInput: bigint, pt: Pt): Pt {
  let k = mod(kInput, N);
  let result: Pt = INF;
  let addend = pt;
  while (k > 0n) {
    if (k & 1n) result = add(result, addend);
    addend = add(addend, addend);
    k >>= 1n;
  }
  return result;
}

function randomScalar(): bigint {
  for (;;) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const k = BigInt('0x' + Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join(''));
    if (k > 0n && k < N) return k;
  }
}

function derInt(n: bigint): Uint8Array {
  let hex = n.toString(16);
  if (hex.length % 2) hex = '0' + hex;
  let bytes = Uint8Array.from(hex.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
  if (bytes[0] & 0x80) bytes = Uint8Array.from([0x00, ...bytes]);
  return Uint8Array.from([0x02, bytes.length, ...bytes]);
}

/** توقيع DER ECDSA-SHA256 فوق بايتات الهاش (32 بايتاً) */
export function ecdsaSignHash(hashBytes: Uint8Array, priv: bigint): Uint8Array {
  const z = BigInt('0x' + Array.from(hashBytes).map((b) => b.toString(16).padStart(2, '0')).join(''));
  for (;;) {
    const k = randomScalar();
    const R = mul(k, { x: GX, y: GY, inf: false });
    const r = mod(R.x, N);
    if (r === 0n) continue;
    const s = mod(modInv(k, N) * (z + r * priv), N);
    if (s === 0n) continue;
    const body = Uint8Array.from([...derInt(r), ...derInt(s)]);
    return Uint8Array.from([0x30, body.length, ...body]);
  }
}

/** اشتقاق المفتاح العام النقطي المضغوط؟ لا — غير مضغوط 04|X|Y من الخاص */
export function derivePublicPoint(priv: bigint): { x: bigint; y: bigint } {
  const Q = mul(priv, { x: GX, y: GY, inf: false });
  return { x: Q.x, y: Q.y };
}

export { modPow, modInv, P, N };
