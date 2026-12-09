import { describe, expect, it } from 'vitest';
import { money, moneyShort, setCurrency } from '../src/store';

describe('money (SAR)', () => {
  it('shows riyals with the Arabic symbol by default', () => {
    setCurrency('ar');
    expect(money(1600)).toBe('16.00 ر.س');
    expect(money(0)).toBe('0.00 ر.س');
    expect(money(123456)).toBe('1,234.56 ر.س');
  });

  it('switches to SAR in English', () => {
    setCurrency('en');
    expect(money(1600)).toBe('16.00 SAR');
  });

  it('shortens chart values to whole riyals', () => {
    setCurrency('ar');
    expect(moneyShort(12000)).toBe('120 ر.س');
    expect(moneyShort(123456)).toBe('1,234.56 ر.س');
    expect(moneyShort(1250)).toBe('12.5 ر.س');
    expect(moneyShort(0)).toBe('0 ر.س');
  });

  it('never shows halalas as the main unit', () => {
    setCurrency('ar');
    // 1 ريال = 100 هللة
    expect(money(100)).toBe('1.00 ر.س');
  });
});