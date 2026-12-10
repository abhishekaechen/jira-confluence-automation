const express = require('express');
const { mockIdentity, requireJson, parseJson } = require('../middleware/api');

const router = express.Router();

function notImplemented(req, res) {
  res.status(501).json({
    error: { category: 'internal_error', message: 'This feature is not implemented.' }
  });
}

router.post('/previews', mockIdentity, requireJson, parseJson, notImplemented);
router.post('/operations', mockIdentity, requireJson, parseJson, notImplemented);
router.get('/operations/:operationId', mockIdentity, notImplemented);

module.exports = router;
