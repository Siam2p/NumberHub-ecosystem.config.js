/**
 * IPRN Elite SMS & Real-Time Number Allocation Provider
 *
 * Protocol: JSON-RPC 2.0 over HTTPS POST
 * Base URL: https://api.iprn-elite.com/v1.0
 * Auth Header: Api-Key: <IPRN_ELITE_API_KEY>
 *
 * Note: IPRN Elite enforces IP whitelisting on API keys.
 * Ensure the server's outbound IP is added in https://client.iprn-elite.com/
 */

const https = require('https');
const BaseProvider = require('./BaseProvider');
const config = require('../config');

class IprnEliteProvider extends BaseProvider {
  constructor(options = {}) {
    super('IprnEliteProvider');
    this.apiKey = options.apiKey || process.env.IPRN_ELITE_API_KEY || config.iprnEliteApiKey || '';
    this.apiUrl = options.apiUrl || process.env.IPRN_ELITE_API_URL || config.iprnEliteApiUrl || 'https://api.iprn-elite.com/v1.0';
    this.trunkId = options.trunkId || process.env.IPRN_ELITE_TRUNK_ID || config.iprnEliteTrunkId || '';
    this.defaultSenderId = options.senderId || process.env.IPRN_ELITE_SENDER_ID || config.iprnEliteSenderId || '';

    this.cachedTrunkId = this.trunkId || null;
    this.cachedSubdestinations = null;
    this.subdestinationsFetchedAt = 0;

    // Supported countries matching the bot's fleet
    this.countries = [
      { name: 'Ecuador', code: 'EC', dialCode: '+593', flag: '🇪🇨', defaultPrefix: '593' },
      { name: 'Colombia', code: 'CO', dialCode: '+57', flag: '🇨🇴', defaultPrefix: '57' },
      { name: 'Egypt', code: 'EG', dialCode: '+20', flag: '🇪🇬', defaultPrefix: '20' },
      { name: 'Italy', code: 'IT', dialCode: '+39', flag: '🇮🇹', defaultPrefix: '39' },
      { name: 'Jordan', code: 'JO', dialCode: '+962', flag: '🇯🇴', defaultPrefix: '962' },
      { name: 'Panama', code: 'PA', dialCode: '+507', flag: '🇵🇦', defaultPrefix: '507' },
      { name: 'Georgia', code: 'GE', dialCode: '+995', flag: '🇬🇪', defaultPrefix: '995' },
      { name: 'Nicaragua', code: 'NI', dialCode: '+505', flag: '🇳🇮', defaultPrefix: '505' },
    ];
  }

  /**
   * Resolve API key, URL, and optional trunk ID from env / config / MongoDB settings
   */
  async resolveCredentials() {
    let apiKey = this.apiKey || process.env.IPRN_ELITE_API_KEY || config.iprnEliteApiKey || '';
    let apiUrl = this.apiUrl || process.env.IPRN_ELITE_API_URL || config.iprnEliteApiUrl || 'https://api.iprn-elite.com/v1.0';
    let trunkId = this.cachedTrunkId || this.trunkId || process.env.IPRN_ELITE_TRUNK_ID || config.iprnEliteTrunkId || '';

    if (!apiKey || !trunkId) {
      try {
        const mongoose = require('mongoose');
        if (mongoose.connection.readyState === 1) {
          const SystemSetting = require('../models/SystemSetting');
          const s = await SystemSetting.findOne({ key: 'payment_config' }).lean();
          if (!apiKey && s?.iprnEliteApiKey) apiKey = s.iprnEliteApiKey;
          if (s?.iprnEliteApiUrl) apiUrl = s.iprnEliteApiUrl;
          if (!trunkId && s?.iprnEliteTrunkId) trunkId = s.iprnEliteTrunkId;
        }
      } catch (_) {}
    }

    if (!apiKey) {
      throw new Error('IPRN Elite API key not configured. Set IPRN_ELITE_API_KEY in .env or Admin Settings.');
    }

    return { apiKey, apiUrl, trunkId };
  }

  /**
   * Send a JSON-RPC 2.0 POST request to IPRN Elite
   * @param {string} method - e.g. 'sms.trunk:get_list'
   * @param {object} params - JSON-RPC params object
   * @param {string} [pathSuffix=''] - e.g. '/csv'
   */
  async rpc(method, params = {}, pathSuffix = '') {
    const { apiKey, apiUrl } = await this.resolveCredentials();
    const targetUrl = new URL(`${apiUrl.replace(/\/+$/, '')}${pathSuffix}`);
    const payload = JSON.stringify({
      id: null,
      jsonrpc: '2.0',
      method,
      params,
    });

    return new Promise((resolve, reject) => {
      const options = {
        hostname: targetUrl.hostname,
        port: targetUrl.port || 443,
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          'Api-Key': apiKey,
          Accept: 'application/json',
          'User-Agent': 'NumberHub/1.0',
        },
        timeout: 20000,
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          let parsed;
          try {
            parsed = JSON.parse(data);
          } catch (parseErr) {
            if (res.statusCode >= 400) {
              return reject(new Error(`IPRN Elite HTTP ${res.statusCode}: ${data.slice(0, 200)}`));
            }
            return resolve(data);
          }

          if (parsed?.error) {
            const msg = parsed.error.message || parsed.error.data?.error_type || 'Unknown RPC error';
            const err = new Error(`IPRN Elite API Error (${method}): ${msg}`);
            err.code = parsed.error.code;
            err.reasonCode = parsed.error.reason_code;
            err.raw = parsed;
            return reject(err);
          }

          if (res.statusCode >= 400) {
            return reject(new Error(`IPRN Elite HTTP ${res.statusCode} (${method}): ${data.slice(0, 200)}`));
          }

          resolve(parsed.result !== undefined ? parsed.result : parsed);
        });
      });

      req.on('timeout', () => {
        req.destroy(new Error(`IPRN Elite request timed out (${method})`));
      });

      req.on('error', (err) => {
        reject(new Error(`IPRN Elite Network Error (${method}): ${err.message}`));
      });

      req.write(payload);
      req.end();
    });
  }

  /**
   * General: get account details
   */
  async getAccount() {
    return this.rpc('account:get_join', {});
  }

  /**
   * General: get client references (subdestinations, service plans, etc.)
   */
  async getReferences() {
    return this.rpc('references_client', {});
  }

  /**
   * Live Calls: get list of active voice calls (for call alerts)
   */
  async getLiveCalls() {
    return this.rpc('live_call:get_list_by_account_user', {});
  }

  /**
   * SMS: list available SMS trunks
   */
  async getTrunks() {
    return this.rpc('sms.trunk:get_list', {});
  }

  /**
   * Resolve and cache the sms.trunk_id required for allocation calls
   */
  async resolveTrunkId() {
    const { trunkId } = await this.resolveCredentials();
    if (trunkId) {
      this.cachedTrunkId = trunkId;
      return trunkId;
    }

    const result = await this.getTrunks();
    const list =
      (Array.isArray(result) ? result : null) ||
      result?.trunk_list ||
      result?.['sms.trunk_list'] ||
      result?.list ||
      result?.data ||
      [];

    if (!Array.isArray(list) || list.length === 0) {
      throw new Error('IPRN Elite: No SMS trunk found for this account. Set IPRN_ELITE_TRUNK_ID in .env.');
    }

    const first = list[0];
    const resolved = first['sms.trunk_id'] || first.trunk_id || first.id;
    if (!resolved) {
      throw new Error(`IPRN Elite: Could not determine sms.trunk_id from trunk list: ${JSON.stringify(first)}`);
    }

    this.cachedTrunkId = String(resolved);
    return this.cachedTrunkId;
  }

  /**
   * SMS Real-Time: fetch subdestination list (cached for 5 minutes)
   */
  async getSubdestinations(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && this.cachedSubdestinations && now - this.subdestinationsFetchedAt < 5 * 60 * 1000) {
      return this.cachedSubdestinations;
    }

    const result = await this.rpc('sms.realtime:get_subdestination_list', {});
    const list = result?.subdestination_list || (Array.isArray(result) ? result : []);
    this.cachedSubdestinations = list;
    this.subdestinationsFetchedAt = now;
    return list;
  }

  /**
   * Match subdestination keys (sde_key) for a given country config
   */
  async findSubdestinationKeys(countryCode, countryMeta = null) {
    const fallback = this.getCountryConfig(countryCode);
    const nameLower = String(countryMeta?.name || fallback.name || '').toLowerCase();
    const dialDigits = String(countryMeta?.dialCode || fallback.dialCode || '').replace(/\D/g, '');
    const list = await this.getSubdestinations().catch(() => []);
    if (!Array.isArray(list) || list.length === 0) return [];

    const matches = list.filter((item) => {
      const sName = String(
        item.sde_name || item.subdestination_name || item.name || item.country || ''
      ).toLowerCase();
      const sPrefix = String(item.prefix || item.code || '').replace(/\D/g, '');
      return (nameLower && sName && sName.includes(nameLower)) || (dialDigits && sPrefix && sPrefix.startsWith(dialDigits));
    });

    return matches
      .map((item) => item.sde_key)
      .filter((k) => k !== undefined && k !== null);
  }

  /**
   * Normalize phone number to E.164 format (with leading +)
   */
  normalizePhone(num = '') {
    const cleaned = String(num).replace(/[^\d+]/g, '').trim();
    if (!cleaned) return '';
    return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  }

  /**
   * Map bot service name to IPRN Elite senderid
   */
  resolveSenderId(service = 'whatsapp') {
    if (this.defaultSenderId) return this.defaultSenderId;
    const svc = String(service || 'whatsapp').toLowerCase();
    if (svc === 'telegram') return 'Telegram';
    if (svc === 'whatsapp') return 'WhatsApp';
    return service;
  }

  /**
   * BaseProvider compliance: getCountries
   */
  async getCountries() {
    return this.countries;
  }

  /**
   * Get country config by ISO 2-letter code
   */
  getCountryConfig(countryCode) {
    const code = (countryCode || 'EC').toUpperCase();
    return this.countries.find((c) => c.code === code) || this.countries[0];
  }

  /**
   * Allocate a real-time SMS number via sms.realtime:allocate
   */
  async buyNumber(countryCode = 'EC', service = 'whatsapp', options = {}) {
    const fallback = this.getCountryConfig(countryCode);
    const country = {
      code: String(countryCode || fallback.code).toUpperCase(),
      name: options.countryName || fallback.name,
      dialCode: options.dialCode || fallback.dialCode,
    };
    const trunkId = options.trunkId || (await this.resolveTrunkId());
    const senderid = options.senderid || this.resolveSenderId(service);
    const dialDigits = String(country.dialCode || '').replace(/\D/g, '');

    let sdeKeys = options.sdeKeyList || [];
    if (!sdeKeys.length && !options.prefixList?.length) {
      sdeKeys = await this.findSubdestinationKeys(country.code, country);
    }

    const buildParams = (usePrefixFallback = false) => {
      const params = {
        target: { 'sms.trunk_id': trunkId },
        senderid,
        dont_check_access: options.dontCheckAccess !== undefined ? options.dontCheckAccess : true,
      };
      if (!usePrefixFallback && sdeKeys.length > 0) {
        params.sde_key_list = sdeKeys;
      } else {
        params.prefix_list = options.prefixList || [dialDigits];
      }
      return params;
    };

    let result = await this.rpc('sms.realtime:allocate', buildParams(false));

    // If subdestination match returned no_access, retry once using country dial prefix
    if (result?.reply === 'no_access' && sdeKeys.length > 0) {
      result = await this.rpc('sms.realtime:allocate', buildParams(true));
    }

    if (!result || result.reply !== 'success') {
      const reason = result?.reply || 'unknown_failure';
      const readableReasons = {
        no_access: `No SMS access available for ${country.name} (${senderid}).`,
        allocation_speed_for_this_access_is_limited: 'Allocation rate limit reached. Please wait a moment and try again.',
        limit_reached: 'Daily or account allocation limit reached on IPRN Elite.',
      };
      throw new Error(`IPRN Elite allocation failed: ${readableReasons[reason] || reason}`);
    }

    const normalized = this.normalizePhone(result.number);
    return {
      orderId: String(result.message_id || ''),
      number: normalized,
      rawNumber: String(result.number || ''),
      country: country.code,
      product: service.toLowerCase(),
      senderid,
      reply: result.reply,
      expiresAt: new Date(Date.now() + 20 * 60 * 1000),
      raw: result,
    };
  }

  /**
   * Reallocate an existing number for a new SMS
   */
  async reallocateNumber(phoneNumber, service = 'whatsapp', options = {}) {
    const trunkId = options.trunkId || (await this.resolveTrunkId());
    const senderid = options.senderid || this.resolveSenderId(service);
    const cleanPhone = String(phoneNumber || '').replace(/^\+/, '').replace(/\D/g, '');

    const result = await this.rpc('sms.realtime:reallocate', {
      target: { 'sms.trunk_id': trunkId },
      senderid,
      number: cleanPhone,
      dont_check_access: options.dontCheckAccess !== undefined ? options.dontCheckAccess : true,
    });

    if (!result || result.reply !== 'success') {
      throw new Error(`IPRN Elite reallocation failed: ${result?.reply || 'unknown_failure'}`);
    }

    return {
      orderId: String(result.message_id || ''),
      number: this.normalizePhone(result.number || cleanPhone),
      reply: result.reply,
      raw: result,
    };
  }

  /**
   * Poll incoming SMS by message_id (sms.realtime:get_message),
   * with fallback to sms.mdr_full:get_message_by_phone
   */
  async checkOrder(messageId, phoneNumber = null) {
    let result = null;
    let smsBody = null;
    let otpCode = null;
    let status = 'PENDING';

    if (messageId) {
      result = await this.rpc('sms.realtime:get_message', { message_id: String(messageId) });

      if (result?.reply === 'success' && result.message) {
        smsBody = typeof result.message === 'string'
          ? result.message
          : result.message.text || result.message.message || result.message.body || JSON.stringify(result.message);
        otpCode = (typeof result.message === 'object' && result.message?.code) || this.extractOtp(smsBody);
        status = 'RECEIVED';
      } else if (result?.reply === 'waiting') {
        status = 'PENDING';
      } else if (result?.reply === 'wrong_id') {
        status = 'TIMEOUT';
      }
    }

    // Fallback: query latest SMS by phone number from MDR if not received via realtime ID
    if (!smsBody && phoneNumber && (!messageId || status === 'TIMEOUT')) {
      const cleanPhone = String(phoneNumber).replace(/^\+/, '').replace(/\D/g, '');
      try {
        const mdrResult = await this.rpc('sms.mdr_full:get_message_by_phone', { phone: cleanPhone });
        const rawMsg =
          (typeof mdrResult === 'string' ? mdrResult : null) ||
          mdrResult?.message ||
          mdrResult?.text ||
          mdrResult?.code ||
          null;
        if (rawMsg) {
          smsBody = String(rawMsg);
          otpCode = mdrResult?.code || this.extractOtp(smsBody);
          status = 'RECEIVED';
          result = mdrResult;
        }
      } catch (_) {}
    }

    return {
      orderId: messageId || null,
      status,
      phone: phoneNumber ? this.normalizePhone(phoneNumber) : null,
      otpCode,
      smsBody,
      isReceived: Boolean(smsBody),
      raw: result,
    };
  }

  /**
   * Fetch SMS MDR list (traffic report / history)
   */
  async getMdrList(filter = {}, page = 1, perPage = 15) {
    return this.rpc('sms.mdr_full:get_list', {
      filter,
      page,
      per_page: perPage,
    });
  }

  /**
   * Fetch Voice CDR list (call history / transcripts / recordings)
   */
  async getCdrList(filter = {}, page = 1, perPage = 15) {
    return this.rpc('cdr_full:get_list', {
      filter,
      page,
      per_page: perPage,
    });
  }

  /**
   * BaseProvider compliance: getAvailableNumbers
   */
  async getAvailableNumbers(countryCode = 'EC', service = 'whatsapp', count = 1, countryMeta = null) {
    const fallback = this.getCountryConfig(countryCode);
    const country = {
      code: String(countryCode || fallback.code).toUpperCase(),
      name: countryMeta?.name || fallback.name,
      dialCode: countryMeta?.dialCode || fallback.dialCode,
    };
    const numbers = [];

    for (let i = 0; i < count; i++) {
      const order = await this.buyNumber(country.code, service, {
        countryName: country.name,
        dialCode: country.dialCode,
      });
      numbers.push({
        providerNumberId: order.orderId,
        number: order.number,
        countryCode: country.code,
        service: service.toLowerCase(),
        capabilities: ['sms', service.toLowerCase()],
        status: 'available',
        iprnMessageId: order.orderId,
      });
    }

    return numbers;
  }

  /**
   * BaseProvider compliance: assignNumber
   * Real-time allocation already binds the number to the trunk.
   */
  async assignNumber(providerNumberId) {
    return {
      success: true,
      providerNumberId,
      assignedAt: new Date(),
    };
  }

  /**
   * BaseProvider compliance: releaseNumber
   * IPRN Elite v1.0 JSON-RPC docs do not expose a deallocate/cancel endpoint.
   */
  async releaseNumber(providerNumberId) {
    return {
      success: true,
      providerNumberId,
      releasedAt: new Date(),
    };
  }

  /**
   * Extract numeric OTP from SMS text
   */
  extractOtp(messageBody = '') {
    if (!messageBody || typeof messageBody !== 'string') return null;

    // Pattern 1: WhatsApp style 3-3 digit code (e.g. 482-195 or 482 195)
    const matchHyphen = messageBody.match(/\b(\d{3})[-\s](\d{3})\b/);
    if (matchHyphen) {
      return `${matchHyphen[1]}${matchHyphen[2]}`;
    }

    // Pattern 2: Explicit prefix like "code: 123456" or "verification code is 8 4 5 7 0 4"
    const matchPrefix = messageBody.match(/(?:code|otp|código|pin)(?:\s+is)?[:\s]+([0-9][0-9\s-]{3,11}[0-9])\b/i);
    if (matchPrefix) {
      const compact = matchPrefix[1].replace(/[\s-]+/g, '');
      if (/^\d{4,8}$/.test(compact)) return compact;
    }

    // Pattern 3: Standalone 4 to 8 digit number
    const matchDigits = messageBody.match(/\b\d{4,8}\b/);
    if (matchDigits) {
      return matchDigits[0];
    }

    return null;
  }

  /**
   * Test/fallback OTP generator so admin simulate endpoint doesn't throw
   */
  generateOtp(service = 'whatsapp') {
    const isTelegram = service.toLowerCase() === 'telegram';
    if (isTelegram) {
      const code = String(Math.floor(10000 + Math.random() * 90000));
      return {
        code,
        message: `Telegram code: ${code}. You can also tap on this link to log in. Do not give this code to anyone.`,
        service: 'telegram',
      };
    }
    const p1 = Math.floor(100 + Math.random() * 900);
    const p2 = Math.floor(100 + Math.random() * 900);
    const code = `${p1}${p2}`;
    return {
      code,
      formattedCode: `${p1}-${p2}`,
      message: `Your WhatsApp code: ${p1}-${p2}. Do not share this code.`,
      service: 'whatsapp',
    };
  }

  /**
   * Webhook verification (IPRN Elite v1.0 uses polling; allows optional shared secret header)
   */
  verifyWebhook(req) {
    const configuredSecret = config.smsProviderWebhookSecret;
    if (!configuredSecret) return true;
    const headerSecret =
      req?.headers?.['x-webhook-secret'] ||
      req?.headers?.['api-key'] ||
      req?.headers?.authorization?.replace(/^Bearer\s+/i, '');
    if (!headerSecret) return true;
    return headerSecret === configuredSecret;
  }

  parseIncomingMessage(req) {
    const body = req.body || {};
    return {
      providerMessageId: body.message_id || body.id || `iprn_msg_${Date.now()}`,
      from: body.senderid || body.sender || body.from || 'SMS',
      to: this.normalizePhone(body.phone || body.number || body.to || ''),
      body: body.message || body.text || body.body || '',
      timestamp: body.timestamp ? new Date(body.timestamp) : new Date(),
    };
  }
}

module.exports = IprnEliteProvider;
