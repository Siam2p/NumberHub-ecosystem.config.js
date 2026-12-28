/**
 * Background Live Poller for IPRN Elite
 *
 * 1. Polls `live_call:get_list_by_account_user` every 2s:
 *    - Sends instant "Call received" notification to the assigned user privately.
 *    - Sends call alert (no OTP) to ALERT_CHANNEL_ID (VOICE CAll OFF IPRAN).
 *    - Immediately triggers fast OTP follow-up checks on SMS MDR + Voice CDR + get_message_by_phone.
 * 2. Polls `sms.mdr_full:get_list` every 2s (24h window, under IPRN Elite's 2-day cap).
 * 3. Polls `cdr_full:get_list` every 2s (Voice CDR transcripts / OTP / recording URLs).
 */
const { Assignment, PhoneNumber, Country } = require('../models');
const { getProvider } = require('../providers');
const messageService = require('./messageService');

class IprnLivePoller {
  constructor() {
    this.callTimer = null;
    this.smsTimer = null;
    this.cdrTimer = null;
    this.running = false;
    this.pollingCalls = false;
    this.pollingSms = false;
    this.pollingCdr = false;
    this.seenCalls = new Set();
    this.seenSms = new Set();
    this.seenCdr = new Set();
    this.loggedCallSchema = false;
    this.loggedSmsSchema = false;
    this.loggedCdrSchema = false;
  }

  _remember(set, key, maxSize = 2000) {
    if (!key) return false;
    if (set.has(key)) return false;
    set.add(key);
    if (set.size > maxSize) {
      const first = set.values().next().value;
      set.delete(first);
    }
    return true;
  }

  _normalizeDigits(num = '') {
    return String(num || '').replace(/\D/g, '');
  }

  _getTimeWindow() {
    // Strictly under IPRN Elite's 2-day max interval (24h window centered on now handles timezone offsets)
    const startDate = new Date(Date.now() - 12 * 60 * 60 * 1000);
    const endDate = new Date(Date.now() + 12 * 60 * 60 * 1000);
    const fmt = (d) => d.toISOString().replace(/\.\d{3}Z$/, '');
    return {
      start_date: fmt(startDate),
      end_date: fmt(endDate),
    };
  }

  _parseRows(rawResult) {
    if (!rawResult) return [];
    if (Array.isArray(rawResult)) return rawResult;
    if (Array.isArray(rawResult.mdr_full_list)) return rawResult.mdr_full_list;
    if (Array.isArray(rawResult.cdr_full_list)) return rawResult.cdr_full_list;
    if (Array.isArray(rawResult.live_call_list)) return rawResult.live_call_list;
    if (Array.isArray(rawResult.mdr_list)) return rawResult.mdr_list;
    if (Array.isArray(rawResult.cdr_list)) return rawResult.cdr_list;
    if (Array.isArray(rawResult.list)) return rawResult.list;
    if (Array.isArray(rawResult.data)) return rawResult.data;
    if (Array.isArray(rawResult.rows)) return rawResult.rows;
    if (typeof rawResult === 'string') {
      const lines = rawResult.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) return [];
      const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim());
      return lines.slice(1).map((line) => {
        const cols = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
        const obj = {};
        headers.forEach((h, i) => {
          obj[h] = cols[i] ?? '';
        });
        return obj;
      });
    }
    return [];
  }

  _extractField(obj, keys) {
    if (!obj || typeof obj !== 'object') return '';
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') {
        return obj[k];
      }
    }
    return '';
  }

  async _findActiveAssignmentByDigits(digits) {
    if (!digits) return null;
    const candidates = [digits, `+${digits}`];
    const phone = await PhoneNumber.findOne({ number: { $in: candidates } }).lean();
    if (!phone) return null;
    const assignment = await Assignment.findOne({
      phoneNumberId: phone._id,
      status: 'active',
    })
      .populate('userId', 'telegramId')
      .lean();
    if (!assignment) return null;
    const country = phone.countryId
      ? await Country.findById(phone.countryId).select('flag name').lean()
      : null;
    return { phone, assignment, country };
  }

  async _triggerFastOtpCheck(phoneNumberDigits, aNumber = 'WhatsApp') {
    const provider = getProvider();
    try {
      await Promise.allSettled([
        this.pollRecentSms(),
        this.pollRecentCdr(),
      ]);

      if (provider.name === 'IprnEliteProvider' && typeof provider.checkOrder === 'function') {
        const check = await provider.checkOrder(null, phoneNumberDigits).catch(() => null);
        if (check?.isReceived && check.smsBody) {
          const otp = check.otpCode || provider.extractOtp(check.smsBody) || 'nootp';
          const msgId = String(check.raw?.id || check.raw?.message_id || `phone_${phoneNumberDigits}_${otp}`);
          if (this._remember(this.seenSms, msgId)) {
            await messageService.processInboundMessage({
              providerMessageId: msgId,
              from: aNumber || 'WhatsApp',
              to: `+${phoneNumberDigits}`,
              body: String(check.smsBody),
              receivedAt: new Date(),
            }).catch(() => {});
          }
        }
      }
    } catch (_) {}
  }

  async pollLiveCalls() {
    if (this.pollingCalls) return;
    const provider = getProvider();
    if (provider.name !== 'IprnEliteProvider' || typeof provider.getLiveCalls !== 'function') {
      return;
    }

    this.pollingCalls = true;
    try {
      const result = await provider.getLiveCalls();
      const calls = this._parseRows(result);
      if (!calls.length) return;

      if (!this.loggedCallSchema) {
        this.loggedCallSchema = true;
        console.log('[IPRN Poller] First live_call keys:', Object.keys(calls[0] || {}).join(', '));
      }

      const { notifyUserIncomingCall, notifyChannelCallAlert } = require('../bot');

      for (const call of calls) {
        const bNumber = this._extractField(call, [
          'b_number', 'destination', 'dst', 'called', 'did', 'number', 'phone', 'to', 'cli_b',
        ]);
        const aNumber = this._extractField(call, [
          'a_number', 'caller', 'src', 'callerid', 'cli', 'sender', 'from',
        ]) || 'Unknown';
        const callDigits = this._normalizeDigits(bNumber);
        if (!callDigits) continue;

        const callKey = String(
          this._extractField(call, ['id', 'call_id', 'uuid', 'uniqueid']) ||
          `${callDigits}_${aNumber}_${this._extractField(call, ['datetime', 'start_time', 'created_at'])}`
        );
        if (!this._remember(this.seenCalls, callKey)) continue;

        const e164 = `+${callDigits}`;
        const match = await this._findActiveAssignmentByDigits(callDigits);

        // 1. Notify assigned user privately right away (classic call alert)
        if (match?.assignment?.userId?.telegramId) {
          await notifyUserIncomingCall(match.assignment.userId.telegramId, {
            to: match.phone.number,
            from: String(aNumber),
            countryFlag: match.country?.flag || '📞',
          }).catch(() => {});
        }

        // 2. Always send call alert (NO OTP) to ALERT_CHANNEL_ID if number belongs to fleet
        const inFleet = match?.phone || await PhoneNumber.findOne({ number: { $in: [callDigits, e164] } }).lean();
        if (inFleet) {
          await notifyChannelCallAlert({
            to: inFleet.number,
            from: String(aNumber),
            receivedAt: new Date(),
            service: match?.assignment?.service || 'whatsapp',
            eventType: 'call',
          }).catch(() => {});
        }

        // 3. Immediately & repeatedly check SMS MDR + Voice CDR for the arriving OTP
        this._triggerFastOtpCheck(callDigits, String(aNumber));
        setTimeout(() => this._triggerFastOtpCheck(callDigits, String(aNumber)), 2000);
        setTimeout(() => this._triggerFastOtpCheck(callDigits, String(aNumber)), 5000);
        setTimeout(() => this._triggerFastOtpCheck(callDigits, String(aNumber)), 10000);
      }
    } catch (err) {
      if (!String(err.message).includes('timeout')) {
        console.warn('[IPRN Poller] live_call check warning:', err.message);
      }
    } finally {
      this.pollingCalls = false;
    }
  }

  async pollRecentSms() {
    if (this.pollingSms) return;
    const provider = getProvider();
    if (provider.name !== 'IprnEliteProvider' || typeof provider.getMdrList !== 'function') {
      return;
    }

    this.pollingSms = true;
    try {
      const activeCount = await Assignment.countDocuments({ status: 'active' });
      if (activeCount === 0) return;

      const result = await provider.getMdrList(this._getTimeWindow(), 1, 50);
      const rows = this._parseRows(result);
      if (!rows.length) return;

      if (!this.loggedSmsSchema) {
        this.loggedSmsSchema = true;
        console.log('[IPRN Poller] First sms.mdr_full keys:', Object.keys(rows[0] || {}).join(', '));
      }

      for (const row of rows) {
        const phoneRaw = this._extractField(row, [
          'phone', 'b_number', 'destination', 'dst', 'number', 'to', 'called', 'did',
        ]);
        const text = this._extractField(row, [
          'message', 'text', 'sms', 'body', 'content', 'sms_text', 'msg', 'otp', 'code',
        ]);
        const sender = this._extractField(row, [
          'senderid', 'sender', 'a_number', 'from', 'src', 'caller',
        ]) || 'SMS';
        const digits = this._normalizeDigits(phoneRaw);
        if (!digits || !text) continue;

        const dt = this._extractField(row, ['datetime', 'date', 'created_at', 'time', 'timestamp']);
        const msgId = String(
          this._extractField(row, ['id', 'message_id', 'mdr_id', 'uuid']) ||
          `mdr_${digits}_${dt}_${String(text).slice(0, 16)}`
        );
        if (!this._remember(this.seenSms, msgId)) continue;

        await messageService.processInboundMessage({
          providerMessageId: msgId,
          from: String(sender),
          to: `+${digits}`,
          body: String(text),
          receivedAt: dt ? new Date(dt) : new Date(),
        }).catch(() => {});
      }
    } catch (err) {
      if (!String(err.message).includes('timeout')) {
        console.warn('[IPRN Poller] sms.mdr check warning:', err.message);
      }
    } finally {
      this.pollingSms = false;
    }
  }

  async pollRecentCdr() {
    if (this.pollingCdr) return;
    const provider = getProvider();
    if (provider.name !== 'IprnEliteProvider' || typeof provider.getCdrList !== 'function') {
      return;
    }

    this.pollingCdr = true;
    try {
      const activeCount = await Assignment.countDocuments({ status: 'active' });
      if (activeCount === 0) return;

      const result = await provider.getCdrList(this._getTimeWindow(), 1, 50);
      const rows = this._parseRows(result);
      if (!rows.length) return;

      if (!this.loggedCdrSchema) {
        this.loggedCdrSchema = true;
        console.log('[IPRN Poller] First cdr_full keys:', Object.keys(rows[0] || {}).join(', '));
      }

      const { notifyUserVoiceAudio, notifyChannelCallAlert } = require('../bot');

      for (const row of rows) {
        const phoneRaw = this._extractField(row, [
          'b_number', 'destination', 'dst', 'called', 'did', 'phone', 'number', 'to', 'cli_b',
        ]);
        const digits = this._normalizeDigits(phoneRaw);
        if (!digits) continue;

        const sender = this._extractField(row, [
          'a_number', 'caller', 'src', 'callerid', 'cli', 'sender', 'from',
        ]) || 'Voice';
        const dt = this._extractField(row, [
          'datetime', 'start_time', 'answer_time', 'end_time', 'date', 'created_at', 'timestamp',
        ]);
        const cdrId = String(
          this._extractField(row, ['id', 'cdr_id', 'call_id', 'uuid', 'uniqueid']) ||
          `cdr_${digits}_${sender}_${dt}`
        );
        if (!this._remember(this.seenCdr, cdrId)) continue;

        const transcript = this._extractField(row, [
          'transcript', 'transcription', 'text', 'message', 'body', 'speech', 'asr_text', 'otp', 'code',
        ]);
        const audioUrl = this._extractField(row, [
          'recording_url', 'audio_url', 'record_url', 'voice_url', 'file_url', 'mp3_url', 'recording',
        ]);

        // 1. If Voice CDR contains transcript / OTP text -> deliver exact Screenshot 4 card!
        if (transcript) {
          await messageService.processInboundMessage({
            providerMessageId: cdrId,
            from: String(sender),
            to: `+${digits}`,
            body: String(transcript),
            receivedAt: dt ? new Date(dt) : new Date(),
          }).catch(() => {});
          continue;
        }

        // 2. Otherwise check if this belongs to an active assignment
        const match = await this._findActiveAssignmentByDigits(digits);
        if (match?.assignment?.userId?.telegramId) {
          if (audioUrl) {
            await notifyUserVoiceAudio(match.assignment.userId.telegramId, {
              to: match.phone.number,
              from: String(sender),
              audioUrl: String(audioUrl),
            }).catch(() => {});
          }
          await notifyChannelCallAlert({
            to: match.phone.number,
            from: String(sender),
            receivedAt: dt ? new Date(dt) : new Date(),
            service: match.assignment.service || 'whatsapp',
            eventType: 'call',
          }).catch(() => {});
        }
      }
    } catch (err) {
      if (!String(err.message).includes('timeout')) {
        console.warn('[IPRN Poller] cdr_full check warning:', err.message);
      }
    } finally {
      this.pollingCdr = false;
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.callTimer = setInterval(() => this.pollLiveCalls(), 2000);
    this.smsTimer = setInterval(() => this.pollRecentSms(), 2000);
    this.cdrTimer = setInterval(() => this.pollRecentCdr(), 2000);
    console.log('[IPRN Poller] Started live call (2s), MDR SMS (2s), and Voice CDR (2s) monitoring.');
  }

  stop() {
    this.running = false;
    if (this.callTimer) clearInterval(this.callTimer);
    if (this.smsTimer) clearInterval(this.smsTimer);
    if (this.cdrTimer) clearInterval(this.cdrTimer);
    this.callTimer = null;
    this.smsTimer = null;
    this.cdrTimer = null;
  }
}

module.exports = new IprnLivePoller();
