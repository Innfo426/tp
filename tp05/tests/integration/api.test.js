const { PostgreSqlContainer } = require('@testcontainers/postgresql');
const { Pool } = require('pg');
const request = require('supertest');
const { createApp } = require('../../src/app');
const { initDb } = require('../../src/db/init');

describe('API ExpressShop', () => {
  let container;
  let pool;
  let app;
  let mailer;

  // Une seule base PostgreSQL pour tous les tests, démarrée dans un conteneur Docker.
  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start();
    pool = new Pool({ connectionString: container.getConnectionUri() });
    mailer = { send: jest.fn().mockResolvedValue() };
    app = createApp({ pool, mailer });
  }, 120000);

  afterAll(async () => {
    await pool.end();
    await container.stop();
  });

  // Avant chaque test : la base est remise dans son état de départ (3 produits, 0 commande).
  beforeEach(async () => {
    await initDb(pool);
    mailer.send.mockClear();
  });

  describe('produits', () => {
    test('GET /products renvoie la liste des produits', async () => {
      const response = await request(app).get('/products');

      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(3);
      expect(response.body[0].name).toBe('Souris sans fil');
    });

    test('GET /products/:id renvoie le produit demandé', async () => {
      const response = await request(app).get('/products/1');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ id: 1, name: 'Souris sans fil', price: 24.9, stock: 10 });
    });

    test('GET /products/:id renvoie 404 pour un produit inconnu', async () => {
      const response = await request(app).get('/products/999');

      expect(response.status).toBe(404);
    });
  });

  describe('commandes valides', () => {
    test('POST /orders crée la commande et fait diminuer le stock de la quantité commandée', async () => {
      const response = await request(app)
        .post('/orders')
        .send({ customerEmail: 'sara@test.tn', items: [{ productId: 1, quantity: 2 }] });

      expect(response.status).toBe(201);
      expect(response.body.total).toBe(49.8);
      expect(response.body.status).toBe('confirmed');

      const product = await request(app).get('/products/1');
      expect(product.body.stock).toBe(8);
    });

    test('la commande et sa ligne sont bien enregistrées dans la base', async () => {
      await request(app)
        .post('/orders')
        .send({ customerEmail: 'sara@test.tn', items: [{ productId: 1, quantity: 2 }] });

      const orders = await pool.query('SELECT customer_email, total::float AS total, status FROM orders');
      expect(orders.rows).toEqual([{ customer_email: 'sara@test.tn', total: 49.8, status: 'confirmed' }]);

      const lines = await pool.query('SELECT product_id, quantity, unit_price::float AS unit_price FROM order_items');
      expect(lines.rows).toEqual([{ product_id: 1, quantity: 2, unit_price: 24.9 }]);
    });

    test('un e-mail de confirmation est envoyé une seule fois, à l\'adresse du client', async () => {
      const response = await request(app)
        .post('/orders')
        .send({ customerEmail: 'sara@test.tn', items: [{ productId: 1, quantity: 2 }] });

      expect(mailer.send).toHaveBeenCalledTimes(1);
      expect(mailer.send).toHaveBeenCalledWith('sara@test.tn', `Commande ${response.body.id} confirmée`);
    });
  });

  describe('commandes refusées', () => {
    test.each([[0], [-1]])('une quantité de %p renvoie 400', async (quantity) => {
      const response = await request(app)
        .post('/orders')
        .send({ customerEmail: 'sara@test.tn', items: [{ productId: 1, quantity }] });

      expect(response.status).toBe(400);
    });

    test('un produit inconnu renvoie 404', async () => {
      const response = await request(app)
        .post('/orders')
        .send({ customerEmail: 'sara@test.tn', items: [{ productId: 999, quantity: 1 }] });

      expect(response.status).toBe(404);
    });

    test('une quantité supérieure au stock renvoie 409', async () => {
      const response = await request(app)
        .post('/orders')
        .send({ customerEmail: 'sara@test.tn', items: [{ productId: 1, quantity: 11 }] });

      expect(response.status).toBe(409);
    });

    test.each([
      ['absent', undefined],
      ['sans arobase', 'sara.test.tn'],
    ])('un e-mail %s renvoie 400', async (_cas, customerEmail) => {
      const response = await request(app)
        .post('/orders')
        .send({ customerEmail, items: [{ productId: 1, quantity: 1 }] });

      expect(response.status).toBe(400);
    });

    test('une commande refusée ne laisse aucune trace : ni commande, ni baisse de stock', async () => {
      await request(app)
        .post('/orders')
        .send({ customerEmail: 'sara@test.tn', items: [{ productId: 1, quantity: 11 }] });

      const orders = await pool.query('SELECT count(*)::int AS n FROM orders');
      expect(orders.rows[0].n).toBe(0);

      const product = await request(app).get('/products/1');
      expect(product.body.stock).toBe(10);
      expect(mailer.send).not.toHaveBeenCalled();
    });
  });
});
