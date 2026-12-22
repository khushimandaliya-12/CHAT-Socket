const storage = require('../utils/storage');
const { getSettings } = require('../utils/settings');

// POST /users/upload  (form-data ma "file")
// Fakt file save kare ane eni details pachhi aape. Message socket thi mokalay che.
// Admin panel ni "max file size" (.env ni hadd thi nani hoy shake) thi moti hoy to file kadhi ne na padvo.
async function uploadFile(req, res) {
  if (!req.file) return res.status(400).json({ error: 'Select a file' });
  const { max_file_size_mb: maxMb } = await getSettings().catch(() => ({}));
  if (maxMb && req.file.size > maxMb * 1024 * 1024) {
    await storage.remove(req.file.filename);
    return res.status(400).json({ error: `File must be under ${maxMb} MB` });
  }
  res.json({
    file_url: `/uploads/${req.file.filename}`,
    file_name: req.file.originalname,
    file_type: req.file.mimetype,
    file_size: req.file.size,
  });
}

module.exports = { uploadFile };
