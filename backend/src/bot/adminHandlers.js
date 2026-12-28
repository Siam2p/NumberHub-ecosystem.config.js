/**
 * In-Bot Admin Control Panel for NumberHub / TD_Bot
 *
 * Admins are users with role === 'admin' in MongoDB (controllable from Dashboard)
 * OR whose telegramId matches ADMIN_TELEGRAM_ID in .env / SystemSetting.
 */
const { Markup } = require('telegraf');
const { User, Country, Assignment, Message, Payment, SystemSetting, PhoneNumber } = require('../models');
const { getProvider } = require('../providers');
const numberService = require('../services/numberService');
const { adminKeyboard, getUserKeyboard, adminPaymentApprovalKeyboard } = require('./keyboards');

// Pending interactive admin input state keyed by telegramId
const adminPendingAction = new Map();

const isEnvAdminId = async (telegramId) => {
  const id = String(telegramId || '').trim();
  if (!id) return false;
  if (process.env.ADMIN_TELEGRAM_ID && id === String(process.env.ADMIN_TELEGRAM_ID).trim()) {
    return true;
  }
  try {
    const s = await SystemSetting.findOne({ key: 'payment_config' }).lean();
    if (s?.adminTelegramId && id === String(s.adminTelegramId).trim()) {
      return true;
    }
  } catch (_) {}
  return false;
};

const isAdminUser = async (ctx) => {
  const user = ctx.state?.user;
  if (!user || user.isBlocked) return false;
  if (user.role === 'admin') return true;
  return isEnvAdminId(user.telegramId);
};

const requireAdmin = async (ctx) => {
  const ok = await isAdminUser(ctx);
  if (!ok) {
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery('⛔ Admin access required.', { show_alert: true }).catch(() => {});
    } else {
      await ctx.reply('⛔ Admin access required.');
    }
    return false;
  }
  return true;
};

const esc = (v = '') => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const getAdminDisplayName = (from = {}) => {
  const full = [from.first_name, from.last_name].filter(Boolean).join(' ').trim();
  if (full && from.username) return `${full} (@${from.username})`;
  return full || (from.username ? `@${from.username}` : `Admin ${from.id || ''}`);
};

/**
 * Returns Telegram chat IDs that should CURRENTLY receive live admin notifications:
 * - Only admins whose role === 'admin', not blocked, AND botMode === 'admin'
 * - Separate admin group/channel IDs (starting with '-') from ADMIN_TELEGRAM_ID
 * Admins currently in User Mode (botMode === 'user') will NOT receive admin notifications.
 */
const getActiveAdminRecipients = async () => {
  const recipients = new Set();
  const activeAdmins = await User.find({
    role: 'admin',
    isBlocked: false,
    botMode: 'admin',
  })
    .select('telegramId')
    .lean();

  activeAdmins.forEach((u) => {
    if (u.telegramId) recipients.add(String(u.telegramId));
  });

  try {
    const setting = await SystemSetting.findOne({ key: 'payment_config' }).lean();
    const envId = String(setting?.adminTelegramId || process.env.ADMIN_TELEGRAM_ID || '').trim();
    if (envId) {
      if (envId.startsWith('-')) {
        // Group / channel admin alert target
        recipients.add(envId);
      } else {
        // Personal Telegram ID: only notify if in admin mode (or no User record exists)
        const u = await User.findOne({ telegramId: envId }).select('botMode isBlocked').lean();
        if (!u || (!u.isBlocked && u.botMode === 'admin')) {
          recipients.add(envId);
        }
      }
    }
  } catch (_) {}

  return Array.from(recipients);
};

/**
 * Record a sent admin notification message for cross-admin real-time synchronization
 */
const trackAdminPaymentMessage = async (paymentId, chatId, messageId) => {
  if (!paymentId || !chatId || !messageId) return;
  const cId = String(chatId);
  await Payment.updateOne(
    { _id: paymentId },
    { $pull: { adminMessages: { chatId: cId } } }
  ).catch(() => {});
  await Payment.updateOne(
    { _id: paymentId },
    { $push: { adminMessages: { chatId: cId, messageId: Number(messageId) } } }
  ).catch(() => {});
};

/**
 * Immediately update ALL admins' copies of a payment notification message
 * once any admin approves or rejects it.
 */
const syncAdminPaymentMessage = async (telegram, payment, statusText, currentRef = null) => {
  const refs = Array.isArray(payment?.adminMessages) ? [...payment.adminMessages] : [];
  if (currentRef?.chatId && currentRef?.messageId) {
    const exists = refs.some(
      (r) => String(r.chatId) === String(currentRef.chatId) && Number(r.messageId) === Number(currentRef.messageId)
    );
    if (!exists) {
      refs.push({ chatId: String(currentRef.chatId), messageId: Number(currentRef.messageId) });
    }
  }

  for (const ref of refs) {
    try {
      await telegram.editMessageText(
        ref.chatId,
        ref.messageId,
        null,
        statusText,
        { parse_mode: 'Markdown' }
      );
    } catch (_) {
      // Ignore if message was deleted or already identical
    }
  }
};

/**
 * Format pending deposit notice consistently across live alerts and catch-up delivery
 */
const formatPendingDepositNotice = (payment, userObj = null) => {
  const userLabel =
    userObj?.firstName ||
    (userObj?.username ? `@${userObj.username}` : null) ||
    payment.telegramId;
  return (
    `🔔 *New Binance Deposit Pending Verification!*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👤 *User:* ${userLabel} (ID: \`${payment.telegramId}\`)\n` +
    `💵 *Amount:* \`$${Number(payment.amountUSDT || 0).toFixed(2)} USDT\`\n` +
    `🆔 *Order ID:* \`${payment.merchantTradeNo}\`\n` +
    `📝 *TxID / Pay ID:* \`${payment.transactionId || 'N/A'}\`\n` +
    `🕒 *Time:* ${new Date(payment.updatedAt || payment.createdAt || Date.now()).toLocaleTimeString()}\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `Check your Binance account and verify below:`
  );
};

/**
 * Deliver all pending admin deposit requests when an admin switches from User Mode -> Admin Mode
 */
const deliverPendingAdminAlerts = async (ctx) => {
  const pending = await Payment.find({ status: 'pending_verification' })
    .populate('userId', 'telegramId username firstName')
    .sort({ createdAt: 1 })
    .limit(15)
    .lean();

  if (!pending.length) {
    return 0;
  }

  await ctx.reply(
    `📬 *${pending.length} pending admin request(s) arrived while you were in User Mode:*`,
    { parse_mode: 'Markdown' }
  );

  for (const p of pending) {
    const sent = await ctx.reply(formatPendingDepositNotice(p, p.userId), {
      parse_mode: 'Markdown',
      ...adminPaymentApprovalKeyboard(p._id, p.amountUSDT),
    });
    if (sent?.message_id) {
      await trackAdminPaymentMessage(p._id, ctx.chat.id, sent.message_id);
    }
  }

  return pending.length;
};

const handleAdminPanel = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  const user = ctx.state.user;
  await User.findByIdAndUpdate(user._id, { $set: { botMode: 'admin' } });
  user.botMode = 'admin';

  const text =
    `🛡️ <b>Admin Control Panel</b> (<i>Mode: ADMIN — live alerts ON</i>)\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `Use the buttons below or these commands:\n` +
    `• <code>/setadmin &lt;telegramId&gt;</code> — Promote user to admin\n` +
    `• <code>/setuser &lt;telegramId&gt;</code> — Demote admin to user\n` +
    `• <code>/userinfo &lt;telegramId&gt;</code> — Inspect a user\n` +
    `• <code>/addbal &lt;telegramId&gt; &lt;amount&gt;</code> — Add balance\n` +
    `• <code>/ban &lt;telegramId&gt; [reason]</code> — Block user\n` +
    `• <code>/unban &lt;telegramId&gt;</code> — Unblock user\n` +
    `• <code>/addcountry Name CODE +DIAL [FLAG] [PRICE]</code> — Add new country\n` +
    `• Upload a <code>.txt</code> file directly to bulk-add numbers\n` +
    `• <code>/broadcast &lt;message&gt;</code> — Message all users\n` +
    `• <code>/usermode</code> or <b>📱 User Menu</b> — Switch back (pauses admin alerts)`;
  await ctx.reply(text, { parse_mode: 'HTML', ...adminKeyboard });

  // Catch up with all pending admin requests immediately on entering Admin Mode
  await deliverPendingAdminAlerts(ctx).catch((err) => {
    console.warn('[Bot Admin] Failed to deliver pending catch-up alerts:', err.message);
  });
};

const handleSwitchToUserMenu = async (ctx) => {
  const user = ctx.state?.user;
  if (user) {
    adminPendingAction.delete(String(user.telegramId));
    await User.findByIdAndUpdate(user._id, { $set: { botMode: 'user' } });
    user.botMode = 'user';
  }
  return ctx.reply(
    '📱 Switched to User Mode.\n_Admin notifications are paused until you open Admin Panel again._',
    { parse_mode: 'Markdown', ...getUserKeyboard(user) }
  );
};

const handleAdminStats = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  const provider = getProvider();
  const [totalUsers, totalAdmins, blockedUsers, activeAssignments, totalOtps, totalMessages, pendingDeposits] =
    await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: 'admin' }),
      User.countDocuments({ isBlocked: true }),
      Assignment.countDocuments({ status: 'active' }),
      Assignment.countDocuments({ lastOtp: { $ne: null } }),
      Message.countDocuments(),
      Payment.countDocuments({ status: 'pending_verification' }),
    ]);

  const text =
    `📊 <b>System Overview</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `• <b>Total Users:</b> ${totalUsers}\n` +
    `• <b>Admins:</b> ${totalAdmins}\n` +
    `• <b>Blocked Users:</b> ${blockedUsers}\n` +
    `• <b>Active Assignments:</b> ${activeAssignments}\n` +
    `• <b>Total OTPs Verified:</b> ${totalOtps}\n` +
    `• <b>Total SMS Stored:</b> ${totalMessages}\n` +
    `• <b>Pending Deposits:</b> ${pendingDeposits}\n` +
    `• <b>Provider:</b> ${esc(provider.name)}\n` +
    `• <b>Alert Group:</b> <code>${esc(process.env.ALERT_CHANNEL_ID || 'Not set')}</code>`;

  return ctx.reply(text, { parse_mode: 'HTML', ...adminKeyboard });
};

const handleAdminUsersList = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  const [admins, recent] = await Promise.all([
    User.find({ role: 'admin' }).sort({ updatedAt: -1 }).limit(20).lean(),
    User.find().sort({ lastActivityAt: -1 }).limit(15).lean(),
  ]);

  const adminLines = admins.length
    ? admins.map((u) => `• <code>${esc(u.telegramId)}</code> ${u.username ? '@' + esc(u.username) : esc(u.firstName)}`).join('\n')
    : '• None yet';

  const userLines = recent.map((u) => {
    const tag = u.isBlocked ? '🚫' : u.role === 'admin' ? '🛡️' : '👤';
    const name = u.username ? '@' + esc(u.username) : esc(u.firstName || 'User');
    return `${tag} <code>${esc(u.telegramId)}</code> ${name} · $${Number(u.balance || 0).toFixed(2)}`;
  }).join('\n');

  const text =
    `👥 <b>Admins (${admins.length})</b>\n${adminLines}\n\n` +
    `<b>Recent Users (${recent.length})</b>\n${userLines || 'None'}\n\n` +
    `<i>Use <code>/setadmin ID</code> or <code>/setuser ID</code> to change roles.</i>`;

  return ctx.reply(text, { parse_mode: 'HTML', ...adminKeyboard });
};

const handleAdminPendingDeposits = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  const pending = await Payment.find({ status: 'pending_verification' })
    .populate('userId', 'telegramId username firstName')
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();

  if (!pending.length) {
    return ctx.reply('✅ No pending deposits right now.', { ...adminKeyboard });
  }

  for (const p of pending) {
    const sent = await ctx.reply(formatPendingDepositNotice(p, p.userId), {
      parse_mode: 'Markdown',
      ...adminPaymentApprovalKeyboard(p._id, p.amountUSDT),
    });
    if (sent?.message_id) {
      await trackAdminPaymentMessage(p._id, ctx.chat.id, sent.message_id);
    }
  }
};

const renderCountriesControl = async () => {
  const countries = await Country.find().sort({ code: 1 }).lean();
  if (!countries.length) {
    return { text: '🌍 No countries found in database.', buttons: [] };
  }
  const lines = countries.map(
    (c) => `${c.isActive ? '🟢' : '🔴'} ${c.flag || ''} <b>${esc(c.name)}</b> (${esc(c.code)}) — $${Number(c.price || 0).toFixed(2)}`
  );
  const buttons = [];
  for (let i = 0; i < countries.length; i += 2) {
    const row = [
      Markup.button.callback(
        `${countries[i].isActive ? '🟢' : '🔴'} ${countries[i].flag || ''} ${countries[i].code}`,
        `adm_toggle_country_${countries[i]._id}`
      ),
    ];
    if (countries[i + 1]) {
      row.push(
        Markup.button.callback(
          `${countries[i + 1].isActive ? '🟢' : '🔴'} ${countries[i + 1].flag || ''} ${countries[i + 1].code}`,
          `adm_toggle_country_${countries[i + 1]._id}`
        )
      );
    }
    buttons.push(row);
  }
  return {
    text: `🌍 <b>Countries Control</b>\n━━━━━━━━━━━━━━━━━━━━\n${lines.join('\n')}\n\n<i>Tap a country to toggle ON/OFF:</i>`,
    buttons,
  };
};

const renderStockOverview = async () => {
  const countries = await Country.find().sort({ code: 1 }).lean();
  if (!countries.length) {
    return { text: '📦 <b>Number Stock</b>\n\nNo countries configured.', buttons: [] };
  }

  let totalFree = 0;
  let totalAssigned = 0;
  let totalWaActive = 0;
  let totalAll = 0;
  const lines = [];
  const buttons = [];

  for (let i = 0; i < countries.length; i++) {
    const c = countries[i];
    const [free, assigned, waActive, total] = await Promise.all([
      PhoneNumber.countDocuments({ countryId: c._id, status: 'available' }),
      PhoneNumber.countDocuments({ countryId: c._id, status: 'assigned' }),
      PhoneNumber.countDocuments({ countryId: c._id, status: 'whatsapp_active' }),
      PhoneNumber.countDocuments({ countryId: c._id }),
    ]);
    totalFree += free;
    totalAssigned += assigned;
    totalWaActive += waActive;
    totalAll += total;
    lines.push(
      `${c.isActive ? '🟢' : '🔴'} ${c.flag || '🏳️'} <b>${esc(c.name)}</b>: <b>${free}</b> free · ${assigned} used · ${waActive} WA · ${total} total`
    );
  }

  for (let i = 0; i < countries.length; i += 2) {
    const row = [
      Markup.button.callback(
        `${countries[i].flag || '🏳️'} ${countries[i].code} Numbers`,
        `adm_view_stock_${countries[i]._id}`
      ),
    ];
    if (countries[i + 1]) {
      row.push(
        Markup.button.callback(
          `${countries[i + 1].flag || '🏳️'} ${countries[i + 1].code} Numbers`,
          `adm_view_stock_${countries[i + 1]._id}`
        )
      );
    }
    buttons.push(row);
  }

  const text =
    `📦 <b>Number Stock Overview</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `${lines.join('\n')}\n\n` +
    `<b>Total:</b> ${totalFree} free · ${totalAssigned} assigned · ${totalWaActive} WA active · ${totalAll} all\n\n` +
    `<i>Tap a country below to view its stocked numbers:</i>`;

  return { text, buttons };
};

const handleAdminViewStock = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  const view = await renderStockOverview();
  return ctx.reply(view.text, {
    parse_mode: 'HTML',
    ...Markup.inlineKeyboard(view.buttons),
  });
};

const handleAdminCountries = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  const view = await renderCountriesControl();
  return ctx.reply(view.text, {
    parse_mode: 'HTML',
    ...Markup.inlineKeyboard(view.buttons),
  });
};

const handleAddStockPrompt = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  adminPendingAction.set(String(ctx.state.user.telegramId), { type: 'stock_upload' });
  return ctx.reply(
    `📥 <b>Bulk Add Numbers (.txt)</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `Send a <code>.txt</code> file with one phone number per line (with country code, e.g. <code>+593981234567</code>).\n\n` +
    `<i>Duplicates and invalid lines are skipped automatically. Countries are matched by dial code.</i>`,
    { parse_mode: 'HTML', ...adminKeyboard }
  );
};

const handleStockDocument = async (ctx) => {
  if (!(await isAdminUser(ctx))) return;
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

  adminPendingAction.delete(String(ctx.state.user.telegramId));

  try {
    await ctx.reply('⏳ Processing numbers file...');
    const fileLink = await ctx.telegram.getFileLink(doc.file_id);
    const response = await fetch(fileLink.href);
    if (!response.ok) {
      throw new Error(`Failed to download file (HTTP ${response.status})`);
    }
    const rawText = await response.text();
    const provider = getProvider();
    const result = await numberService.bulkStockFromText(rawText, {
      provider: provider.name === 'IprnEliteProvider' ? 'iprn-elite' : 'manual',
    });

    if (result.addedTotal === 0) {
      const details = [
        result.duplicates > 0 ? `Duplicates: ${result.duplicates}` : null,
        result.invalid > 0 ? `Invalid: ${result.invalid}` : null,
        result.unmatched.length > 0 ? `Unmatched country: ${result.unmatched.length}` : null,
      ].filter(Boolean).join(' · ');

      return ctx.reply(
        `ℹ️ No new numbers were added.\n${details || 'Check the file format and ensure the country exists first (/addcountry).'}`,
        { parse_mode: 'HTML', ...adminKeyboard }
      );
    }

    // Notify all non-blocked users with the exact Restocked card design
    let notifiedUsers = 0;
    try {
      const users = await User.find({ isBlocked: false }).select('telegramId').lean();
      for (const { country, count } of result.byCountry) {
        const availableNow = await PhoneNumber.countDocuments({
          countryId: country._id,
          status: 'available',
        });
        const card =
          `🔥 <b>New Numbers Restocked!</b>\n\n` +
          `${country.flag || '🏳️'} <b>${esc(country.name)}</b>\n` +
          `<blockquote>✅ Fresh added: <b>${count}</b>\n` +
          `🗄 Available now: <b>${availableNow}</b>\n` +
          `💲 Price: <b>$${Number(country.price ?? 0.15).toFixed(2)}</b> per OTP</blockquote>\n\n` +
          `📱 Tap below to get numbers now.`;

        const kb = Markup.inlineKeyboard([
          [
            {
              text: `${country.flag || '🏳️'} Get ${country.name} Number`,
              callback_data: `get_num_${country.code}`,
              style: 'primary',
            },
          ],
        ]);

        for (const u of users) {
          try {
            await ctx.telegram.sendMessage(u.telegramId, card, { parse_mode: 'HTML', ...kb });
            notifiedUsers += 1;
          } catch (_) {}
        }
      }
    } catch (_) {}

    const countryLines = result.byCountry.map(
      ({ country, count }) => `${country.flag || '🏳️'} <b>${esc(country.name)}</b> (${esc(country.code)}): +${count} added`
    );

    const extraInfo = [
      result.duplicates > 0 ? `Duplicates skipped: ${result.duplicates}` : null,
      result.invalid > 0 ? `Invalid skipped: ${result.invalid}` : null,
      result.unmatched.length > 0 ? `Unmatched country: ${result.unmatched.length}` : null,
    ].filter(Boolean).join('\n');

    return ctx.reply(
      `✅ <b>Stocked ${result.addedTotal} New Number(s)</b>\n\n` +
      `${countryLines.join('\n')}` +
      `\n\n📣 Restock alert sent (${notifiedUsers} delivery/ies).` +
      (extraInfo ? `\n\n${esc(extraInfo)}` : ''),
      { parse_mode: 'HTML', ...adminKeyboard }
    );
  } catch (err) {
    console.error('[Bot Admin] Stock document error:', err);
    return ctx.reply(`⚠️ Failed to stock numbers: ${esc(err.message)}`, { parse_mode: 'HTML', ...adminKeyboard });
  }
};

const parseAndSaveCountry = async (rawArgs) => {
  // Expected: Name CODE +DIAL [FLAG] [PRICE]
  // Supports multi-word country names like: "United States US +1 🇺🇸 0.20"
  const tokens = String(rawArgs || '').trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 3) {
    throw new Error('Format: Name CODE +DIAL [FLAG] [PRICE]\nExample: Brazil BR +55 🇧🇷 0.18');
  }

  // Find index of dial code token (+digits)
  const dialIdx = tokens.findIndex((t) => /^\+\d{1,4}$/.test(t));
  if (dialIdx < 2) {
    throw new Error('Include a valid ISO code and dial code (e.g. Brazil BR +55 🇧🇷 0.18).');
  }

  const code = tokens[dialIdx - 1].toUpperCase();
  if (!/^[A-Z]{2,3}$/.test(code)) {
    throw new Error('Country code must be 2-3 letters (e.g. BR, US, BD).');
  }
  const name = tokens.slice(0, dialIdx - 1).join(' ');
  const dialCode = tokens[dialIdx];

  let flag = '🏳️';
  let price = 0.15;
  for (const extra of tokens.slice(dialIdx + 1)) {
    if (/^\d+(\.\d+)?$/.test(extra)) {
      price = parseFloat(extra);
    } else if (extra.length <= 8) {
      flag = extra;
    }
  }

  const existing = await Country.findOne({ code });
  if (existing) {
    existing.name = name;
    existing.dialCode = dialCode;
    existing.flag = flag || existing.flag;
    existing.price = price;
    existing.isActive = true;
    await existing.save();
    return { country: existing, updated: true };
  }

  const created = await Country.create({
    name,
    code,
    dialCode,
    flag,
    price,
    basePrice: Math.max(0, Number((price - 0.02).toFixed(2))),
    isActive: true,
  });
  return { country: created, updated: false };
};

const handleAddCountryPrompt = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  adminPendingAction.set(String(ctx.state.user.telegramId), { type: 'add_country' });
  return ctx.reply(
    `➕ <b>Add New Country</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `Send the country details in this format:\n` +
    `<code>Name CODE +DIAL [FLAG] [PRICE]</code>\n\n` +
    `<b>Example:</b>\n` +
    `<code>Brazil BR +55 🇧🇷 0.18</code>\n` +
    `<code>United States US +1 🇺🇸 0.25</code>\n\n` +
    `<i>Send /cancel to abort.</i>`,
    { parse_mode: 'HTML', ...adminKeyboard }
  );
};

const handleAdminPendingText = async (ctx, next) => {
  const fromId = String(ctx.from?.id || '');
  const text = ctx.message?.text?.trim() || '';
  if (!fromId || !adminPendingAction.has(fromId)) return next();

  if (/^\/cancel/i.test(text)) {
    adminPendingAction.delete(fromId);
    return ctx.reply('❌ Action cancelled.', { ...adminKeyboard });
  }

  const pending = adminPendingAction.get(fromId);
  if (pending.type === 'add_country' && !text.startsWith('/')) {
    if (!(await requireAdmin(ctx))) {
      adminPendingAction.delete(fromId);
      return;
    }
    adminPendingAction.delete(fromId);
    try {
      const { country, updated } = await parseAndSaveCountry(text);
      return ctx.reply(
        `✅ <b>Country ${updated ? 'Updated' : 'Added'}!</b>\n` +
        `${country.flag} <b>${esc(country.name)}</b> (<code>${esc(country.code)}</code> · ${esc(country.dialCode)}) — <code>$${Number(country.price).toFixed(2)}</code>`,
        { parse_mode: 'HTML', ...adminKeyboard }
      );
    } catch (err) {
      return ctx.reply(`⚠️ ${esc(err.message)}`, { parse_mode: 'HTML', ...adminKeyboard });
    }
  }

  return next();
};

const registerAdminCommands = (bot) => {
  bot.command('admin', handleAdminPanel);
  bot.command('stock', handleAdminViewStock);
  bot.command('usermode', handleSwitchToUserMenu);
  bot.command('addcountry', async (ctx) => {
    if (!(await requireAdmin(ctx))) return;
    const args = ctx.message.text.replace(/^\/addcountry(@\w+)?\s*/i, '').trim();
    if (!args) return handleAddCountryPrompt(ctx);
    try {
      const { country, updated } = await parseAndSaveCountry(args);
      return ctx.reply(
        `✅ <b>Country ${updated ? 'Updated' : 'Added'}!</b>\n` +
        `${country.flag} <b>${esc(country.name)}</b> (<code>${esc(country.code)}</code> · ${esc(country.dialCode)}) — <code>$${Number(country.price).toFixed(2)}</code>`,
        { parse_mode: 'HTML', ...adminKeyboard }
      );
    } catch (err) {
      return ctx.reply(`⚠️ ${esc(err.message)}`, { parse_mode: 'HTML', ...adminKeyboard });
    }
  });
  bot.hears(/admin\s*panel/i, handleAdminPanel);
  bot.hears(/system\s*stats/i, handleAdminStats);
  bot.hears(/users\s*&\s*admins/i, handleAdminUsersList);
  bot.hears(/pending\s*deposits/i, handleAdminPendingDeposits);
  bot.hears(/view\s*stock|number\s*stock/i, handleAdminViewStock);
  bot.hears(/countries\s*control/i, handleAdminCountries);
  bot.hears(/add\s*stock/i, handleAddStockPrompt);
  bot.hears(/add\s*country/i, handleAddCountryPrompt);
  bot.hears(/user\s*menu/i, handleSwitchToUserMenu);

  // View stocked numbers for a specific country
  bot.action(/^adm_view_stock_([a-f0-9]{24})$/, async (ctx) => {
    if (!(await requireAdmin(ctx))) return;
    try {
      const country = await Country.findById(ctx.match[1]).lean();
      if (!country) return ctx.answerCbQuery('Country not found.', { show_alert: true });
      const nums = await PhoneNumber.find({ countryId: country._id })
        .sort({ status: 1, createdAt: -1 })
        .limit(40)
        .lean();
      await ctx.answerCbQuery();

      if (!nums.length) {
        return ctx.editMessageText(
          `${country.flag || '🏳️'} <b>${esc(country.name)}</b> — No numbers in stock.`,
          {
            parse_mode: 'HTML',
            ...Markup.inlineKeyboard([[Markup.button.callback('🔙 Back to Stock', 'adm_back_stock')]]),
          }
        );
      }

      const lines = nums.map((n) => {
        const icon =
          n.status === 'available'
            ? (n.whatsappStatus === 'registered' ? '🔴' : '🟢')
            : n.status === 'whatsapp_active'
            ? '🔴'
            : n.status === 'assigned'
            ? '🟡'
            : '⚪';
        return `${icon} <code>${esc(n.number)}</code> (${esc(n.status)})`;
      });

      const text =
        `${country.flag || '🏳️'} <b>${esc(country.name)} Stock</b> (${nums.length} shown)\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `${lines.join('\n')}`;

      return ctx.editMessageText(text, {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('🔙 Back to Stock', 'adm_back_stock')]]),
      });
    } catch (err) {
      return ctx.answerCbQuery(`Error: ${err.message}`, { show_alert: true });
    }
  });

  bot.action('adm_back_stock', async (ctx) => {
    if (!(await requireAdmin(ctx))) return;
    await ctx.answerCbQuery();
    const view = await renderStockOverview();
    return ctx.editMessageText(view.text, {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard(view.buttons),
    });
  });

  // Toggle country ON/OFF
  bot.action(/^adm_toggle_country_([a-f0-9]{24})$/, async (ctx) => {
    if (!(await requireAdmin(ctx))) return;
    try {
      const country = await Country.findById(ctx.match[1]);
      if (!country) return ctx.answerCbQuery('Country not found.', { show_alert: true });
      country.isActive = !country.isActive;
      await country.save();
      await ctx.answerCbQuery(`${country.name}: ${country.isActive ? 'Enabled' : 'Disabled'}`);
      const view = await renderCountriesControl();
      return ctx.editMessageText(view.text, {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard(view.buttons),
      });
    } catch (err) {
      return ctx.answerCbQuery(`Error: ${err.message}`, { show_alert: true });
    }
  });

  // Promote user to admin
  bot.command('setadmin', async (ctx) => {
    if (!(await requireAdmin(ctx))) return;
    const targetId = ctx.message.text.split(/\s+/)[1]?.trim();
    if (!targetId) return ctx.reply('Usage: <code>/setadmin &lt;telegramId&gt;</code>', { parse_mode: 'HTML' });
    const target = await User.findOneAndUpdate({ telegramId: targetId }, { $set: { role: 'admin' } }, { new: true });
    if (!target) return ctx.reply(`⚠️ User <code>${esc(targetId)}</code> not found. Ask them to send /start first.`, { parse_mode: 'HTML' });
    return ctx.reply(`✅ User <code>${esc(targetId)}</code> is now an <b>ADMIN</b>.`, { parse_mode: 'HTML' });
  });

  // Demote admin to regular user
  bot.command('setuser', async (ctx) => {
    if (!(await requireAdmin(ctx))) return;
    const targetId = ctx.message.text.split(/\s+/)[1]?.trim();
    if (!targetId) return ctx.reply('Usage: <code>/setuser &lt;telegramId&gt;</code>', { parse_mode: 'HTML' });
    const target = await User.findOneAndUpdate({ telegramId: targetId }, { $set: { role: 'user', botMode: 'user' } }, { new: true });
    if (!target) return ctx.reply(`⚠️ User <code>${esc(targetId)}</code> not found.`, { parse_mode: 'HTML' });
    return ctx.reply(`✅ User <code>${esc(targetId)}</code> is now a regular <b>USER</b>.`, { parse_mode: 'HTML' });
  });

  // User info
  bot.command('userinfo', async (ctx) => {
    if (!(await requireAdmin(ctx))) return;
    const targetId = ctx.message.text.split(/\s+/)[1]?.trim();
    if (!targetId) return ctx.reply('Usage: <code>/userinfo &lt;telegramId&gt;</code>', { parse_mode: 'HTML' });
    const u = await User.findOne({ telegramId: targetId }).lean();
    if (!u) return ctx.reply(`⚠️ User <code>${esc(targetId)}</code> not found.`, { parse_mode: 'HTML' });
    const [nums, otps] = await Promise.all([
      Assignment.countDocuments({ userId: u._id }),
      Assignment.countDocuments({ userId: u._id, lastOtp: { $ne: null } }),
    ]);
    return ctx.reply(
      `👤 <b>User Info</b>\n` +
      `• Name: ${esc([u.firstName, u.lastName].filter(Boolean).join(' ') || 'N/A')}\n` +
      `• Username: ${u.username ? '@' + esc(u.username) : 'None'}\n` +
      `• Telegram ID: <code>${esc(u.telegramId)}</code>\n` +
      `• Role: <b>${esc(u.role)}</b>\n` +
      `• Status: ${u.isBlocked ? '🚫 Blocked' : '✅ Active'}\n` +
      `• Balance: <code>$${Number(u.balance || 0).toFixed(2)}</code>\n` +
      `• Total Deposited: <code>$${Number(u.totalDeposited || 0).toFixed(2)}</code>\n` +
      `• Numbers Used: ${nums} | OTPs: ${otps}`,
      { parse_mode: 'HTML' }
    );
  });

  // Add balance
  bot.command('addbal', async (ctx) => {
    if (!(await requireAdmin(ctx))) return;
    const parts = ctx.message.text.split(/\s+/);
    const targetId = parts[1]?.trim();
    const amount = parseFloat(parts[2]);
    if (!targetId || isNaN(amount)) {
      return ctx.reply('Usage: <code>/addbal &lt;telegramId&gt; &lt;amount&gt;</code>', { parse_mode: 'HTML' });
    }
    const target = await User.findOne({ telegramId: targetId });
    if (!target) return ctx.reply(`⚠️ User <code>${esc(targetId)}</code> not found.`, { parse_mode: 'HTML' });
    target.balance = Math.max(0, Number(((target.balance || 0) + amount).toFixed(4)));
    await target.save();
    return ctx.reply(`✅ Balance updated for <code>${esc(targetId)}</code>. New balance: <code>$${target.balance.toFixed(2)} USDT</code>`, { parse_mode: 'HTML' });
  });

  // Ban / Unban
  bot.command('ban', async (ctx) => {
    if (!(await requireAdmin(ctx))) return;
    const parts = ctx.message.text.split(/\s+/);
    const targetId = parts[1]?.trim();
    const reason = parts.slice(2).join(' ') || 'Blocked by admin';
    if (!targetId) return ctx.reply('Usage: <code>/ban &lt;telegramId&gt; [reason]</code>', { parse_mode: 'HTML' });
    const target = await User.findOneAndUpdate(
      { telegramId: targetId },
      { $set: { isBlocked: true, blockedReason: reason } },
      { new: true }
    );
    if (!target) return ctx.reply(`⚠️ User <code>${esc(targetId)}</code> not found.`, { parse_mode: 'HTML' });
    return ctx.reply(`🚫 User <code>${esc(targetId)}</code> blocked.`, { parse_mode: 'HTML' });
  });

  bot.command('unban', async (ctx) => {
    if (!(await requireAdmin(ctx))) return;
    const targetId = ctx.message.text.split(/\s+/)[1]?.trim();
    if (!targetId) return ctx.reply('Usage: <code>/unban &lt;telegramId&gt;</code>', { parse_mode: 'HTML' });
    const target = await User.findOneAndUpdate(
      { telegramId: targetId },
      { $set: { isBlocked: false, blockedReason: '' } },
      { new: true }
    );
    if (!target) return ctx.reply(`⚠️ User <code>${esc(targetId)}</code> not found.`, { parse_mode: 'HTML' });
    return ctx.reply(`✅ User <code>${esc(targetId)}</code> unblocked.`, { parse_mode: 'HTML' });
  });

  // Broadcast
  bot.command('broadcast', async (ctx) => {
    if (!(await requireAdmin(ctx))) return;
    const msg = ctx.message.text.replace(/^\/broadcast(@\w+)?\s*/i, '').trim();
    if (!msg) return ctx.reply('Usage: <code>/broadcast &lt;message&gt;</code>', { parse_mode: 'HTML' });
    const users = await User.find({ isBlocked: false }).select('telegramId').lean();
    let sent = 0;
    let failed = 0;
    for (const u of users) {
      try {
        await bot.telegram.sendMessage(u.telegramId, msg);
        sent += 1;
      } catch (_) {
        failed += 1;
      }
    }
    return ctx.reply(`📢 Broadcast finished. Sent: <b>${sent}</b> | Failed: <b>${failed}</b>`, { parse_mode: 'HTML' });
  });
};

module.exports = {
  isAdminUser,
  requireAdmin,
  getAdminDisplayName,
  getActiveAdminRecipients,
  trackAdminPaymentMessage,
  syncAdminPaymentMessage,
  formatPendingDepositNotice,
  handleAdminPanel,
  handleStockDocument,
  handleAdminPendingText,
  registerAdminCommands,
};
