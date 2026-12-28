const { Telegraf, Markup } = require('telegraf');
const config = require('../config');
const userService = require('../services/userService');
const assignmentService = require('../services/assignmentService');
const { getProvider } = require('../providers');
const {
  handleStart,
  handleGetNumber,
  handleCountries,
  handleConnectWs,
  handlePendingWsPairingText,
  handleTodayCalls,
  handleTotalCalls,
  handleBalance,
  handleAddBalance,
  handleHelp,
  handleOtpInput,
  handleTextMessage,
  formatSingleNumberCard,
  formatMultiNumbersCard,
  registerCallbacks,
} = require('./handlers');
const { registerAdminCommands, handleStockDocument, handleAdminPendingText } = require('./adminHandlers');
const {
  singleWhatsAppNumberKeyboard,
  multiNumbersCopyKeyboard,
  threeNumbersKeyboard,
} = require('./keyboards');

let bot = null;
let isBotRunning = false;

const initBot = async () => {
  if (!config.botToken || config.botToken.trim() === '' || config.botToken === 'your_telegram_bot_token_here') {
    console.warn('[Telegram Bot] BOT_TOKEN is not configured in .env. Bot polling is paused.');
    return null;
  }

  try {
    bot = new Telegraf(config.botToken);

    // Global Error Handler for Bot
    bot.catch((err, ctx) => {
      if (err.description && err.description.includes('message is not modified')) {
        return;
      }
      console.error(`[Telegram Bot] Error in update ${ctx.updateType}:`, err);
      try {
        ctx.reply('⚠️ An unexpected error occurred. Please try again.');
      } catch (e) {
        // Ignore reply error
      }
    });

    // User tracking & account block middleware
    bot.use(async (ctx, next) => {
      if (ctx.from) {
        try {
          const user = await userService.findOrCreateTelegramUser(ctx.from);
          ctx.state.user = user;

          if (user.isBlocked) {
            return ctx.reply(
              `⛔ *Your account has been suspended.*\nReason: ${user.blockedReason || 'Policy violation'}\nContact support for assistance.`,
              { parse_mode: 'Markdown' }
            );
          }
        } catch (err) {
          console.error('[Telegram Bot] User middleware error:', err);
        }
      }
      return next();
    });

    // Register slash commands
    bot.command('start', handleStart);
    bot.command('getnumber', handleGetNumber);
    bot.command('countries', handleCountries);
    bot.command('status', handleConnectWs);
    bot.command('today', handleTodayCalls);
    bot.command('stats', handleTotalCalls);
    bot.command('balance', handleBalance);
    bot.command('addbalance', handleAddBalance);
    bot.command('help', handleHelp);

    // Command to attach or test OTP manually: /otp 482015
    bot.command('otp', async (ctx) => {
      const parts = ctx.message.text.split(' ').slice(1);
      const code = parts[0]?.trim();
      if (!code) {
        return ctx.reply('💡 Usage: `/otp 123456`', { parse_mode: 'Markdown' });
      }
      return handleOtpInput(ctx, code);
    });

    // Register admin panel commands, buttons & callbacks FIRST
    // so they are never swallowed by user regexes or the AI text handler
    registerAdminCommands(bot);

    // Register persistent reply keyboard actions (with or without emojis)
    bot.hears(/get\s*number/i, handleGetNumber);
    bot.hears(/connect\s*ws|^\s*status\s*$/i, handleConnectWs);
    bot.hears(/today\s*calls?/i, handleTodayCalls);
    bot.hears(/total\s*calls?|^\s*stats\s*$/i, handleTotalCalls);
    bot.hears(/add\s*balance|deposit/i, handleAddBalance);
    bot.hears(/^\s*[^\w]*\s*balance\s*$/i, handleBalance);

    // Extra aliases
    bot.hears(/^\s*[^\w]*\s*countries\s*$/i, handleCountries);
    bot.hears(/help|support/i, handleHelp);

    // Register inline callbacks
    registerCallbacks(bot);

    // Listen to .txt document uploads for admin bulk number stocking
    bot.on('document', handleStockDocument);

    // Handle pending admin text prompts (e.g. Add Country), WhatsApp pairing phone input, then standard text / AI messages LAST
    bot.on('text', handleAdminPendingText, handlePendingWsPairingText, handleTextMessage);

    // Verify connection and register Telegram Menu Button commands
    const botInfo = await bot.telegram.getMe();
    await bot.telegram.setMyCommands([
      { command: 'start', description: 'Start bot & main menu' },
      { command: 'getnumber', description: 'Get a virtual number' },
      { command: 'countries', description: 'View available countries' },
      { command: 'status', description: 'Provider & connection status' },
      { command: 'today', description: "Today's calls & OTP activity" },
      { command: 'stats', description: 'Total account statistics' },
      { command: 'balance', description: 'Check wallet balance' },
      { command: 'addbalance', description: 'Deposit USDT via Binance' },
      { command: 'admin', description: 'Admin control panel (admins)' },
      { command: 'help', description: 'Help & usage guide' },
    ]).catch((e) => console.warn('[Telegram Bot] setMyCommands warning:', e.message));
    await bot.telegram.setChatMenuButton({ menu_button: { type: 'commands' } }).catch(() => {});
    isBotRunning = true;
    console.log(`[Telegram Bot] Successfully connected to Telegram as @${botInfo.username} (${botInfo.first_name})`);

    bot.launch({
      dropPendingUpdates: true,
    }).catch((err) => {
      console.error(`[Telegram Bot] Polling loop error: ${err.message}`);
      isBotRunning = false;
    });

    return bot;
  } catch (error) {
    console.error('[Telegram Bot] Initialization error:', error.message);
    return null;
  }
};

/**
 * Update the number card live when an OTP arrives
 */
const updateBatchMessageWithOtp = async ({ chatId, messageId, batchId, updatedNumber, otpCode }) => {
  if (!bot || !chatId || !messageId) return false;

  try {
    const assignments = await assignmentService.getActiveBatch(null, batchId);
    if (!assignments || assignments.length === 0) return false;

    const firstPhone = assignments[0].phoneNumberId;
    const country = firstPhone?.countryId || getProvider().getCountryConfig('EC');

    const cardText = formatMultiNumbersCard({
      assignments,
      country,
      countryPrice: country?.price ?? 0.15,
    });

    await bot.telegram.editMessageText(
      chatId,
      messageId,
      null,
      cardText,
      {
        parse_mode: 'Markdown',
        ...multiNumbersCopyKeyboard({
          assignments,
          countryCode: country.code,
          countryFlag: country.flag,
        }),
      }
    );

    console.log(`[Telegram Bot] Updated card with OTP for ${updatedNumber}`);
    return true;
  } catch (err) {
    console.warn(`[Telegram Bot] Could not live-edit message ${messageId}: ${err.message}`);
    return false;
  }
};

/**
 * Dispatch Inbound SMS / OTP notification to user via Telegram
 */
const notifyUserNewMessage = async (telegramId, { from, to, body, otpCode, receivedAt, service = 'whatsapp' }) => {
  if (!bot || !isBotRunning) {
    console.log(`[Telegram Bot] Bot offline. Notification queued for user ${telegramId}`);
    return false;
  }

  try {
    const escHtml = (v = '') =>
      String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const { PhoneNumber, Country } = require('../models');
    let flag = '📞';
    try {
      const pDoc = await PhoneNumber.findOne({ number: to }).select('countryId').lean();
      if (pDoc?.countryId) {
        const cDoc = await Country.findById(pDoc.countryId).select('flag').lean();
        if (cDoc?.flag) flag = cDoc.flag;
      }
    } catch (_) {}

    const displayNum = String(to || '').replace(/^\+/, '');
    let text = `${flag} <b>Number:</b> <code>${escHtml(displayNum)}</code>\n`;
    if (otpCode) {
      text += `\n🛡️ <b>Code:</b> <code>${escHtml(otpCode)}</code>\n`;
    }
    if (body) {
      text += `\n<blockquote>${escHtml(body)}</blockquote>\n`;
    }
    text += `\n✅ <b>Call Received Successfully.</b>`;

    const buttons = [];
    if (otpCode) {
      buttons.push([
        {
          text: `📋 ${otpCode}`,
          copy_text: { text: String(otpCode) },
          style: 'primary',
        },
      ]);
    } else {
      buttons.push([
        {
          text: `📋 ${to}`,
          copy_text: { text: String(to) },
          style: 'primary',
        },
      ]);
    }

    await bot.telegram.sendMessage(telegramId, text, {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard(buttons),
    });

    console.log(`[Telegram Bot] SMS alert delivered to user ${telegramId}`);
    return true;
  } catch (err) {
    console.error(`[Telegram Bot] Failed to deliver alert to ${telegramId}:`, err.message);
    return false;
  }
};

/**
 * Send call/activity received alert ONLY (NO OTP code or message body)
 * to the configured alert group/channel (e.g. ALERT_CHANNEL_ID).
 */
const notifyChannelCallAlert = async ({ to, from = 'Unknown', receivedAt = new Date(), service = 'whatsapp', eventType = 'call' } = {}) => {
  if (!bot || !isBotRunning) {
    console.log('[Telegram Bot] Bot offline. Channel call alert skipped.');
    return false;
  }

  let channelId = config.alertChannelId || process.env.ALERT_CHANNEL_ID || '';
  try {
    const mongoose = require('mongoose');
    if (mongoose.connection.readyState === 1) {
      const SystemSetting = require('../models/SystemSetting');
      const setting = await SystemSetting.findOne({ key: 'payment_config' }).lean();
      if (setting?.alertChannelId) channelId = setting.alertChannelId;
    }
  } catch (_) {}

  if (!channelId) return false;

  try {
    const time = new Date(receivedAt).toLocaleTimeString();
    const serviceName = String(service || 'whatsapp').toLowerCase() === 'telegram' ? 'Telegram' : 'WhatsApp';
    const label = eventType === 'sms' ? 'SMS/Call Activity Received' : 'Call Received';

    const text =
      `📞 *${label}*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `📱 *Number:* \`${to}\`\n` +
      `🌐 *Service:* *${serviceName}*\n` +
      `👤 *From:* *${from}*\n` +
      `🕒 *Time:* ${time}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `_OTP is delivered privately in the main bot._`;

    await bot.telegram.sendMessage(channelId, text, {
      parse_mode: 'Markdown',
    });

    console.log(`[Telegram Bot] Call alert sent to channel ${channelId} for ${to}`);
    return true;
  } catch (err) {
    console.error(`[Telegram Bot] Failed to send call alert to ${channelId}:`, err.message);
    return false;
  }
};

/**
 * Notify assigned user immediately when a live call starts/is received
 * (classic Orange Carrier style alert)
 */
const notifyUserIncomingCall = async (telegramId, { to, from = '', countryFlag = '📞' } = {}) => {
  if (!bot || !isBotRunning || !telegramId) return false;
  try {
    const text =
      `📞 *Call received!*\n` +
      `${countryFlag} *Number:* \`${to}\`` +
      (from ? `\n👤 *From:* ${from}` : '') +
      `\n_Listening for OTP..._`;
    await bot.telegram.sendMessage(telegramId, text, { parse_mode: 'Markdown' });
    return true;
  } catch (err) {
    console.warn(`[Telegram Bot] Failed to send incoming call notice to ${telegramId}:`, err.message);
    return false;
  }
};

/**
 * Fallback: send the voice/audio recording directly to the user when OTP cannot be extracted
 */
const notifyUserVoiceAudio = async (telegramId, { to, from = '', audioUrl = '', audioBuffer = null, fileName = 'otp-call.mp3' } = {}) => {
  if (!bot || !isBotRunning || !telegramId) return false;
  try {
    const caption =
      `🎧 *Voice Call Recording*\n` +
      `📞 Number: \`${to}\`` +
      (from ? `\n👤 From: ${from}` : '') +
      `\n_Could not auto-extract OTP — listen to the recording above._`;

    if (audioBuffer) {
      await bot.telegram.sendAudio(
        telegramId,
        { source: audioBuffer, filename: fileName },
        { caption, parse_mode: 'Markdown' }
      );
      return true;
    }
    if (audioUrl) {
      await bot.telegram.sendAudio(
        telegramId,
        audioUrl,
        { caption, parse_mode: 'Markdown' }
      );
      return true;
    }
    await bot.telegram.sendMessage(telegramId, caption, { parse_mode: 'Markdown' });
    return true;
  } catch (err) {
    console.warn(`[Telegram Bot] Failed to send voice audio to ${telegramId}:`, err.message);
    return false;
  }
};

const getBotStatus = () => {
  return {
    configured: Boolean(config.botToken && config.botToken !== 'your_telegram_bot_token_here'),
    running: isBotRunning,
  };
};

module.exports = {
  initBot,
  updateBatchMessageWithOtp,
  notifyUserNewMessage,
  notifyUserIncomingCall,
  notifyUserVoiceAudio,
  notifyChannelCallAlert,
  getBotStatus,
  getBot: () => bot,
};
