import { describe, expect, it } from 'vitest';
import { ar } from '../src/i18n/ar';
import { en } from '../src/i18n/en';
import { migrateProducts, mergeSettings, pName, lName, DEFAULT_SETTINGS } from '../src/store';

describe('i18n dictionaries', () => {
  it('have identical key sets (no missing translation)', () => {
    const a = Object.keys(ar).sort();
    const b = Object.keys(en).sort();
    expect(a).toEqual(b);
  });

  it('have no empty values', () => {
    for (const [k, v] of Object.entries(ar)) expect(v.trim().length, k).toBeGreaterThan(0);
    for (const [k, v] of Object.entries(en)) expect(v.trim().length, k).toBeGreaterThan(0);
  });
});

describe('migrateProducts (v1 → v2)', () => {
  it('maps legacy name to nameAr and defaults the rest', () => {
    const [p] = migrateProducts([{ id: 1, name: 'لاتيه', price: 1600 }]);
    expect(p).toEqual({
      id: 1,
      nameAr: 'لاتيه',
      nameEn: '',
      price: 1600,
      cost: 0,
      category: '',
      barcode: '',
      active: true,
      stock: 0,
    });
  });

  it('keeps already-migrated data', () => {
    const [p] = migrateProducts([{ id: 2, nameAr: 'A', nameEn: 'B', price: 100, cost: 50, active: false }]);
    expect(p.nameAr).toBe('A');
    expect(p.active).toBe(false);
  });

  it('returns [] for garbage', () => {
    expect(migrateProducts(null)).toEqual([]);
    expect(migrateProducts('x')).toEqual([]);
  });
});

describe('mergeSettings', () => {
  it('converts legacy boolean vat', () => {
    expect(mergeSettings({ vat: true }).vat).toBe('incl');
    expect(mergeSettings({ vat: false }).vat).toBe('none');
  });

  it('fills missing receipt/ai keys', () => {
    const s = mergeSettings({ ip: '1.2.3.4' });
    expect(s.ip).toBe('1.2.3.4');
    expect(s.receipt.template).toBe(DEFAULT_SETTINGS.receipt.template);
    expect(s.ai.provider).toBe('off');
  });
});

describe('name helpers', () => {
  const p = { nameAr: 'لاتيه', nameEn: 'Latte' };

  it('pName falls back to the other language', () => {
    expect(pName(p, 'ar')).toBe('لاتيه');
    expect(pName(p, 'en')).toBe('Latte');
    expect(pName({ nameAr: 'لاتيه', nameEn: '' }, 'en')).toBe('لاتيه');
  });

  it('lName supports both', () => {
    expect(lName(p, 'both')).toBe('لاتيه / Latte');
    expect(lName(p, 'en')).toBe('Latte');
    expect(lName({ nameAr: 'لاتيه', nameEn: '' }, 'both')).toBe('لاتيه');
  });
});