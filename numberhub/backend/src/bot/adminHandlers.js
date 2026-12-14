const {
  adminKeyboard,
  getUserKeyboard,
  pendingApprovalInlineKeyboard,
  adminUserActionsKeyboard,
} = require('./keyboards');
const userService = require('../services/userService');
const countryService = require('../services/countryService');
const numberService = require('../services/numberService');
const assignmentService = require('../services/assignmentService');
const messageService = require('../services/messageService');
const { Markup } = require('telegraf');
const { User, Assignment, Message, PhoneNumber, Country } = require('../models');
const { extractOtpCode, escapeHtml } = require('../utils/otp');

// In-memory state for multi-step admin prompts keyed by admin telegramId
// { type: 'user_info' | 'add_balance' | 'ban' | 'unban' | 'broadcast' | 'stock_numbers', targetTelegramId?: string }
const adminPendingAction = new Map();

const isAdminUser = (ctx) => ctx.state?.user?.role === 'admin' && !ctx.state?.user?.isBlocked;

const requireAdmin = async (ctx) => {
  if (!isAdminUser(ctx)) {
    await ctx.reply('⛔ Admin access required.');
    return false;
  }
  return true;
};

const formatDisplayName = (user) => {
  const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return full || user.username || `User ${user.telegramId}`;
};

const sendUserInfoCard = async (ctx, targetUser) => {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [activeAssignments, numbersTodayCount, callStats, todayMessages, allAssignments] =
    await Promise.all([
      assignmentService.getActiveAssignmentsForUser(targetUser._id),
      Assignment.countDocuments({ userId: targetUser._id, startedAt: { $gte: startOfDay } }),
      messageService.getUserCallStats(targetUser._id),
      messageService.getMessagesForUserSince(targetUser._id, startOfDay, 20),
      Assignment.find({ userId: targetUser._id }).select('_id').lean(),
    ]);

  const assignmentIds = allAssignments.map((a) => a._id);
  const lastMsg =
    assignmentIds.length > 0
      ? await Message.findOne({ assignmentId: { $in: assignmentIds } })
          .sort({ receivedAt: -1 })
          .lean()
      : null;

  const lastOtp = lastMsg ? extractOtpCode(lastMsg.body) || '-' : '-';
  const todayCallNumbers = [
    ...new Set(
      todayMessages
        .map((m) => m.to || m.assignmentId?.phoneNumberId?.number)
        .filter(Boolean)
    ),
  ];

  const held = activeAssignments.reduce(
    (sum, a) => sum + Number(a.phoneNumberId?.countryId?.price || 0.1),
    0
  );
  const balance = Number(targetUser.balance || 0);
  const free = Math.max(0, balance - held);

  const statusText = targetUser.isBlocked
    ? 'banned'
    : targetUser.role === 'admin'
    ? 'approved'
    : targetUser.approvalStatus || 'pending';

  const infoText =
    `👤 <b>User Info</b>\n\n` +
    `Name: ${escapeHtml(formatDisplayName(targetUser))}\n` +
    `Username: ${targetUser.username ? `@${escapeHtml(targetUser.username)}` : 'None'}\n` +
    `User ID: <code>${escapeHtml(targetUser.telegramId)}</code>\n` +
    `Status: ${escapeHtml(statusText)}\n` +
    `Role: ${escapeHtml(targetUser.role || 'user')}\n` +
    `Numbers taken today: ${numbersTodayCount}\n` +
    `Calls today: ${callStats.today}\n` +
    `Total calls: ${callStats.lifetime}\n\n` +
    `Today call numbers:\n` +
    `${todayCallNumbers.length > 0 ? todayCallNumbers.map((n) => `<code>${escapeHtml(n)}</code>`).join('\n') : 'None'}`;

  await ctx.reply(infoText, { parse_mode: 'HTML' });

  const balanceText =
    `💰 Balance: $${balance.toFixed(2)}\n` +
    `Held for numbers: $${held.toFixed(2)} · Free: $${free.toFixed(2)}\n` +
    `🛡️ Last OTP: ${escapeHtml(lastOtp)}`;

  return ctx.reply(balanceText, adminUserActionsKeyboard(targetUser));
};

const handleAdminPanel = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  adminPendingAction.delete(ctx.state.user.telegramId);
  return ctx.reply(
    '🛡️ <b>Admin Control Panel</b>\n\nSelect an admin action from the keyboard below:',
    { parse_mode: 'HTML', ...adminKeyboard }
  );
};

const handleUserMenu = async (ctx) => {
  const user = ctx.state.user;
  if (user) {
    adminPendingAction.delete(user.telegramId);
  }
  return ctx.reply('📱 Switched to User Menu.', getUserKeyboard(user));
};

const buildStockView = async () => {
  const countries = await countryService.getCountriesWithInventory();
  if (!countries || countries.length === 0) {
    return {
      text: '🗄 <b>Number Stock</b>\n\nNo countries configured.',
      extra: { parse_mode: 'HTML', ...adminKeyboard },
    };
  }

  let totalAvailable = 0;
  let totalAssigned = 0;
  let totalAll = 0;

  const lines = countries.map((c) => {
    totalAvailable += c.availableNumbers || 0;
    totalAssigned += c.assignedNumbers || 0;
    totalAll += c.totalNumbers || 0;
    const statusDot = c.isActive ? '🟢' : '🔴';
    return `${statusDot} ${c.flag || '🏳️'} <b>${escapeHtml(c.name)}</b> (${escapeHtml(c.code)}): <b>${c.availableNumbers}</b> free / ${c.assignedNumbers} used / ${c.totalNumbers} total`;
  });

  const text =
    `🗄 <b>Number Stock &amp; Country Controls</b>\n\n` +
    `${lines.join('\n')}\n\n` +
    `📦 <b>Summary:</b> ${totalAvailable} available · ${totalAssigned} assigned · ${totalAll} total\n\n` +
    `💡 Tap a country below to Enable/Disable it, or send a <code>.txt</code> file to add stock.`;

  const toggleButtons = countries.map((c) =>
    Markup.button.callback(
      `${c.isActive ? '🟢' : '🔴'} ${c.flag || ''} ${c.name} (${c.isActive ? 'ON' : 'OFF'})`,
      `adm_toggle_country_${c._id}`
    )
  );
  const rows = [];
  for (let i = 0; i < toggleButtons.length; i += 2) {
    rows.push(toggleButtons.slice(i, i + 2));
  }

  return {
    text,
    extra: { parse_mode: 'HTML', ...Markup.inlineKeyboard(rows) },
  };
};

const handleNumberStock = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  try {
    const view = await buildStockView();
    return ctx.reply(view.text, view.extra);
  } catch (err) {
    console.error('[Bot Admin] Number Stock error:', err);
    return ctx.reply('⚠️ Failed to load number stock.');
  }
};

const handleTodayTotalCalls = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [todayCount, totalCount, activeAssignments] = await Promise.all([
      Message.countDocuments({ receivedAt: { $gte: startOfDay } }),
      Message.countDocuments(),
      Assignment.countDocuments({ status: 'active' }),
    ]);

    const text =
      `📊 <b>Today Total Calls</b>\n\n` +
      `📅 <b>Calls Today:</b> ${todayCount}\n` +
      `🏆 <b>Lifetime Calls:</b> ${totalCount}\n` +
      `📱 <b>Active Numbers Assigned:</b> ${activeAssignments}`;

    return ctx.reply(text, { parse_mode: 'HTML', ...adminKeyboard });
  } catch (err) {
    console.error('[Bot Admin] Today Total Calls error:', err);
    return ctx.reply('⚠️ Failed to load call statistics.');
  }
};

const handleUserInfoPrompt = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  adminPendingAction.set(ctx.state.user.telegramId, { type: 'user_info' });
  return ctx.reply('👤 Send user ID, chat ID, or username.\n(Send /cancel to cancel)');
};

const handleActiveUsers = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  try {
    const [totalApproved, totalPending, totalBlocked, recentUsers] = await Promise.all([
      User.countDocuments({
        isBlocked: false,
        $or: [{ approvalStatus: 'approved' }, { role: 'admin' }],
      }),
      User.countDocuments({
        isBlocked: false,
        role: { $ne: 'admin' },
        $or: [
          { approvalStatus: 'pending' },
          { approvalStatus: { $exists: false } },
          { approvalStatus: null },
        ],
      }),
      User.countDocuments({ isBlocked: true }),
      userService.getActiveApprovedUsers(15),
    ]);

    const lines = recentUsers.map((u, idx) => {
      const uname = u.username ? `@${escapeHtml(u.username)}` : escapeHtml(formatDisplayName(u));
      const roleTag = u.role === 'admin' ? ' 👑' : '';
      return `${idx + 1}. ${uname}${roleTag} — <code>${escapeHtml(u.telegramId)}</code> ($${Number(u.balance || 0).toFixed(2)})`;
    });

    const text =
      `📈 <b>Active Users</b>\n\n` +
      `🟢 Approved: <b>${totalApproved}</b> | ⏳ Pending: <b>${totalPending}</b> | 🔴 Banned: <b>${totalBlocked}</b>\n\n` +
      (lines.length > 0 ? `<b>Recent Active Users:</b>\n${lines.join('\n')}` : '<i>No active approved users yet.</i>');

    return ctx.reply(text, { parse_mode: 'HTML', ...adminKeyboard });
  } catch (err) {
    console.error('[Bot Admin] Active Users error:', err);
    return ctx.reply('⚠️ Failed to load active users.');
  }
};

const handlePendingRequests = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  try {
    const pendingUsers = await userService.getPendingUsers(20);
    if (!pendingUsers || pendingUsers.length === 0) {
      return ctx.reply('✅ No pending user requests right now.', adminKeyboard);
    }

    await ctx.reply(`⏳ <b>Pending Requests (${pendingUsers.length}):</b>`, {
      parse_mode: 'HTML',
    });

    for (const u of pendingUsers) {
      const text =
        `🆕 <b>Access Request</b>\n` +
        `Name: ${escapeHtml(formatDisplayName(u))}\n` +
        `Username: ${u.username ? `@${escapeHtml(u.username)}` : 'None'}\n` +
        `User ID: <code>${escapeHtml(u.telegramId)}</code>`;
      await ctx.reply(text, {
        parse_mode: 'HTML',
        ...pendingApprovalInlineKeyboard(u.telegramId),
      });
    }
  } catch (err) {
    console.error('[Bot Admin] Pending Requests error:', err);
    return ctx.reply('⚠️ Failed to load pending requests.');
  }
};

const handleBanUserPrompt = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  adminPendingAction.set(ctx.state.user.telegramId, { type: 'ban' });
  return ctx.reply('🚫 Send user ID or username to ban.\n(Send /cancel to cancel)');
};

const handleUnbanUserPrompt = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  adminPendingAction.set(ctx.state.user.telegramId, { type: 'unban' });
  return ctx.reply('🔐 Send user ID or username to unban.\n(Send /cancel to cancel)');
};

const handleBroadcastPrompt = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  adminPendingAction.set(ctx.state.user.telegramId, { type: 'broadcast' });
  return ctx.reply('📢 Send the broadcast message text to deliver to all active users.\n(Send /cancel to cancel)');
};

const handleStockNumbersPrompt = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  adminPendingAction.set(ctx.state.user.telegramId, { type: 'stock_numbers' });
  return ctx.reply(
    '📥 Send a <code>.txt</code> file containing phone numbers (one per line).\nThe bot will auto-detect each country, stock the numbers, and notify all users.\n(Send /cancel to cancel)',
    { parse_mode: 'HTML' }
  );
};

const buildRestockCards = async (byCountry) => {
  return Promise.all(
    byCountry.map(async ({ country, count }) => {
      const availableNow = await PhoneNumber.countDocuments({
        countryId: country._id,
        status: 'available',
      });
      const flag = country.flag || '🏳️';
      const price = Number(country.price ?? 0.1).toFixed(2);
      const messageText =
        `🔥 <b>New Numbers Restocked!</b>\n\n` +
        `${flag} <b>${escapeHtml(country.name)}</b>\n` +
        `<blockquote>✅ Fresh added: <b>${count}</b>\n` +
        `🗄 Available now: <b>${availableNow}</b>\n` +
        `💲 Price: <b>$${price}</b> per OTP</blockquote>\n\n` +
        `📱 Tap below to get numbers now.`;
      const keyboard = Markup.inlineKeyboard([
        [
          {
            text: `${flag} Get ${country.name} Number`,
            callback_data: `country_${country.code}`,
            style: 'primary',
          },
        ],
      ]);
      return { messageText, keyboard };
    })
  );
};

const notifyUsersRestockWithTelegram = async (telegram, byCountry) => {
  if (!telegram || !byCountry || byCountry.length === 0) return 0;

  const recipients = await User.find({
    isBlocked: false,
    $or: [{ approvalStatus: 'approved' }, { role: 'admin' }],
  })
    .select('telegramId')
    .lean();

  const restockCards = await buildRestockCards(byCountry);
  let notifiedCount = 0;

  for (const r of recipients) {
    let userDelivered = false;
    for (const card of restockCards) {
      try {
        await telegram.sendMessage(r.telegramId, card.messageText, {
          parse_mode: 'HTML',
          ...card.keyboard,
        });
        userDelivered = true;
      } catch (e) {
        // Ignore unreachable user
      }
    }
    if (userDelivered) notifiedCount++;
  }

  return notifiedCount;
};

const handleStockDocument = async (ctx) => {
  if (!isAdminUser(ctx)) return;
  const doc = ctx.message?.document;
  if (!doc) return;

  const fileName = doc.file_name || '';
  const isTxt = fileName.toLowerCase().endsWith('.txt') || doc.mime_type === 'text/plain';
  if (!isTxt) {
    return ctx.reply('⚠️ Please upload a valid <code>.txt</code> file containing phone numbers.', {
      parse_mode: 'HTML',
      ...adminKeyboard,
    });
  }

  adminPendingAction.delete(ctx.state.user.telegramId);

  try {
    await ctx.reply('⏳ Processing numbers file...');
    const fileLink = await ctx.telegram.getFileLink(doc.file_id);
    const response = await fetch(fileLink.href);
    if (!response.ok) {
      throw new Error(`Failed to download file (HTTP ${response.status})`);
    }
    const rawText = await response.text();
    const result = await numberService.bulkStockFromText(rawText, { provider: 'manual' });

    if (result.addedTotal === 0) {
      const details = [
        result.duplicates > 0 ? `Duplicates: ${result.duplicates}` : null,
        result.invalid > 0 ? `Invalid: ${result.invalid}` : null,
        result.unmatched.length > 0 ? `Unmatched country: ${result.unmatched.length}` : null,
      ]
        .filter(Boolean)
        .join(' · ');

      return ctx.reply(
        `ℹ️ No new numbers were added.\n${details || 'Check the file format and country dial codes.'}`,
        adminKeyboard
      );
    }

    const countryLines = result.byCountry.map(
      ({ country, count }) =>
        `${country.flag || '🏳️'} <b>${escapeHtml(country.name)}</b> (${escapeHtml(country.code)}): +${count} added`
    );

    // Notify all approved, non-blocked users with per-country restock cards
    const notifiedCount = await notifyUsersRestockWithTelegram(ctx.telegram, result.byCountry);

    const extraInfo = [
      result.duplicates > 0 ? `Duplicates skipped: ${result.duplicates}` : null,
      result.invalid > 0 ? `Invalid skipped: ${result.invalid}` : null,
      result.unmatched.length > 0 ? `Unmatched country: ${result.unmatched.length}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const adminSummary =
      `✅ <b>Stocked ${result.addedTotal} New Number(s)</b>\n\n` +
      `${countryLines.join('\n')}\n\n` +
      `📣 Notified <b>${notifiedCount}</b> active user(s).` +
      (extraInfo ? `\n\n${escapeHtml(extraInfo)}` : '');

    return ctx.reply(adminSummary, { parse_mode: 'HTML', ...adminKeyboard });
  } catch (err) {
    console.error('[Bot Admin] Stock document error:', err);
    return ctx.reply(`⚠️ Failed to stock numbers: ${err.message}`, adminKeyboard);
  }
};

const handleInviteLink = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  try {
    const me = ctx.botInfo || (await ctx.telegram.getMe());
    const link = `https://t.me/${me.username}?start=invite`;
    return ctx.reply(`🔗 <b>Bot Invite Link:</b>\n<code>${escapeHtml(link)}</code>`, {
      parse_mode: 'HTML',
      ...adminKeyboard,
    });
  } catch (err) {
    console.error('[Bot Admin] Invite Link error:', err);
    return ctx.reply('⚠️ Failed to generate invite link.');
  }
};

const handleCancelAdminAction = async (ctx) => {
  if (!isAdminUser(ctx)) return;
  adminPendingAction.delete(ctx.state.user.telegramId);
  return ctx.reply('❌ Action cancelled.', adminKeyboard);
};

/**
 * Middleware/handler for multi-step admin text input
 * Returns true if the message was consumed by an active admin prompt.
 */
const handleAdminPendingText = async (ctx) => {
  if (!isAdminUser(ctx)) return false;
  const adminTid = ctx.state.user.telegramId;
  const pending = adminPendingAction.get(adminTid);
  if (!pending) return false;

  const text = (ctx.message?.text || '').trim();
  if (!text) return false;

  if (text === '/cancel') {
    adminPendingAction.delete(adminTid);
    await ctx.reply('❌ Action cancelled.', adminKeyboard);
    return true;
  }

  adminPendingAction.delete(adminTid);

  try {
    if (pending.type === 'user_info') {
      const targetUser = await userService.findUserByIdentifier(text);
      if (!targetUser) {
        await ctx.reply(`⚠️ No user found matching "${text}".`, adminKeyboard);
        return true;
      }
      await sendUserInfoCard(ctx, targetUser);
      return true;
    }

    if (pending.type === 'add_balance') {
      const amount = parseFloat(text.replace(/^\$/, ''));
      if (!Number.isFinite(amount) || amount <= 0) {
        await ctx.reply('⚠️ Invalid amount. Please tap Add balance and enter a positive number (e.g. 5).');
        return true;
      }
      const targetUser = await userService.getUserByTelegramId(pending.targetTelegramId);
      if (!targetUser) {
        await ctx.reply('⚠️ Target user not found.');
        return true;
      }
      const updated = await userService.addUserBalance(targetUser._id, amount);
      await ctx.reply(
        `🟩 Balance +$${amount.toFixed(2)} for ${updated.telegramId}. New balance: $${Number(updated.balance).toFixed(2)}`,
        adminKeyboard
      );
      try {
        await ctx.telegram.sendMessage(
          updated.telegramId,
          `💰 Your balance was credited with <b>$${amount.toFixed(2)}</b>.\nNew balance: <b>$${Number(updated.balance).toFixed(2)}</b>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {
        // Ignore user notification failure
      }
      return true;
    }

    if (pending.type === 'ban') {
      const targetUser = await userService.findUserByIdentifier(text);
      if (!targetUser) {
        await ctx.reply(`⚠️ No user found matching "${text}".`, adminKeyboard);
        return true;
      }
      if (targetUser.telegramId === adminTid) {
        await ctx.reply('⚠️ You cannot ban yourself.', adminKeyboard);
        return true;
      }
      await userService.setUserBlockStatus(targetUser._id, true, 'Banned by admin');
      await ctx.reply(`🚫 User <code>${escapeHtml(targetUser.telegramId)}</code> has been banned.`, {
        parse_mode: 'HTML',
        ...adminKeyboard,
      });
      return true;
    }

    if (pending.type === 'unban') {
      const targetUser = await userService.findUserByIdentifier(text);
      if (!targetUser) {
        await ctx.reply(`⚠️ No user found matching "${text}".`, adminKeyboard);
        return true;
      }
      await userService.setUserBlockStatus(targetUser._id, false, '');
      await ctx.reply(`🔓 User <code>${escapeHtml(targetUser.telegramId)}</code> has been unbanned.`, {
        parse_mode: 'HTML',
        ...adminKeyboard,
      });
      return true;
    }

    if (pending.type === 'broadcast') {
      const recipients = await User.find({
        isBlocked: false,
        $or: [{ approvalStatus: 'approved' }, { role: 'admin' }],
      })
        .select('telegramId')
        .lean();

      let sent = 0;
      let failed = 0;
      for (const r of recipients) {
        try {
          await ctx.telegram.sendMessage(
            r.telegramId,
            `📢 <b>Announcement</b>\n\n${escapeHtml(text)}`,
            { parse_mode: 'HTML' }
          );
          sent++;
        } catch (e) {
          failed++;
        }
      }
      await ctx.reply(`📢 Broadcast complete.\n✅ Delivered: ${sent}\n❌ Failed: ${failed}`, adminKeyboard);
      return true;
    }

    if (pending.type === 'stock_numbers') {
      const result = await numberService.bulkStockFromText(text, { provider: 'manual' });
      if (result.addedTotal === 0) {
        const details = [
          result.duplicates > 0 ? `Duplicates skipped: ${result.duplicates}` : null,
          result.invalid > 0 ? `Invalid: ${result.invalid}` : null,
          result.unmatched.length > 0 ? `Unmatched country: ${result.unmatched.length}` : null,
        ]
          .filter(Boolean)
          .join(' · ');
        await ctx.reply(
          `ℹ️ No valid new numbers found.${details ? `\n${details}` : ' Send a .txt file or one number per line.'}`,
          adminKeyboard
        );
        return true;
      }
      const countryLines = result.byCountry.map(
        ({ country, count }) =>
          `${country.flag || '🏳️'} <b>${escapeHtml(country.name)}</b>: +${count} added`
      );
      await ctx.reply(`✅ <b>Stocked ${result.addedTotal} number(s)</b>\n\n${countryLines.join('\n')}`, {
        parse_mode: 'HTML',
        ...adminKeyboard,
      });
      return true;
    }
  } catch (err) {
    console.error('[Bot Admin] Pending text handler error:', err);
    await ctx.reply(`⚠️ ${err.message || 'Failed to process admin action.'}`, adminKeyboard);
    return true;
  }

  return false;
};

/**
 * Register inline callback handlers for Bot Admin UI
 */
const registerAdminCallbacks = (bot) => {
  // Toggle country enabled/disabled from Number Stock view
  bot.action(/^adm_toggle_country_([a-f0-9]{24})$/, async (ctx) => {
    if (!(await requireAdmin(ctx))) return ctx.answerCbQuery('Admin only');
    try {
      const countryId = ctx.match[1];
      const country = await Country.findById(countryId);
      if (!country) return ctx.answerCbQuery('Country not found');

      country.isActive = !country.isActive;
      await country.save();

      await ctx.answerCbQuery(`${country.name} ${country.isActive ? 'enabled' : 'disabled'}`);
      const view = await buildStockView();
      await ctx.editMessageText(view.text, view.extra);
    } catch (err) {
      console.error('[Bot Admin] Toggle country error:', err);
      await ctx.answerCbQuery('Error updating country');
    }
  });

  // Approve pending user request
  bot.action(/^adm_approve_(\d+)$/, async (ctx) => {
    if (!(await requireAdmin(ctx))) return ctx.answerCbQuery('Admin only');
    try {
      const targetTid = ctx.match[1];
      const targetUser = await userService.getUserByTelegramId(targetTid);
      if (!targetUser) {
        await ctx.answerCbQuery('User not found');
        return;
      }

      const updated = await userService.setUserApprovalStatus(
        targetUser._id,
        'approved',
        `tg:${ctx.state.user.telegramId}`
      );
      await ctx.answerCbQuery('User approved!');

      try {
        await ctx.editMessageText(
          `✅ <b>Approved</b> user ${escapeHtml(formatDisplayName(updated))} (<code>${escapeHtml(updated.telegramId)}</code>)`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {
        await ctx.reply(`✅ Approved user <code>${escapeHtml(updated.telegramId)}</code>.`, {
          parse_mode: 'HTML',
        });
      }

      try {
        await ctx.telegram.sendMessage(
          updated.telegramId,
          `🎉 <b>Your access request has been approved!</b>\n\nYou can now use the bot. Choose an option below:`,
          { parse_mode: 'HTML', ...getUserKeyboard(updated) }
        );
      } catch (e) {
        // Ignore if user blocked the bot
      }
    } catch (err) {
      console.error('[Bot Admin] Approve error:', err);
      await ctx.answerCbQuery('Error approving user');
    }
  });

  // Reject pending user request
  bot.action(/^adm_reject_(\d+)$/, async (ctx) => {
    if (!(await requireAdmin(ctx))) return ctx.answerCbQuery('Admin only');
    try {
      const targetTid = ctx.match[1];
      const targetUser = await userService.getUserByTelegramId(targetTid);
      if (!targetUser) {
        await ctx.answerCbQuery('User not found');
        return;
      }

      const updated = await userService.setUserApprovalStatus(
        targetUser._id,
        'rejected',
        `tg:${ctx.state.user.telegramId}`
      );
      await ctx.answerCbQuery('User rejected');

      try {
        await ctx.editMessageText(
          `❌ <b>Rejected</b> user ${escapeHtml(formatDisplayName(updated))} (<code>${escapeHtml(updated.telegramId)}</code>)`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {
        await ctx.reply(`❌ Rejected user <code>${escapeHtml(updated.telegramId)}</code>.`, {
          parse_mode: 'HTML',
        });
      }

      try {
        await ctx.telegram.sendMessage(
          updated.telegramId,
          '❌ <b>Your access request was declined by an administrator.</b>',
          { parse_mode: 'HTML' }
        );
      } catch (e) {
        // Ignore
      }
    } catch (err) {
      console.error('[Bot Admin] Reject error:', err);
      await ctx.answerCbQuery('Error rejecting user');
    }
  });

  // Add balance prompt
  bot.action(/^adm_add_bal_(\d+)$/, async (ctx) => {
    if (!(await requireAdmin(ctx))) return ctx.answerCbQuery('Admin only');
    const targetTid = ctx.match[1];
    adminPendingAction.set(ctx.state.user.telegramId, {
      type: 'add_balance',
      targetTelegramId: targetTid,
    });
    await ctx.answerCbQuery();
    return ctx.reply(`💰 How much to add to ${targetTid}? e.g. 5`);
  });

  // Ban user from User Info card
  bot.action(/^adm_ban_(\d+)$/, async (ctx) => {
    if (!(await requireAdmin(ctx))) return ctx.answerCbQuery('Admin only');
    try {
      const targetTid = ctx.match[1];
      if (targetTid === ctx.state.user.telegramId) {
        return ctx.answerCbQuery('Cannot ban yourself');
      }
      const targetUser = await userService.getUserByTelegramId(targetTid);
      if (!targetUser) return ctx.answerCbQuery('User not found');

      const updated = await userService.setUserBlockStatus(targetUser._id, true, 'Banned by admin');
      await ctx.answerCbQuery('User banned');
      await ctx.editMessageReplyMarkup(adminUserActionsKeyboard(updated).reply_markup);
    } catch (err) {
      console.error('[Bot Admin] Ban callback error:', err);
      await ctx.answerCbQuery('Error banning user');
    }
  });

  // Unban user from User Info card
  bot.action(/^adm_unban_(\d+)$/, async (ctx) => {
    if (!(await requireAdmin(ctx))) return ctx.answerCbQuery('Admin only');
    try {
      const targetTid = ctx.match[1];
      const targetUser = await userService.getUserByTelegramId(targetTid);
      if (!targetUser) return ctx.answerCbQuery('User not found');

      const updated = await userService.setUserBlockStatus(targetUser._id, false, '');
      await ctx.answerCbQuery('User unbanned');
      await ctx.editMessageReplyMarkup(adminUserActionsKeyboard(updated).reply_markup);
    } catch (err) {
      console.error('[Bot Admin] Unban callback error:', err);
      await ctx.answerCbQuery('Error unbanning user');
    }
  });

  // Toggle user <-> admin role from User Info card
  bot.action(/^adm_role_(user|admin)_(\d+)$/, async (ctx) => {
    if (!(await requireAdmin(ctx))) return ctx.answerCbQuery('Admin only');
    try {
      const newRole = ctx.match[1];
      const targetTid = ctx.match[2];
      if (targetTid === ctx.state.user.telegramId && newRole === 'user') {
        return ctx.answerCbQuery('Cannot demote yourself here');
      }
      const targetUser = await userService.getUserByTelegramId(targetTid);
      if (!targetUser) return ctx.answerCbQuery('User not found');

      const updated = await userService.setUserRole(targetUser._id, newRole);
      await ctx.answerCbQuery(`Role set to ${newRole}`);
      await ctx.editMessageReplyMarkup(adminUserActionsKeyboard(updated).reply_markup);

      try {
        await ctx.telegram.sendMessage(
          updated.telegramId,
          newRole === 'admin'
            ? '👑 <b>You have been promoted to Admin!</b> Tap 🛡️ Admin Panel or send /admin to open the admin UI.'
            : '👤 <b>Your role has been updated to User.</b>',
          { parse_mode: 'HTML', ...getUserKeyboard(updated) }
        );
      } catch (e) {
        // Ignore
      }
    } catch (err) {
      console.error('[Bot Admin] Role callback error:', err);
      await ctx.answerCbQuery('Error updating role');
    }
  });
};

module.exports = {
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
};
