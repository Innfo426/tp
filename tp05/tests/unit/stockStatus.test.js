const { stockStatus } = require('../../src/catalog/stockStatus');

describe('stockStatus', () => {
  test.each([[-1], [1.5], ['3'], [NaN]])('le stock %p est refusé', (stock) => {
    expect(() => stockStatus(stock)).toThrow(RangeError);
    expect(() => stockStatus(stock)).toThrow('Stock invalide');
  });

  test.each([
    [0, 'rupture'],
    [1, 'faible'],
    [5, 'faible'],
    [6, 'disponible'],
    [50, 'disponible'],
  ])('le stock %p avec le seuil par défaut est « %s »', (stock, expected) => {
    expect(stockStatus(stock)).toBe(expected);
  });

  test('un seuil personnalisé déplace la limite', () => {
    expect(stockStatus(10, 10)).toBe('faible');
    expect(stockStatus(11, 10)).toBe('disponible');
  });
});
