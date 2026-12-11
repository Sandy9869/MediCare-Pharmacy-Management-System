const express = require('express');
const { body, validationResult } = require('express-validator');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// POST /api/orders (Create new order inside a DB transaction)
router.post(
  '/',
  requireAuth,
  [
    body('address').isObject().withMessage('Delivery address object is required.'),
    body('address.full_name').trim().notEmpty().withMessage('Full name is required in address.'),
    body('address.phone').trim().notEmpty().withMessage('Phone number is required in address.'),
    body('address.address_line1').trim().notEmpty().withMessage('Address line 1 is required.'),
    body('address.city').trim().notEmpty().withMessage('City is required.'),
    body('address.state').trim().notEmpty().withMessage('State is required.'),
    body('address.postal_code').trim().notEmpty().withMessage('Postal code is required.')
  ],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg, errors: errors.array() });
    }

    const { address, payment_method = 'Cash on Delivery' } = req.body;
    let items = req.body.items;

    // If items not sent explicitly, use items from user's current saved cart
    if (!Array.isArray(items) || items.length === 0) {
      try {
        items = JSON.parse(req.user.cart_json || '[]');
      } catch {
        items = [];
      }
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Cannot place an order with an empty cart.' });
    }

    // Begin Database Transaction
    db.exec('BEGIN TRANSACTION');

    try {
      let orderTotal = 0;
      const orderItemsToInsert = [];

      for (const item of items) {
        const qty = parseInt(item.quantity);
        if (isNaN(qty) || qty <= 0) {
          throw new Error(`Invalid quantity for item ID ${item.id}`);
        }

        const med = db.prepare('SELECT id, name, price, stock, requires_prescription FROM medicines WHERE id = ?').get(item.id);
        if (!med) {
          throw new Error(`Medicine with ID ${item.id} not found.`);
        }

        // Rx Prescription Check
        if (med.requires_prescription === 1) {
          const approvedRx = db.prepare("SELECT id FROM prescriptions WHERE user_id = ? AND status = 'approved'").get(req.user.id);
          if (!approvedRx) {
            throw new Error(`Prescription required: '${med.name}' is an Rx medication requiring an approved prescription before placing an order.`);
          }
        }

        // Stock check
        if (med.stock < qty) {
          throw new Error(`Insufficient stock for '${med.name}'. Available: ${med.stock}, requested: ${qty}.`);
        }

        // Deduct stock
        db.prepare('UPDATE medicines SET stock = stock - ? WHERE id = ?').run(qty, med.id);

        const itemSubtotal = Number(med.price) * qty;
        orderTotal += itemSubtotal;

        orderItemsToInsert.push({
          medicine_id: med.id,
          name: med.name,
          price: Number(med.price),
          quantity: qty
        });
      }

      // Format snapshot address
      const addressSnapshot = JSON.stringify({
        full_name: address.full_name,
        phone: address.phone,
        address_line1: address.address_line1,
        address_line2: address.address_line2 || '',
        city: address.city,
        state: address.state,
        postal_code: address.postal_code
      });

      // Insert into orders table
      const orderInsert = db.prepare(`
        INSERT INTO orders (user_id, total, status, payment_method, address_snapshot)
        VALUES (?, ?, 'Placed', ?, ?)
      `).run(req.user.id, orderTotal, payment_method, addressSnapshot);

      const orderId = orderInsert.lastInsertRowid;

      // Insert order items
      const insertItem = db.prepare(`
        INSERT INTO order_items (order_id, medicine_id, name, price, quantity)
        VALUES (?, ?, ?, ?, ?)
      `);

      for (const oi of orderItemsToInsert) {
        insertItem.run(orderId, oi.medicine_id, oi.name, oi.price, oi.quantity);
      }

      // Clear user cart in DB
      db.prepare("UPDATE users SET cart_json = '[]' WHERE id = ?").run(req.user.id);

      // Commit transaction
      db.exec('COMMIT');

      const createdOrder = {
        id: orderId,
        user_id: req.user.id,
        total: orderTotal,
        status: 'Placed',
        payment_method,
        address: JSON.parse(addressSnapshot),
        items: orderItemsToInsert,
        created_at: new Date().toISOString()
      };

      res.status(201).json({
        message: 'Order placed successfully.',
        order: createdOrder
      });
    } catch (err) {
      db.exec('ROLLBACK');
      console.error('Order creation failed:', err.message);
      return res.status(400).json({ error: err.message });
    }
  }
);

// GET /api/orders (List current user's order history)
router.get('/', requireAuth, (req, res) => {
  try {
    const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id);

    const getItems = db.prepare(`
      SELECT oi.*, m.image_url, m.dosage_form
      FROM order_items oi
      LEFT JOIN medicines m ON m.id = oi.medicine_id
      WHERE oi.order_id = ?
    `);

    const detailedOrders = orders.map(ord => {
      let address = {};
      try {
        address = JSON.parse(ord.address_snapshot);
      } catch {}

      return {
        ...ord,
        address,
        items: getItems.all(ord.id)
      };
    });

    res.json(detailedOrders);
  } catch (err) {
    console.error('Fetch orders error:', err);
    res.status(500).json({ error: 'Failed to fetch order history.' });
  }
});

// GET /api/orders/:id (Get single order details)
router.get('/:id', requireAuth, (req, res) => {
  try {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    if (order.user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const items = db.prepare(`
      SELECT oi.*, m.image_url, m.dosage_form
      FROM order_items oi
      LEFT JOIN medicines m ON m.id = oi.medicine_id
      WHERE oi.order_id = ?
    `).all(order.id);

    let address = {};
    try {
      address = JSON.parse(order.address_snapshot);
    } catch {}

    res.json({
      ...order,
      address,
      items
    });
  } catch (err) {
    console.error('Single order fetch error:', err);
    res.status(500).json({ error: 'Failed to fetch order details.' });
  }
});

// PUT /api/orders/:id/cancel (Cancel order and restore stock if status is Placed)
router.put('/:id/cancel', requireAuth, (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  if (order.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied.' });
  }

  if (order.status !== 'Placed') {
    return res.status(400).json({
      error: `Order cannot be cancelled because it is already '${order.status}'. Only 'Placed' orders can be cancelled.`
    });
  }

  db.exec('BEGIN TRANSACTION');
  try {
    // 1. Mark status as Cancelled
    db.prepare("UPDATE orders SET status = 'Cancelled' WHERE id = ?").run(order.id);

    // 2. Restore stock for each item in the order
    const items = db.prepare('SELECT medicine_id, quantity FROM order_items WHERE order_id = ?').all(order.id);
    const restoreStock = db.prepare('UPDATE medicines SET stock = stock + ? WHERE id = ?');

    for (const item of items) {
      restoreStock.run(item.quantity, item.medicine_id);
    }

    db.exec('COMMIT');
    res.json({ message: 'Order has been cancelled successfully and product stock has been restored.', status: 'Cancelled' });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Order cancellation error:', err);
    res.status(500).json({ error: 'Failed to cancel order.' });
  }
});

// POST /api/orders/:id/reorder (Adds all items from an order back into the user's cart)
router.post('/:id/reorder', requireAuth, (req, res) => {
  try {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const items = db.prepare('SELECT medicine_id, quantity FROM order_items WHERE order_id = ?').all(order.id);
    let cart = [];
    try {
      cart = JSON.parse(req.user.cart_json || '[]');
    } catch {}

    let addedCount = 0;
    for (const oi of items) {
      const med = db.prepare('SELECT id, name, price, stock, dosage_form, requires_prescription, image_url FROM medicines WHERE id = ?').get(oi.medicine_id);
      if (!med || med.stock <= 0) continue;

      const existingIdx = cart.findIndex(c => c.id === med.id);
      if (existingIdx > -1) {
        cart[existingIdx].quantity = Math.min(cart[existingIdx].quantity + oi.quantity, med.stock);
      } else {
        cart.push({
          id: med.id,
          name: med.name,
          price: Number(med.price),
          stock: med.stock,
          dosage_form: med.dosage_form || '',
          requires_prescription: med.requires_prescription || 0,
          image_url: med.image_url || '/images/medicine-placeholder.svg',
          quantity: Math.min(oi.quantity, med.stock)
        });
      }
      addedCount++;
    }

    db.prepare('UPDATE users SET cart_json = ? WHERE id = ?').run(JSON.stringify(cart), req.user.id);
    res.json({ message: `${addedCount} items added to your cart.`, cart });
  } catch (err) {
    console.error('Reorder error:', err);
    res.status(500).json({ error: 'Failed to process reorder.' });
  }
});

module.exports = router;
