/**
 * Zero-dependency SMTPS (TLS port 465) email sender for Gmail / SMTP recovery OTPs.
 * Uses GMAIL_USER + GMAIL_APP_PASSWORD (or SMTP_USER + SMTP_PASS) from .env.
 */
const tls = require('tls');
const config = require('../config');

const readSmtpResponse = (socket) =>
  new Promise((resolve, reject) => {
    let buffer = '';
    const onData = (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/).filter(Boolean);
      const last = lines[lines.length - 1] || '';
      // Final line of SMTP reply has space after 3-digit code (not hyphen)
      if (/^\d{3} /.test(last)) {
        cleanup();
        resolve({ code: parseInt(last.slice(0, 3), 10), text: buffer.trim() });
      }
    };
    const onErr = (err) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      reject(new Error('SMTP connection closed unexpectedly.'));
    };
    const cleanup = () => {
      socket.removeListener('data', onData);
      socket.removeListener('error', onErr);
      socket.removeListener('close', onClose);
    };
    socket.on('data', onData);
    socket.on('error', onErr);
    socket.on('close', onClose);
  });

const sendCommand = async (socket, cmd, expectedCodes) => {
  if (cmd !== null) {
    socket.write(`${cmd}\r\n`);
  }
  const res = await readSmtpResponse(socket);
  if (expectedCodes && !expectedCodes.includes(res.code)) {
    throw new Error(`SMTP error (${res.code}): ${res.text}`);
  }
  return res;
};

const isMailConfigured = () => {
  const user = config.smtpUser || process.env.GMAIL_USER || process.env.SMTP_USER || '';
  const pass = config.smtpPass || process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS || '';
  return Boolean(user && pass);
};

const sendEmail = async ({ to, subject, text, html }) => {
  const host = config.smtpHost || process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(config.smtpPort || process.env.SMTP_PORT || '465', 10);
  const user = (config.smtpUser || process.env.GMAIL_USER || process.env.SMTP_USER || '').trim();
  const pass = (config.smtpPass || process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS || '').replace(/\s+/g, '');
  const from = config.mailFrom || process.env.MAIL_FROM || user;

  if (!user || !pass) {
    throw new Error('Gmail SMTP is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD in backend/.env.');
  }

  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      { host, port, servername: host, timeout: 15000 },
      async () => {
        try {
          await sendCommand(socket, null, [220]);
          await sendCommand(socket, 'EHLO numberhub.local', [250]);
          await sendCommand(socket, 'AUTH LOGIN', [334]);
          await sendCommand(socket, Buffer.from(user).toString('base64'), [334]);
          await sendCommand(socket, Buffer.from(pass).toString('base64'), [235]);
          await sendCommand(socket, `MAIL FROM:<${user}>`, [250]);
          await sendCommand(socket, `RCPT TO:<${to}>`, [250, 251]);
          await sendCommand(socket, 'DATA', [354]);

          const safeSubject = String(subject || '').replace(/[\r\n]/g, ' ');
          const boundary = `nh_${Date.now().toString(16)}`;
          const message = [
            `From: "NumberHub Admin" <${from}>`,
            `To: <${to}>`,
            `Subject: ${safeSubject}`,
            `MIME-Version: 1.0`,
            `Content-Type: multipart/alternative; boundary="${boundary}"`,
            ``,
            `--${boundary}`,
            `Content-Type: text/plain; charset="UTF-8"`,
            ``,
            text || '',
            ``,
            `--${boundary}`,
            `Content-Type: text/html; charset="UTF-8"`,
            ``,
            html || text || '',
            ``,
            `--${boundary}--`,
            `.`,
          ].join('\r\n');

          await sendCommand(socket, message, [250]);
          socket.write('QUIT\r\n');
          socket.end();
          resolve({ success: true });
        } catch (err) {
          socket.destroy();
          reject(err);
        }
      }
    );

    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error('SMTP connection timed out.'));
    });
    socket.on('error', (err) => reject(err));
  });
};

module.exports = { sendEmail, isMailConfigured };
