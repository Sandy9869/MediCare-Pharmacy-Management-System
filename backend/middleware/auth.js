const jwt = require('jsonwebtoken');
const db = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || require('node:crypto').randomBytes(32).toString('hex');
const ADMIN_KEY = process.env.ADMIN_KEY;

function requireAuth(req, res, next) {
  // Check Authorization: Bearer <token>
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  // Backward compatibility fallback for legacy admin key in tests/headers
  if (!token && ADMIN_KEY && req.headers['x-api-key'] === ADMIN_KEY) {
    req.user = { id: 0, name: 'System Admin (API Key)', email: 'admin@medicare.com', role: 'admin' };
    return next();
  }

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. No token provided.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = db.prepare('SELECT id, name, email, role, cart_json, wishlist_json, created_at FROM users WHERE id = ?').get(decoded.id);

    if (!user) {
      return res.status(401).json({ error: 'User no longer exists.' });
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token has expired. Please login again.' });
    }
    return res.status(401).json({ error: 'Invalid authentication token.' });
  }
}

function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user && req.user.role === 'admin') {
      return next();
    }
    return res.status(403).json({ error: 'Forbidden: Admin access required.' });
  });
}

module.exports = {
  requireAuth,
  requireAdmin,
  JWT_SECRET
};
