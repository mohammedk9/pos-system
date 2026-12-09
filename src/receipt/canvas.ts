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
  riyal?: HTMLImageElement; // رمز الريال السعودي (يُ رسم بجانب المبالغ)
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

/** صف: عنوان ثنائي اللغة (عربي فوق إنجليزي أصغر) يميناً، وقيمة يساراً (بأرقام لاتينية). */
export function pairBi(pen: Pen, rightTop: string, rightBottom: string, left: string, size = 24, bold = false): void {
  const { ctx } = pen;
  const fs = px(size, pen.scale);
  const fsSmall = px(Math.round(size * 0.7), pen.scale);
  const gapY = Math.round(fs * 1.12);
  const totalH = gapY + fsSmall;

  ctx.textBaseline = 'top';
  ctx.direction = pen.rtl ? 'rtl' : 'ltr';

  // العنوان على اليمين (سطرين)
  ctx.textAlign = pen.rtl ? 'right' : 'left';
  const rx = pen.rtl ? W - PAD : PAD;
  ctx.font = `${bold ? 'bold ' : ''}${fs}px ${pen.rtl ? FONT_AR : FONT_EN}`;
  ctx.fillText(rightTop, rx, pen.y);
  if (rightBottom) {
    ctx.font = `${fsSmall}px ${FONT_EN}`;
    ctx.fillText(rightBottom, rx, pen.y + gapY);
  }

  // القيمة على اليسار — دائماً بخط لاتيني لضمان أرقام إنجليزية واتجاه LTR
  ctx.font = `${bold ? 'bold ' : ''}${fs}px ${FONT_EN}`;
  ctx.textAlign = pen.rtl ? 'left' : 'right';
  ctx.direction = 'ltr';
  const lx = pen.rtl ? PAD : W - PAD;
  ctx.fillText(left, lx, pen.y + Math.max(0, Math.round((totalH - fs) / 2)));

  pen.y += totalH + Math.round(6 * pen.scale);
}

/** صف: نص يمين + مبلغ يسار (رقم) مع رمز الريال السعودي مرسوماً يسار الرقم. */
export function pairAmount(pen: Pen, right: string, amountText: string, size = 24, bold = false): void {
  const { ctx } = pen;
  const fs = px(size, pen.scale);
  ctx.textBaseline = 'top';
  ctx.font = `${bold ? 'bold ' : ''}${fs}px ${pen.rtl ? FONT_AR : FONT_EN}`;

  // النص على اليمين
  ctx.textAlign = pen.rtl ? 'right' : 'left';
  ctx.direction = pen.rtl ? 'rtl' : 'ltr';
  ctx.fillText(right, pen.rtl ? W - PAD : PAD, pen.y);

  // المبلغ (رقم) على اليسار
  ctx.font = `${bold ? 'bold ' : ''}${fs}px ${FONT_EN}`;
  ctx.textAlign = pen.rtl ? 'left' : 'right';
  ctx.direction = 'ltr';
  const lx = pen.rtl ? PAD : W - PAD;
  const w = ctx.measureText(amountText).width;

  // رمز الريال يسار الرقم دائماً:
  // - RTL: المبلغ مُرسى لليسار عند الهامش، فيُرسَّم الشعار عند الهامش
  //   ثم يُزاح الرقم يمينًا بمقدار عرضه حتى لا يخرج الشعار عن الورقة.
  // - LTR: المبلغ مُرسى لليمين، والشعار قبله (يساره) كما كان.
  const img = pen.riyal && pen.riyal.width > 0 ? pen.riyal : null;
  if (img) {
    const gh = Math.round(fs * 0.92);
    const gw = Math.round(gh * (img.width / img.height));
    const gy = pen.y + Math.round((fs - gh) / 2);
    if (pen.rtl) {
      ctx.drawImage(img, lx, gy, gw, gh);
      ctx.fillText(amountText, lx + gw + 3, pen.y);
    } else {
      ctx.fillText(amountText, lx, pen.y);
      ctx.drawImage(img, lx - w - gw - 3, gy, gw, gh);
    }
  } else {
    ctx.fillText(amountText, lx, pen.y);
  }
  pen.y += Math.round(fs * 1.5);
}

/** مستطيل بحدود سوداء ونص وسط بخط كبير عريض (يُستخدم لرقم الطلب). */
export function boxCenter(pen: Pen, text: string, size: number): void {
  const { ctx } = pen;
  const fs = px(size, pen.scale);
  const padX = Math.round(18 * pen.scale);
  const padY = Math.round(10 * pen.scale);
  ctx.font = `bold ${fs}px ${pen.rtl ? FONT_AR : FONT_EN}`;
  const tw = ctx.measureText(text).width;
  const boxW = Math.min(W - PAD * 2, tw + padX * 2);
  const boxH = fs + padY * 2;
  const x = (W - boxW) / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.direction = pen.rtl ? 'rtl' : 'ltr';
  ctx.lineWidth = Math.max(2, Math.round(2 * pen.scale));
  ctx.strokeStyle = '#000';
  ctx.strokeRect(x, pen.y, boxW, boxH);
  ctx.fillStyle = '#000';
  ctx.fillText(text, W / 2, pen.y + padY);
  pen.y += boxH + Math.round(8 * pen.scale);
}

/** يرسم الشعار في المنتصف بأكبر حجم ممكن ضمن (maxW×maxH) مع قصّ الهوامش البيضاء/الشفافة. */
export function drawLogo(pen: Pen, img: HTMLImageElement, maxW: number, maxH: number): void {
  const { ctx } = pen;
  const iw = img.width || 1;
  const ih = img.height || 1;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;
  // قصّ الهوامش: نبحث عن حدود أول/آخر بكسل "محتوى".
  // نعتبر لون الزاوية مرجعاً للخلفية، ونقصّ أي خلفية موحّدة فاتحة (أبيض/كريمي/رمادي)
  // مهما كان لونها، حتى لا تبقى مساحة فارغة فوق/حول الشعار.
  try {
    const tmp = document.createElement('canvas');
    tmp.width = iw;
    tmp.height = ih;
    const tctx = tmp.getContext('2d')!;
    tctx.drawImage(img, 0, 0);
    const d = tctx.getImageData(0, 0, iw, ih).data;

    // مرجع لون الخلفية = متوسط زوايا الصورة الأربع
    const corner = (x: number, y: number) => {
      const i = (y * iw + x) * 4;
      return [d[i], d[i + 1], d[i + 2]];
    };
    const cs = [corner(0, 0), corner(iw - 1, 0), corner(0, ih - 1), corner(iw - 1, ih - 1)];
    const bg = [0, 1, 2].map((k) => Math.round(cs.reduce((s, c) => s + c[k], 0) / cs.length));
    const bgLum = 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2];
    const lightBg = bgLum >= 200; // خلفية فاتحة: نقصّ لونها الموحّد

    let minX = iw;
    let minY = ih;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < ih; y++) {
      for (let x = 0; x < iw; x++) {
        const i = (y * iw + x) * 4;
        const a = d[i + 3];
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        let content: boolean;
        if (lightBg) {
          // مسافة اللون عن لون الخلفية المرجعي
          const dist = Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
          content = a > 16 && (dist > 30 || lum < 235);
        } else {
          // خلفية داكنة/ملوّنة: نقصّ الأبيض فقط للحفاظ على الشعار الملوّن
          content = a > 16 && lum < 250;
        }
        if (content) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX >= minX && maxY >= minY) {
      sx = minX;
      sy = minY;
      sw = maxX - minX + 1;
      sh = maxY - minY + 1;
    }
  } catch {
    /* تعذّر القص (canvas محظور): نعرض الصورة كاملة */
  }
  const scale = Math.min(maxW / sw, maxH / sh);
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  ctx.drawImage(img, sx, sy, sw, sh, (W - w) / 2, pen.y, w, h);
  pen.y += h + 8;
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