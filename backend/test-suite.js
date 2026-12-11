const http = require('http');
const app = require('./server');
const db = require('./db');
const fs = require('fs');
const path = require('path');

// Start temporary test server
const server = app.listen(3010, async () => {
  console.log('Testing server started on port 3010');

  function request(pathUrl, options = {}) {
    return new Promise((resolve, reject) => {
      const req = http.request(`http://localhost:3010${pathUrl}`, options, res => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode, headers: res.headers, text: data });
          }
        });
      });
      req.on('error', reject);
      if (options.body) {
        req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
      }
      req.end();
    });
  }

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`[PASS] ${message}`);
      passed++;
    } else {
      console.error(`[FAIL] ${message}`);
      failed++;
    }
  }

  try {
    // -------------------------------------------------------------
    // Setup Admin & Customer Tokens
    // -------------------------------------------------------------
    const adminLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { email: 'admin@medicare.com', password: 'Admin@123' }
    });
    assert(adminLogin.status === 200 && adminLogin.data.token, 'Admin account authenticated');
    const adminToken = adminLogin.data.token;

    const uniqueEmail = `cust_${Date.now()}@medicare.com`;
    const regRes = await request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { name: 'Normal Customer', email: uniqueEmail, password: 'Password@123' }
    });
    assert(regRes.status === 201 && regRes.data.token, 'Customer registered');
    const customerToken = regRes.data.token;

    // -------------------------------------------------------------
    // Phase 5: Admin Dashboard Access Control & Overview
    // -------------------------------------------------------------
    // 1. Regular customer cannot access Admin Overview (403 Forbidden)
    const custOverview = await request('/api/admin/overview', {
      headers: { 'Authorization': `Bearer ${customerToken}` }
    });
    assert(custOverview.status === 403, 'Phase 5: Non-admin customer forbidden (403) from Admin Overview');

    // 2. Admin successfully loads Overview with all 5 KPI cards
    const adminOverview = await request('/api/admin/overview', {
      headers: { 'Authorization': `Bearer ${adminToken}` }
    });
    assert(
      adminOverview.status === 200 &&
      adminOverview.data.cards &&
      adminOverview.data.cards.totalSales !== undefined &&
      adminOverview.data.cards.ordersToday !== undefined &&
      adminOverview.data.cards.totalMedicines >= 20 &&
      adminOverview.data.cards.lowStockCount !== undefined &&
      adminOverview.data.cards.pendingPrescriptions !== undefined,
      'Phase 5: Admin Overview returns 5 KPI cards (revenue, orders today, medicines, low stock, pending Rx)'
    );

    // 3. Overview returns 7-day sales trend and top selling analytics
    assert(
      Array.isArray(adminOverview.data.salesTrend) &&
      adminOverview.data.salesTrend.length === 7 &&
      Array.isArray(adminOverview.data.topSelling),
      'Phase 5: Admin Overview returns 7-day sales trend and top selling list for Chart.js'
    );

    // 4. Overview returns low stock list (< 10 units)
    assert(
      Array.isArray(adminOverview.data.lowStockMedicines) &&
      adminOverview.data.lowStockMedicines.every(m => m.stock < 10),
      'Phase 5: Admin Overview returns low stock medicines alert list'
    );

    // -------------------------------------------------------------
    // Phase 5: Admin Order Management
    // -------------------------------------------------------------
    // 5. Place an order as customer first
    const tAll = await request('/api/medicines?limit=50');
    const otcMed = tAll.data.items.find(m => m.requires_prescription === 0 && m.stock >= 10);

    const placeRes = await request('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${customerToken}`
      },
      body: {
        address: {
          full_name: 'Normal Customer',
          phone: '9988112233',
          address_line1: '123 Test St',
          city: 'Delhi',
          state: 'Delhi',
          postal_code: '110001'
        },
        items: [{ id: otcMed.id, quantity: 1 }]
      }
    });
    assert(placeRes.status === 201 && placeRes.data.order, 'Sample order created for admin management');
    const orderId = placeRes.data.order.id;

    // 6. Admin can list all orders
    const adminOrdersRes = await request('/api/admin/orders', {
      headers: { 'Authorization': `Bearer ${adminToken}` }
    });
    assert(
      adminOrdersRes.status === 200 &&
      Array.isArray(adminOrdersRes.data) &&
      adminOrdersRes.data.some(o => o.id === orderId && o.customer_name === 'Normal Customer'),
      'Phase 5: Admin can list customer orders with user info'
    );

    // 7. Admin updates order status (e.g. Placed -> Packed -> Shipped)
    const updatePackedRes = await request(`/api/admin/orders/${orderId}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`
      },
      body: { status: 'Packed' }
    });
    assert(
      updatePackedRes.status === 200 &&
      updatePackedRes.data.status === 'Packed',
      'Phase 5: Admin updates order status to Packed'
    );

    // -------------------------------------------------------------
    // Phase 5: Admin Prescription Verification Queue
    // -------------------------------------------------------------
    // 8. Admin can list all prescriptions in queue
    const adminRxList = await request('/api/admin/prescriptions', {
      headers: { 'Authorization': `Bearer ${adminToken}` }
    });
    assert(
      adminRxList.status === 200 &&
      Array.isArray(adminRxList.data),
      'Phase 5: Admin can access full prescription verification queue'
    );

    // -------------------------------------------------------------
    // Phase 5: Static File Verification for admin.html and admin.js
    // -------------------------------------------------------------
    const adminHtml = await request('/admin.html');
    assert(adminHtml.status === 200, 'Phase 5: admin.html is served successfully');

    const adminJs = await request('/admin.js');
    assert(adminJs.status === 200, 'Phase 5: admin.js is served successfully');

    const adminCss = await request('/admin.css');
    assert(adminCss.status === 200, 'Phase 5: admin.css is served successfully');

    // -------------------------------------------------------------
    // Phase 6: UX Polish, Symptom Search & Wishlist Testing
    // -------------------------------------------------------------
    // 1. Symptom search matching keywords
    const feverSearch = await request('/api/medicines?q=fever');
    assert(
      feverSearch.status === 200 &&
      feverSearch.data.total > 0 &&
      feverSearch.data.items.some(m => m.name.includes('Crocin') || m.name.includes('Dolo')),
      'Phase 6: Symptom search for "fever" matches keyword-tagged medicines (Crocin/Dolo)'
    );

    const aciditySearch = await request('/api/medicines?q=acidity');
    assert(
      aciditySearch.status === 200 &&
      aciditySearch.data.total > 0 &&
      aciditySearch.data.items.some(m => m.name.includes('Digene') || m.name.includes('Gelusil') || m.name.includes('Pan')),
      'Phase 6: Symptom search for "acidity" matches antacids & PPIs'
    );

    // 2. Wishlist authentication requirement (401 for unauthenticated)
    const unauthWishlist = await request('/api/wishlist');
    assert(unauthWishlist.status === 401, 'Phase 6: Unauthenticated wishlist access rejected (401)');

    // 3. Customer toggles a medicine into wishlist
    const crocinId = feverSearch.data.items[0].id;
    const addWishlist = await request(`/api/wishlist/${crocinId}`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${customerToken}` }
    });
    assert(
      addWishlist.status === 200 &&
      addWishlist.data.inWishlist === true &&
      Array.isArray(addWishlist.data.wishlistIds) &&
      addWishlist.data.wishlistIds.includes(crocinId),
      'Phase 6: Customer adds medicine to personal wishlist'
    );

    // 4. Customer retrieves saved wishlist
    const getWishlist = await request('/api/wishlist', {
      headers: { 'Authorization': `Bearer ${customerToken}` }
    });
    assert(
      getWishlist.status === 200 &&
      Array.isArray(getWishlist.data) &&
      getWishlist.data.some(m => m.id === crocinId),
      'Phase 6: Customer retrieves saved items from /api/wishlist'
    );

    // 5. Customer toggles the same medicine out of wishlist
    const removeWishlist = await request(`/api/wishlist/${crocinId}`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${customerToken}` }
    });
    assert(
      removeWishlist.status === 200 &&
      removeWishlist.data.inWishlist === false &&
      !removeWishlist.data.wishlistIds.includes(crocinId),
      'Phase 6: Customer toggles medicine out of wishlist'
    );

    console.log(`\nPhase 6 Verification Complete: ${passed} passed, ${failed} failed.`);
    server.close(() => {
      process.exit(failed === 0 ? 0 : 1);
    });
  } catch (err) {
    console.error('Test run failed with error:', err);
    server.close(() => process.exit(1));
  }
});
