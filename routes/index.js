var express = require('express');
var router = express.Router();

// GET /  -> server chalu che e batave (health check). Aa API server che, HTML page nathi.
router.get('/', function (req, res) {
  res.json({ ok: true, name: 'Chat API' });
});

module.exports = router;
