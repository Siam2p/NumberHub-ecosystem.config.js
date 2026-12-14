const express = require('express');
const router = express.Router();
const webhookController = require('../controllers/webhookController');

router.post('/sms', webhookController.handleSmsWebhook);
router.post('/otp', webhookController.handleForwardedOtp);
router.post('/forward-otp', webhookController.handleForwardedOtp);
router.post('/call-started', webhookController.handleIncomingCallNotice);

module.exports = router;
