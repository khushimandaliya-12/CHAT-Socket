const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const storage = require('../utils/storage');

// File pehla backend/uploads ma aave, pachhi utils/storage.js ene kayam jagya e mokle (live: Cloudinary). Koi jagya PUBLIC nathi:
// file fakt GET /uploads/<naam> route thi j khule, ane e route token + permission check kare.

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
const diskStorage = multer.diskStorage({
  destination: storage.UPLOAD_DIR,
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${req.user.id}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage: diskStorage,
  limits: { fileSize: MAX_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_EXT.includes(ext)) return cb(null, true);
    const err = new Error(`This file type can't be sent (${ext || 'no extension'})`);
    err.status = 400;
    cb(err);
  },
});

// Ek file, form field nu naam "file". Error JSON ma pachhi aapo.
function receiveFile(multerUpload, tooBig) {
  return (req, res, next) => {
    multerUpload.single('file')(req, res, async (err) => {
      if (err) {
        return res.status(err.status || 400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? tooBig : err.message });
      }
      if (!req.file) return next(); // file jaruri che ke nahi e controller nakki kare
      try {
        await storage.save(req.file.filename);
      } catch (saveErr) {
        console.error('❌ File save error:', saveErr.message);
        return res.status(502).json({ error: 'Upload failed. Please try again.' });
      }
      next();
    });
  };
}

const uploadSingle = receiveFile(upload, `File must be under ${MAX_MB} MB`);

// Profile / group photo: fakt photo (jpg, png, gif, webp), 5 MB sudhi
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
const imageUpload = multer({
  storage: diskStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (IMAGE_EXT.includes(ext) && file.mimetype.startsWith('image/')) return cb(null, true);
    const err = new Error('Only photos (jpg, png, gif, webp) are allowed');
    err.status = 400;
    cb(err);
  },
});

const uploadImage = receiveFile(imageUpload, 'Photo must be under 5 MB');

// Sticker: fakt png / webp / gif, 1 MB sudhi (same "<userId>-..." naam, same uploads folder)
const STICKER_TYPES = { 'image/png': ['.png'], 'image/webp': ['.webp'], 'image/gif': ['.gif'] };
const stickerUpload = multer({
  storage: diskStorage,
  limits: { fileSize: 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (STICKER_TYPES[file.mimetype]?.includes(ext)) return cb(null, true);
    const err = new Error('Sticker must be a PNG, WebP or GIF image');
    err.status = 400;
    cb(err);
  },
});

const uploadSticker = receiveFile(stickerUpload, 'Sticker must be under 1 MB');

// "/uploads/<naam>" mathi naam kadho. Khoto format hoy (jem ke "../" thi bija folder ma javu) to null.
function storedName(fileUrl) {
  const match = typeof fileUrl === 'string' && fileUrl.match(/^\/uploads\/([\w-]+\.[a-z0-9]+)$/);
  return match ? match[1] : null;
}

module.exports = { uploadSingle, uploadImage, uploadSticker, storedName, MAX_MB };
