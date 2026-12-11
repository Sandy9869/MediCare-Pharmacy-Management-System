const express = require('express');
const cors = require('cors');
const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');

require('dotenv').config({ path: path.join(__dirname, '.env') });

const db = require('./db');
const { requireAuth, requireAdmin } = require('./middleware/auth');
const authRoutes = require('./routes/auth');
const ordersRoutes = require('./routes/orders');
const prescriptionsRoutes = require('./routes/prescriptions');
const adminRoutes = require('./routes/admin');
const wishlistRoutes = require('./routes/wishlist');

const app = express();

// Security HTTP headers with Helmet (permissive CSP for local scripts/styles)
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));

// CORS setup
app.use(cors());

// Parse JSON request bodies
app.use(express.json());

// Serve static frontend files
app.use(express.static(path.join(__dirname, '../frontend')));

// Rate limiter for authentication routes to prevent brute-force attacks
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 50, // max 50 requests per IP per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts from this IP, please try again after 15 minutes.' }
});

// Auth endpoints (Phase 2)
app.use('/api/auth', authLimiter, authRoutes);

// Order endpoints (Phase 3)
app.use('/api/orders', ordersRoutes);

// Prescription endpoints (Phase 4)
app.use('/api/prescriptions', prescriptionsRoutes);

// Admin Analytics & Operations endpoints (Phase 5)
app.use('/api/admin', adminRoutes);

// Wishlist endpoints (Phase 6)
app.use('/api/wishlist', wishlistRoutes);

// Categories endpoint
app.get('/api/categories', (req, res) => {
  res.json(db.prepare('SELECT id, name FROM categories ORDER BY name').all());
});

// Medicines catalog endpoint with filters, search, sort, pagination
app.get('/api/medicines', (req, res) => {
  const q = (req.query.q || '').trim();
  const category = parseInt(req.query.category) || null;
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const limit = Math.min(parseInt(req.query.limit) || 12, 50);
  const sorts = {
    price_asc: 'm.price ASC',
    price_desc: 'm.price DESC',
    name: 'm.name ASC'
  };
  const orderBy = sorts[req.query.sort] || 'm.name ASC';

  const where = [];
  const params = [];

  if (q) {
    where.push('(m.name LIKE ? OR m.generic_name LIKE ? OR m.manufacturer LIKE ? OR m.keywords LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }

  if (category) {
    where.push('m.category_id = ?');
    params.push(category);
  }

  // Price range filters
  if (req.query.min_price != null && req.query.min_price !== '') {
    const minPrice = parseFloat(req.query.min_price);
    if (!isNaN(minPrice)) {
      where.push('m.price >= ?');
      params.push(minPrice);
    }
  }

  if (req.query.max_price != null && req.query.max_price !== '') {
    const maxPrice = parseFloat(req.query.max_price);
    if (!isNaN(maxPrice)) {
      where.push('m.price <= ?');
      params.push(maxPrice);
    }
  }

  // In-stock only filter
  if (req.query.in_stock === '1' || req.query.in_stock === 'true') {
    where.push('m.stock > 0');
  }

  // Prescription-only filter
  if (
    req.query.requires_prescription === '1' ||
    req.query.requires_prescription === 'true' ||
    req.query.rx === '1' ||
    req.query.rx === 'true'
  ) {
    where.push('m.requires_prescription = 1');
  }

  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const total = db.prepare(`SELECT COUNT(*) AS c FROM medicines m ${clause}`).get(...params).c;
  const items = db.prepare(`
    SELECT m.id, m.name, m.generic_name, m.manufacturer, m.price, m.dosage_form,
           m.description, m.requires_prescription, m.stock, m.image_url, m.keywords, c.name AS category
    FROM medicines m JOIN categories c ON c.id = m.category_id
    ${clause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...params, limit, (page - 1) * limit);

  res.json({ page, limit, total, items });
});

// Single medicine endpoint with similar recommendations
app.get('/api/medicines/:id', (req, res) => {
  const row = db.prepare(`SELECT m.*, c.name AS category FROM medicines m
    JOIN categories c ON c.id = m.category_id WHERE m.id = ?`).get(req.params.id);

  if (!row) return res.status(404).json({ error: 'Not found' });

  const similar = db.prepare(`
    SELECT m.id, m.name, m.generic_name, m.manufacturer, m.price, m.dosage_form,
           m.stock, m.requires_prescription, m.image_url, c.name AS category,
           CASE WHEN m.generic_name = ? AND m.generic_name IS NOT NULL AND m.generic_name != '' THEN 1 ELSE 2 END AS match_rank
    FROM medicines m
    JOIN categories c ON c.id = m.category_id
    WHERE m.id != ? AND (
      (m.generic_name = ? AND m.generic_name IS NOT NULL AND m.generic_name != '') OR
      m.category_id = ?
    )
    ORDER BY match_rank ASC, m.name ASC
    LIMIT 4
  `).all(row.generic_name || '', row.id, row.generic_name || '', row.category_id);

  res.json({ ...row, similar });
});

app.get('/api/medicines/:id/similar', (req, res) => {
  const row = db.prepare('SELECT id, generic_name, category_id FROM medicines WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Not found' });

  const similar = db.prepare(`
    SELECT m.id, m.name, m.generic_name, m.manufacturer, m.price, m.dosage_form,
           m.stock, m.requires_prescription, m.image_url, c.name AS category,
           CASE WHEN m.generic_name = ? AND m.generic_name IS NOT NULL AND m.generic_name != '' THEN 1 ELSE 2 END AS match_rank
    FROM medicines m
    JOIN categories c ON c.id = m.category_id
    WHERE m.id != ? AND (
      (m.generic_name = ? AND m.generic_name IS NOT NULL AND m.generic_name != '') OR
      m.category_id = ?
    )
    ORDER BY match_rank ASC, m.name ASC
    LIMIT 4
  `).all(row.generic_name || '', row.id, row.generic_name || '', row.category_id);

  res.json(similar);
});

// Autocomplete suggestions
app.get('/api/suggest', (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json([]);
  res.json(db.prepare('SELECT id, name FROM medicines WHERE name LIKE ? LIMIT 5').all(`${q}%`));
});

// Admin-only endpoints protected by requireAdmin (Phase 2 JWT role middleware)
app.post(
  '/api/medicines',
  requireAdmin,
  [
    body('name').trim().notEmpty().withMessage('Medicine name is required.'),
    body('price').isFloat({ min: 0 }).withMessage('Valid non-negative price is required.'),
    body('category_id').isInt({ min: 1 }).withMessage('Valid category_id is required.')
  ],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg, errors: errors.array() });
    }

    const b = req.body;
    const r = db.prepare(`INSERT INTO medicines
      (name, generic_name, manufacturer, category_id, price, dosage_form, description, requires_prescription, stock, image_url, keywords)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        b.name,
        b.generic_name || null,
        b.manufacturer || null,
        b.category_id,
        b.price,
        b.dosage_form || null,
        b.description || null,
        b.requires_prescription ? 1 : 0,
        b.stock || 0,
        b.image_url || '/images/medicine-placeholder.svg',
        b.keywords || null
      );
    res.status(201).json({ id: r.lastInsertRowid, message: 'Medicine created successfully.' });
  }
);

app.put(
  '/api/medicines/:id',
  requireAdmin,
  [
    body('price').optional().isFloat({ min: 0 }).withMessage('Price must be non-negative.'),
    body('stock').optional().isInt({ min: 0 }).withMessage('Stock must be non-negative.')
  ],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg, errors: errors.array() });
    }

    const b = req.body;
    const r = db.prepare(`UPDATE medicines SET
      name = COALESCE(?, name),
      price = COALESCE(?, price),
      stock = COALESCE(?, stock),
      description = COALESCE(?, description),
      image_url = COALESCE(?, image_url),
      keywords = COALESCE(?, keywords)
      WHERE id = ?`)
      .run(b.name, b.price, b.stock, b.description, b.image_url, b.keywords, req.params.id);
    r.changes ? res.json({ updated: true, message: 'Medicine updated successfully.' }) : res.status(404).json({ error: 'Not found' });
  }
);

app.delete('/api/medicines/:id', requireAdmin, (req, res) => {
  const r = db.prepare('DELETE FROM medicines WHERE id = ?').run(req.params.id);
  r.changes ? res.json({ deleted: true, message: 'Medicine deleted successfully.' }) : res.status(404).json({ error: 'Not found' });
});

// 404 Not Found handler for undefined API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Centralized Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    error: err.message || 'Internal server error.',
    status
  });
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, '127.0.0.1', () => console.log(`MediCare running at http://localhost:${PORT}`));
}

module.exports = app;
