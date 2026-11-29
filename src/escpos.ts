// تحويل صورة إلى أوامر ESC/POS خام (بدون الاعتماد على خطوط أو ترميز الطابعة)

export interface RasterSource {
  data: ArrayLike<number>; // RGBA مثل ImageData.data
  width: number;
  height: number;
}

const ESC = 0x1b;
const GS = 0x1d;

export const PRINT_WIDTH_PX = 576; // 72mm × 8 نقطة/مم (GA-E200I، 203 DPI)

export const initPrinter = (): Uint8Array => Uint8Array.of(ESC, 0x40);
export const feedLines = (n: number): Uint8Array => Uint8Array.of(ESC, 0x64, n);
export const partialCut = (): Uint8Array => Uint8Array.of(GS, 0x56, 0x01);

/** يحوّل الصورة إلى شرائح GS v 0 (أبيض/أسود) حتى لا يمتلئ مخزن الطابعة. */
export function rasterBands(img: RasterSource, bandHeight = 128, threshold = 160): Uint8Array {
  const { data, width, height } = img;
  const bytesPerRow = Math.ceil(width / 8);

  let total = 0;
  for (let y0 = 0; y0 < height; y0 += bandHeight) {
    total += 8 + Math.min(bandHeight, height - y0) * bytesPerRow;
  }
  const out = new Uint8Array(total);
  let o = 0;

  for (let y0 = 0; y0 < height; y0 += bandHeight) {
    const h = Math.min(bandHeight, height - y0);
    out[o++] = GS; out[o++] = 0x76; out[o++] = 0x30; out[o++] = 0x00;
    out[o++] = bytesPerRow & 0xff; out[o++] = (bytesPerRow >> 8) & 0xff;
    out[o++] = h & 0xff; out[o++] = (h >> 8) & 0xff;

    for (let y = y0; y < y0 + h; y++) {
      for (let bx = 0; bx < bytesPerRow; bx++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = bx * 8 + bit;
          if (x >= width) continue;
          const i = (y * width + x) * 4;
          const a = data[i + 3] / 255;
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          const v = lum * a + 255 * (1 - a); // الشفاف = أبيض
          if (v < threshold) byte |= 1 << (7 - bit);
        }
        out[o++] = byte;
      }
    }
  }
  return out;
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** مهمة طباعة واحدة: كل صورة تُطبع ثم قص جزئي (نسخة العميل ثم نسخة المحل). */
export function buildJob(images: RasterSource[]): Uint8Array {
  const parts: Uint8Array[] = [initPrinter()];
  for (const img of images) {
    parts.push(rasterBands(img), feedLines(4), partialCut());
  }
  return concat(parts);
}

export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}