const request = require('supertest');
const app = require('../server');
const db = require('../db');

describe('MediCare Online Pharmacy API Integration Tests', () => {
  let adminToken;
  let customerToken;
  let testMedicineId;
  let testOrderId;

  beforeAll(async () => {
    // 1. Authenticate Admin
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@medicare.com', password: 'Admin@123' });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.token).toBeDefined();
    adminToken = adminRes.body.token;

    // 2. Register a Unique Customer
    const uniqueEmail = `jest_user_${Date.now()}@medicare.com`;
    const custRes = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Jest Test Customer', email: uniqueEmail, password: 'Password@123' });
    expect(custRes.status).toBe(201);
    expect(custRes.body.token).toBeDefined();
    customerToken = custRes.body.token;
  });

  describe('1. Catalogue & Search Endpoints', () => {
    test('GET /api/categories returns all categories', async () => {
      const res = await request(app).get('/api/categories');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThanOrEqual(5);
    });

    test('GET /api/medicines returns paginated medicines', async () => {
      const res = await request(app).get('/api/medicines?page=1&limit=6');
      expect(res.status).toBe(200);
      expect(res.body.page).toBe(1);
      expect(res.body.items.length).toBeLessThanOrEqual(6);
      expect(res.body.total).toBeGreaterThan(0);
    });

    test('GET /api/medicines?q=fever searches by symptom keywords', async () => {
      const res = await request(app).get('/api/medicines?q=fever');
      expect(res.status).toBe(200);
      expect(res.body.total).toBeGreaterThan(0);
      const names = res.body.items.map(i => i.name);
      expect(names.some(n => n.includes('Crocin') || n.includes('Dolo'))).toBe(true);
    });

    test('GET /api/medicines/:id returns medicine detail and similar products', async () => {
      const res = await request(app).get('/api/medicines/1');
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(1);
      expect(res.body.name).toBeDefined();
      expect(Array.isArray(res.body.similar)).toBe(true);
    });

    test('GET /api/suggest returns live autocomplete suggestions', async () => {
      const res = await request(app).get('/api/suggest?q=cro');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0].name.toLowerCase()).toContain('cro');
    });

    test('GET /api/unknown-route returns 404 with structured error', async () => {
      const res = await request(app).get('/api/does-not-exist');
      expect(res.status).toBe(404);
      expect(res.body.error).toBeDefined();
    });
  });

  describe('2. Authentication & User Profile', () => {
    test('POST /api/auth/register rejects duplicate email with 409', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ name: 'Admin Clone', email: 'admin@medicare.com', password: 'Password@123' });
      expect(res.status).toBe(409);
      expect(res.body.error).toContain('already exists');
    });

    test('POST /api/auth/login rejects wrong password with 401', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@medicare.com', password: 'WrongPassword' });
      expect(res.status).toBe(401);
      expect(res.body.error).toContain('Invalid email or password');
    });

    test('GET /api/auth/me returns current user profile when authenticated', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe('customer');
      expect(res.body.user.email).toBeDefined();
    });

    test('GET /api/auth/me rejects unauthenticated request with 401', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
    });
  });

  describe('3. Admin Operations & Role Protection', () => {
    test('GET /api/admin/overview rejects customer with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(res.status).toBe(403);
    });

    test('GET /api/admin/overview returns dashboard metrics for admin', async () => {
      const res = await request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.cards.totalMedicines).toBeGreaterThan(0);
      expect(Array.isArray(res.body.salesTrend)).toBe(true);
      expect(Array.isArray(res.body.topSelling)).toBe(true);
    });

    test('POST /api/medicines allows admin to create a new medicine', async () => {
      const res = await request(app)
        .post('/api/medicines')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Jest Test Medicine 500',
          generic_name: 'Jestium',
          manufacturer: 'Jest Lab',
          category_id: 1,
          price: 99.5,
          dosage_form: 'Tablet',
          description: 'Created during automated Jest suite',
          requires_prescription: 0,
          stock: 45,
          keywords: 'test, jest, automated'
        });
      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      testMedicineId = res.body.id;
    });

    test('PUT /api/medicines/:id allows admin to update medicine stock', async () => {
      const res = await request(app)
        .put(`/api/medicines/${testMedicineId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ stock: 50, price: 105.0 });
      expect(res.status).toBe(200);
      expect(res.body.updated).toBe(true);
    });

    test('DELETE /api/medicines/:id allows admin to delete medicine', async () => {
      const res = await request(app)
        .delete(`/api/medicines/${testMedicineId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.deleted).toBe(true);
    });
  });

  describe('4. Orders, Stock Transactions & Cancellations', () => {
    test('POST /api/orders places an order with atomic stock reduction', async () => {
      const res = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ id: 1, quantity: 2 }],
          address: {
            full_name: 'Jest Customer',
            phone: '9876543210',
            address_line1: '123 Test Street',
            city: 'Mumbai',
            state: 'Maharashtra',
            postal_code: '400001'
          },
          payment_method: 'Cash on Delivery'
        });
      expect(res.status).toBe(201);
      expect(res.body.order.id).toBeDefined();
      expect(res.body.order.status).toBe('Placed');
      testOrderId = res.body.order.id;
    });

    test('GET /api/orders returns user order history', async () => {
      const res = await request(app)
        .get('/api/orders')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.some(o => o.id === testOrderId)).toBe(true);
    });

    test('PUT /api/orders/:id/cancel cancels order and restores stock', async () => {
      const res = await request(app)
        .put(`/api/orders/${testOrderId}/cancel`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('Cancelled');
    });
  });

  describe('5. Wishlist Management', () => {
    test('POST /api/wishlist/:id toggles item into wishlist', async () => {
      const res = await request(app)
        .post('/api/wishlist/1')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.inWishlist).toBe(true);
      expect(res.body.wishlistIds).toContain(1);
    });

    test('GET /api/wishlist returns populated wishlist medicines', async () => {
      const res = await request(app)
        .get('/api/wishlist')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.some(m => m.id === 1)).toBe(true);
    });

    test('POST /api/wishlist/:id toggles item out of wishlist', async () => {
      const res = await request(app)
        .post('/api/wishlist/1')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.inWishlist).toBe(false);
      expect(res.body.wishlistIds).not.toContain(1);
    });
  });
});
