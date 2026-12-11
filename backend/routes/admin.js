const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();

// All routes here require administrator role
router.use(requireAdmin);

// GET /api/admin/overview (KPI cards, charts, and low-stock list)
router.get('/overview', (req, res) => {
  try {
    // 1. Total sales (excluding cancelled)
    const salesRow = db.prepare("SELECT COALESCE(SUM(total), 0) AS total FROM orders WHERE status != 'Cancelled'").get();
    const totalSales = Number(salesRow.total);

    // 2. Orders today
    const ordersTodayRow = db.prepare("SELECT COUNT(*) AS count FROM orders WHERE DATE(created_at) = DATE('now')").get();
    const ordersToday = ordersTodayRow.count;

    // 3. Total medicines
    const totalMedsRow = db.prepare('SELECT COUNT(*) AS count FROM medicines').get();
    const totalMedicines = totalMedsRow.count;

    // 4. Low stock count (< 10 units)
    const lowStockCountRow = db.prepare('SELECT COUNT(*) AS count FROM medicines WHERE stock < 10').get();
    const lowStockCount = lowStockCountRow.count;

    // 5. Pending prescriptions
    const pendingRxRow = db.prepare("SELECT COUNT(*) AS count FROM prescriptions WHERE status = 'pending'").get();
    const pendingPrescriptions = pendingRxRow.count;

    // 6. Low stock list
    const lowStockMedicines = db.prepare(`
      SELECT m.id, m.name, m.generic_name, m.stock, m.price, m.dosage_form, c.name AS category
      FROM medicines m
      JOIN categories c ON c.id = m.category_id
      WHERE m.stock < 10
      ORDER BY m.stock ASC, m.name ASC
      LIMIT 15
    `).all();

    // 7. Sales per day for the last 7 days
    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      last7Days.push(dateStr);
    }

    const salesByDateQuery = db.prepare(`
      SELECT DATE(created_at) AS order_date, COALESCE(SUM(total), 0) AS daily_total
      FROM orders
      WHERE status != 'Cancelled' AND DATE(created_at) >= DATE('now', '-6 days')
      GROUP BY DATE(created_at)
    `).all();

    const salesMap = {};
    salesByDateQuery.forEach(r => { salesMap[r.order_date] = Number(r.daily_total); });

    const salesTrend = last7Days.map(dStr => ({
      date: dStr,
      label: new Date(dStr).toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' }),
      sales: salesMap[dStr] || 0
    }));

    // 8. Top 5 selling medicines
    const topSelling = db.prepare(`
      SELECT oi.name, SUM(oi.quantity) AS total_qty, SUM(oi.price * oi.quantity) AS total_sales
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      WHERE o.status != 'Cancelled'
      GROUP BY oi.medicine_id, oi.name
      ORDER BY total_qty DESC
      LIMIT 5
    `).all();

    res.json({
      cards: {
        totalSales,
        ordersToday,
        totalMedicines,
        lowStockCount,
        pendingPrescriptions
      },
      lowStockMedicines,
      salesTrend,
      topSelling
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load dashboard statistics.' });
  }
});

// GET /api/admin/orders (List all orders with user details and optional filters)
router.get('/orders', (req, res) => {
  try {
    const status = (req.query.status || '').trim();
    let query = `
      SELECT o.*, u.name AS customer_name, u.email AS customer_email
      FROM orders o
      JOIN users u ON u.id = o.user_id
    `;
    const params = [];

    if (status) {
      query += ' WHERE o.status = ? ';
      params.push(status);
    }

    query += ' ORDER BY o.id DESC LIMIT 100 ';
    const orders = db.prepare(query).all(...params);

    const getItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?');

    const detailedOrders = orders.map(ord => {
      let address = {};
      try { address = JSON.parse(ord.address_snapshot); } catch {}
      return {
        ...ord,
        address,
        items: getItems.all(ord.id)
      };
    });

    res.json(detailedOrders);
  } catch (err) {
    console.error('Admin orders fetch error:', err);
    res.status(500).json({ error: 'Failed to load orders.' });
  }
});

// PUT /api/admin/orders/:id/status (Update order status and handle stock restore if cancelled)
router.put('/orders/:id/status', (req, res) => {
  const { status } = req.body;
  const validStatuses = ['Placed', 'Packed', 'Shipped', 'Delivered', 'Cancelled'];

  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
  }

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  db.exec('BEGIN TRANSACTION');
  try {
    // If order was not cancelled, and is now being cancelled -> restore stock
    if (order.status !== 'Cancelled' && status === 'Cancelled') {
      const items = db.prepare('SELECT medicine_id, quantity FROM order_items WHERE order_id = ?').all(order.id);
      const restoreStock = db.prepare('UPDATE medicines SET stock = stock + ? WHERE id = ?');
      for (const item of items) {
        restoreStock.run(item.quantity, item.medicine_id);
      }
    }

    // Update status
    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, order.id);

    db.exec('COMMIT');
    res.json({ message: `Order #${order.id} status updated to ${status}.`, status });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Update order status error:', err);
    res.status(500).json({ error: 'Failed to update order status.' });
  }
});

// GET /api/admin/prescriptions (All prescriptions for admin review)
router.get('/prescriptions', (req, res) => {
  try {
    const status = (req.query.status || '').trim();
    let query = `
      SELECT p.*, u.name AS user_name, u.email AS user_email
      FROM prescriptions p
      JOIN users u ON u.id = p.user_id
    `;
    const params = [];

    if (status) {
      query += ' WHERE p.status = ? ';
      params.push(status);
    }

    query += " ORDER BY CASE WHEN p.status = 'pending' THEN 1 ELSE 2 END, p.id DESC ";
    const list = db.prepare(query).all(...params);

    res.json(list);
  } catch (err) {
    console.error('Admin prescriptions fetch error:', err);
    res.status(500).json({ error: 'Failed to load prescriptions.' });
  }
});

module.exports = router;
