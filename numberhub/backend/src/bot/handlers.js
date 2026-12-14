const { Markup } = require('telegraf');
const {
  mainKeyboard,
  getUserKeyboard,
  countryInlineKeyboard,
  assignedNumbersCopyKeyboard,
  reportFailedOtpKeyboard,
  numberSelectionKeyboard,
  assignedNumberKeyboard,
  confirmReleaseKeyboard,
} = require('./keyboards');
const countryService = require('../services/countryService');
const numberService = require('../services/numberService');
const assignmentService = require('../services/assignmentService');
const messageService = require('../services/messageService');
const whatsappCheckerService = require('../services/whatsappCheckerService');
const { extractOtpCode, escapeHtml } = require('../utils/otp');

const pendingWsPairing = new Set();

/**
 * Check assigned numbers against the user's linked WhatsApp session (or admin session)
 * so numbers can be color-coded: 🔴 WhatsApp active, 🟢 clean.
 */
const getWhatsAppStatusMapForUser = async (user, assignments) => {
  try {
    const userKey = user?.telegramId ? String(user.telegramId) : null;
    if (userKey && !whatsappCheckerService.isConnected(userKey) && whatsappCheckerService.hasSavedSession(userKey)) {
      await whatsappCheckerService.connect(userKey).catch(() => {});
      for (let i = 0; i < 6; i++) {
        if (whatsappCheckerService.isConnected(userKey)) break;
        await new Promise((r) => setTimeout(r, 350));
      }
    }

    const checkerKey =
      userKey && whatsappCheckerService.isConnected(userKey)
        ? userKey
        : whatsappCheckerService.isConnected('admin')
        ? 'admin'
        : null;
    if (!checkerKey || !Array.isArray(assignments) || assignments.length === 0) {
      return null;
    }
    const nums = assignments.map((a) => a.phoneNumberId?.number || a.number).filter(Boolean);
    const map = await Promise.race([
      whatsappCheckerService.checkRawNumbers(checkerKey, nums),
      new Promise((_, reject) => setTimeout(() => reject(new Error('WA check timeout')), 5000)),
    ]);
    return map;
  } catch (err) {
    console.warn('[Bot] WhatsApp check failed:', err.message);
    return null;
  }
};

/**
 * Format assigned numbers message matching the screenshot layout
 */
const formatYourNumbersMessage = (country, count) => {
  const price = Number(country?.price || 0.1);
  const held = price * count;
  return (
    `${country?.flag || '🏳️'} *${country?.name || 'Country'}* 📱 Your numbers\n\n` +
    `📋 Tap a number to copy it.\n` +
    `🛡️ OTP will arrive here automatically.\n` +
    `💲 $${price.toFixed(2)} per OTP, charged only when the code arrives. $${held.toFixed(2)} is held until then.`
  );
};

/**
 * Assign up to `targetCount` available numbers for a country to the user.
 */
const assignNumbersForCountry = async (userId, countryCode, targetCount = 2, excludeIds = []) => {
  const activeAssignments = await assignmentService.getActiveAssignmentsForUser(userId);
  const existingForCountry = activeAssignments.filter(
    (a) => a.phoneNumberId?.countryId?.code === countryCode
  );

  // Move any previous active numbers for this country to shown_used/otp_used so they never repeat
  const autoExcludeIds = [...excludeIds];
  for (const prev of existingForCountry) {
    if (prev.phoneNumberId?._id) {
      autoExcludeIds.push(prev.phoneNumberId._id);
    }
    await assignmentService
      .releaseAssignment(prev._id, {
        reason: 'user_changed_number',
        userId,
      })
      .catch(() => {});
  }

  const available = await numberService.getAvailableNumbers({ countryCode, limit: 50 });
  const excludeSet = new Set(autoExcludeIds.map(String));
  const candidates = available.filter((n) => !excludeSet.has(String(n._id)));

  const result = [];
  for (const num of candidates) {
    if (result.length >= targetCount) break;
    try {
      const assigned = await assignmentService.assignNumber(userId, num._id, 24);
      result.push(assigned);
    } catch (err) {
      // Stop if user reached max active numbers or number was grabbed concurrently
      if (err.message && err.message.includes('Active number limit')) break;
    }
  }

  return result;
};

/**
 * /start command handler
 */
const handleStart = async (ctx) => {
  const fullName =
    [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ') ||
    ctx.from.username ||
    'User';
  const text =
    `👋 *Welcome, ${fullName}!*\n\n` +
    `🔥 Choose an option from the menu below.`;

  return ctx.reply(text, { parse_mode: 'Markdown', ...getUserKeyboard(ctx.state.user) });
};

/**
 * /help command handler
 */
const handleHelp = async (ctx) => {
  const text =
    `📖 *NumberHub Help & Guidelines*\n\n` +
    `*How to get a number:*\n` +
    `1. Tap *📱 Get Number* or type \`/countries\`.\n` +
    `2. Select your desired country from the interactive menu.\n` +
    `3. Pick an available number from the inventory.\n` +
    `4. The number is immediately assigned to you for up to 24 hours.\n\n` +
    `*Receiving Messages:*\n` +
    `Whenever an inbound SMS arrives at your assigned number, you will receive an instant notification right here in Telegram!\n\n` +
    `*Releasing Numbers:*\n` +
    `When you are done, tap *📱 Get Number* and choose another number.\n\n` +
    `*Commands:*\n` +
    `/start - Open welcome menu\n` +
    `/countries - Browse countries\n` +
    `/numbers - View available inventory\n` +
    `/my_numbers - View your assigned numbers\n` +
    `/account - Your account details\n` +
    `/history - Your activity history\n` +
    `/support - Contact support`;

  return ctx.reply(text, { parse_mode: 'Markdown', ...getUserKeyboard(ctx.state.user) });
};

/**
 * /countries command handler
 */
const handleCountries = async (ctx) => {
  try {
    const countries = await countryService.getCountriesWithInventory({ onlyActive: true });
    if (!countries || countries.length === 0) {
      return ctx.reply('⚠️ No active countries are currently available.');
    }

    const summaryText = '🌍 *Select a country:*';

    return ctx.reply(summaryText, {
      parse_mode: 'Markdown',
      ...countryInlineKeyboard(countries),
    });
  } catch (err) {
    console.error('[Bot] Error in handleCountries:', err);
    return ctx.reply('⚠️ Failed to load countries. Please try again in a moment.');
  }
};

const handleConnectWs = async (ctx) => {
  const user = ctx.state.user;
  const userKey = String(user?.telegramId || ctx.from?.id || '');
  const keyboard = getUserKeyboard(user);

  try {
    if (whatsappCheckerService.isConnected(userKey)) {
      const status = whatsappCheckerService.getStatus(userKey);
      return ctx.reply(
        `🟢 *WhatsApp Checker Connected*\n\n` +
          `📱 Linked Account: \`${status.phone || 'Active'}\`\n\n` +
          `Numbers you receive are automatically checked:\n` +
          `🔴 = WhatsApp already open\n` +
          `🟢 = Clean (no WhatsApp)`,
        {
          parse_mode: 'Markdown',
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback('🔄 Refresh Status', 'ws_status'),
              Markup.button.callback('🔌 Disconnect WS', 'ws_disconnect'),
            ],
          ]),
        }
      );
    }

    pendingWsPairing.add(userKey);
    return ctx.reply(
      `📱 *Connect WhatsApp Checker (Pairing Code)*\n\n` +
        `Send your WhatsApp phone number with country code (example: \`8801712345678\`).\n\n` +
        `I will generate a Pairing Code that you can enter in:\n` +
        `WhatsApp → *Linked Devices* → *Link a Device* → *Link with phone number instead*.`,
      { parse_mode: 'Markdown', ...keyboard }
    );
  } catch (err) {
    console.error('[Bot] Connect WS error:', err);
    return ctx.reply(`⚠️ Failed to start WhatsApp Checker: ${err.message}`, {
      ...keyboard,
    });
  }
};

const handlePendingWsPairingText = async (ctx) => {
  const user = ctx.state?.user;
  const userKey = String(user?.telegramId || ctx.from?.id || '');
  if (!userKey || !pendingWsPairing.has(userKey)) return false;

  const text = String(ctx.message?.text || '').trim();
  if (!text || text.startsWith('/')) {
    pendingWsPairing.delete(userKey);
    return false;
  }

  const digits = text.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    await ctx.reply(
      '⚠️ Please send a valid WhatsApp number with country code (7–15 digits, e.g. `8801712345678`).',
      { parse_mode: 'Markdown', ...getUserKeyboard(user) }
    );
    return true;
  }

  pendingWsPairing.delete(userKey);
  await ctx.reply('⏳ Generating WhatsApp Pairing Code...');

  try {
    const result = await whatsappCheckerService.requestPairingCode(userKey, digits, {
      onConnected: async (status) => {
        await ctx.telegram
          .sendMessage(
            userKey,
            `🟢 <b>WhatsApp Checker Linked &amp; Connected!</b>\n📱 Account: <code>${escapeHtml(status.phone || digits)}</code>\n\nNow incoming numbers will be marked:\n🔴 WhatsApp Active\n🟢 Clean (No WhatsApp)`,
            { parse_mode: 'HTML' }
          )
          .catch(() => {});
      },
    });
    if (result.alreadyConnected) {
      await ctx.reply(
        `🟢 *WhatsApp Checker Connected* (\`${result.phone || digits}\`)`,
        { parse_mode: 'Markdown', ...getUserKeyboard(user) }
      );
      return true;
    }

    const code = String(result.pairingCode || '');
    const formatted = code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
    await ctx.reply(
      `🔑 <b>WhatsApp Pairing Code:</b> <code>${escapeHtml(formatted)}</code>\n\n` +
        `Open WhatsApp → <b>Linked Devices</b> → <b>Link a Device</b> → <b>Link with phone number instead</b> and enter this code.\n\n` +
        `After linking:\n🔴 = WhatsApp Active\n🟢 = Clean (No WhatsApp)`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [{ text: `📋 ${formatted}`, copy_text: { text: code } }],
          [Markup.button.callback('🔄 Check Status', 'ws_status')],
        ]),
      }
    );
    return true;
  } catch (err) {
    await ctx.reply(`⚠️ Failed to generate pairing code: ${err.message}`, getUserKeyboard(user));
    return true;
  }
};

const handleTodayCalls = async (ctx) => {
  try {
    const user = ctx.state.user;
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [count, messages] = await Promise.all([
      messageService.countMessagesForUser(user._id, startOfDay),
      messageService.getMessagesForUserSince(user._id, startOfDay, 20),
    ]);

    if (!messages || messages.length === 0) {
      return ctx.reply(`📅 *Today Calls: ${count}*`, { parse_mode: 'Markdown', ...getUserKeyboard(user) });
    }

    const lines = messages.map((m) => {
      const rawNum = m.to || m.assignmentId?.phoneNumberId?.number || '';
      const displayNum = rawNum.replace(/^\+/, '');
      const code = m.otpCode || extractOtpCode(m.body) || '------';
      const time = new Date(m.receivedAt).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
      return `\`${displayNum} | ${code}\` - ${time}`;
    });

    const text = `📅 *Today Calls: ${count}*\n\nNumber | Code - Time\n${lines.join('\n')}`;
    return ctx.reply(text, { parse_mode: 'Markdown', ...getUserKeyboard(user) });
  } catch (err) {
    console.error('[Bot] Error in handleTodayCalls:', err);
    return ctx.reply('⚠️ Failed to load today calls.');
  }
};

const handleTotalCalls = async (ctx) => {
  try {
    const user = ctx.state.user;
    const stats = await messageService.getUserCallStats(user._id);

    const text =
      `📊 *Call Statistics*\n\n` +
      `📅 Today Calls — ${stats.today}\n` +
      `🔥 7 Days Calls — ${stats.sevenDays}\n` +
      `🔥 30 Days Calls — ${stats.thirtyDays}\n` +
      `🏆 Lifetime Calls — ${stats.lifetime}`;

    return ctx.reply(text, { parse_mode: 'Markdown', ...getUserKeyboard(user) });
  } catch (err) {
    console.error('[Bot] Error in handleTotalCalls:', err);
    return ctx.reply('⚠️ Failed to load total calls.');
  }
};

const handleBalance = async (ctx) => {
  const balance = Number(ctx.state.user?.balance || 0).toFixed(2);
  return ctx.reply(`💼 *Balance:* $${balance}`, { parse_mode: 'Markdown', ...getUserKeyboard(ctx.state.user) });
};

const handleReportFailedOtp = async (ctx) => {
  try {
    const user = ctx.state.user;
    const activeAssignments = await assignmentService.getActiveAssignmentsForUser(user._id);

    if (!activeAssignments || activeAssignments.length === 0) {
      return ctx.reply('Report cancelled.', mainKeyboard);
    }

    return ctx.reply('❌ *Report Failed OTP*\n\nSelect the number that failed to receive an OTP:', {
      parse_mode: 'Markdown',
      ...reportFailedOtpKeyboard(activeAssignments),
    });
  } catch (err) {
    console.error('[Bot] Error in handleReportFailedOtp:', err);
    return ctx.reply('⚠️ Failed to load active numbers.');
  }
};

/**
 * /my_numbers command handler
 */
const handleMyNumbers = async (ctx) => {
  try {
    const user = ctx.state.user;
    if (!user) {
      return ctx.reply('⚠️ User profile not loaded. Please try /start.');
    }

    const activeAssignments = await assignmentService.getActiveAssignmentsForUser(user._id);

    if (!activeAssignments || activeAssignments.length === 0) {
      return ctx.reply(
        '📋 You do not have any active phone numbers assigned right now.\n\nTap "📱 Get Number" to choose an available number.',
        mainKeyboard
      );
    }

    await ctx.reply(`📋 *You have ${activeAssignments.length} active number(s):*`, {
      parse_mode: 'Markdown',
    });

    for (const a of activeAssignments) {
      const phone = a.phoneNumberId;
      const country = phone?.countryId;
      const expiresAt = new Date(a.expiresAt).toLocaleString();

      const msg =
        `${country?.flag || '📞'} *Number:* \`${phone?.number}\` (tap to copy)\n` +
        `🌐 *Country:* ${country?.name || 'N/A'} (${country?.code || 'N/A'})\n` +
        `⏳ *Expires:* ${expiresAt}\n` +
        `🟢 *Status:* Active`;

      await ctx.reply(msg, {
        parse_mode: 'Markdown',
        ...assignedNumberKeyboard(a._id, phone?.number),
      });
    }
  } catch (err) {
    console.error('[Bot] Error in handleMyNumbers:', err);
    return ctx.reply('⚠️ Failed to load your numbers. Please try again.');
  }
};

/**
 * /account command handler
 */
const handleAccount = async (ctx) => {
  try {
    const user = ctx.state.user;
    const activeAssignments = await assignmentService.getActiveAssignmentsForUser(user._id);

    const text =
      `👤 *My Account Profile*\n\n` +
      `• *Telegram ID:* \`${user.telegramId}\`\n` +
      `• *Name:* ${user.displayName()}\n` +
      `• *Username:* ${user.username ? `@${user.username}` : 'Not set'}\n` +
      `• *Role:* ${user.role}\n` +
      `• *Status:* ${user.isBlocked ? '🔴 Blocked' : '🟢 Active'}\n` +
      `• *Active Numbers:* ${activeAssignments.length} / 5\n` +
      `• *Member Since:* ${new Date(user.createdAt).toLocaleDateString()}`;

    return ctx.reply(text, { parse_mode: 'Markdown' });
  } catch (err) {
    console.error('[Bot] Error in handleAccount:', err);
    return ctx.reply('⚠️ Error loading account profile.');
  }
};

/**
 * /history command handler
 */
const handleHistory = async (ctx) => {
  try {
    const user = ctx.state.user;
    const [assignments, messages] = await Promise.all([
      assignmentService.getAssignmentHistoryForUser(user._id, 5),
      messageService.getMessagesForUser(user._id, 5),
    ]);

    let text = `📜 *Your Recent Activity*\n\n*Recent Number Allocations:*\n`;
    if (assignments.length === 0) {
      text += `_No past assignments found._\n`;
    } else {
      assignments.forEach((a, i) => {
        const num = a.phoneNumberId?.number || 'Unknown';
        const date = new Date(a.startedAt).toLocaleDateString();
        text += `${i + 1}. \`${num}\` — Status: *${a.status}* (${date})\n`;
      });
    }

    text += `\n*Recent Received Messages:*\n`;
    if (messages.length === 0) {
      text += `_No messages received yet._\n`;
    } else {
      messages.forEach((m, i) => {
        const rawNum = m.to || m.assignmentId?.phoneNumberId?.number || '';
        const displayNum = rawNum.replace(/^\+/, '') || 'Unknown';
        const code = m.otpCode || extractOtpCode(m.body) || '------';
        const time = new Date(m.receivedAt).toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
        text += `${i + 1}. \`${displayNum} | ${code}\` - ${time}\n`;
      });
    }

    return ctx.reply(text, { parse_mode: 'Markdown' });
  } catch (err) {
    console.error('[Bot] Error in handleHistory:', err);
    return ctx.reply('⚠️ Failed to load history.');
  }
};

/**
 * /support command handler
 */
const handleSupport = async (ctx) => {
  const text =
    `❓ *NumberHub Support & Policies*\n\n` +
    `• *Platform Support:* For assistance, contact administrator via your dashboard or support channel.\n` +
    `• *Fair Use Policy:* Numbers are strictly authorized for legitimate SMS verification and notification receiving.\n` +
    `• *Message Privacy:* Messages are held only for the configured data retention window (7 days) and deleted automatically.\n` +
    `• *Need more numbers?* Contact your system administrator.`;

  return ctx.reply(text, { parse_mode: 'Markdown' });
};

/**
 * Register Callback Query Handlers
 */
const registerCallbacks = (bot) => {
  // 1. Select Country -> Auto-assign up to 2 numbers and show copy buttons
  bot.action(/^country_([A-Z]{2})$/, async (ctx) => {
    try {
      await ctx.answerCbQuery();
      const countryCode = ctx.match[1];
      const user = ctx.state.user;
      const country = await countryService.getCountryByCode(countryCode);
      if (!country || !country.isActive) {
        await ctx.deleteMessage().catch(() => {});
        return ctx.reply(
          `⚠️ *${country?.name || countryCode}* is currently disabled.`,
          {
            parse_mode: 'Markdown',
            ...countryInlineKeyboard(await countryService.getCountriesWithInventory({ onlyActive: true })),
          }
        );
      }
      const assigned = await assignNumbersForCountry(user._id, countryCode, 2);

      await ctx.deleteMessage().catch(() => {});

      if (assigned.length === 0) {
        return ctx.reply(
          `⚠️ Currently there are no available numbers for *${country?.name || countryCode}*.\n\nPlease check back later or choose another country.`,
          {
            parse_mode: 'Markdown',
            ...countryInlineKeyboard(await countryService.getCountriesWithInventory({ onlyActive: true })),
          }
        );
      }

      const waStatusMap = await getWhatsAppStatusMapForUser(user, assigned);

      return ctx.reply(formatYourNumbersMessage(country, assigned.length), {
        parse_mode: 'Markdown',
        ...assignedNumbersCopyKeyboard(assigned, country?.flag, countryCode, waStatusMap),
      });
    } catch (err) {
      console.error('[Bot] Action country error:', err);
      return ctx.reply('⚠️ Error fetching numbers for selected country.');
    }
  });

  // 1b. Change Number -> Release current country numbers and assign 2 fresh numbers
  bot.action(/^change_num_([A-Z]{2})$/, async (ctx) => {
    try {
      const countryCode = ctx.match[1];
      const user = ctx.state.user;
      const country = await countryService.getCountryByCode(countryCode);
      if (!country || !country.isActive) {
        await ctx.answerCbQuery();
        await ctx.deleteMessage().catch(() => {});
        return ctx.reply(
          `⚠️ *${country?.name || countryCode}* is currently disabled.`,
          {
            parse_mode: 'Markdown',
            ...countryInlineKeyboard(await countryService.getCountriesWithInventory({ onlyActive: true })),
          }
        );
      }

      const activeAssignments = await assignmentService.getActiveAssignmentsForUser(user._id);
      const currentForCountry = activeAssignments.filter(
        (a) => a.phoneNumberId?.countryId?.code === countryCode
      );
      const excludeIds = currentForCountry.map((a) => a.phoneNumberId?._id).filter(Boolean);

      // Only release numbers that have NOT received an OTP yet; OTP-used numbers stay locked/retired
      const releasable = currentForCountry.filter((a) => !a.phoneNumberId?.hasReceivedOtp);
      if (currentForCountry.length > 0 && releasable.length === 0) {
        return ctx.answerCbQuery('Numbers that already received an OTP cannot be changed.', { show_alert: true });
      }

      await ctx.answerCbQuery('Changing numbers...');
      await ctx.deleteMessage().catch(() => {});

      for (const a of releasable) {
        await assignmentService.releaseAssignment(a._id, {
          reason: 'user_changed_number',
          userId: user._id,
        }).catch((err) => {
          console.error('[Bot] Release on change_num failed:', err.message);
        });
      }

      const assigned = await assignNumbersForCountry(user._id, countryCode, 2, excludeIds);
      if (assigned.length === 0) {
        return ctx.reply(
          `⚠️ No available numbers for *${country?.name || countryCode}* right now.`,
          {
            parse_mode: 'Markdown',
            ...countryInlineKeyboard(await countryService.getCountriesWithInventory({ onlyActive: true })),
          }
        );
      }

      const waStatusMap = await getWhatsAppStatusMapForUser(user, assigned);

      return ctx.reply(formatYourNumbersMessage(country, assigned.length), {
        parse_mode: 'Markdown',
        ...assignedNumbersCopyKeyboard(assigned, country?.flag, countryCode, waStatusMap),
      });
    } catch (err) {
      console.error('[Bot] Action change_num error:', err);
      return ctx.reply('⚠️ Error changing numbers.');
    }
  });

  // WhatsApp Checker inline status & disconnect callbacks
  bot.action('ws_status', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      return handleConnectWs(ctx);
    } catch (err) {
      console.error('[Bot] ws_status error:', err);
    }
  });

  bot.action('ws_disconnect', async (ctx) => {
    try {
      const user = ctx.state.user;
      const userKey = String(user?.telegramId || ctx.from?.id || '');
      await whatsappCheckerService.disconnect(userKey);
      await ctx.answerCbQuery('WhatsApp disconnected');
      return ctx.reply('🔌 WhatsApp Checker disconnected.', getUserKeyboard(user));
    } catch (err) {
      console.error('[Bot] ws_disconnect error:', err);
    }
  });

  // 1c. Report Failed OTP selection & cancel
  bot.action(/^report_otp_([a-f0-9]{24})$/, async (ctx) => {
    try {
      await ctx.answerCbQuery('Reported');
      const assignmentId = ctx.match[1];
      const user = ctx.state.user;
      await assignmentService.releaseAssignment(assignmentId, {
        reason: 'failed_otp_reported',
        userId: user._id,
      });
      return ctx.editMessageText('✅ Failed OTP reported and number released.');
    } catch (err) {
      console.error('[Bot] Action report_otp error:', err);
      return ctx.editMessageText(`⚠️ ${err.message || 'Could not report number.'}`);
    }
  });

  bot.action('cancel_report_otp', async (ctx) => {
    try {
      await ctx.answerCbQuery('Cancelled');
      return ctx.editMessageText('Report cancelled.');
    } catch (err) {
      console.error('[Bot] Action cancel_report_otp error:', err);
    }
  });

  // 2b. Refresh numbers for the selected country
  bot.action(/^numbers_([A-Z]{2})$/, async (ctx) => {
    try {
      await ctx.answerCbQuery();
      const countryCode = ctx.match[1];
      const country = await countryService.getCountryByCode(countryCode);
      const numbers = await numberService.getAvailableNumbers({ countryCode, limit: 10 });

      return ctx.editMessageText(
        `${country?.flag || '🏳️'} *${country?.name || countryCode}* 📱\n\nTap a number to copy it.`,
        {
          parse_mode: 'Markdown',
          ...numberSelectionKeyboard(numbers, countryCode),
        }
      );
    } catch (err) {
      console.error('[Bot] Action numbers error:', err);
      return ctx.reply('⚠️ Error refreshing available numbers.');
    }
  });

  // 2. Return to Countries List
  bot.action('nav_countries', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      await ctx.deleteMessage().catch(() => {});
      const countries = await countryService.getCountriesWithInventory({ onlyActive: true });
      return ctx.reply('🌍 *Select a country:*', {
        parse_mode: 'Markdown',
        ...countryInlineKeyboard(countries),
      });
    } catch (err) {
      console.error('[Bot] Action nav_countries error:', err);
    }
  });

  // 3. Assign Number
  bot.action(/^assign_([a-f0-9]{24})$/, async (ctx) => {
    try {
      await ctx.answerCbQuery('Assigning number...');
      const phoneNumberId = ctx.match[1];
      const user = ctx.state.user;

      const assignment = await assignmentService.assignNumber(user._id, phoneNumberId, 24);
      const phone = assignment.phoneNumberId;
      const country = phone?.countryId;

      const successMsg =
        `${country?.flag || '🏳️'} *${country?.name || 'Country'}* 📱 *Your number*\\n\\n` +
        `📋 \`${phone?.number}\` \\(tap to copy\\)\\n` +
        `🛡️ OTP will arrive here automatically\\.\\n` +
        `⏳ Valid for 24 hours\\.`;

      await ctx.replyWithMarkdownV2(successMsg, mainKeyboard);
      return ctx.reply(
        `Manage your number:`,
        assignedNumberKeyboard(assignment._id, phone?.number)
      );
    } catch (err) {
      console.error('[Bot] Action assign error:', err);
      return ctx.reply(`⚠️ ${err.message || 'Failed to assign number. Please try again.'}`);
    }
  });

  // 4. View SMS for Assignment
  bot.action(/^sms_([a-f0-9]{24})$/, async (ctx) => {
    try {
      await ctx.answerCbQuery('Fetching messages...');
      const assignmentId = ctx.match[1];
      const messages = await messageService.getMessagesForAssignment(assignmentId);

      if (messages.length === 0) {
        return ctx.reply('📭 No incoming SMS messages have been received yet for this number.');
      }

      let text = `📥 *Incoming Messages (${messages.length}):*\n\n`;
      messages.forEach((m, idx) => {
        const time = new Date(m.receivedAt).toLocaleTimeString();
        text += `*#${idx + 1} From: ${m.from}* at ${time}\n`;
        text += `\`${m.body}\`\n\n`;
      });

      return ctx.reply(text, { parse_mode: 'Markdown' });
    } catch (err) {
      console.error('[Bot] Action sms error:', err);
      return ctx.reply('⚠️ Error loading messages.');
    }
  });

  // 5. Prompt Release Confirmation
  bot.action(/^release_([a-f0-9]{24})$/, async (ctx) => {
    try {
      await ctx.answerCbQuery();
      const assignmentId = ctx.match[1];
      return ctx.reply(
        '⚠️ *Are you sure you want to release this number?*\n\nOnce released, you will no longer receive SMS sent to this number and it will be returned to the inventory pool.',
        {
          parse_mode: 'Markdown',
          ...confirmReleaseKeyboard(assignmentId),
        }
      );
    } catch (err) {
      console.error('[Bot] Action release prompt error:', err);
    }
  });

  // 6. Confirm Release
  bot.action(/^do_release_([a-f0-9]{24})$/, async (ctx) => {
    try {
      await ctx.answerCbQuery('Releasing number...');
      const assignmentId = ctx.match[1];
      const user = ctx.state.user;

      await assignmentService.releaseAssignment(assignmentId, {
        reason: 'user_released',
        userId: user._id,
      });

      return ctx.editMessageText('✅ *Number released successfully.* It has been returned to the available pool.', {
        parse_mode: 'Markdown',
      });
    } catch (err) {
      console.error('[Bot] Action do_release error:', err);
      return ctx.reply(`⚠️ ${err.message || 'Could not release number.'}`);
    }
  });

  // 7. Cancel Release
  bot.action(/^cancel_release_([a-f0-9]{24})$/, async (ctx) => {
    try {
      await ctx.answerCbQuery('Cancelled');
      return ctx.editMessageText('Release cancelled. Your number remains active.');
    } catch (err) {
      console.error('[Bot] Action cancel_release error:', err);
    }
  });

  // 8. Refresh status
  bot.action(/^refresh_([a-f0-9]{24})$/, async (ctx) => {
    try {
      await ctx.answerCbQuery('Status refreshed');
      const assignmentId = ctx.match[1];
      const assignment = await assignmentService.getAssignmentById(assignmentId);

      if (!assignment || assignment.status !== 'active') {
        return ctx.editMessageText('ℹ️ This number assignment is no longer active.');
      }

      const phone = assignment.phoneNumberId;
      const country = phone?.countryId;
      const expiresAt = new Date(assignment.expiresAt).toLocaleString();

      return ctx.editMessageText(
        `${country?.flag || '📞'} *Number:* \`${phone?.number}\`\n` +
          `🌐 *Country:* ${country?.name || 'N/A'}\n` +
          `⏳ *Expires:* ${expiresAt}\n` +
          `🟢 *Status:* Active`,
        {
          parse_mode: 'Markdown',
          ...assignedNumberKeyboard(assignment._id, phone?.number),
        }
      );
    } catch (err) {
      console.error('[Bot] Action refresh error:', err);
    }
  });
};

/**
 * Automatic AI / Smart Reply handler for regular chat messages (users & admins)
 */
const handleAutoReply = async (ctx) => {
  try {
    const user = ctx.state.user;
    const rawText = (ctx.message?.text || '').trim();
    if (!rawText || rawText.startsWith('/')) return;

    const lower = rawText.toLowerCase();
    const balance = Number(user?.balance || 0).toFixed(2);
    const activeAssignments = user
      ? await assignmentService.getActiveAssignmentsForUser(user._id)
      : [];
    const countries = await countryService.getCountriesWithInventory({ onlyActive: true });
    const totalStock = countries.reduce((sum, c) => sum + (c.availableNumbers || 0), 0);

    // Optional Gemini AI reply if GEMINI_API_KEY is configured in .env
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey) {
      try {
        const systemPrompt =
          `You are a concise, helpful Telegram assistant for NumberHub (a virtual phone number & OTP bot). ` +
          `User role: ${user?.role || 'user'}. Balance: $${balance}. Active numbers: ${activeAssignments.length}. ` +
          `Available stock across ${countries.length} countries: ${totalStock} numbers. ` +
          `Keep replies short (2-4 sentences) and guide users to buttons like 📱 Get Number, 💼 Balance, 📅 Today Calls, ❌ Report Failed OTP` +
          (user?.role === 'admin' ? ', or 🛡️ Admin Panel.' : '.');

        const aiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                { role: 'user', parts: [{ text: `${systemPrompt}\n\nUser message: ${rawText}` }] },
              ],
            }),
          }
        );

        if (aiRes.ok) {
          const data = await aiRes.json();
          const aiText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (aiText) {
            return ctx.reply(aiText, getUserKeyboard(user));
          }
        }
      } catch (aiErr) {
        console.warn('[Bot AutoReply] Gemini fallback:', aiErr.message);
      }
    }

    // Built-in smart intent-based auto-responder
    let replyText;
    if (/^(hi|hello|hey|salam|assalam|yo|hola)\b/i.test(lower)) {
      replyText =
        `👋 Hello ${escapeHtml(user?.firstName || user?.username || 'there')}!\n\n` +
        `How can I help you today? Your balance is <b>$${balance}</b> and there are <b>${totalStock}</b> numbers in stock.\n` +
        `Tap <b>📱 Get Number</b> below to get started.`;
    } else if (/(balance|money|fund|deposit|credit|price|cost|dollar|\$)/i.test(lower)) {
      replyText =
        `💼 Your current balance is <b>$${balance}</b>.\n` +
        `You are only charged when an OTP code arrives. Tap <b>📱 Get Number</b> to see per-country prices or contact an admin to add balance.`;
    } else if (/(number|stock|country|countries|buy|get|available)/i.test(lower)) {
      replyText =
        `📱 We currently have <b>${totalStock}</b> available number(s) across <b>${countries.length}</b> countries.\n` +
        `Tap <b>📱 Get Number</b> below to choose a country and receive numbers immediately.`;
    } else if (/(otp|code|sms|message|wait|not coming|didn'?t receive|failed)/i.test(lower)) {
      const activeList = activeAssignments
        .map((a) => `<code>${escapeHtml(a.phoneNumberId?.number || '')}</code>`)
        .filter(Boolean)
        .join(', ');
      replyText =
        activeAssignments.length > 0
          ? `🛡️ Your active number(s): ${activeList}\n\nOTPs are delivered here automatically as soon as they arrive. If an OTP did not arrive, tap <b>❌ Report Failed OTP</b> to release the number.`
          : `📭 You don't have any active numbers right now. Tap <b>📱 Get Number</b> to pick a number first.`;
    } else if (/(admin|panel|approve|request|ban|broadcast)/i.test(lower) && user?.role === 'admin') {
      replyText =
        `🛡️ You have admin access. Tap <b>🛡️ Admin Panel</b> or send /admin to manage stock, pending requests, users, and broadcasts.`;
    } else if (/(help|support|how|work|guide)/i.test(lower)) {
      replyText =
        `📖 <b>Quick Guide:</b>\n` +
        `1. Tap <b>📱 Get Number</b> and choose a country.\n` +
        `2. Copy your assigned number.\n` +
        `3. Your OTP code will arrive here automatically.\n\n` +
        `Type /help for full details.`;
    } else {
      replyText =
        `🤖 I received your message!\n\n` +
        `• Balance: <b>$${balance}</b>\n` +
        `• Active numbers: <b>${activeAssignments.length}</b>\n` +
        `• Stock available: <b>${totalStock}</b>\n\n` +
        `Use the menu buttons below (<b>📱 Get Number</b>, <b>💼 Balance</b>, <b>📅 Today Calls</b>${user?.role === 'admin' ? ', <b>🛡️ Admin Panel</b>' : ''}) or ask about numbers, OTPs, or your balance.`;
    }

    return ctx.reply(replyText, { parse_mode: 'HTML', ...getUserKeyboard(user) });
  } catch (err) {
    console.error('[Bot] Error in handleAutoReply:', err);
  }
};

module.exports = {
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
};
