import { describe, expect, it } from 'vitest';
import { bestOffer, discountOf, withinSchedule } from '../src/offers';
import type { Offer } from '../src/store';

const base: Omit<Offer, 'id' | 'createdAt'> = {
  nameAr: 'عرض',
  nameEn: 'Offer',
  type: 'percent',
  value: 10,
  productIds: [],
  days: [],
  active: true,
};

const mk = (o: Partial<Offer>): Offer => ({
  ...base,
  id: Math.random().toString(36).slice(2),
  createdAt: new Date().toISOString(),
  ...o,
});

const lines = [
  { id: 1, qty: 2, price: 1000 }, // 2000
  { id: 2, qty: 1, price: 500 }, // 500
];

describe('offers engine', () => {
  it('percent applies to eligible sum (all when scope empty)', () => {
    const o = mk({ type: 'percent', value: 10 });
    expect(discountOf(o, lines)).toBe(250); // 10% of 2500
  });

  it('percent respects product scope', () => {
    const o = mk({ type: 'percent', value: 10, productIds: [1] });
    expect(discountOf(o, lines)).toBe(200); // 10% of 2000
  });

  it('fixed is capped at eligible sum', () => {
    expect(discountOf(mk({ type: 'fixed', value: 5000 }), lines)).toBe(2500);
    expect(discountOf(mk({ type: 'fixed', value: 300 }), lines)).toBe(300);
  });

  it('happyHour behaves like percent', () => {
    expect(discountOf(mk({ type: 'happyHour', value: 50 }), lines)).toBe(1250);
  });

  it('bundle gives the bundle item free when an anchor exists', () => {
    const o = mk({ type: 'bundle', value: 0, productIds: [1], bundleId: 2 });
    expect(discountOf(o, lines)).toBe(500); // item 2 (500) free
  });

  it('bestOffer returns the highest discount among active offers', () => {
    const offers = [mk({ type: 'percent', value: 10 }), mk({ type: 'fixed', value: 400 })];
    const res = bestOffer(offers, lines, new Date(), 'ar');
    expect(res?.discount).toBe(400);
  });

  it('inactive offers are ignored', () => {
    const offers = [mk({ type: 'percent', value: 50, active: false })];
    expect(bestOffer(offers, lines)).toBeNull();
  });

  it('schedule filters by weekday and time window', () => {
    const now = new Date(2026, 10, 29, 10, 0); // 2026-11-29 is Sunday (0), 10:00
    expect(withinSchedule(mk({ days: [0], from: '09:00', to: '12:00' }), now)).toBe(true);
    expect(withinSchedule(mk({ days: [1], from: '09:00', to: '12:00' }), now)).toBe(false);
    expect(withinSchedule(mk({ days: [0], from: '13:00', to: '15:00' }), now)).toBe(false);
  });

  it('time window crossing midnight works', () => {
    const late = new Date(2026, 10, 29, 23, 30);
    const early = new Date(2026, 10, 29, 1, 0);
    const o = mk({ from: '22:00', to: '02:00' });
    expect(withinSchedule(o, late)).toBe(true);
    expect(withinSchedule(o, early)).toBe(true);
  });
});