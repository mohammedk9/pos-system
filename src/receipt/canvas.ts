import { PRINT_WIDTH_PX } from '../escpos';

export const W = PRINT_WIDTH_PX; // 576px ≈ 72mm @203DPI
export const PAD = 16;

/** خطوط الفاتورة: العربي أولاً ثم اللاتيني */
export const FONT_AR = '"Noto Naskh Arabic", "Noto Sans Arabic", Tahoma, Arial, sans-serif';
export const FONT_EN = 'Inter, "Segoe UI", Arial, sans-serif';

export type Ctx = CanvasRenderingContext2D;

export interface Pen {
  ctx: Ctx;
  y: number;
  scale: number;
  rtl: boolean;
}

export function makePen(ctx: Ctx, rtl: boolean, scale: number): Pen {
  return { ctx, y: 10, scale, rtl };
}

const px = (n: number, s: number) => Math.round(n * s);

/** عنوان في المنتصف */
export function center(pen: Pen, text: string, size: number, bold = false): void {
  const { ctx } = pen;
  const fs = px(size, pen.scale);
  ctx.font = `${bold ? 'bold ' : ''}${fs}px ${pen.rtl ? FONT_AR : FONT_EN}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.direction = pen.rtl ? 'rtl' : 'ltr';
  ctx.fillText(text, W / 2, pen.y);
  pen.y += Math.round(fs * 1.5);
}

/** سطر: نص يمين (مثل الاسم) وقيمة يسار */
export function pair(pen: Pen, right: string, left: string, size = 26, bold = false): void {
  const { ctx } = pen;
  const fs = px(size, pen.scale);
  ctx.font = `${bold ? 'bold ' : ''}${fs}px ${pen.rtl ? FONT_AR : FONT_EN}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = pen.rtl ? 'right' : 'left';
  ctx.direction = pen.rtl ? 'rtl' : 'ltr';
  ctx.fillText(right, pen.rtl ? W - PAD : PAD, pen.y);
  ctx.textAlign = pen.rtl ? 'left' : 'right';
  ctx.direction = 'ltr';
  ctx.fillText(left, pen.rtl ? PAD : W - PAD, pen.y);
  pen.y += Math.round(fs * 1.5);
}

/** خط فاصل */
export function hr(pen: Pen, dashed = false): void {
  const { ctx } = pen;
  if (!dashed) {
    ctx.fillRect(PAD, pen.y, W - PAD * 2, 2);
    pen.y += 10 * pen.scale;
    return;
  }
  const h = Math.max(2, Math.round(2 * pen.scale));
  for (let x = PAD; x < W - PAD; x += 12 * pen.scale) ctx.fillRect(Math.round(x), pen.y, Math.round(6 * pen.scale), h);
  pen.y += 10 * pen.scale;
}

export function gap(pen: Pen, n = 10): void {
  pen.y += n * pen.scale;
}

/** تقسيم نص عربي طويل إلى أسطر متعددة (word-wrap) */
export function wrap(ctx: Ctx, text: string, maxWidth: number, font: string): string[] {
  ctx.font = font;
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/** نص وسط متعدد الأسطر */
export function centerBlock(pen: Pen, text: string, size: number, bold = false): void {
  const { ctx } = pen;
  const fs = px(size, pen.scale);
  const font = `${bold ? 'bold ' : ''}${fs}px ${pen.rtl ? FONT_AR : FONT_EN}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.direction = pen.rtl ? 'rtl' : 'ltr';
  for (const ln of wrap(ctx, text, W - PAD * 4, font)) {
    ctx.font = font;
    ctx.fillText(ln, W / 2, pen.y);
    pen.y += Math.round(fs * 1.45);
  }
}

/** يحوّل canvas إلى مصدر الصورة ribbon للطابعة */
export function imageData(c: HTMLCanvasElement) {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
  return { data: d.data, width: d.width, height: d.height };
}

/** قصّ الـ canvas على الارتفاع الفعلي (يتخلص من الفراغ الأبيض) */
export function crop(src: HTMLCanvasElement, height: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = Math.max(1, height);
  out.getContext('2d')!.drawImage(src, 0, 0);
  return out;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذّر تحميل الصورة'));
    img.src = src;
  });
}

/** ينتظر جاهزية الخطوط العربية قبل الرسم (إصلاح: كان الخط يسقط إلى Tahoma) */
export async function readyFonts(): Promise<void> {
  try {
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load(`16px ${FONT_AR}`),
      document.fonts.load(`bold 16px ${FONT_AR}`),
      document.fonts.load(`16px ${FONT_EN}`),
    ]);
  } catch {
    /* تجاهل: نتابع بالخط البديل */
  }
}