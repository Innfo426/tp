const { test, expect } = require('@playwright/test');

test.describe('Parcours client ExpressShop', () => {
  test('commande une souris sans fil et met à jour le stock affiché', async ({ page }) => {
    await page.goto('/');

    // 1. Vérifier que la page affiche 3 produits
    const articles = page.locator('#products article');
    await expect(articles).toHaveCount(3);

    // 2. Repérer la carte de la souris sans fil et lire son stock initial
    const mouseArticle = articles.filter({ hasText: 'Souris sans fil' });
    const stockLocator = mouseArticle.locator('[data-testid^="stock-"]');
    const initialStock = Number(await stockLocator.textContent());

    // 3. Saisir un e-mail et cliquer sur « Commander » pour la souris sans fil
    await page.getByLabel('Votre e-mail').fill('client@example.com');
    await mouseArticle.getByRole('button', { name: 'Commander' }).click();

    // 4. Vérifier le message de confirmation et la diminution du stock de 1
    await expect(page.locator('#message')).toContainText(/Commande .* confirmée/);
    await expect(stockLocator).toHaveText(String(initialStock - 1));
  });

  test('refuse la commande du câble USB avec un e-mail invalide', async ({ page }) => {
    await page.goto('/');

    await page.getByLabel('Votre e-mail').fill('pas-un-email');
    const cableArticle = page.locator('#products article').filter({ hasText: 'Câble USB' });
    await cableArticle.getByRole('button', { name: 'Commander' }).click();

    const message = page.locator('#message');
    await expect(message).toHaveText(/E-mail invalide/i);
    await expect(message).toHaveClass(/error/);
  });
});


