const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri:
    process.env.NODE_ENV === 'test'
      ? process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/numberhub_test'
      : process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/numberhub',
  botToken: process.env.BOT_TOKEN || '',
  alertChannelId: process.env.ALERT_CHANNEL_ID || '',
  jwtSecret: process.env.JWT_SECRET || 'numberhub_fallback_secret_change_me',
  adminEmail: process.env.ADMIN_EMAIL || 'admin@numberhub.local',
  adminPassword: process.env.ADMIN_PASSWORD || 'Admin123456!',
  smsProvider: process.env.SMS_PROVIDER || 'decider',
  smsProviderApiKey: process.env.IPRN_ELITE_API_KEY || process.env.FIVESIM_API_KEY || process.env.SMS_PROVIDER_API_KEY || '',
  fiveSimApiKey: process.env.FIVESIM_API_KEY || '',
  iprnEliteApiKey: process.env.IPRN_ELITE_API_KEY || '',
  iprnEliteApiUrl: process.env.IPRN_ELITE_API_URL || 'https://api.iprn-elite.com/v1.0',
  iprnEliteTrunkId: process.env.IPRN_ELITE_TRUNK_ID || '',
  iprnEliteSenderId: process.env.IPRN_ELITE_SENDER_ID || '',
  smsProviderWebhookSecret: process.env.SMS_PROVIDER_WEBHOOK_SECRET || 'mock-webhook-secret',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  groqApiKey: process.env.GROQ_API_KEY || '',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  retentionDays: parseInt(process.env.MESSAGE_RETENTION_DAYS || '7', 10),
  smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
  smtpPort: parseInt(process.env.SMTP_PORT || '465', 10),
  smtpUser: process.env.GMAIL_USER || process.env.SMTP_USER || '',
  smtpPass: process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS || '',
  mailFrom: process.env.MAIL_FROM || '',
};

module.exports = config;
