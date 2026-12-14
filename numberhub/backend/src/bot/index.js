const { Telegraf } = require('telegraf');
const config = require('../config');
const userService = require('../services/userService');
const {
  handleStart,
  handleHelp,
  handleCountries,
  handleMyNumbers,
  handleAccount,
  handleHistory,
  handleSupport,
  handleConnectWs,
  handleTodayCalls,
  handleTotalCalls,
  handleBalance,
  handleReportFailedOtp,
  handlePendingWsPairingText,
  handleAutoReply,
  registerCallbacks,
} = require('./handlers');
const {
  handleAdminPanel,
  handleUserMenu,
  handleNumberStock,
  handleTodayTotalCalls,
  handleUserInfoPrompt,
  handleActiveUsers,
  handlePendingRequests,
  handleBanUserPrompt,
  handleUnbanUserPrompt,
  handleBroadcastPrompt,
  handleStockNumbersPrompt,
  handleStockDocument,
  handleInviteLink,
  handleCancelAdminAction,
  handleAdminPendingText,
  registerAdminCallbacks,
  notifyUsersRestockWithTelegram,
  formatDisplayName,
} = require('./adminHandlers');
const {
  otpCopyKeyboard,
  getUserKeyboard,
  pendingApprovalInlineKeyboard,
} = require('./keyboards');
const { extractOtpCode, escapeHtml } = require('../utils/otp');
const { trackUserBotMessage, trackWaitingNotice, consumeWaitingNotice } = require('./messageTracker');

let bot = null;
let isBotRunning = false;
const pendingNotifyCooldown = new Map();

const notifyAdminsOfPendingUser = async (user) => {
  if (!bot) return;
  const now = Date.now();
  const lastNotified = pendingNotifyCooldown.get(user.telegramId) || 0;
  if (now - lastNotified < 5 * 60 * 1000) return;
  pendingNotifyCooldown.set(user.telegramId, now);

  try {
    const admins = await userService.getTelegramAdmins();
    if (!admins || admins.length === 0) return;

    const text =
      `🆕 <b>New User Access Request</b>\n\n` +
      `Name: ${escapeHtml(formatDisplayName(user))}\n` +
      `Username: ${user.username ? `@${escapeHtml(user.username)}` : 'None'}\n` +
      `User ID: <code>${escapeHtml(user.telegramId)}</code>`;

    for (const admin of admins) {
      try {
        await bot.telegram.sendMessage(admin.telegramId, text, {
          parse_mode: 'HTML',
          ...pendingApprovalInlineKeyboard(user.telegramId),
        });
      } catch (err) {
        console.warn(`[Telegram Bot] Could not notify admin ${admin.telegramId}: ${err.message}`);
      }
    }
  } catch (err) {
    console.error('[Telegram Bot] Error notifying admins of pending user:', err);
  }
};

const initBot = () => {
  if (!config.botToken || config.botToken.trim() === '' || config.botToken === 'your_telegram_bot_token_here') {
    console.warn('[Telegram Bot] BOT_TOKEN is not configured in .env. Bot polling is paused.');
    return null;
  }

  try {
    bot = new Telegraf(config.botToken);

    // Global Error Handler for Bot
    bot.catch((err, ctx) => {
      console.error(`[Telegram Bot] Error in update ${ctx.updateType}:`, err);
      try {
        ctx.reply('⚠️ An unexpected error occurred. Please try again.');
      } catch (e) {
        // Ignore reply error
      }
    });

    // User tracking, approval gate & account block middleware
    bot.use(async (ctx, next) => {
      if (ctx.from) {
        try {
          const { user, isNew } = await userService.findOrCreateTelegramUserWithMeta(ctx.from);
          ctx.state.user = user;

          if (user.isBlocked) {
            return ctx.reply(
              `⛔ *Your account has been suspended.*\nReason: ${user.blockedReason || 'Policy violation'}\nContact support for assistance.`,
              { parse_mode: 'Markdown' }
            );
          }

          if (user.role !== 'admin' && user.approvalStatus !== 'approved') {
            if (ctx.callbackQuery) {
              await ctx.answerCbQuery('Account pending admin approval').catch(() => {});
            }

            if (user.approvalStatus === 'rejected') {
              return ctx.reply(
                '❌ *Your access request was declined.*\nPlease contact an administrator if you believe this is a mistake.',
                { parse_mode: 'Markdown' }
              );
            }

            if (isNew || ctx.message?.text?.startsWith('/start')) {
              await notifyAdminsOfPendingUser(user);
            }

            return ctx.reply(
              `⏳ *Your account is pending admin approval.*\n\nYour access request has been sent to the administrators. You will be notified as soon as your request is accepted.`,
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
    bot.command('help', handleHelp);
    bot.command('countries', handleCountries);
    bot.command('numbers', handleCountries);
    bot.command('my_numbers', handleMyNumbers);
    bot.command('account', handleAccount);
    bot.command('history', handleHistory);
    bot.command('support', handleSupport);
    bot.command('admin', handleAdminPanel);
    bot.command('pending', handlePendingRequests);
    bot.command('cancel', handleCancelAdminAction);

    // Register Admin UI Keyboard text actions
    bot.hears('🛡️ Admin Panel', handleAdminPanel);
    bot.hears('📱 User Menu', handleUserMenu);
    bot.hears('🗄 Number Stock', handleNumberStock);
    bot.hears('📊 Today Total Calls', handleTodayTotalCalls);
    bot.hears('👤 User Info', handleUserInfoPrompt);
    bot.hears('📈 Active Users', handleActiveUsers);
    bot.hears('🚫 Ban User', handleBanUserPrompt);
    bot.hears('🔐 Unban User', handleUnbanUserPrompt);
    bot.hears('📢 Broadcast', handleBroadcastPrompt);
    bot.hears('🔗 Invite Link', handleInviteLink);
    bot.hears('📥 Stock Numbers', handleStockNumbersPrompt);
    bot.hears('⏳ Pending Requests', handlePendingRequests);

    // Register Persistent Keyboard text actions
    bot.hears('📱 Get Number', handleCountries);
    bot.hears('🟢 Connect WS', handleConnectWs);
    bot.hears('📅 Today Calls', handleTodayCalls);
    bot.hears('📊 Total Calls', handleTotalCalls);
    bot.hears('💼 Balance', handleBalance);
    bot.hears('❌ Report Failed OTP', handleReportFailedOtp);

    // Keep legacy text actions available for existing users.
    bot.hears('🌍 Countries', handleCountries);
    bot.hears('📋 My Numbers', handleMyNumbers);
    bot.hears('👤 My Account', handleAccount);
    bot.hears('📜 Message History', handleHistory);
    bot.hears('❓ Help & Support', handleSupport);

    // Handle uploaded .txt files for admin number stocking
    bot.on('document', handleStockDocument);

    // Handle multi-step admin text input or WhatsApp pairing number input
    bot.on('text', async (ctx, next) => {
      const consumed = await handleAdminPendingText(ctx);
      if (consumed) return;
      const wsConsumed = await handlePendingWsPairingText(ctx);
      if (wsConsumed) return;
      return handleAutoReply(ctx);
    });

    // Register inline callbacks
    registerAdminCallbacks(bot);
    registerCallbacks(bot);

    // Launch Telegraf polling (in Telegraf 4.x, onLaunch callback fires when polling starts; the returned promise resolves on stop)
    bot
      .launch(() => {
        isBotRunning = true;
        console.log('[Telegram Bot] Telegraf bot successfully launched and listening for updates.');
      })
      .catch((err) => {
        isBotRunning = false;
        console.error(`[Telegram Bot] Failed to launch bot: ${err.message}`);
      });

    return bot;
  } catch (error) {
    console.error('[Telegram Bot] Initialization error:', error.message);
    return null;
  }
};

/**
 * Dispatch Inbound SMS notification to user via Telegram
 */
const notifyUserNewMessage = async (
  telegramId,
  { to, body, otp, audioBuffer = null, audioFilename = 'call.wav', countryFlag = '🏳️', chargedAmount, remainingBalance }
) => {
  if (!bot || !isBotRunning) {
    console.log(`[Telegram Bot] Bot offline. Notification queued for user ${telegramId}`);
    return false;
  }

  try {
    const displayNumber = String(to || '').replace(/^\+/, '');
    const otpCode = otp || extractOtpCode(body);
    const codeLine = otpCode ? `\n\n🛡️ <b>Code:</b> <code>${escapeHtml(otpCode)}</code>` : '';
    const balanceLine =
      typeof chargedAmount === 'number' && chargedAmount > 0
        ? `\n💲 <b>Charged:</b> $${chargedAmount.toFixed(2)} · <b>Balance:</b> $${Number(remainingBalance || 0).toFixed(2)}`
        : '';

    const text =
      `${countryFlag} <b>Number:</b> <code>${escapeHtml(displayNumber)}</code>` +
      `${codeLine}\n\n` +
      `<blockquote>${escapeHtml(body)}</blockquote>\n\n` +
      `✅ <b>Call Received Successfully.</b>${balanceLine}`;

    const extra = {
      parse_mode: 'HTML',
      ...(otpCode ? otpCopyKeyboard(otpCode) : {}),
    };

    if (audioBuffer && Buffer.isBuffer(audioBuffer) && audioBuffer.length > 0) {
      const title = otpCode ? `OTP ${otpCode} (${displayNumber})` : `Call ${displayNumber}`;
      if (text.length <= 1024) {
        const sent = await bot.telegram.sendAudio(
          telegramId,
          { source: audioBuffer, filename: audioFilename || 'call.wav' },
          { caption: text, title: title.slice(0, 64), ...extra }
        );
        trackUserBotMessage(telegramId, sent?.message_id);
      } else {
        const sentMsg = await bot.telegram.sendMessage(telegramId, text, extra);
        trackUserBotMessage(telegramId, sentMsg?.message_id);
        const sentAudio = await bot.telegram.sendAudio(
          telegramId,
          { source: audioBuffer, filename: audioFilename || 'call.wav' },
          { title: title.slice(0, 64) }
        );
        trackUserBotMessage(telegramId, sentAudio?.message_id);
      }
    } else {
      const sent = await bot.telegram.sendMessage(telegramId, text, extra);
      trackUserBotMessage(telegramId, sent?.message_id);
    }
    console.log(`[Telegram Bot] SMS alert successfully delivered to user ${telegramId}`);
    await consumeWaitingNotice(bot.telegram, telegramId, to);
    return true;
  } catch (err) {
    console.error(`[Telegram Bot] Failed to deliver SMS alert to ${telegramId}:`, err.message);
    return false;
  }
};

/**
 * Notify user immediately when an incoming call starts on their assigned number
 */
const notifyUserIncomingCall = async (telegramId, { to, countryFlag = '📞' }) => {
  if (!bot || !isBotRunning) return false;
  try {
    const displayNumber = String(to || '').replace(/^\+/, '');
    const text =
      `${countryFlag} <b>Incoming call received on</b> <code>${escapeHtml(displayNumber)}</code>\n` +
      `⏳ Recording voice and extracting OTP, please wait a moment...`;
    const sent = await bot.telegram.sendMessage(telegramId, text, { parse_mode: 'HTML' });
    trackUserBotMessage(telegramId, sent?.message_id);
    trackWaitingNotice(telegramId, to, sent?.message_id);
    return true;
  } catch (err) {
    console.warn(`[Telegram Bot] Failed to send incoming call notice to ${telegramId}: ${err.message}`);
    return false;
  }
};

const notifyUserApproval = async (telegramId, approvalStatus, role = 'user') => {
  if (!bot || !isBotRunning) return false;
  try {
    if (approvalStatus === 'approved') {
      await bot.telegram.sendMessage(
        telegramId,
        '🎉 *Your access request has been approved!*\n\nYou can now use the bot. Choose an option below:',
        { parse_mode: 'Markdown', ...getUserKeyboard({ role }) }
      );
    } else if (approvalStatus === 'rejected') {
      await bot.telegram.sendMessage(
        telegramId,
        '❌ *Your access request was declined by an administrator.*',
        { parse_mode: 'Markdown' }
      );
    }
    return true;
  } catch (err) {
    console.warn(`[Telegram Bot] Failed to notify approval for ${telegramId}: ${err.message}`);
    return false;
  }
};

const notifyUserRoleChange = async (telegramId, role) => {
  if (!bot || !isBotRunning) return false;
  try {
    const text =
      role === 'admin'
        ? '👑 *You have been promoted to Admin!* Tap 🛡️ Admin Panel or send /admin to open the admin UI.'
        : '👤 *Your role has been updated to User.*';
    await bot.telegram.sendMessage(telegramId, text, {
      parse_mode: 'Markdown',
      ...getUserKeyboard({ role }),
    });
    return true;
  } catch (err) {
    console.warn(`[Telegram Bot] Failed to notify role change for ${telegramId}: ${err.message}`);
    return false;
  }
};

const notifyUsersRestock = async (byCountry) => {
  if (!bot || !isBotRunning) return 0;
  return notifyUsersRestockWithTelegram(bot.telegram, byCountry);
};

const getBotStatus = () => {
  return {
    configured: Boolean(config.botToken && config.botToken !== 'your_telegram_bot_token_here'),
    running: isBotRunning,
  };
};

module.exports = {
  initBot,
  notifyUserNewMessage,
  notifyUserIncomingCall,
  notifyUserApproval,
  notifyUserRoleChange,
  notifyUsersRestock,
  getBotStatus,
  getBot: () => bot,
};
