import { describe, expect, it } from 'vitest';
import { money, setCurrency } from '../src/store';

describe('money (SAR)', () => {
  it('shows riyals with the Arabic symbol by default', () => {
    setCurrency('ar');
    expect(money(1600)).toBe('16.00 ر.س');
    expect(money(0)).toBe('0.00 ر.س');
    expect(money(123456)).toBe('1234.56 ر.س');
  });

  it('switches to SAR in English', () => {
    setCurrency('en');
    expect(money(1600)).toBe('16.00 SAR');
  });

  it('never shows halalas as the main unit', () => {
    setCurrency('ar');
    // 1 ريال = 100 هللة
    expect(money(100)).toBe('1.00 ر.س');
  });
});