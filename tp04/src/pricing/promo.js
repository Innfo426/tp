/**
 * promo.js : codes promo d'ExpressShop (écrit en TDD, exercice 1).
 *
 * SPÉCIFICATION
 *
 * applyPromoCode(price, code)
 *   Renvoie le prix après remise.
 *   - sans code, ou avec un code inconnu : le prix est inchangé
 *   - SAVE10 retire 10 % du prix, SAVE20 retire 20 %
 *   - le résultat est arrondi à 2 décimales
 *   - un prix négatif ou qui n'est pas un nombre : lève une RangeError('Prix invalide')
 */

const RATES = { SAVE10: 0.1, SAVE20: 0.2 };

function applyPromoCode(price, code) {
  if (typeof price !== 'number' || Number.isNaN(price) || price < 0) {
    throw new RangeError('Prix invalide');
  }
  const rate = Object.hasOwn(RATES, code) ? RATES[code] : 0;
  return Math.round(price * (1 - rate) * 100) / 100;
}

module.exports = { applyPromoCode };
