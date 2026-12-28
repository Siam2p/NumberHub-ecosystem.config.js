const { getProvider } = require('../providers');
const messageService = require('../services/messageService');
const { PhoneNumber, Assignment, Country } = require('../models');

class WebhookController {
  _verifySecret(req) {
    const expectedSecret = process.env.OTP_FORWARD_SECRET;
    if (!expectedSecret) return true;
    const providedSecret =
      req.headers['x-webhook-secret'] || req.headers['x-api-key'] || req.body?.secret;
    return providedSecret === expectedSecret;
  }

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
   * Notify user & alert group immediately when a live call starts/is received
   * POST /api/webhooks/call-started
   */
  async handleIncomingCallNotice(req, res) {
    try {
      if (!this._verifySecret(req)) {
        return res.status(401).json({ success: false, message: 'Invalid secret.' });
      }

      const rawTo = String(req.body?.number || req.body?.to || req.body?.b_number || '').replace(/\s+/g, '').trim();
      const from = String(req.body?.from || req.body?.a_number || req.body?.caller || '').trim();
      if (!rawTo) {
        return res.status(400).json({ success: false, message: 'number is required.' });
      }

      const digits = rawTo.replace(/\D/g, '');
      const candidates = [rawTo, digits, `+${digits}`];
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

      const country = phone.countryId
        ? await Country.findById(phone.countryId).select('flag').lean()
        : null;

      const { notifyUserIncomingCall, notifyChannelCallAlert } = require('../bot');
      let notified = false;

      if (assignment?.userId?.telegramId) {
        notified = await notifyUserIncomingCall(assignment.userId.telegramId, {
          to: phone.number,
          from,
          countryFlag: country?.flag || '📞',
        });
      }

      await notifyChannelCallAlert({
        to: phone.number,
        from: from || 'Call',
        receivedAt: new Date(),
        service: assignment?.service || 'whatsapp',
        eventType: 'call',
      }).catch(() => {});

      return res.status(200).json({ success: true, notified });
    } catch (error) {
      console.error('[Webhook] Incoming call notice error:', error.message);
      return res.status(400).json({ success: false, message: error.message });
    }
  }

  /**
   * Handle completed voice recording:
   * - If OTP text/code is provided or extractable, deliver OTP normally.
   * - Otherwise forward the FULL voice recording (audioUrl or audioBase64) to the user!
   * POST /api/webhooks/voice
   */
  async handleVoiceRecording(req, res) {
    try {
      if (!this._verifySecret(req)) {
        return res.status(401).json({ success: false, message: 'Invalid secret.' });
      }

      const { number, to, from = 'Voice Call', transcript = '', otpCode = '', audioUrl = '', audioBase64 = '', fileName = 'otp-call.mp3' } = req.body || {};
      const rawTo = String(number || to || '').replace(/\s+/g, '').trim();
      if (!rawTo) {
        return res.status(400).json({ success: false, message: 'number is required.' });
      }

      const digits = rawTo.replace(/\D/g, '');
      const candidates = [rawTo, digits, `+${digits}`];
      const phone = await PhoneNumber.findOne({ number: { $in: candidates } }).lean();
      if (!phone) {
        return res.status(404).json({ success: false, message: 'Number not found.' });
      }

      const provider = getProvider();
      const extractedOtp = otpCode || (provider.extractOtp ? provider.extractOtp(transcript) : null);

      if (extractedOtp || transcript) {
        const result = await messageService.processInboundMessage({
          providerMessageId: req.body?.id || `voice_${digits}_${Date.now()}`,
          from,
          to: phone.number,
          body: transcript || `Voice OTP: ${extractedOtp}`,
          receivedAt: new Date(),
        });
        if (extractedOtp) {
          return res.status(200).json({ success: true, mode: 'otp', otpCode: extractedOtp, result });
        }
      }

      // Fallback: forward the full voice recording when OTP could not be extracted
      const assignment = await Assignment.findOne({
        phoneNumberId: phone._id,
        status: 'active',
      })
        .populate('userId', 'telegramId')
        .lean();

      const { notifyUserVoiceAudio, notifyChannelCallAlert } = require('../bot');
      let notified = false;

      if (assignment?.userId?.telegramId) {
        const audioBuffer = audioBase64 ? Buffer.from(audioBase64, 'base64') : null;
        notified = await notifyUserVoiceAudio(assignment.userId.telegramId, {
          to: phone.number,
          from,
          audioUrl,
          audioBuffer,
          fileName,
        });
      }

      await notifyChannelCallAlert({
        to: phone.number,
        from,
        receivedAt: new Date(),
        service: assignment?.service || 'whatsapp',
        eventType: 'call',
      }).catch(() => {});

      return res.status(200).json({ success: true, mode: 'voice_audio', notified });
    } catch (error) {
      console.error('[Webhook] Voice recording error:', error.message);
      return res.status(400).json({ success: false, message: error.message });
    }
  }
}

module.exports = new WebhookController();
