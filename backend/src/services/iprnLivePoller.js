/**
 * Background Live Poller for IPRN Elite
 *
 * 1. Polls `live_call:get_list_by_account_user` every 5s:
 *    - Sends instant "Call received" notification to the assigned user privately.
 *    - Sends call alert (no OTP) to ALERT_CHANNEL_ID (VOICE CAll OFF IPRAN).
 * 2. Polls `sms.mdr_full:get_list` every 8s (for the last 10 minutes):
 *    - Ensures SMS/OTP arriving on manually-uploaded (.txt) numbers (which have
 *      no realtime message_id) is still delivered to the user and logged to the group.
 */
const { Assignment, PhoneNumber, Country } = require('../models');
const { getProvider } = require('../providers');
const messageService = require('./messageService');

class IprnLivePoller {
  constructor() {
    this.callTimer = null;
    this.smsTimer = null;
    this.running = false;
    this.pollingCalls = false;
    this.pollingSms = false;
    this.seenCalls = new Set();
    this.seenSms = new Set();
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
      // CSV fallback parser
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

      const { notifyUserIncomingCall, notifyChannelCallAlert } = require('../bot');

      for (const call of calls) {
        const bNumber =
          call.b_number || call.destination || call.number || call.phone || call.to || '';
        const aNumber =
          call.a_number || call.caller || call.sender || call.from || 'Unknown';
        const callDigits = this._normalizeDigits(bNumber);
        if (!callDigits) continue;

        const callKey = String(
          call.id || call.call_id || call.uuid || `${callDigits}_${aNumber}_${call.datetime || call.start_time || ''}`
        );
        if (!this._remember(this.seenCalls, callKey)) continue;

        const e164 = `+${callDigits}`;
        const match = await this._findActiveAssignmentByDigits(callDigits);

        // 1. Notify assigned user privately right away (classic call alert)
        if (match?.assignment?.userId?.telegramId) {
          await notifyUserIncomingCall(match.assignment.userId.telegramId, {
            to: match.phone.number,
            from: aNumber,
            countryFlag: match.country?.flag || '📞',
          }).catch(() => {});
        }

        // 2. Always send call alert (NO OTP) to ALERT_CHANNEL_ID if number belongs to fleet
        const inFleet = match?.phone || await PhoneNumber.findOne({ number: { $in: [callDigits, e164] } }).lean();
        if (inFleet) {
          await notifyChannelCallAlert({
            to: inFleet.number,
            from: aNumber,
            receivedAt: new Date(),
            service: match?.assignment?.service || 'whatsapp',
            eventType: 'call',
          }).catch(() => {});
        }
      }
    } catch (err) {
      // Quietly avoid spamming logs if endpoint is temporarily empty/unavailable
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

      // Stay strictly under IPRN Elite's 2-day max interval (24h window centered on now)
      const startDate = new Date(Date.now() - 12 * 60 * 60 * 1000);
      const endDate = new Date(Date.now() + 12 * 60 * 60 * 1000);
      const fmt = (d) => d.toISOString().replace(/\.\d{3}Z$/, '');
      const result = await provider.getMdrList(
        {
          start_date: fmt(startDate),
          end_date: fmt(endDate),
        },
        1,
        50
      );

      const rows = this._parseRows(result);
      for (const row of rows) {
        const phoneRaw = row.phone || row.b_number || row.destination || row.to || '';
        const text = row.message || row.text || row.sms || row.body || '';
        const sender = row.senderid || row.sender || row.a_number || row.from || 'SMS';
        const digits = this._normalizeDigits(phoneRaw);
        if (!digits || !text) continue;

        const msgId = String(
          row.id || row.message_id || row.mdr_id || `mdr_${digits}_${row.datetime || ''}_${String(text).slice(0, 16)}`
        );
        if (!this._remember(this.seenSms, msgId)) continue;

        await messageService.processInboundMessage({
          providerMessageId: msgId,
          from: sender,
          to: `+${digits}`,
          body: String(text),
          receivedAt: row.datetime ? new Date(row.datetime) : new Date(),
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

  start() {
    if (this.running) return;
    this.running = true;
    this.callTimer = setInterval(() => this.pollLiveCalls(), 2000);
    this.smsTimer = setInterval(() => this.pollRecentSms(), 5000);
    console.log('[IPRN Poller] Started live call (2s) and MDR SMS (5s) monitoring.');
  }

  stop() {
    this.running = false;
    if (this.callTimer) clearInterval(this.callTimer);
    if (this.smsTimer) clearInterval(this.smsTimer);
    this.callTimer = null;
    this.smsTimer = null;
  }
}

module.exports = new IprnLivePoller();
