const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

// File backend/uploads ma save thay. Aa folder PUBLIC nathi:
// file fakt GET /uploads/<naam> route thi j khule, ane e route token + permission check kare.
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Ketli moti file chale (MB) ane ek vaar ma ketli - .env ma MAX_FILE_SIZE_MB
const MAX_MB = Number(process.env.MAX_FILE_SIZE_MB) || 10;

// Fakt aa type ni file j levani. .html / .js / .svg / .exe jevi file NAHI (khatarnak hoi shake).
const ALLOWED_EXT = [
  '.jpg', '.jpeg', '.png', '.gif', '.webp',
  '.pdf', '.txt', '.csv',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.zip', '.rar',
  '.mp3', '.wav', '.ogg', '.m4a', '.mp4', '.webm', '.mov',
];

// File name: "<userId>-<samay>-<random>.<ext>"
// Sharuat ma userId etle khabar pade ke file kone upload kari (bijo user e file potana message ma na vapri shake).
const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${req.user.id}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_EXT.includes(ext)) return cb(null, true);
    const err = new Error(`Aa type ni file na mokli shakay (${ext || 'extension vagar'})`);
    err.status = 400;
    cb(err);
  },
});

// Ek file, form field nu naam "file". Multer ni error JSON ma pachhi aapo.
function uploadSingle(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: `File ${MAX_MB} MB thi moti na chale` });
    }
    res.status(err.status || 400).json({ error: err.message });
  });
}

// Profile / group photo: fakt photo (jpg, png, gif, webp), 5 MB sudhi
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
const imageUpload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (IMAGE_EXT.includes(ext) && file.mimetype.startsWith('image/')) return cb(null, true);
    const err = new Error('Fakt photo (jpg, png, gif, webp) chale');
    err.status = 400;
    cb(err);
  },
});

function uploadImage(req, res, next) {
  imageUpload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Photo 5 MB thi moto na chale' });
    res.status(err.status || 400).json({ error: err.message });
  });
}

// "/uploads/<naam>" mathi naam kadho. Khoto format hoy (jem ke "../" thi bija folder ma javu) to null.
function storedName(fileUrl) {
  const match = typeof fileUrl === 'string' && fileUrl.match(/^\/uploads\/([\w-]+\.[a-z0-9]+)$/);
  return match ? match[1] : null;
}

module.exports = { uploadSingle, uploadImage, UPLOAD_DIR, storedName };
