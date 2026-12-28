/**
 * In-Bot Admin Control Panel for NumberHub / TD_Bot
 *
 * Admins are users with role === 'admin' in MongoDB (controllable from Dashboard)
 * OR whose telegramId matches ADMIN_TELEGRAM_ID in .env / SystemSetting.
 */
const { Markup } = require('telegraf');
const { User, Country, Assignment, Message, Payment, SystemSetting } = require('../models');
const { getProvider } = require('../providers');
const { adminKeyboard, getUserKeyboard, adminPaymentApprovalKeyboard } = require('./keyboards');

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

const handleAdminPanel = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  const text =
    `🛡️ <b>Admin Control Panel</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `Use the buttons below or these commands:\n` +
    `• <code>/setadmin &lt;telegramId&gt;</code> — Promote user to admin\n` +
    `• <code>/setuser &lt;telegramId&gt;</code> — Demote admin to user\n` +
    `• <code>/userinfo &lt;telegramId&gt;</code> — Inspect a user\n` +
    `• <code>/addbal &lt;telegramId&gt; &lt;amount&gt;</code> — Add balance\n` +
    `• <code>/ban &lt;telegramId&gt; [reason]</code> — Block user\n` +
    `• <code>/unban &lt;telegramId&gt;</code> — Unblock user\n` +
    `• <code>/broadcast &lt;message&gt;</code> — Message all users`;
  return ctx.reply(text, { parse_mode: 'HTML', ...adminKeyboard });
};

const handleSwitchToUserMenu = async (ctx) => {
  return ctx.reply('📱 Switched to User Menu.', getUserKeyboard(ctx.state.user));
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
    const u = p.userId;
    const text =
      `🔔 <b>Pending Deposit</b>\n` +
      `• User: ${esc(u?.username ? '@' + u.username : u?.firstName || p.telegramId)} (<code>${esc(p.telegramId)}</code>)\n` +
      `• Amount: <code>$${Number(p.amountUSDT || 0).toFixed(2)} USDT</code>\n` +
      `• Order: <code>${esc(p.merchantTradeNo)}</code>\n` +
      `• TxID: <code>${esc(p.transactionId || 'N/A')}</code>`;
    await ctx.reply(text, {
      parse_mode: 'HTML',
      ...adminPaymentApprovalKeyboard(p._id, p.amountUSDT),
    });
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

const handleAdminCountries = async (ctx) => {
  if (!(await requireAdmin(ctx))) return;
  const view = await renderCountriesControl();
  return ctx.reply(view.text, {
    parse_mode: 'HTML',
    ...Markup.inlineKeyboard(view.buttons),
  });
};

const registerAdminCommands = (bot) => {
  bot.command('admin', handleAdminPanel);
  bot.hears(/admin\s*panel/i, handleAdminPanel);
  bot.hears(/system\s*stats/i, handleAdminStats);
  bot.hears(/users\s*&\s*admins/i, handleAdminUsersList);
  bot.hears(/pending\s*deposits/i, handleAdminPendingDeposits);
  bot.hears(/countries\s*control/i, handleAdminCountries);
  bot.hears(/user\s*menu/i, handleSwitchToUserMenu);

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
    const target = await User.findOneAndUpdate({ telegramId: targetId }, { $set: { role: 'user' } }, { new: true });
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
  handleAdminPanel,
  registerAdminCommands,
};
