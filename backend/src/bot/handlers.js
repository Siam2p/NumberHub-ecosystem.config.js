const { Markup } = require('telegraf');
const {
  mainKeyboard,
  getUserKeyboard,
  countrySelectionGrid,
  countryReadyKeyboard,
  serviceSelectionKeyboard,
  singleWhatsAppNumberKeyboard,
  multiNumbersCopyKeyboard,
  threeNumbersKeyboard,
  confirmReleaseKeyboard,
  depositAmountKeyboard,
  manualDepositActionKeyboard,
  adminPaymentApprovalKeyboard,
} = require('./keyboards');
const countryService = require('../services/countryService');
const numberService = require('../services/numberService');
const assignmentService = require('../services/assignmentService');
const messageService = require('../services/messageService');
const aiService = require('../services/aiService');
const whatsappCheckerService = require('../services/whatsappCheckerService');
const { getProvider } = require('../providers');
const Payment = require('../models/Payment');
const User = require('../models/User');
const SystemSetting = require('../models/SystemSetting');
const { v4: uuidv4 } = require('uuid');

// Active OTP delivery timeouts map to avoid duplicate triggers
const activeOtpTimers = new Map();

// Map of userId -> pending payment order ID awaiting TxID submission
const userAwaitingTxId = new Map();
// Map of userId -> boolean awaiting custom deposit amount
const userAwaitingCustomAmount = new Map();
// Set of telegramIds awaiting WhatsApp phone number for pairing code
const pendingWsPairing = new Set();

const escapeHtml = (v = '') =>
  String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Format the single WhatsApp number card with OTP waiting / countdown or received display
 * Explicitly mentions the country price and deducted cost.
 */
const formatSingleNumberCard = ({
  number,
  country,
  countryPrice = 0.15,
  remainingBalance = null,
  otpCode = null,
  waitingSeconds = 5,
  receivedAt = null,
  waStatus = null,
}) => {
  const formattedPrice = Number(countryPrice).toFixed(2);
  let text = `${country?.flag || '🏳️'} *${country?.name || 'Country'}* 📱 Your numbers\n\n`;
  text += `📋 Tap a number to copy it.\n`;
  text += `🛡️ OTP will arrive here automatically.\n`;
  text += `💲 $${formattedPrice} per OTP`;
  if (remainingBalance !== null && remainingBalance !== undefined) {
    text += ` · Balance: \`$${Number(remainingBalance).toFixed(2)}\``;
  }
  text += `\n`;

  if (waStatus === 'registered') {
    text += `🔴 _WhatsApp active on this number_\n`;
  } else if (waStatus === 'not_registered') {
    text += `🟢 _Clean number (ready for WhatsApp)_\n`;
  }

  if (otpCode) {
    const timeStr = receivedAt
      ? new Date(receivedAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      : new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });

    text += `\n✅ *OTP:* \`${otpCode}\` (${timeStr})`;
  }

  return text;
};

/**
 * /start command handler
 */
const handleStart = async (ctx) => {
  // Load ONLY active countries from database
  const countries = await countryService.getActiveCountries();

  const user = ctx.state.user;
  if (user && user.botMode !== 'user') {
    await User.findByIdAndUpdate(user._id, { $set: { botMode: 'user' } }).catch(() => {});
    user.botMode = 'user';
  }
  const balance = user ? (user.balance || 0).toFixed(2) : '0.00';

  const welcomeText =
    `👋 *Welcome to NumberHub!*\n\n` +
    `💰 *Your Balance:* \`${balance} USDT\`\n\n` +
    `Tap *📱 Get Number* below or choose an available country to receive your WhatsApp virtual number instantly:`;

  await ctx.reply(welcomeText, {
    parse_mode: 'Markdown',
    ...getUserKeyboard(user),
  });

  return ctx.reply('🌏 *Select a country:*', {
    parse_mode: 'Markdown',
    ...countrySelectionGrid(countries),
  });
};

/**
 * "📱 Get Number" handler (from reply keyboard or /getnumber)
 * Shows ONLY active countries configured by admin!
 */
const handleGetNumber = async (ctx) => {
  try {
    const countries = await countryService.getActiveCountries();

    if (!countries || countries.length === 0) {
      return ctx.reply('⚠️ No countries are currently available. Please check back later.');
    }

    return ctx.reply('🌏 *Select a country:*', {
      parse_mode: 'Markdown',
      ...countrySelectionGrid(countries),
    });
  } catch (err) {
    console.error('[Bot] handleGetNumber error:', err);
    return ctx.reply('⚠️ Error loading available countries.');
  }
};

/**
 * "🌏 Countries" or /countries handler
 */
const handleCountries = async (ctx) => {
  try {
    const countries = await countryService.getActiveCountries();

    if (!countries || countries.length === 0) {
      return ctx.reply('⚠️ No countries are currently available.');
    }

    return ctx.reply('🌏 *Select a country:*', {
      parse_mode: 'Markdown',
      ...countrySelectionGrid(countries),
    });
  } catch (err) {
    console.error('[Bot] handleCountries error:', err);
    return ctx.reply('⚠️ Failed to load countries.');
  }
};

const { Assignment, Message } = require('../models');
const config = require('../config');

/**
 * "💬 Connect WS" handler — per-user WhatsApp Checker Pairing Code linking
 */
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
      `🟢 Send your WhatsApp number with country code.`,
      { ...keyboard }
    );
  } catch (err) {
    console.error('[Bot] Connect WS error:', err);
    return ctx.reply(`⚠️ Failed to start WhatsApp Checker: ${err.message}`, {
      ...keyboard,
    });
  }
};

/**
 * Middleware: handles phone number reply after user clicks "Connect WS"
 */
const handlePendingWsPairingText = async (ctx, next) => {
  const user = ctx.state?.user;
  const userKey = String(user?.telegramId || ctx.from?.id || '');
  if (!userKey || !pendingWsPairing.has(userKey)) {
    return next();
  }

  const text = String(ctx.message?.text || '').trim();
  if (!text || text.startsWith('/')) {
    pendingWsPairing.delete(userKey);
    return next();
  }

  const digits = text.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    await ctx.reply(
      '⚠️ Please send a valid WhatsApp number with country code (7–15 digits, e.g. `8801712345678`).',
      { parse_mode: 'Markdown', ...getUserKeyboard(user) }
    );
    return;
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
      return;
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
          [{ text: `📋 ${formatted}`, copy_text: { text: code }, style: 'primary' }],
          [Markup.button.callback('🔄 Check Status', 'ws_status')],
        ]),
      }
    );
  } catch (err) {
    await ctx.reply(`⚠️ Failed to generate pairing code: ${err.message}`, getUserKeyboard(user));
  }
};

/**
 * "🗓 Today Calls" handler — live MongoDB stats for today
 */
const handleTodayCalls = async (ctx) => {
  const user = ctx.state.user;
  if (!user) return ctx.reply('Please send /start first.');

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [todayAssignments, activeNow] = await Promise.all([
    Assignment.find({ userId: user._id, createdAt: { $gte: startOfDay } }).lean(),
    assignmentService.getActiveAssignmentsForUser(user._id),
  ]);

  const otpsToday = todayAssignments.filter((a) => a.lastOtp).length;
  const successRate = todayAssignments.length > 0
    ? `${Math.round((otpsToday / todayAssignments.length) * 100)}%`
    : '0%';

  const activeList = activeNow.slice(0, 5).map((a) => {
    const num = a.phoneNumberId?.number || 'Unknown';
    const otp = a.lastOtp ? `✅ \`${a.lastOtp}\`` : '⏳ waiting';
    return `  • \`${num}\` — ${otp}`;
  }).join('\n');

  const text =
    `🗓 *Today's Calls & Numbers Activity*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `• *Numbers Today:* ${todayAssignments.length}\n` +
    `• *Active Right Now:* ${activeNow.length}\n` +
    `• *OTPs Received Today:* ${otpsToday}\n` +
    `• *Success Rate:* ${successRate}\n` +
    (activeList ? `\n*Active Numbers:*\n${activeList}\n` : '') +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `_Tap *📱 Get Number* to request a new number._`;

  return ctx.reply(text, { parse_mode: 'Markdown', ...getUserKeyboard(ctx.state.user) });
};

/**
 * "📊 Total Calls" handler — real lifetime stats from MongoDB
 */
const handleTotalCalls = async (ctx) => {
  const user = ctx.state.user;
  if (!user) return ctx.reply('Please send /start first.');

  const provider = getProvider();
  const balance = Number(user.balance || 0).toFixed(2);
  const deposited = Number(user.totalDeposited || 0).toFixed(2);

  const [totalAssignments, totalOtps, userAssignmentIds] = await Promise.all([
    Assignment.countDocuments({ userId: user._id }),
    Assignment.countDocuments({ userId: user._id, lastOtp: { $ne: null } }),
    Assignment.find({ userId: user._id }).distinct('_id'),
  ]);
  const totalMessages = userAssignmentIds.length > 0
    ? await Message.countDocuments({ assignmentId: { $in: userAssignmentIds } })
    : 0;

  const text =
    `📊 *Total Account Statistics*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `• *Total Numbers Used:* ${totalAssignments}\n` +
    `• *Total OTPs Verified:* ${totalOtps}\n` +
    `• *Total SMS Messages:* ${totalMessages}\n` +
    `• *Current Balance:* \`$${balance} USDT\`\n` +
    `• *Total Deposited:* \`$${deposited} USDT\`\n` +
    `• *Active Provider:* ${provider.name}\n` +
    `━━━━━━━━━━━━━━━━━━━━`;

  return ctx.reply(text, { parse_mode: 'Markdown', ...getUserKeyboard(ctx.state.user) });
};

/**
 * "👛 Balance" or /balance handler
 */
const handleBalance = async (ctx) => {
  const user = ctx.state.user;
  if (user && user.botMode !== 'user') {
    await User.findByIdAndUpdate(user._id, { $set: { botMode: 'user' } }).catch(() => {});
    user.botMode = 'user';
  }
  const balance = user ? (user.balance || 0).toFixed(2) : '0.00';
  const deposited = user ? (user.totalDeposited || 0).toFixed(2) : '0.00';

  const text =
    `💰 *Your NumberHub Wallet*\n\n` +
    `🏦 *Current Balance:* \`${balance} USDT\`\n` +
    `📈 *Total Deposited:* \`${deposited} USDT\`\n\n` +
    `Deposit USDT via *Binance Pay* to get virtual numbers.\n` +
    `Each country number costs between \`$0.10\` and \`$0.22\` USDT.`;

  return ctx.reply(text, {
    parse_mode: 'Markdown',
    ...depositAmountKeyboard(),
  });
};

/**
 * "💰 Add Balance" handler
 */
const handleAddBalance = async (ctx) => {
  const user = ctx.state.user;
  if (user && user.botMode !== 'user') {
    await User.findByIdAndUpdate(user._id, { $set: { botMode: 'user' } }).catch(() => {});
    user.botMode = 'user';
  }
  const balance = user ? (user.balance || 0).toFixed(2) : '0.00';

  let binancePayId = process.env.BINANCE_PAY_ID || '987654321';
  let binanceUid = process.env.BINANCE_UID || '876543210';
  let binanceAddress = process.env.BINANCE_USDT_ADDRESS || 'TYDzsYndWh2EzfNgPv5smvWgkBFqRmsBgp';
  let network = 'TRC20 / BEP20';

  try {
    const setting = await SystemSetting.findOne({ key: 'payment_config' });
    if (setting) {
      if (setting.binancePayId) binancePayId = setting.binancePayId;
      if (setting.binanceUid) binanceUid = setting.binanceUid;
      if (setting.binanceAddress) binanceAddress = setting.binanceAddress;
      if (setting.network) network = setting.network;
    }
  } catch (_) {}

  const text =
    `💰 *Deposit USDT via Binance*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `🏦 *Current Balance:* \`${balance} USDT\`\n\n` +
    `👉 *Our Official Binance Deposit Details:*\n` +
    `• *Binance Pay ID:* \`${binancePayId}\` _(tap to copy)_\n` +
    `• *Binance UID:* \`${binanceUid}\` _(tap to copy)_\n` +
    `• *Network:* *${network}*\n` +
    `• *USDT Address:*\n\`${binanceAddress}\` _(tap to copy)_\n\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `Select the amount you want to deposit:`;

  return ctx.reply(text, {
    parse_mode: 'Markdown',
    ...depositAmountKeyboard(),
  });
};

/**
 * /help command handler
 */
const handleHelp = async (ctx) => {
  const text =
    `📖 *NumberHub Help Guide*\n\n` +
    `1. Tap *💰 Add Balance* to deposit USDT via Binance.\n` +
    `2. Tap *📱 Get Number* to see available countries & exact prices.\n` +
    `3. Select a country (e.g. 🇪🇨 Ecuador · $0.13).\n` +
    `4. The cost is deducted from your balance.\n` +
    `5. Tap to copy your WhatsApp number.\n` +
    `6. Enter it in WhatsApp and request OTP.\n` +
    `7. Your OTP is delivered automatically below the number!`;

  return ctx.reply(text, { parse_mode: 'Markdown', ...getUserKeyboard(ctx.state.user) });
};

/**
 * Schedule automated OTP polling (real providers like IPRN Elite)
 * or simulated delivery (mock/decider/freetemp providers)
 */
const scheduleOtpDelivery = (chatId, messageId, assignmentId, phone, country, countryPrice, userBalance) => {
  if (activeOtpTimers.has(phone.number)) {
    clearTimeout(activeOtpTimers.get(phone.number));
  }

  const provider = getProvider();
  const isLivePollingProvider = provider.name === 'IprnEliteProvider' && typeof provider.checkOrder === 'function';

  if (isLivePollingProvider) {
    let attempts = 0;
    const maxAttempts = 90; // 90 * 2s = 3 minutes fast polling

    const pollOnce = async () => {
      try {
        attempts += 1;
        const freshAssignment = await assignmentService.getAssignmentById(assignmentId);
        if (!freshAssignment || freshAssignment.status !== 'active' || freshAssignment.lastOtp) {
          activeOtpTimers.delete(phone.number);
          return;
        }

        const check = await provider.checkOrder(phone.providerNumberId, phone.number);
        if (check?.isReceived && check.smsBody) {
          activeOtpTimers.delete(phone.number);
          const otpCode = check.otpCode || provider.extractOtp(check.smsBody) || 'N/A';
          const deterministicId = String(
            check.raw?.id || check.raw?.message_id || `iprn_${phone.providerNumberId || phone.number}_${otpCode}`
          );

          // messageService updates the 2-number batch card AND sends the exact Screenshot 4 copyable OTP card!
          await messageService.processInboundMessage({
            providerMessageId: deterministicId,
            from: 'WhatsApp',
            to: phone.number,
            body: check.smsBody,
            receivedAt: new Date(),
          });

          console.log(`[Bot] Delivered live IPRN Elite OTP ${otpCode} to ${phone.number}`);
          return;
        }

        if (attempts < maxAttempts && check?.status !== 'TIMEOUT') {
          const timer = setTimeout(pollOnce, 2000);
          activeOtpTimers.set(phone.number, timer);
        } else {
          activeOtpTimers.delete(phone.number);
          console.log(`[Bot] Stopped polling IPRN Elite for ${phone.number} after ${attempts} attempts.`);
        }
      } catch (err) {
        console.warn(`[Bot] Error polling IPRN Elite for ${phone.number}: ${err.message}`);
        if (attempts < maxAttempts) {
          const timer = setTimeout(pollOnce, 2000);
          activeOtpTimers.set(phone.number, timer);
        } else {
          activeOtpTimers.delete(phone.number);
        }
      }
    };

    const initialTimer = setTimeout(pollOnce, 2000);
    activeOtpTimers.set(phone.number, initialTimer);
    return;
  }

  const timer = setTimeout(async () => {
    try {
      activeOtpTimers.delete(phone.number);

      const freshAssignment = await assignmentService.getAssignmentById(assignmentId);
      if (!freshAssignment || freshAssignment.status !== 'active') return;
      if (freshAssignment.lastOtp) return;

      const otpData = provider.generateOtp('whatsapp');

      await messageService.processInboundMessage({
        from: 'WhatsApp',
        to: phone.number,
        body: otpData.message,
        receivedAt: new Date(),
      });

      const { getBot } = require('./index');
      const bot = getBot();
      if (bot && chatId && messageId) {
        const updatedCard = formatSingleNumberCard({
          number: phone.number,
          country,
          countryPrice,
          remainingBalance: userBalance,
          otpCode: otpData.code,
          receivedAt: new Date(),
        });

        await bot.telegram.editMessageText(
          chatId,
          messageId,
          null,
          updatedCard,
          {
            parse_mode: 'Markdown',
            ...singleWhatsAppNumberKeyboard({
              numberId: phone._id,
              number: phone.number,
              otpCode: otpData.code,
              countryCode: country.code,
            }),
          }
        );
        console.log(`[Bot] Auto-delivered OTP ${otpData.code} to ${phone.number}`);
      }
    } catch (err) {
      console.warn(`[Bot] Error in scheduleOtpDelivery: ${err.message}`);
    }
  }, 6000);

  activeOtpTimers.set(phone.number, timer);
};

/**
 * Provision a WhatsApp number for a country, check balance, deduct cost, and render the card
 */
const formatMultiNumbersCard = ({
  assignments = [],
  country,
  countryPrice = 0.15,
}) => {
  const price = Number(countryPrice);
  const count = assignments.length || 1;
  const held = price * count;
  let text =
    `${country?.flag || '🏳️'} *${country?.name || 'Country'}* 📱 Your numbers\n\n` +
    `📋 Tap a number to copy it.\n` +
    `🛡️ OTP will arrive here automatically.\n` +
    `💲 $${price.toFixed(2)} per OTP, charged only when the code arrives. $${held.toFixed(2)} is held until then.`;

  const receivedLines = assignments
    .filter((a) => a.lastOtp || a.phoneNumberId?.lastOtp)
    .map((a) => `✅ \`${a.phoneNumberId?.number}\` → \`${a.lastOtp || a.phoneNumberId?.lastOtp}\``);

  if (receivedLines.length > 0) {
    text += `\n\n${receivedLines.join('\n')}`;
  }

  return text;
};

const getWaStatusMapSafe = async (assignments = [], userKey = null) => {
  try {
    const key = userKey ? String(userKey) : null;
    if (key && !whatsappCheckerService.isConnected(key) && whatsappCheckerService.hasSavedSession(key)) {
      await whatsappCheckerService.connect(key).catch(() => {});
      for (let i = 0; i < 6; i++) {
        if (whatsappCheckerService.isConnected(key)) break;
        await new Promise((r) => setTimeout(r, 300));
      }
    }
    const checkerKey =
      key && whatsappCheckerService.isConnected(key)
        ? key
        : whatsappCheckerService.isConnected('admin')
        ? 'admin'
        : null;
    if (!checkerKey) return null;
    const nums = assignments.map((a) => a.phoneNumberId?.number).filter(Boolean);
    if (!nums.length) return null;
    return await Promise.race([
      whatsappCheckerService.checkRawNumbers(checkerKey, nums),
      new Promise((_, reject) => setTimeout(() => reject(new Error('WA timeout')), 4000)),
    ]);
  } catch (_) {
    return null;
  }
};

const provisionAndDisplayNumber = async (ctx, countryCode = 'EC', { isChange = false } = {}) => {
  let user = ctx.state.user;
  if (!user) return ctx.reply('Please send /start first.');

  // Refresh user state from DB
  user = await User.findById(user._id);

  // Check country configuration and active status
  const countryDoc = await countryService.getCountryByCode(countryCode);
  if (!countryDoc || !countryDoc.isActive) {
    const activeCountries = await countryService.getActiveCountries();
    return ctx.reply('⚠️ This country is currently unavailable. Please select another country:', {
      parse_mode: 'Markdown',
      ...countrySelectionGrid(activeCountries),
    });
  }

  const provider = getProvider();
  const isFree = provider.name === 'FreeTempProvider';
  const price = isFree ? 0 : (countryDoc.price !== undefined ? Number(countryDoc.price) : 0.15);
  const userBalance = Number((user.balance || 0).toFixed(4));

  // Balance Check (skip when swapping an already-allocated batch)
  if (!isFree && !isChange && userBalance < price) {
    const needed = (price - userBalance).toFixed(2);
    const text =
      `⚠️ *Insufficient Balance!*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🌐 *Country:* ${countryDoc.flag} ${countryDoc.name} (\`$${price.toFixed(2)} USDT\`)\n` +
      `💰 *Your Balance:* \`$${userBalance.toFixed(2)} USDT\`\n` +
      `💵 *Required:* \`$${price.toFixed(2)} USDT\` (short by \`$${needed}\`)\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `_Please top up your balance via Binance to get numbers._`;

    return ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('💰 Add Balance', 'menu_add_balance')],
        [Markup.button.callback('🌏 Select Another Country', 'nav_countries')],
      ]),
    });
  }

  const country = {
    ...provider.getCountryConfig(countryCode),
    code: countryDoc.code || String(countryCode).toUpperCase(),
    name: countryDoc.name,
    flag: countryDoc.flag,
    dialCode: countryDoc.dialCode,
    price,
  };

  // Allocate 2 random unused numbers per request — DO NOT deduct balance here!
  // Balance is only held and charged strictly when an OTP actually arrives.
  let assignments;
  try {
    assignments = await assignmentService.assignBatch(user._id, country.code, 'whatsapp', 2);
  } catch (err) {
    const msg = `⚠️ *${err.message || `No unused numbers available for ${country.name} right now.`}*`;
    if (isChange) {
      return ctx.reply(msg, {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🌍 Change Country', 'nav_countries')],
        ]),
      });
    }
    const activeCountries = await countryService.getActiveCountries();
    try {
      return await ctx.editMessageText(msg, {
        parse_mode: 'Markdown',
        ...countrySelectionGrid(activeCountries),
      });
    } catch (_) {
      return ctx.reply(msg, {
        parse_mode: 'Markdown',
        ...countrySelectionGrid(activeCountries),
      });
    }
  }

  const waStatusMap = await getWaStatusMapSafe(assignments, user.telegramId || ctx.from?.id);
  const cardText = formatMultiNumbersCard({
    assignments,
    country,
    countryPrice: price,
    remainingBalance: user.balance,
  });

  const extra = {
    parse_mode: 'Markdown',
    ...multiNumbersCopyKeyboard({
      assignments,
      countryCode: country.code,
      countryFlag: country.flag,
      waStatusMap,
    }),
  };

  let sentMsg = null;
  try {
    sentMsg = await ctx.editMessageText(cardText, extra);
  } catch (editErr) {
    if (String(editErr?.description || editErr?.message || '').includes('message is not modified')) {
      sentMsg = ctx.callbackQuery?.message || null;
    } else {
      sentMsg = await ctx.reply(cardText, extra);
    }
  }

  if (sentMsg && sentMsg.message_id) {
    await assignmentService.attachTelegramMessage(assignments[0].batchId, ctx.chat.id, sentMsg.message_id);
    for (const a of assignments) {
      if (a.phoneNumberId) {
        scheduleOtpDelivery(ctx.chat.id, sentMsg.message_id, a._id, a.phoneNumberId, country, price, user.balance);
      }
    }
  }
};

/**
 * Manual OTP text handler
 */
const handleOtpInput = async (ctx, otpCode) => {
  try {
    const user = ctx.state.user;
    const activeAssignments = await assignmentService.getActiveBatch(user._id);

    if (!activeAssignments || activeAssignments.length === 0) {
      return ctx.reply('⚠️ No active numbers found. Tap "📱 Get Number" first.');
    }

    const target = activeAssignments.find((a) => !a.lastOtp) || activeAssignments[0];
    const phoneNum = target.phoneNumberId?.number;

    await messageService.processInboundMessage({
      providerMessageId: `manual_${target._id}_${otpCode}`,
      from: 'WhatsApp',
      to: phoneNum,
      body: `Manual OTP: ${otpCode}`,
      receivedAt: new Date(),
    });
    return;
  } catch (err) {
    console.error('[Bot] handleOtpInput error:', err);
    return ctx.reply('⚠️ Error attaching OTP.');
  }
};

/**
 * Process a manual Binance USDT deposit order
 */
const processDeposit = async (ctx, amountUSDT) => {
  const user = ctx.state.user;
  if (!user) {
    if (ctx.callbackQuery) {
      return ctx.answerCbQuery('Please send /start first.').catch(() => {});
    }
    return ctx.reply('Please send /start first.');
  }

  if (ctx.callbackQuery) {
    try {
      await ctx.answerCbQuery(`Creating deposit for ${amountUSDT} USDT...`);
    } catch (_) {}
  }

  // Dynamically load payment configuration set by admin in Dashboard
  const setting = await SystemSetting.findOne({ key: 'payment_config' });
  const binancePayId = setting?.binancePayId || process.env.BINANCE_PAY_ID || '987654321';
  const binanceUid = setting?.binanceUid || process.env.BINANCE_UID || '876543210';
  const binanceAddress = setting?.binanceAddress || process.env.BINANCE_USDT_ADDRESS || 'TYDzsYndWh2EzfNgPv5smvWgkBFqRmsBgp';
  const payeeName = setting?.payeeName || process.env.BINANCE_PAYEE_NAME || 'NumberHub Pay';
  const network = setting?.network || 'TRC20 / BEP20';

  const merchantTradeNo = `NH-DEP-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;

  // Create payment record in DB with method: binance_manual
  const payment = await Payment.create({
    userId: user._id,
    telegramId: user.telegramId,
    merchantTradeNo,
    amountUSDT: parseFloat(amountUSDT),
    method: 'binance_manual',
    status: 'pending',
  });

  const depositText =
    `💳 *Manual Binance USDT Deposit*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `💵 *Amount to Send:* \`${parseFloat(amountUSDT).toFixed(2)} USDT\`\n` +
    `🆔 *Deposit Order ID:* \`${merchantTradeNo}\`\n\n` +
    `👉 *Send ${parseFloat(amountUSDT).toFixed(2)} USDT to our Binance:*\n\n` +
    `• *Binance Pay ID:* \`${binancePayId}\` _(tap to copy)_\n` +
    `• *Binance UID:* \`${binanceUid}\` _(tap to copy)_\n` +
    `• *Payee Name:* *${payeeName}*\n` +
    `• *Network:* *${network}*\n` +
    `• *USDT Address:*\n\`${binanceAddress}\` _(tap to copy)_\n\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `⚡ *Instructions:*\n` +
    `1. Open Binance and send \`${parseFloat(amountUSDT).toFixed(2)} USDT\` to the Pay ID or Address above.\n` +
    `2. Tap *📝 Submit Binance Pay ID / TxID* below.\n` +
    `3. Enter your Binance Transaction ID, Pay ID, or Order ID.\n` +
    `4. Once verified, your balance will be credited instantly!`;

  return ctx.editMessageText(depositText, {
    parse_mode: 'Markdown',
    ...manualDepositActionKeyboard(merchantTradeNo),
  });
};

/**
 * Register all callback actions
 */
const registerCallbacks = (bot) => {
  // 1. Select country -> Immediately show available WhatsApp number!
  bot.action(/^select_country_([A-Z]{2})$/, async (ctx) => {
    try {
      const countryCode = ctx.match[1];
      await ctx.answerCbQuery('Fetching available WhatsApp number...');

      if (ctx.state.user) {
        ctx.state.user.selectedCountryCode = countryCode;
        await ctx.state.user.save();
      }

      await provisionAndDisplayNumber(ctx, countryCode);
    } catch (err) {
      console.error('[Bot] select_country error:', err);
      return ctx.reply(`⚠️ Failed to load number: ${err.message}`);
    }
  });

  // 2. Change Number -> Generates a DIFFERENT new number for that country (no double charge)
  bot.action(/^change_num_([A-Z]{2})$/, async (ctx) => {
    try {
      const countryCode = ctx.match[1];
      await ctx.answerCbQuery('Getting a new number...');
      await provisionAndDisplayNumber(ctx, countryCode, { isChange: true });
    } catch (err) {
      console.error('[Bot] change_num error:', err);
      return ctx.reply(`⚠️ Error changing number: ${err.message}`);
    }
  });

  // 3. Return to countries list (only active countries!)
  bot.action('nav_countries', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      const countries = await countryService.getActiveCountries();

      return ctx.editMessageText('🌏 *Select a country:*', {
        parse_mode: 'Markdown',
        ...countrySelectionGrid(countries),
      });
    } catch (err) {
      console.error('[Bot] nav_countries error:', err);
    }
  });

  // 4. Manual "Send OTP Now" button
  bot.action(/^send_otp_now_(.*)$/, async (ctx) => {
    try {
      const numOrId = ctx.match[1];
      const user = ctx.state.user;
      const assignments = await assignmentService.getActiveBatch(user._id);

      if (!assignments || assignments.length === 0) {
        return ctx.answerCbQuery('No active number found.');
      }

      const assignment = assignments[0];
      const phone = assignment.phoneNumberId;
      const countryDoc = await countryService.getCountryByCode(user.selectedCountryCode);
      const price = countryDoc?.price !== undefined ? Number(countryDoc.price) : 0.15;
      const provider = getProvider();
      const country = {
        ...provider.getCountryConfig(user.selectedCountryCode),
        code: countryDoc?.code || user.selectedCountryCode,
        dialCode: countryDoc?.dialCode,
        price,
        name: countryDoc?.name,
        flag: countryDoc?.flag,
      };

      let otpData;

      if (provider.name === 'IprnEliteProvider' && typeof provider.checkOrder === 'function') {
        const check = await provider.checkOrder(phone.providerNumberId, phone.number);
        if (!check?.isReceived || !check.smsBody) {
          return ctx.answerCbQuery('⏳ SMS এখনো আসেনি, কিছুক্ষণ পর আবার চেষ্টা করুন।', { show_alert: true });
        }
        otpData = {
          code: check.otpCode || provider.extractOtp(check.smsBody) || 'N/A',
          message: check.smsBody,
        };
      } else {
        otpData = provider.generateOtp('whatsapp');
      }

      await ctx.answerCbQuery(`✅ OTP Received: ${otpData.code}`, { show_alert: true });

      await messageService.processInboundMessage({
        from: 'WhatsApp',
        to: phone.number,
        body: otpData.message,
        receivedAt: new Date(),
      });

      const updatedCard = formatSingleNumberCard({
        number: phone.number,
        country,
        countryPrice: price,
        remainingBalance: user.balance,
        otpCode: otpData.code,
        receivedAt: new Date(),
      });

      await ctx.editMessageText(updatedCard, {
        parse_mode: 'Markdown',
        ...singleWhatsAppNumberKeyboard({
          numberId: phone._id,
          number: phone.number,
          otpCode: otpData.code,
          countryCode: country.code,
        }),
      });
    } catch (err) {
      console.error('[Bot] send_otp_now error:', err);
      return ctx.answerCbQuery('⚠️ Error generating OTP.');
    }
  });

  // 5. Refresh status button (kept for backwards compatibility with older messages)
  bot.action(/^refresh_num_(.*)$/, async (ctx) => {
    try {
      await ctx.answerCbQuery('Checking...');
      const user = ctx.state.user;
      const assignments = await assignmentService.getActiveBatch(user._id);

      if (!assignments || assignments.length === 0) {
        return ctx.answerCbQuery('No active number.');
      }

      const countryDoc = await countryService.getCountryByCode(user.selectedCountryCode);
      const price = countryDoc?.price !== undefined ? Number(countryDoc.price) : 0.15;
      const provider = getProvider();
      const country = {
        ...provider.getCountryConfig(user.selectedCountryCode),
        code: countryDoc?.code || user.selectedCountryCode,
        dialCode: countryDoc?.dialCode,
        price,
        name: countryDoc?.name,
        flag: countryDoc?.flag,
      };

      for (const a of assignments) {
        const p = a.phoneNumberId;
        if (!p) continue;
        if (!a.lastOtp && provider.name === 'IprnEliteProvider' && typeof provider.checkOrder === 'function') {
          const check = await provider.checkOrder(p.providerNumberId, p.number).catch(() => null);
          if (check?.isReceived && check.smsBody) {
            const otpCode = check.otpCode || provider.extractOtp(check.smsBody) || 'N/A';
            await messageService.processInboundMessage({
              providerMessageId: `iprn_${p.providerNumberId || p.number}_${Date.now()}`,
              from: 'WhatsApp',
              to: p.number,
              body: check.smsBody,
              receivedAt: new Date(),
            });
            a.lastOtp = otpCode;
          }
        }
      }

      const card = formatMultiNumbersCard({
        assignments,
        country,
        countryPrice: price,
        remainingBalance: user.balance,
      });

      await ctx.editMessageText(card, {
        parse_mode: 'Markdown',
        ...multiNumbersCopyKeyboard({
          assignments,
          countryCode: country.code,
          countryFlag: country.flag,
        }),
      });
    } catch (err) {
      console.error('[Bot] refresh_num error:', err);
    }
  });

  // 6. Copy number fallback
  bot.action(/^copy_num_(.*)$/, async (ctx) => {
    try {
      const param = ctx.match[1];
      let num = param;
      if (/^[a-f0-9]{24}$/.test(param)) {
        const p = await numberService.getNumberById(param);
        if (p) num = p.number;
      }
      await ctx.answerCbQuery(`📋 Copied: ${num}`, { show_alert: false });
    } catch (err) {
      await ctx.answerCbQuery('Copied!');
    }
  });

  // 7. Copy OTP fallback
  bot.action(/^copy_otp_([0-9A-Za-z-]+)$/, async (ctx) => {
    try {
      const otp = ctx.match[1];
      await ctx.answerCbQuery(`📋 Copied OTP: ${otp}`, { show_alert: true });
    } catch (err) {
      await ctx.answerCbQuery('Copied OTP!');
    }
  });

  // 8. Deposit amount quick-select (1, 2, 5, 10, 20, 50 USDT)
  bot.action(/^deposit_(\d+)$/, async (ctx) => {
    const amount = parseInt(ctx.match[1], 10);
    await processDeposit(ctx, amount);
  });

  // 9. Custom deposit amount prompt
  bot.action('deposit_custom', async (ctx) => {
    await ctx.answerCbQuery();
    if (ctx.from) {
      userAwaitingCustomAmount.set(ctx.from.id.toString(), true);
    }
    await ctx.editMessageText(
      `✏️ *Enter Custom Deposit Amount in USDT*\n\n` +
      `Minimum: \`0.50 USDT\`\nMaximum: \`5,000 USDT\`\n\n` +
      `_Type the amount (e.g. \`15\` or \`25.5\`) and send it in chat:_`,
      { parse_mode: 'Markdown' }
    );
  });

  // 10. User clicks "Submit Binance Pay ID / TxID"
  bot.action(/^submit_tx_(.+)$/, async (ctx) => {
    const tradeNo = ctx.match[1];
    await ctx.answerCbQuery();
    if (ctx.from) {
      userAwaitingTxId.set(ctx.from.id.toString(), tradeNo);
    }
    await ctx.editMessageText(
      `✍️ *Submit Binance Transaction Details*\n\n` +
      `🆔 *Order ID:* \`${tradeNo}\`\n\n` +
      `Please reply with your *Binance Pay ID*, *Order ID*, or *Transaction Hash (TxID)* in the chat now:`,
      { parse_mode: 'Markdown' }
    );
  });

  // 11. Check payment status
  bot.action(/^check_pay_(.+)$/, async (ctx) => {
    const tradeNo = ctx.match[1];
    await ctx.answerCbQuery('Checking payment status...');
    try {
      const payment = await Payment.findOne({ merchantTradeNo: tradeNo });
      if (!payment) return ctx.answerCbQuery('Order not found.', { show_alert: true });

      if (payment.status === 'paid') {
        await ctx.answerCbQuery(`✅ Payment Approved! $${payment.amountUSDT} USDT credited.`, { show_alert: true });
      } else if (payment.status === 'pending_verification') {
        await ctx.answerCbQuery(`⏳ Pending Admin Verification. We will notify you shortly.`, { show_alert: true });
      } else if (payment.status === 'rejected') {
        await ctx.answerCbQuery(`❌ Deposit was rejected. Please contact support.`, { show_alert: true });
      } else {
        await ctx.answerCbQuery(`Status: Pending Payment. Please submit your TxID.`, { show_alert: true });
      }
    } catch (err) {
      await ctx.answerCbQuery(`Error: ${err.message}`, { show_alert: true });
    }
  });

  // 12. Cancel payment
  bot.action(/^cancel_pay_(.+)$/, async (ctx) => {
    const tradeNo = ctx.match[1];
    await ctx.answerCbQuery('Order cancelled.');
    await Payment.findOneAndUpdate({ merchantTradeNo: tradeNo }, { status: 'canceled' });
    return ctx.editMessageText('❌ *Deposit order cancelled.*\n\nTap *💰 Add Balance* anytime to start a new deposit.', {
      parse_mode: 'Markdown',
    });
  });

  // 13. Back to main wallet menu
  bot.action('back_to_menu', async (ctx) => {
    await ctx.answerCbQuery();
    const user = ctx.state.user;
    const balance = user ? (user.balance || 0).toFixed(2) : '0.00';
    return ctx.editMessageText(
      `🏠 *Main Menu*\n\n` +
      `💰 *Current Balance:* \`$${balance} USDT\`\n\n` +
      `Use the keyboard buttons below to get a number, check stats, or add balance.`,
      { parse_mode: 'Markdown' }
    );
  });

  bot.action('menu_add_balance', async (ctx) => {
    await ctx.answerCbQuery();
    const user = ctx.state.user;
    const balance = user ? (user.balance || 0).toFixed(2) : '0.00';
    return ctx.editMessageText(
      `💰 *Deposit USDT via Binance*\n\n` +
      `🏦 *Current Balance:* \`${balance} USDT\`\n\n` +
      `Select the amount you want to deposit:`,
      { parse_mode: 'Markdown', ...depositAmountKeyboard() }
    );
  });

  // 13b. Additional inline callbacks for countryReady/service/release keyboards
  bot.action(/^get_num_([A-Z]{2})$/, async (ctx) => {
    try {
      const countryCode = ctx.match[1];
      await ctx.answerCbQuery('Fetching available number...');
      await provisionAndDisplayNumber(ctx, countryCode);
    } catch (err) {
      console.error('[Bot] get_num error:', err);
      return ctx.reply(`⚠️ Failed to load number: ${err.message}`);
    }
  });

  bot.action(/^choose_service_(whatsapp|telegram)_([A-Z]{2})$/, async (ctx) => {
    try {
      const countryCode = ctx.match[2];
      await ctx.answerCbQuery('Fetching available number...');
      await provisionAndDisplayNumber(ctx, countryCode);
    } catch (err) {
      console.error('[Bot] choose_service error:', err);
      return ctx.reply(`⚠️ Failed to load number: ${err.message}`);
    }
  });

  bot.action(/^do_release_([a-f0-9]{24})$/, async (ctx) => {
    try {
      const assignmentId = ctx.match[1];
      await assignmentService.releaseAssignment(assignmentId, {
        reason: 'user_released',
        userId: ctx.state.user?._id,
      });
      await ctx.answerCbQuery('✅ Number released.');
      return ctx.editMessageText('✅ *Number released successfully.*', { parse_mode: 'Markdown' });
    } catch (err) {
      return ctx.answerCbQuery(`⚠️ ${err.message}`, { show_alert: true });
    }
  });

  bot.action(/^cancel_release_([a-f0-9]{24})$/, async (ctx) => {
    await ctx.answerCbQuery('Cancelled.');
    return ctx.editMessageText('ℹ️ *Release cancelled.*', { parse_mode: 'Markdown' });
  });

  // 13c. WhatsApp Checker per-user session actions
  bot.action('ws_status', async (ctx) => {
    try {
      const userKey = String(ctx.state.user?.telegramId || ctx.from?.id || '');
      if (whatsappCheckerService.isConnected(userKey)) {
        const st = whatsappCheckerService.getStatus(userKey);
        await ctx.answerCbQuery(`🟢 Connected (${st.phone || 'Active'})`, { show_alert: true });
      } else {
        await ctx.answerCbQuery('🔴 Not connected yet. Enter the pairing code in WhatsApp.', { show_alert: true });
      }
    } catch (err) {
      await ctx.answerCbQuery(`⚠️ ${err.message}`, { show_alert: true });
    }
  });

  bot.action('ws_disconnect', async (ctx) => {
    try {
      const userKey = String(ctx.state.user?.telegramId || ctx.from?.id || '');
      await whatsappCheckerService.disconnect(userKey);
      await ctx.answerCbQuery('🔌 WhatsApp Checker disconnected.', { show_alert: true });
      return ctx.editMessageText('🔴 *WhatsApp Checker disconnected.*\nTap *💬 Connect WS* anytime to link again.', {
        parse_mode: 'Markdown',
      });
    } catch (err) {
      await ctx.answerCbQuery(`⚠️ ${err.message}`, { show_alert: true });
    }
  });

  // 14. ADMIN TELEGRAM APPROVAL: Approve Deposit (atomic & synced across ALL admins)
  bot.action(/^admin_approve_pay_([a-f0-9]{24})$/, async (ctx) => {
    try {
      const {
        requireAdmin,
        getAdminDisplayName,
        syncAdminPaymentMessage,
      } = require('./adminHandlers');
      if (!(await requireAdmin(ctx))) return;
      const paymentId = ctx.match[1];
      const actorName = getAdminDisplayName(ctx.from);
      const actorId = ctx.from.id.toString();

      // Atomic status transition prevents double-approval when multiple admins click simultaneously
      const payment = await Payment.findOneAndUpdate(
        { _id: paymentId, status: { $in: ['pending', 'pending_verification'] } },
        {
          $set: {
            status: 'paid',
            paidAt: new Date(),
            verifiedBy: actorId,
            verifiedByName: actorName,
            verifiedAt: new Date(),
          },
        },
        { new: true }
      );

      if (!payment) {
        const existing = await Payment.findById(paymentId).lean();
        if (!existing) {
          return ctx.answerCbQuery('Payment not found.', { show_alert: true });
        }
        const byWho = existing.verifiedByName || existing.verifiedBy || 'another admin';
        return ctx.answerCbQuery(`Already ${existing.status} by ${byWho}.`, { show_alert: true });
      }

      // Credit user
      const targetUser = await User.findById(payment.userId);
      if (targetUser) {
        targetUser.balance = Number(((targetUser.balance || 0) + payment.amountUSDT).toFixed(4));
        targetUser.totalDeposited = Number(((targetUser.totalDeposited || 0) + payment.amountUSDT).toFixed(4));
        await targetUser.save();

        // Notify user in Telegram
        try {
          await ctx.telegram.sendMessage(
            targetUser.telegramId,
            `🎉 *Deposit Approved!*\n\n` +
            `💵 *Amount Credited:* \`$${payment.amountUSDT.toFixed(2)} USDT\`\n` +
            `💰 *New Balance:* \`$${targetUser.balance.toFixed(2)} USDT\`\n\n` +
            `Your funds are ready. Tap *📱 Get Number* to choose a country and get your virtual number!`,
            { parse_mode: 'Markdown' }
          );
        } catch (notifErr) {
          console.warn('[Bot] Failed to notify user of approval:', notifErr.message);
        }
      }

      await ctx.answerCbQuery(`✅ Approved $${payment.amountUSDT} USDT!`, { show_alert: true });

      const statusText =
        `✅ *DEPOSIT APPROVED*\n\n` +
        `👤 User: \`${targetUser?.telegramId || payment.telegramId}\`\n` +
        `💵 Amount: \`$${payment.amountUSDT.toFixed(2)} USDT\`\n` +
        `🆔 Order: \`${payment.merchantTradeNo}\`\n` +
        `📝 TxID: \`${payment.transactionId || 'N/A'}\`\n` +
        `🛡️ Handled by: *${actorName}*\n` +
        `🕒 Approved At: ${new Date().toLocaleTimeString()}`;

      await syncAdminPaymentMessage(ctx.telegram, payment, statusText, {
        chatId: ctx.chat?.id,
        messageId: ctx.callbackQuery?.message?.message_id,
      });
    } catch (err) {
      console.error('[Bot] admin_approve_pay error:', err);
      return ctx.answerCbQuery(`Error: ${err.message}`, { show_alert: true });
    }
  });

  // 15. ADMIN TELEGRAM REJECTION: Reject Deposit (atomic & synced across ALL admins)
  bot.action(/^admin_reject_pay_([a-f0-9]{24})$/, async (ctx) => {
    try {
      const {
        requireAdmin,
        getAdminDisplayName,
        syncAdminPaymentMessage,
      } = require('./adminHandlers');
      if (!(await requireAdmin(ctx))) return;
      const paymentId = ctx.match[1];
      const actorName = getAdminDisplayName(ctx.from);
      const actorId = ctx.from.id.toString();

      const payment = await Payment.findOneAndUpdate(
        { _id: paymentId, status: { $in: ['pending', 'pending_verification'] } },
        {
          $set: {
            status: 'rejected',
            verifiedBy: actorId,
            verifiedByName: actorName,
            verifiedAt: new Date(),
          },
        },
        { new: true }
      );

      if (!payment) {
        const existing = await Payment.findById(paymentId).lean();
        if (!existing) {
          return ctx.answerCbQuery('Payment not found.', { show_alert: true });
        }
        const byWho = existing.verifiedByName || existing.verifiedBy || 'another admin';
        return ctx.answerCbQuery(`Already ${existing.status} by ${byWho}.`, { show_alert: true });
      }

      const targetUser = await User.findById(payment.userId);
      if (targetUser) {
        try {
          await ctx.telegram.sendMessage(
            targetUser.telegramId,
            `⚠️ *Deposit Verification Failed*\n\n` +
            `Your deposit order \`${payment.merchantTradeNo}\` for \`$${payment.amountUSDT.toFixed(2)} USDT\` was not verified.\n` +
            `Please check your Binance transfer or contact support if you believe this is a mistake.`,
            { parse_mode: 'Markdown' }
          );
        } catch (e) {}
      }

      await ctx.answerCbQuery('❌ Deposit rejected.', { show_alert: true });

      const statusText =
        `❌ *DEPOSIT REJECTED*\n\n` +
        `👤 User: \`${targetUser?.telegramId || payment.telegramId}\`\n` +
        `💵 Amount: \`$${payment.amountUSDT.toFixed(2)} USDT\`\n` +
        `🆔 Order: \`${payment.merchantTradeNo}\`\n` +
        `📝 TxID: \`${payment.transactionId || 'N/A'}\`\n` +
        `🛡️ Handled by: *${actorName}*\n` +
        `🕒 Rejected At: ${new Date().toLocaleTimeString()}`;

      await syncAdminPaymentMessage(ctx.telegram, payment, statusText, {
        chatId: ctx.chat?.id,
        messageId: ctx.callbackQuery?.message?.message_id,
      });
    } catch (err) {
      console.error('[Bot] admin_reject_pay error:', err);
      return ctx.answerCbQuery(`Error: ${err.message}`, { show_alert: true });
    }
  });
};

/**
 * Handle incoming text messages for custom deposit amounts and TxID submissions
 */
const handleTextMessage = async (ctx, next) => {
  const text = ctx.message?.text?.trim() || '';
  const fromId = ctx.from?.id?.toString();

  // 1. Check if user is submitting a custom deposit amount
  if (fromId && userAwaitingCustomAmount.has(fromId)) {
    userAwaitingCustomAmount.delete(fromId);
    const amount = parseFloat(text);
    if (isNaN(amount) || amount < 0.5) {
      return ctx.reply('⚠️ Minimum deposit is 0.50 USDT. Please tap 💰 Add Balance to try again.');
    }
    if (amount > 10000) {
      return ctx.reply('⚠️ Maximum deposit is 10,000 USDT.');
    }
    return processDeposit(ctx, amount);
  }

  // 2. Check if user is submitting a Binance Transaction ID / Pay ID
  if (fromId && userAwaitingTxId.has(fromId)) {
    const tradeNo = userAwaitingTxId.get(fromId);
    userAwaitingTxId.delete(fromId);

    const payment = await Payment.findOne({ merchantTradeNo: tradeNo });
    if (!payment) {
      return ctx.reply('⚠️ Deposit order not found or expired. Please tap 💰 Add Balance to create a new order.');
    }

    payment.transactionId = text;
    payment.status = 'pending_verification';
    await payment.save();

    const user = ctx.state.user;

    // Send confirmation to user
    await ctx.reply(
      `✅ *Binance Deposit Submitted for Verification!*\n\n` +
      `🆔 *Order ID:* \`${payment.merchantTradeNo}\`\n` +
      `💵 *Amount:* \`$${payment.amountUSDT.toFixed(2)} USDT\`\n` +
      `📝 *Submitted ID / TxID:* \`${text}\`\n\n` +
      `⏳ Our admin is verifying your Binance transfer. Your balance will be credited automatically!`,
      { parse_mode: 'Markdown' }
    );

    // Notify ONLY admins currently in Admin Mode (admins in User Mode get catch-up on switch)
    try {
      const {
        getActiveAdminRecipients,
        formatPendingDepositNotice,
        trackAdminPaymentMessage,
      } = require('./adminHandlers');
      const recipients = await getActiveAdminRecipients();
      const adminNotice = formatPendingDepositNotice(payment, user);

      for (const adminChatId of recipients) {
        try {
          const sent = await ctx.telegram.sendMessage(adminChatId, adminNotice, {
            parse_mode: 'Markdown',
            ...adminPaymentApprovalKeyboard(payment._id, payment.amountUSDT),
          });
          if (sent?.message_id) {
            await trackAdminPaymentMessage(payment._id, adminChatId, sent.message_id);
          }
        } catch (e) {}
      }
    } catch (adminNotifErr) {
      console.warn('[Bot] Failed to alert admin:', adminNotifErr.message);
    }

    return;
  }

  // 3. Check for manual OTP test numbers
  const otpMatch = text.match(/^\d{4,8}$/) || text.match(/^\d{3}-\d{3}$/);
  if (otpMatch) {
    const cleanOtp = otpMatch[0].replace('-', '');
    return handleOtpInput(ctx, cleanOtp);
  }

  // 4. Skip AI assistant for slash commands
  if (text.startsWith('/')) {
    return next();
  }

  // 5. Send message to AI Assistant
  try {
    const aiAnswer = await aiService.generateAnswer({
      user: ctx.state.user,
      userMessage: text,
    });
    if (aiAnswer) {
      return ctx.reply(aiAnswer, { parse_mode: 'Markdown' });
    }
  } catch (aiErr) {
    console.warn('[Bot] AI processing error:', aiErr.message);
  }

  return next();
};

module.exports = {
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
};
