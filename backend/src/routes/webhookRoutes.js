const express = require('express');
const router = express.Router();
const webhookController = require('../controllers/webhookController');
const binancePayWebhook = require('./webhooks/binancePay');

router.post('/sms', webhookController.handleSmsWebhook);
router.post('/call-started', webhookController.handleIncomingCallNotice);
router.post('/voice', webhookController.handleVoiceRecording);

// Binance Pay payment confirmation webhook
router.use('/', binancePayWebhook);

module.exports = router;
