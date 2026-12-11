const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// GET /api/wishlist (List saved medicines for the logged-in user)
router.get('/', requireAuth, (req, res) => {
  try {
    const userRow = db.prepare('SELECT wishlist_json FROM users WHERE id = ?').get(req.user.id);
    let wishlistIds = [];
    try {
      wishlistIds = JSON.parse(userRow?.wishlist_json || '[]');
    } catch {}

    if (wishlistIds.length === 0) {
      return res.json([]);
    }

    const placeholders = wishlistIds.map(() => '?').join(',');
    const items = db.prepare(`
      SELECT m.*, c.name AS category
      FROM medicines m
      JOIN categories c ON c.id = m.category_id
      WHERE m.id IN (${placeholders})
    `).all(...wishlistIds);

    res.json(items);
  } catch (err) {
    console.error('Wishlist fetch error:', err);
    res.status(500).json({ error: 'Failed to retrieve wishlist.' });
  }
});

// POST /api/wishlist/:medicineId (Toggle item in user's wishlist)
router.post('/:medicineId', requireAuth, (req, res) => {
  const medicineId = parseInt(req.params.medicineId);
  if (isNaN(medicineId)) {
    return res.status(400).json({ error: 'Invalid medicine ID.' });
  }

  const med = db.prepare('SELECT id, name FROM medicines WHERE id = ?').get(medicineId);
  if (!med) {
    return res.status(404).json({ error: 'Medicine not found.' });
  }

  const userRow = db.prepare('SELECT wishlist_json FROM users WHERE id = ?').get(req.user.id);
  let wishlistIds = [];
  try {
    wishlistIds = JSON.parse(userRow?.wishlist_json || '[]');
  } catch {}

  const existsIdx = wishlistIds.indexOf(medicineId);
  let inWishlist;

  if (existsIdx > -1) {
    wishlistIds.splice(existsIdx, 1);
    inWishlist = false;
  } else {
    wishlistIds.push(medicineId);
    inWishlist = true;
  }

  db.prepare('UPDATE users SET wishlist_json = ? WHERE id = ?').run(JSON.stringify(wishlistIds), req.user.id);

  res.json({
    message: inWishlist ? `Added ${med.name} to your wishlist.` : `Removed ${med.name} from your wishlist.`,
    inWishlist,
    wishlistIds
  });
});

module.exports = router;
