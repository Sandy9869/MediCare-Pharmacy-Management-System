const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();
const uploadDir = path.join(__dirname, '../uploads');

// Ensure uploads folder exists
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer storage setup
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const cleanExt = ['.jpg', '.jpeg', '.png', '.pdf'].includes(ext) ? ext : '.jpg';
    const safeName = `rx_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${cleanExt}`;
    cb(null, safeName);
  }
});

// File filter: JPG, PNG, PDF only, max 5 MB
const fileFilter = (req, file, cb) => {
  const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
  const ext = path.extname(file.originalname).toLowerCase();
  const allowedExts = ['.jpg', '.jpeg', '.png', '.pdf'];

  if (allowedMimes.includes(file.mimetype) || allowedExts.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only JPG, PNG, and PDF documents are allowed.'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 } // 5 MB max
});

// POST /api/prescriptions/upload
router.post('/upload', requireAuth, (req, res) => {
  upload.single('prescription')(req, res, err => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'File size exceeds the 5 MB limit.' });
      }
      return res.status(400).json({ error: err.message || 'File upload failed.' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Please select a prescription file (JPG, PNG, or PDF).' });
    }

    const note = (req.body.note || '').trim();
    const relativePath = path.join('uploads', req.file.filename);

    try {
      const result = db.prepare(`
        INSERT INTO prescriptions (user_id, file_path, status, note)
        VALUES (?, ?, 'pending', ?)
      `).run(req.user.id, relativePath, note);

      const newRx = {
        id: result.lastInsertRowid,
        user_id: req.user.id,
        file_path: relativePath,
        status: 'pending',
        note,
        created_at: new Date().toISOString()
      };

      res.status(201).json({
        message: 'Prescription uploaded successfully. A licensed pharmacist will review it shortly.',
        prescription: newRx
      });
    } catch (dbErr) {
      console.error('Database insert error for prescription:', dbErr);
      res.status(500).json({ error: 'Failed to record prescription upload.' });
    }
  });
});

// GET /api/prescriptions (List user prescriptions or all for admin)
router.get('/', requireAuth, (req, res) => {
  try {
    const isAdminView = req.user.role === 'admin' && req.query.all === '1';
    let list;

    if (isAdminView) {
      list = db.prepare(`
        SELECT p.*, u.name AS user_name, u.email AS user_email
        FROM prescriptions p
        JOIN users u ON u.id = p.user_id
        ORDER BY p.id DESC
      `).all();
    } else {
      list = db.prepare(`
        SELECT * FROM prescriptions
        WHERE user_id = ?
        ORDER BY id DESC
      `).all(req.user.id);
    }

    res.json(list);
  } catch (err) {
    console.error('Fetch prescriptions error:', err);
    res.status(500).json({ error: 'Failed to load prescriptions.' });
  }
});

// GET /api/prescriptions/:id/file (Secure document download/view)
router.get('/:id/file', requireAuth, (req, res) => {
  try {
    const rx = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(req.params.id);
    if (!rx) {
      return res.status(404).json({ error: 'Prescription not found.' });
    }

    // Access control: only owner or admin
    if (rx.user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied to this document.' });
    }

    const fullPath = path.resolve(__dirname, '..', rx.file_path);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Prescription file not found on disk.' });
    }

    res.sendFile(fullPath);
  } catch (err) {
    console.error('File send error:', err);
    res.status(500).json({ error: 'Failed to retrieve file.' });
  }
});

// PUT /api/prescriptions/:id/status (Admin approval / rejection)
router.put('/:id/status', requireAdmin, (req, res) => {
  const { status, note } = req.body;
  if (!['approved', 'rejected', 'pending'].includes(status)) {
    return res.status(400).json({ error: "Status must be 'approved', 'rejected', or 'pending'." });
  }

  const rx = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(req.params.id);
  if (!rx) {
    return res.status(404).json({ error: 'Prescription not found.' });
  }

  const updatedNote = note !== undefined ? note : rx.note;
  db.prepare('UPDATE prescriptions SET status = ?, note = ? WHERE id = ?').run(status, updatedNote, rx.id);

  res.json({
    message: `Prescription #${rx.id} has been marked as ${status}.`,
    prescription: {
      ...rx,
      status,
      note: updatedNote
    }
  });
});

module.exports = router;
