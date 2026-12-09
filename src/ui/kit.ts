import { t } from '../i18n';

/** نص توضيحي صغير أسفل الحقل */
export const hint = (key: string): string => `<p class="hint">${esc(t(key))}</p>`;

/** حالة فارغة أنيقة: أيقونة + عنوان + وصف */
export function emptyState(ico: string, title: string, desc = ''): string {
  return `<div class="empty"><span class="ico">${esc(ico)}</span><b>${esc(title)}</b>${desc ? `<span>${esc(desc)}</span>` : ''}</div>`;
}

/** حالة فارغة توجّهية: عنوان + خطوة تالية بزر إجراء */
export function emptyAction(ico: string, title: string, desc: string, btnLabel: string, dataAttr: string): string {
  return `<div class="empty"><span class="ico">${esc(ico)}</span><b>${esc(title)}</b><span>${esc(desc)}</span><button class="primary" ${dataAttr}>${esc(btnLabel)}</button></div>`;
}

/** هيكل تحميل (شريط لامع) */
export const skeleton = (lg = false): string => `<div class="skeleton${lg ? ' lg' : ''}"></div>`;

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** أدوات واجهة صغيرة (Modal / Toast / Bar chart) */
export function toast(msg: string, bad = false): void {
  const el = document.getElementById('toast')!;
  el.textContent = msg;
  el.className = bad ? 'bad show' : 'show';
  setTimeout(() => (el.className = ''), 3500);
}

export interface ModalOptions {
  title: string;
  body: string;
  okLabel?: string;
  cancelLabel?: string;
  onOk: () => void | Promise<void>;
  onCancel?: () => void;
  wide?: boolean;
}

/** نافذة منبثقة: تُغلق بـ Escape أو النقر على الخلفية */
export function modal(o: ModalOptions): void {
  closeModal();
  const wrap = document.createElement('div');
  wrap.id = 'modal';
  wrap.className = o.wide ? 'wide' : '';
  wrap.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(o.title)}">
      <h3>${esc(o.title)}</h3>
      <div class="sheet-body">${o.body}</div>
      <div class="sheet-actions">
        <button data-m-cancel>${esc(o.cancelLabel ?? t('common.cancel'))}</button>
        <button class="primary" data-m-ok>${esc(o.okLabel ?? t('common.save'))}</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', (ev) => {
    if (ev.target === wrap) closeModal();
  });
  wrap.querySelector('[data-m-cancel]')!.addEventListener('click', () => {
    o.onCancel?.();
    closeModal();
  });
  wrap.querySelector('[data-m-ok]')!.addEventListener('click', async () => {
    await o.onOk();
  });
}

export function closeModal(): void {
  document.getElementById('modal')?.remove();
}

/** تأكيد بسيط */
export function confirm(title: string, onOk: () => void | Promise<void>): void {
  modal({ title, body: `<p class="muted">${esc(t('common.confirm'))}؟</p>`, okLabel: t('common.delete'), onOk });
}

/** نافذة احتفال عند تحقيق هدف (أيقونة كبيرة 🎉) */
export function celebrate(title: string, body: string): void {
  modal({
    title,
    body: `<div style="text-align:center;padding:6px 0"><div style="font-size:3.2rem;line-height:1">🎉</div><p style="font-size:1.05rem;font-weight:700;margin:8px 0 2px">${esc(body)}</p></div>`,
    okLabel: t('common.close'),
    onOk: () => closeModal(),
  });
  try {
    navigator.vibrate?.([150, 80, 150, 80, 250]);
  } catch {
    /* غير مدعوم */
  }
}

/** مخطط أعمدة عمودية قابل للتمرير أفقياً (أسماء/أرقام غير متداخلة)
 *  القيم المعروضة تُمرَّر جاهزة من المستدعي (مثلاً بالريال) حتى لا يُعرض هللات خام */
export function hBarChart(
  items: { label: string; value: number; display?: string }[],
  height = 120,
): string {
  const max = Math.max(1, ...items.map((i) => i.value));
  const cols = items
    .map((it) => {
      const h = Math.max(2, Math.round((it.value / max) * (height - 30)));
      const shown = it.display ?? String(it.value);
      return `<div class="hb" title="${esc(it.label)}: ${esc(shown)}"><span class="hb-v">${esc(shown)}</span><div class="hb-bar" style="height:${h}px"></div><span class="hb-l">${esc(it.label)}</span></div>`;
    })
    .join('');
  return `<div class="hbwrap">${cols}</div>`;
}

/** مخطط أعمدة SVG بسيط (بدون مكتبة) */
export function barChart(items: { label: string; value: number }[], height = 120): string {
  const max = Math.max(1, ...items.map((i) => i.value));
  const barW = 100 / Math.max(1, items.length);
  const bars = items
    .map((it, i) => {
      const h = Math.round((it.value / max) * (height - 24));
      const x = i * barW + barW * 0.15;
      const w = barW * 0.7;
      return `<rect x="${x.toFixed(2)}%" y="${height - h}" width="${w.toFixed(2)}%" height="${h}" fill="var(--acc)" rx="2"><title>${esc(it.label)}: ${it.value}</title></rect>
      <text x="${(x + w / 2).toFixed(2)}%" y="${height - 4}" font-size="9" text-anchor="middle" fill="var(--muted)">${esc(it.label.slice(0, 8))}</text>`;
    })
    .join('');
  return `<svg viewBox="0 0 100 ${height}" preserveAspectRatio="none" style="width:100%;height:${height}px;background:var(--surface-2);border-radius:8px">${bars}</svg>`;
}