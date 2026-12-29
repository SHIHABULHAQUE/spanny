import { paiseToRupeesString, percentOf, rupeesToPaise } from './money';

describe('money', () => {
  it('converts rupees to paise without float drift', () => {
    expect(rupeesToPaise('199.99')).toBe(19999n);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30n);
  });

  it('formats paise as rupees', () => {
    expect(paiseToRupeesString(19999n)).toBe('199.99');
    expect(paiseToRupeesString(-5n)).toBe('-0.05');
  });

  it('rounds percentages half-up', () => {
    expect(percentOf(10000n, 10)).toBe(1000n); // 10% of ₹100
    expect(percentOf(999n, 9)).toBe(90n); // 89.91 → 90
    expect(percentOf(50n, 1)).toBe(1n); // 0.5 → 1
  });
});
