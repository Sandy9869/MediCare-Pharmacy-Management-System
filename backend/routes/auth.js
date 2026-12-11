const express = require('express');
const { body, validationResult } = require('express-validator');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { requireAuth, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

// POST /api/auth/register
router.post(
  '/register',
  [
    body('name').trim().notEmpty().withMessage('Full name is required.'),
    body('email').trim().isEmail().withMessage('A valid email address is required.').normalizeEmail(),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters long.')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg, errors: errors.array() });
    }

    const { name, email, password } = req.body;

    try {
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email address already exists.' });
      }

      const password_hash = await bcrypt.hash(password, 10);
      const guestCart = Array.isArray(req.body.guestCart) ? JSON.stringify(req.body.guestCart) : '[]';

      const result = db.prepare(`
        INSERT INTO users (name, email, password_hash, role, cart_json)
        VALUES (?, ?, ?, 'customer', ?)
      `).run(name, email, password_hash, guestCart);

      const userId = result.lastInsertRowid;
      const token = jwt.sign({ id: userId, email, role: 'customer' }, JWT_SECRET, {
        expiresIn: JWT_EXPIRES_IN
      });

      res.status(201).json({
        message: 'Account registered successfully.',
        token,
        user: {
          id: userId,
          name,
          email,
          role: 'customer'
        },
        cart: JSON.parse(guestCart)
      });
    } catch (err) {
      console.error('Registration error:', err);
      res.status(500).json({ error: 'Registration failed due to a server error.' });
    }
  }
);

// POST /api/auth/login
router.post(
  '/login',
  [
    body('email').trim().isEmail().withMessage('A valid email address is required.').normalizeEmail(),
    body('password').notEmpty().withMessage('Password is required.')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg, errors: errors.array() });
    }

    const { email, password, guestCart } = req.body;

    try {
      const user = db.prepare('SELECT id, name, email, password_hash, role, cart_json FROM users WHERE email = ?').get(email);
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const validPassword = await bcrypt.compare(password, user.password_hash);
      if (!validPassword) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      // Merge guest cart with user cart if guestCart was provided
      let userCart = [];
      try {
        userCart = JSON.parse(user.cart_json || '[]');
      } catch {}

      if (Array.isArray(guestCart) && guestCart.length > 0) {
        guestCart.forEach(gItem => {
          // Verify medicine exists & get actual stock
          const med = db.prepare('SELECT id, name, price, stock, dosage_form, requires_prescription, image_url FROM medicines WHERE id = ?').get(gItem.id);
          if (!med || med.stock <= 0) return;

          const existingIdx = userCart.findIndex(u => u.id === gItem.id);
          if (existingIdx > -1) {
            userCart[existingIdx].quantity = Math.min(
              userCart[existingIdx].quantity + (gItem.quantity || 1),
              med.stock
            );
          } else {
            userCart.push({
              id: med.id,
              name: med.name,
              price: Number(med.price),
              stock: med.stock,
              dosage_form: med.dosage_form || '',
              requires_prescription: med.requires_prescription || 0,
              image_url: med.image_url || '/images/medicine-placeholder.svg',
              quantity: Math.min(gItem.quantity || 1, med.stock)
            });
          }
        });

        // Save merged cart back to user record
        db.prepare('UPDATE users SET cart_json = ? WHERE id = ?').run(JSON.stringify(userCart), user.id);
      }

      const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
      );

      res.json({
        message: 'Login successful.',
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role
        },
        cart: userCart
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Login failed due to a server error.' });
    }
  }
);

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  let cart = [];
  try {
    cart = JSON.parse(req.user.cart_json || '[]');
  } catch {}

  res.json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      created_at: req.user.created_at
    },
    cart
  });
});

// POST /api/auth/cart/sync (sync active cart for logged in user)
router.post('/cart/sync', requireAuth, (req, res) => {
  const { cart } = req.body;
  if (!Array.isArray(cart)) {
    return res.status(400).json({ error: 'cart must be an array' });
  }

  // Validate quantities against actual stock
  const validatedCart = [];
  for (const item of cart) {
    const med = db.prepare('SELECT id, name, price, stock, dosage_form, requires_prescription, image_url FROM medicines WHERE id = ?').get(item.id);
    if (med && med.stock > 0) {
      validatedCart.push({
        id: med.id,
        name: med.name,
        price: Number(med.price),
        stock: med.stock,
        dosage_form: med.dosage_form || '',
        requires_prescription: med.requires_prescription || 0,
        image_url: med.image_url || '/images/medicine-placeholder.svg',
        quantity: Math.min(Math.max(parseInt(item.quantity) || 1, 1), med.stock)
      });
    }
  }

  db.prepare('UPDATE users SET cart_json = ? WHERE id = ?').run(JSON.stringify(validatedCart), req.user.id);
  res.json({ cart: validatedCart });
});

module.exports = router;
