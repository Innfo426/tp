const { applyPromoCode } = require('../../src/pricing/promo');

describe('applyPromoCode', () => {
  test('sans code, le prix est inchangé', () => {
    expect(applyPromoCode(100)).toBe(100);
  });

  test('avec un code inconnu, le prix est inchangé', () => {
    expect(applyPromoCode(100, 'PROMO')).toBe(100);
  });

  test('SAVE10 retire 10 %', () => {
    expect(applyPromoCode(100, 'SAVE10')).toBe(90);
  });

  test('SAVE20 retire 20 %', () => {
    expect(applyPromoCode(100, 'SAVE20')).toBe(80);
  });

  test('le résultat est arrondi à 2 décimales', () => {
    expect(applyPromoCode(19.99, 'SAVE10')).toBe(17.99);
  });

  test.each([[-1], ['10'], [NaN]])('le prix %p lève une RangeError', (price) => {
    expect(() => applyPromoCode(price, 'SAVE10')).toThrow(RangeError);
  });
});
