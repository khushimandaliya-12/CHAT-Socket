// POST /users/upload  (form-data ma "file")
// Fakt file save kare ane eni details pachhi aape. Message socket thi mokalay che.
function uploadFile(req, res) {
  if (!req.file) return res.status(400).json({ error: 'File pasand karo' });
  res.json({
    file_url: `/uploads/${req.file.filename}`,
    file_name: req.file.originalname,
    file_type: req.file.mimetype,
    file_size: req.file.size,
  });
}

module.exports = { uploadFile };
