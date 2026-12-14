const request = require('supertest');
const { Pool } = require('pg');
const { PostgreSqlContainer } = require('@testcontainers/postgresql');
const { createApp } = require('../../src/app');
const { initDb } = require('../../src/db/init');

describe('API ExpressShop - Tests d\'intégration', () => {
  let container;
  let pool;
  let app;
  let mockMailer;

  // 1. Démarrer le conteneur PostgreSQL une seule fois avant tous les tests
  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start();
    pool = new Pool({
      connectionString: container.getConnectionUri(),
    });
  }, 60000);

  // 2. Arrêter le pool et le conteneur à la fin
  afterAll(async () => {
    if (pool) await pool.end();
    if (container) await container.stop();
  });

  // 3. Réinitialiser la base et le double mailer avant CHAQUE test
  beforeEach(async () => {
    await initDb(pool);
    mockMailer = {
      send: jest.fn().mockResolvedValue(undefined),
    };
    app = createApp({ pool, mailer: mockMailer });
  });

  // --- Tests GET /products ---
  test('GET /products renvoie 200 et la liste des produits', async () => {
    const res = await request(app).get('/products');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
  });

  test('GET /products/:id renvoie le produit demandé', async () => {
    const res = await request(app).get('/products/1');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('id', 1);
  });

  test('GET /products/:id renvoie 404 pour un produit inconnu', async () => {
    const res = await request(app).get('/products/9999');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Produit introuvable' });
  });

  // --- Tests POST /orders (Cas nominal & vérifications BDD/Mailer) ---
  test('POST /orders valide renvoie 201, diminue le stock, enregistre en BDD et envoie un e-mail', async () => {
    const initialProd = await request(app).get('/products/1');
    const initialStock = initialProd.body.stock;
    const unitPrice = initialProd.body.price;

    const orderPayload = {
      customerEmail: 'client@example.com',
      items: [{ productId: 1, quantity: 2 }],
    };

    const res = await request(app).post('/orders').send(orderPayload);
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('id');
    expect(res.body.status).toBe('confirmed');

    // Vérifier la diminution du stock
    const updatedProd = await request(app).get('/products/1');
    expect(updatedProd.body.stock).toBe(initialStock - 2);

    // Vérifier directement en base (tables orders et order_items)
    const ordersRes = await pool.query('SELECT * FROM orders WHERE id = $1', [res.body.id]);
    expect(ordersRes.rows).toHaveLength(1);
    expect(ordersRes.rows[0].customer_email).toBe('client@example.com');
    expect(Number(ordersRes.rows[0].total)).toBeCloseTo(unitPrice * 2, 2);
    expect(ordersRes.rows[0].status).toBe('confirmed');

    const itemsRes = await pool.query('SELECT * FROM order_items WHERE order_id = $1', [ordersRes.rows[0].id]);
    expect(itemsRes.rows).toHaveLength(1);
    expect(itemsRes.rows[0].product_id).toBe(1);
    expect(itemsRes.rows[0].quantity).toBe(2);

    // Vérifier l'appel au mailer (1 seule fois avec l'adresse du client)
    expect(mockMailer.send).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mockMailer.send.mock.calls[0])).toContain('client@example.com');
  });

  // --- Tests POST /orders (Cas négatifs) ---
  test('POST /orders renvoie 400 si la quantité est invalide (0 ou négative)', async () => {
    const resZero = await request(app)
      .post('/orders')
      .send({ customerEmail: 'client@example.com', items: [{ productId: 1, quantity: 0 }] });
    expect(resZero.status).toBe(400);

    const resNeg = await request(app)
      .post('/orders')
      .send({ customerEmail: 'client@example.com', items: [{ productId: 1, quantity: -2 }] });
    expect(resNeg.status).toBe(400);
  });

  test('POST /orders renvoie 404 si le produit est inconnu', async () => {
    const res = await request(app)
      .post('/orders')
      .send({ customerEmail: 'client@example.com', items: [{ productId: 9999, quantity: 1 }] });
    expect(res.status).toBe(404);
  });

  test('POST /orders renvoie 400 si l\'e-mail est absent ou invalide', async () => {
    const resMissing = await request(app)
      .post('/orders')
      .send({ items: [{ productId: 1, quantity: 1 }] });
    expect(resMissing.status).toBe(400);

    const resInvalid = await request(app)
      .post('/orders')
      .send({ customerEmail: 'pas-un-email', items: [{ productId: 1, quantity: 1 }] });
    expect(resInvalid.status).toBe(400);
  });

  test('POST /orders renvoie 409 si le stock est insuffisant et ne laisse aucune trace en base', async () => {
    const initialProd = await request(app).get('/products/1');
    const initialStock = initialProd.body.stock;

    const res = await request(app)
      .post('/orders')
      .send({ customerEmail: 'client@example.com', items: [{ productId: 1, quantity: 9999 }] });
    expect(res.status).toBe(409);

    // Aucune commande enregistrée
    const ordersRes = await pool.query('SELECT * FROM orders');
    expect(ordersRes.rows).toHaveLength(0);

    // Le stock n'a pas bougé
    const afterProd = await request(app).get('/products/1');
    expect(afterProd.body.stock).toBe(initialStock);
  });
});
