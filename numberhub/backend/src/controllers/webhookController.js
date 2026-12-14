const { getProvider } = require('../providers');
const messageService = require('../services/messageService');
const { PhoneNumber, Assignment, Country } = require('../models');
const { notifyUserIncomingCall } = require('../bot');

class WebhookController {
  async handleSmsWebhook(req, res, next) {
    try {
      const provider = getProvider();

      // 1. Webhook Signature / Secret Verification
      const isValid = provider.verifyWebhook(req);
      if (!isValid) {
        console.warn('[Webhook] Rejected webhook request with invalid signature or secret.');
        return res.status(401).json({
          success: false,
          message: 'Webhook signature verification failed.',
        });
      }

      // 2. Parse and normalize incoming message
      const parsedData = provider.parseIncomingMessage(req);

      // 3. Process inbound message
      const result = await messageService.processInboundMessage(parsedData);

      if (!result.success && result.reason === 'unregistered_number') {
        return res.status(404).json({
          success: false,
          message: 'Recipient number is not an authorized service number.',
        });
      }

      if (!result.success && result.reason === 'no_active_assignment') {
        return res.status(200).json({
          success: true,
          status: 'ignored_unassigned_number',
        });
      }

      res.status(200).json({
        success: true,
        status: result.duplicate ? 'duplicate_ignored' : 'processed',
        messageId: result.message?._id,
        notifiedUser: result.notified,
      });
    } catch (error) {
      console.error('[Webhook] Inbound processing error:', error.message);
      res.status(400).json({
        success: false,
        message: error.message || 'Error processing webhook payload.',
      });
    }
  }

  /**
   * Receive forwarded OTP + number from another bot or service
   * POST /api/webhooks/otp
   */
  async handleForwardedOtp(req, res) {
    try {
      const expectedSecret = process.env.OTP_FORWARD_SECRET;
      if (expectedSecret) {
        const providedSecret =
          req.headers['x-webhook-secret'] ||
          req.headers['x-api-key'] ||
          req.body?.secret ||
          req.query?.secret;
        if (providedSecret !== expectedSecret) {
          return res.status(401).json({
            success: false,
            message: 'Invalid OTP forward secret.',
          });
        }
      }

      const to = req.body?.number || req.body?.to || req.body?.phoneNumber;
      const otp = req.body?.otp || req.body?.code;
      const rawBody = req.body?.body || req.body?.message;
      const audioBase64 = req.body?.audioBase64 ? String(req.body.audioBase64) : '';
      const audioFilename = req.body?.audioFilename ? String(req.body.audioFilename) : 'call.wav';
      const audioBuffer = audioBase64 ? Buffer.from(audioBase64, 'base64') : null;
      const body = rawBody
        ? String(rawBody)
        : otp
        ? `Your OTP code is ${otp}`
        : audioBuffer && audioBuffer.length > 0
        ? '(Voice call recording attached)'
        : '';

      if (!to || !body) {
        return res.status(400).json({
          success: false,
          message: 'Both "number" (or "to") and "otp" (or "body"/"message"/"audioBase64") are required.',
        });
      }

      const result = await messageService.processInboundMessage({
        providerMessageId: req.body?.messageId || req.body?.providerMessageId || undefined,
        from: req.body?.from || 'ForwardedBot',
        to: String(to),
        body,
        otp: otp ? String(otp) : undefined,
        audioBuffer,
        audioFilename,
        receivedAt: req.body?.receivedAt ? new Date(req.body.receivedAt) : new Date(),
      });

      if (!result.success && result.reason === 'unregistered_number') {
        return res.status(404).json({
          success: false,
          message: 'Recipient number is not registered in inventory.',
        });
      }

      if (!result.success && result.reason === 'no_active_assignment') {
        return res.status(200).json({
          success: true,
          status: 'ignored_unassigned_number',
        });
      }

      return res.status(200).json({
        success: true,
        status: result.duplicate ? 'duplicate_ignored' : 'processed',
        messageId: result.message?._id,
        chargedAmount: result.chargedAmount ?? 0,
        remainingBalance: result.remainingBalance,
        notifiedUser: result.notified,
      });
    } catch (error) {
      console.error('[Webhook] Forwarded OTP error:', error.message);
      return res.status(400).json({
        success: false,
        message: error.message || 'Error processing forwarded OTP.',
      });
    }
  }

  /**
   * Notify assigned user immediately when a live call starts on Orange panel
   * POST /api/webhooks/call-started
   */
  async handleIncomingCallNotice(req, res) {
    try {
      const expectedSecret = process.env.OTP_FORWARD_SECRET;
      if (expectedSecret) {
        const providedSecret =
          req.headers['x-webhook-secret'] || req.headers['x-api-key'] || req.body?.secret;
        if (providedSecret !== expectedSecret) {
          return res.status(401).json({ success: false, message: 'Invalid secret.' });
        }
      }

      const rawTo = String(req.body?.number || req.body?.to || '').replace(/\s+/g, '').trim();
      if (!rawTo) {
        return res.status(400).json({ success: false, message: 'number is required.' });
      }

      const candidates = rawTo.startsWith('+') ? [rawTo] : [rawTo, `+${rawTo}`];
      const phone = await PhoneNumber.findOne({ number: { $in: candidates } }).lean();
      if (!phone) {
        return res.status(404).json({ success: false, message: 'Number not found.' });
      }

      const assignment = await Assignment.findOne({
        phoneNumberId: phone._id,
        status: 'active',
      })
        .populate('userId', 'telegramId')
        .lean();

      if (!assignment?.userId?.telegramId) {
        return res.status(200).json({ success: true, notified: false });
      }

      const country = phone.countryId
        ? await Country.findById(phone.countryId).select('flag').lean()
        : null;

      const notified = await notifyUserIncomingCall(assignment.userId.telegramId, {
        to: phone.number,
        countryFlag: country?.flag || '📞',
      });

      return res.status(200).json({ success: true, notified });
    } catch (error) {
      console.error('[Webhook] Incoming call notice error:', error.message);
      return res.status(400).json({ success: false, message: error.message });
    }
  }
}

module.exports = new WebhookController();
