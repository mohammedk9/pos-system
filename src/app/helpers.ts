import { state } from '../state';
import { render as draw } from '../render';

/** قراءة قيمة حقل في النموذج (مُقلمّة) */
export const val = (id: string): string => (document.getElementById(id) as HTMLInputElement | null)?.value.trim() ?? '';

/** قراءة قيمة عددية من حقل */
export const num = (id: string): number => Number(val(id)) || 0;

/** تحويل مدخل عشري (ريال) إلى هللات */
export const toHalalas = (v: string): number => Math.round(parseFloat(v.replace(',', '.')) * 100) || 0;

/** إعادة رسم الواجهة من الحالة المركزية */
export const render = (): void => draw(state);
