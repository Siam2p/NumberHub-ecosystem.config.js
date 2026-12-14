const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const { PhoneNumber } = require('../models');

const AUTH_BASE_DIR = path.join(__dirname, '../../baileys_auth_info');

class WhatsAppCheckerService {
  constructor() {
    this.sessions = new Map();
    this._baileysPromise = null;
  }

  async _loadBaileys() {
    if (!this._baileysPromise) {
      this._baileysPromise = import('@whiskeysockets/baileys');
    }
    return this._baileysPromise;
  }

  _authDir(key = 'admin') {
    const safeKey = String(key || 'admin').replace(/[^a-zA-Z0-9_-]/g, '_');
    // Keep legacy root creds.json for 'admin' if it already exists there
    if (safeKey === 'admin' && fs.existsSync(path.join(AUTH_BASE_DIR, 'creds.json'))) {
      return AUTH_BASE_DIR;
    }
    return path.join(AUTH_BASE_DIR, safeKey);
  }

  _getSession(key = 'admin') {
    const safeKey = String(key || 'admin');
    if (!this.sessions.has(safeKey)) {
      this.sessions.set(safeKey, {
        sock: null,
        status: 'disconnected',
        qrRaw: null,
        qrDataUrl: null,
        pairingCode: null,
        phone: null,
        lastError: null,
      });
    }
    return this.sessions.get(safeKey);
  }

  hasSavedSession(key = 'admin') {
    return fs.existsSync(path.join(this._authDir(key), 'creds.json'));
  }

  reconnectAllSavedSessions() {
    if (!fs.existsSync(AUTH_BASE_DIR)) return;
    if (fs.existsSync(path.join(AUTH_BASE_DIR, 'creds.json'))) {
      this.connect('admin').catch((err) => {
        console.warn('[WhatsApp Checker:admin] Startup reconnect failed:', err.message);
      });
    }
    for (const entry of fs.readdirSync(AUTH_BASE_DIR, { withFileTypes: true })) {
      if (entry.isDirectory() && fs.existsSync(path.join(AUTH_BASE_DIR, entry.name, 'creds.json'))) {
        this.connect(entry.name).catch((err) => {
          console.warn(`[WhatsApp Checker:${entry.name}] Startup reconnect failed:`, err.message);
        });
      }
    }
  }

  isConnected(key = 'admin') {
    const s = this._getSession(key);
    return s.status === 'connected' && Boolean(s.sock);
  }

  getStatus(key = 'admin') {
    const s = this._getSession(key);
    return {
      status: s.status,
      qrDataUrl: s.qrDataUrl,
      qrRaw: s.qrRaw,
      pairingCode: s.pairingCode,
      phone: s.phone,
      lastError: s.lastError,
      hasSavedSession: this.hasSavedSession(key),
    };
  }

  async connect(key = 'admin', { onConnected = null } = {}) {
    const s = this._getSession(key);
    if (s.status === 'connected' || s.status === 'connecting' || s.status === 'qr_ready') {
      if (onConnected) s.onConnected = onConnected;
      return this.getStatus(key);
    }

    s.status = 'connecting';
    s.lastError = null;
    s.qrRaw = null;
    s.qrDataUrl = null;
    if (onConnected) s.onConnected = onConnected;

    try {
      const baileys = await this._loadBaileys();
      const makeWASocket = baileys.default || baileys.makeWASocket;
      const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = baileys;

      const authDir = this._authDir(key);
      fs.mkdirSync(authDir, { recursive: true });
      const { state, saveCreds } = await useMultiFileAuthState(authDir);
      const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 1058448691] }));

      const silentLogger = {
        level: 'silent',
        trace: () => {},
        debug: () => {},
        info: () => {},
        warn: () => {},
        error: () => {},
        fatal: () => {},
        child: () => silentLogger,
      };

      const sock = makeWASocket({
        version,
        auth: state,
        printQRInTerminal: false,
        logger: silentLogger,
        browser: Browsers.ubuntu('Chrome'),
        syncFullHistory: false,
        markOnlineOnConnect: false,
      });

      s.sock = sock;
      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          s.qrRaw = qr;
          s.status = 'qr_ready';
          try {
            s.qrDataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 1 });
          } catch {
            s.qrDataUrl = null;
          }
        }

        if (connection === 'open') {
          s.status = 'connected';
          s.qrRaw = null;
          s.qrDataUrl = null;
          s.pairingCode = null;
          s.lastError = null;
          s.phone = sock.user?.id ? String(sock.user.id).split(':')[0] : null;
          console.log(`[WhatsApp Checker:${key}] Connected as ${s.phone || 'unknown'}`);
          if (typeof s.onConnected === 'function') {
            const cb = s.onConnected;
            s.onConnected = null;
            Promise.resolve(cb(this.getStatus(key))).catch(() => {});
          }
        } else if (connection === 'close') {
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          const loggedOut = statusCode === DisconnectReason.loggedOut;
          const restartRequired = statusCode === DisconnectReason.restartRequired || statusCode === 515;
          s.sock = null;
          s.qrRaw = null;
          s.qrDataUrl = null;
          s.phone = null;

          if (loggedOut) {
            s.status = 'disconnected';
            s.lastError = 'WhatsApp session logged out. Please link again.';
            fs.rmSync(authDir, { recursive: true, force: true });
          } else if (restartRequired || this.hasSavedSession(key)) {
            s.status = 'disconnected';
            const delayMs = restartRequired ? 300 : 3000;
            setTimeout(() => {
              this.connect(key).catch(() => {});
            }, delayMs);
          } else {
            s.status = 'disconnected';
            s.lastError = lastDisconnect?.error?.message || 'Connection closed';
          }
        }
      });

      return this.getStatus(key);
    } catch (err) {
      s.status = 'disconnected';
      s.sock = null;
      s.lastError = err.message;
      throw err;
    }
  }

  async disconnect(key = 'admin') {
    const s = this._getSession(key);
    try {
      if (s.sock) {
        await s.sock.logout().catch(() => {});
        s.sock.end?.();
      }
    } finally {
      s.sock = null;
      s.status = 'disconnected';
      s.qrRaw = null;
      s.qrDataUrl = null;
      s.phone = null;
      s.lastError = null;
      fs.rmSync(this._authDir(key), { recursive: true, force: true });
    }
    return this.getStatus(key);
  }

  async getQrPngBuffer(key = 'admin') {
    const s = this._getSession(key);
    if (!s.qrRaw) return null;
    return QRCode.toBuffer(s.qrRaw, { width: 320, margin: 2 });
  }

  async requestPairingCode(key = 'admin', phoneNumber, { onConnected = null } = {}) {
    const digits = String(phoneNumber || '').replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      const err = new Error('Please enter a valid phone number with country code (e.g. 8801712345678).');
      err.statusCode = 400;
      throw err;
    }

    const s = this._getSession(key);
    if (s.status === 'connected' && s.sock) {
      return { alreadyConnected: true, ...this.getStatus(key) };
    }

    // Reset any stale unregistered socket/session before generating a fresh pairing code
    if (s.sock) {
      try {
        s.sock.end?.();
      } catch {
        // ignore
      }
      s.sock = null;
    }
    s.status = 'disconnected';
    s.pairingCode = null;
    fs.rmSync(this._authDir(key), { recursive: true, force: true });

    await this.connect(key, { onConnected });

    // Wait briefly until socket is ready to issue pairing code
    for (let i = 0; i < 20; i++) {
      const cur = this._getSession(key);
      if (cur.status === 'connected') {
        return { alreadyConnected: true, ...this.getStatus(key) };
      }
      if (cur.sock && (cur.status === 'qr_ready' || i >= 4)) {
        try {
          const code = await cur.sock.requestPairingCode(digits);
          cur.pairingCode = code;
          return { pairingCode: code, ...this.getStatus(key) };
        } catch (err) {
          if (i >= 16) throw err;
        }
      }
      await new Promise((r) => setTimeout(r, 500));
    }

    throw new Error('Could not generate pairing code in time. Please try again.');
  }

  /**
   * Check raw phone numbers using a specific session key (user telegramId or 'admin')
   * Returns a Map<digits, boolean> where true = WhatsApp registered (🔴), false = clean (🟢).
   */
  async checkRawNumbers(key, rawNumbers) {
    const s = this._getSession(key);
    if (s.status !== 'connected' || !s.sock) {
      return null;
    }

    const digitsList = [...new Set(
      (rawNumbers || [])
        .map((n) => String(n || '').replace(/\D/g, ''))
        .filter(Boolean)
    )];
    if (digitsList.length === 0) return new Map();

    const statusMap = new Map();
    const batchSize = 50;
    for (let i = 0; i < digitsList.length; i += batchSize) {
      const batch = digitsList.slice(i, i + batchSize);
      const jids = batch.map((d) => `${d}@s.whatsapp.net`);
      const results = await s.sock.onWhatsApp(...jids);
      const existsSet = new Set(
        (results || [])
          .filter((r) => r.exists)
          .map((r) => String(r.jid || '').split('@')[0])
      );
      for (const d of batch) {
        statusMap.set(d, existsSet.has(d));
      }
    }
    return statusMap;
  }

  /**
   * Check an array of PhoneNumber documents against WhatsApp and sort active ones
   * into status 'whatsapp_active' without deleting them.
   */
  async checkNumbers(phoneDocs, key = 'admin') {
    if (!this.isConnected(key)) {
      const err = new Error('WhatsApp Checker is not connected. Scan the QR code first.');
      err.statusCode = 400;
      throw err;
    }

    if (!Array.isArray(phoneDocs) || phoneDocs.length === 0) {
      return { checked: 0, whatsappActiveCount: 0, cleanCount: 0 };
    }

    let checked = 0;
    let whatsappActiveCount = 0;
    let cleanCount = 0;

    const statusMap = await this.checkRawNumbers(
      key,
      phoneDocs.map((d) => d.number)
    );
    if (!statusMap) {
      return { checked: 0, whatsappActiveCount: 0, cleanCount: 0 };
    }

    const now = new Date();
    for (const doc of phoneDocs) {
      const digits = String(doc.number || '').replace(/\D/g, '');
      if (!digits || !statusMap.has(digits)) continue;
      checked++;

      if (statusMap.get(digits)) {
        whatsappActiveCount++;
        const updateFields = {
          whatsappStatus: 'registered',
          whatsappCheckedAt: now,
        };
        if (doc.status === 'available') {
          updateFields.status = 'whatsapp_active';
        }
        await PhoneNumber.findByIdAndUpdate(doc._id, { $set: updateFields });
      } else {
        cleanCount++;
        await PhoneNumber.findByIdAndUpdate(doc._id, {
          $set: {
            whatsappStatus: 'not_registered',
            whatsappCheckedAt: now,
          },
        });
      }
    }

    return { checked, whatsappActiveCount, cleanCount };
  }

  async checkAvailableInventory({ limit = 200 } = {}, key = 'admin') {
    const docs = await PhoneNumber.find({ status: 'available' }).limit(limit).lean();
    return this.checkNumbers(docs, key);
  }
}

module.exports = new WhatsAppCheckerService();
