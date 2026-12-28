const { Markup } = require('telegraf');

/**
 * Main persistent reply keyboard:
 * [ 📱 Get Number ]  [ 💬 Connect WS ]
 * [ 🗓 Today Calls ] [ 📊 Total Calls ]
 * [ 💰 Add Balance ]
 */
const mainKeyboard = Markup.keyboard([
  ['📱 Get Number', '💬 Connect WS'],
  ['🗓 Today Calls', '📊 Total Calls'],
  ['💰 Add Balance'],
]).resize();

const getUserKeyboard = (user) => {
  const rows = [
    ['📱 Get Number', '💬 Connect WS'],
    ['🗓 Today Calls', '📊 Total Calls'],
    ['💰 Add Balance'],
  ];
  const isRoleAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const isEnvAdmin = Boolean(
    user?.telegramId &&
    process.env.ADMIN_TELEGRAM_ID &&
    String(user.telegramId) === String(process.env.ADMIN_TELEGRAM_ID).trim()
  );
  if (user && (isRoleAdmin || isEnvAdmin)) {
    rows.push(['🛡️ Admin Panel']);
  }
  return Markup.keyboard(rows).resize();
};

const adminKeyboard = Markup.keyboard([
  ['📦 View Stock', '📊 System Stats'],
  ['👥 Users & Admins', '💳 Pending Deposits'],
  ['🌍 Countries Control', '➕ Add Country'],
  ['📥 Add Stock (.txt)', '📱 User Menu'],
]).resize();

/**
 * 2-column country selection inline keyboard matching the screenshot
 * Exactly the 8 designated countries:
 * Ecuador, Colombia, Egypt, Italy, Jordan, Panama, Georgia, Nicaragua
 */
const countrySelectionGrid = (countries = []) => {
  const defaultList = [
    { code: 'EC', name: 'Ecuador', flag: '🇪🇨', price: 0.13 },
    { code: 'CO', name: 'Colombia', flag: '🇨🇴', price: 0.14 },
    { code: 'EG', name: 'Egypt', flag: '🇪🇬', price: 0.14 },
    { code: 'IT', name: 'Italy', flag: '🇮🇹', price: 0.22 },
    { code: 'JO', name: 'Jordan', flag: '🇯🇴', price: 0.16 },
    { code: 'PA', name: 'Panama', flag: '🇵🇦', price: 0.10 },
    { code: 'GE', name: 'Georgia', flag: '🇬🇪', price: 0.16 },
    { code: 'NI', name: 'Nicaragua', flag: '🇳🇮', price: 0.10 },
  ];

  const source = countries.length > 0 ? countries : defaultList;
  const buttons = [];

  for (let i = 0; i < source.length; i += 2) {
    const row = [];
    const c1 = source[i];
    const priceStr1 = c1.price !== undefined ? ` · $${Number(c1.price).toFixed(2)}` : '';
    row.push(
      Markup.button.callback(
        `${c1.flag || '🏳️'} ${c1.name}${priceStr1}`,
        `select_country_${c1.code}`
      )
    );
    if (i + 1 < source.length) {
      const c2 = source[i + 1];
      const priceStr2 = c2.price !== undefined ? ` · $${Number(c2.price).toFixed(2)}` : '';
      row.push(
        Markup.button.callback(
          `${c2.flag || '🏳️'} ${c2.name}${priceStr2}`,
          `select_country_${c2.code}`
        )
      );
    }
    buttons.push(row);
  }

  return Markup.inlineKeyboard(buttons);
};

/**
 * "Tap below to get numbers now." keyboard matching screenshot's "Get Ecuador Number" button
 */
const countryReadyKeyboard = (countryCode = 'EC', countryName = 'Ecuador', flag = '🇪🇨') => {
  return Markup.inlineKeyboard([
    [
      {
        text: `${flag} Get ${countryName} Number`,
        callback_data: `get_num_${countryCode}`,
        style: 'primary',
      },
    ],
    [Markup.button.callback('🌏 Change Country', 'nav_countries')],
  ]);
};

/**
 * Service Selection Keyboard (WhatsApp / Telegram)
 */
const serviceSelectionKeyboard = (countryCode = 'EC', countryName = 'Ecuador', flag = '🇪🇨') => {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('🟢 WhatsApp', `choose_service_whatsapp_${countryCode}`),
      Markup.button.callback('🔵 Telegram', `choose_service_telegram_${countryCode}`),
    ],
    [Markup.button.callback(`🌏 Change Country (${flag} ${countryName})`, 'nav_countries')],
  ]);
};

/**
 * Dedicated WhatsApp Single Number Keyboard
 * Includes "Change number", "Change country", and click-to-copy OTP / number buttons
 */
const singleWhatsAppNumberKeyboard = ({
  numberId,
  number,
  otpCode = null,
  countryCode = 'EC',
  countryFlag = '🏳️',
  waStatus = null,
}) => {
  const keyboard = [];

  // 1. If OTP received, put Copy OTP as top button
  if (otpCode) {
    keyboard.push([
      {
        text: `📋 ${otpCode}`,
        copy_text: { text: String(otpCode) },
      },
    ]);
  }

  // 2. Clean tap-to-copy Number button with WA status dot (🔴 registered, 🟢 clean, else country flag)
  const prefix =
    waStatus === 'registered'
      ? '🔴'
      : waStatus === 'not_registered'
      ? '🟢'
      : countryFlag || '🏳️';

  keyboard.push([
    {
      text: `${prefix} ${number}`,
      copy_text: { text: String(number) },
    },
  ]);

  // 3. Change Country & Change Number only
  keyboard.push([
    Markup.button.callback('🌍 Change Country', 'nav_countries'),
    Markup.button.callback('🔄 Change Number', `change_num_${countryCode}`),
  ]);

  return Markup.inlineKeyboard(keyboard);
};

/**
 * 3 Available Numbers Keyboard (for batch mode)
 */
const threeNumbersKeyboard = (assignments = [], service = 'whatsapp', countryCode = 'EC', batchId = '') => {
  const keyboard = [];

  const copyRow = assignments.map((a, idx) => {
    const num = a.phoneNumberId?.number || `Num ${idx + 1}`;
    return {
      text: `📋 Copy #${idx + 1}`,
      copy_text: { text: num },
      callback_data: `copy_num_${a.phoneNumberId?._id || idx}`,
    };
  });
  if (copyRow.length > 0) {
    keyboard.push(copyRow);
  }

  const sendOtpRow = assignments.map((a, idx) => {
    return Markup.button.callback(
      `📲 Send OTP #${idx + 1}`,
      `send_otp_${idx + 1}_${a.phoneNumberId?._id}`
    );
  });
  if (sendOtpRow.length > 0) {
    keyboard.push(sendOtpRow);
  }

  const otpCopyButtons = [];
  assignments.forEach((a, idx) => {
    const otp = a.lastOtp || a.phoneNumberId?.lastOtp;
    if (otp) {
      otpCopyButtons.push({
        text: `📋 Copy OTP #${idx + 1} (${otp})`,
        copy_text: { text: String(otp) },
        callback_data: `copy_otp_${otp}`,
      });
    }
  });

  if (otpCopyButtons.length > 0) {
    for (let i = 0; i < otpCopyButtons.length; i += 2) {
      keyboard.push(otpCopyButtons.slice(i, i + 2));
    }
  }

  keyboard.push([
    Markup.button.callback('🔄 Change number', `change_num_${countryCode}`),
    Markup.button.callback('🌏 Change country', 'nav_countries'),
  ]);

  return Markup.inlineKeyboard(keyboard);
};

/**
 * Confirmation dialog for releasing an assigned number
 */
const confirmReleaseKeyboard = (assignmentId) => {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('✅ Yes, Release', `do_release_${assignmentId}`),
      Markup.button.callback('❌ Cancel', `cancel_release_${assignmentId}`),
    ],
  ]);
};

/**
 * Deposit amount quick-select keyboard
 */
const depositAmountKeyboard = () => {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('💵 1 USDT', 'deposit_1'),
      Markup.button.callback('💵 2 USDT', 'deposit_2'),
      Markup.button.callback('💵 5 USDT', 'deposit_5'),
    ],
    [
      Markup.button.callback('💵 10 USDT', 'deposit_10'),
      Markup.button.callback('💵 20 USDT', 'deposit_20'),
      Markup.button.callback('💵 50 USDT', 'deposit_50'),
    ],
    [
      Markup.button.callback('✏️ Custom Amount', 'deposit_custom'),
      Markup.button.callback('🔙 Back', 'back_to_menu'),
    ],
  ]);
};

/**
 * Manual Deposit Action Keyboard
 */
const manualDepositActionKeyboard = (merchantTradeNo) => {
  return Markup.inlineKeyboard([
    [Markup.button.callback('📝 Submit Binance Pay ID / TxID', `submit_tx_${merchantTradeNo}`)],
    [Markup.button.callback('🔄 Check Status', `check_pay_${merchantTradeNo}`)],
    [Markup.button.callback('❌ Cancel Order', `cancel_pay_${merchantTradeNo}`)],
  ]);
};

/**
 * Admin Telegram Approval Keyboard
 */
const adminPaymentApprovalKeyboard = (paymentId, amountUSDT) => {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(`✅ Approve ($${Number(amountUSDT).toFixed(2)})`, `admin_approve_pay_${paymentId}`),
      Markup.button.callback('❌ Reject', `admin_reject_pay_${paymentId}`),
    ],
  ]);
};

/**
 * Multi-number native tap-to-copy keyboard (shows 2 numbers by default like the classic design)
 */
const multiNumbersCopyKeyboard = ({
  assignments = [],
  countryCode = 'EC',
  countryFlag = '🏳️',
  waStatusMap = null,
}) => {
  const keyboard = [];

  // 1. OTP copy buttons on top for any number that already received an OTP
  for (const a of assignments) {
    const otp = a.lastOtp || a.phoneNumberId?.lastOtp;
    if (otp) {
      keyboard.push([
        {
          text: `📋 ${otp}`,
          copy_text: { text: String(otp) },
        },
      ]);
    }
  }

  // 2. One tap-to-copy row per assigned number (🔴 WA active, 🟢 clean, else country flag)
  for (const a of assignments) {
    const num = a.phoneNumberId?.number || a.number || '';
    if (!num) continue;
    const digits = String(num).replace(/\D/g, '');
    let prefix = countryFlag || a.phoneNumberId?.countryId?.flag || '🏳️';
    const waStatus = a.phoneNumberId?.whatsappStatus;
    if (waStatusMap && waStatusMap.has(digits)) {
      prefix = waStatusMap.get(digits) ? '🔴' : '🟢';
    } else if (waStatus === 'registered') {
      prefix = '🔴';
    } else if (waStatus === 'not_registered') {
      prefix = '🟢';
    }
    keyboard.push([
      {
        text: `${prefix} ${num}`,
        copy_text: { text: String(num) },
      },
    ]);
  }

  // 3. Change Country & Change Number (matches screenshot layout)
  keyboard.push([
    Markup.button.callback('🌍 Change Country', 'nav_countries'),
    { text: '🔄 Change Number', callback_data: `change_num_${countryCode}`, style: 'primary' },
  ]);

  return Markup.inlineKeyboard(keyboard);
};

module.exports = {
  mainKeyboard,
  getUserKeyboard,
  adminKeyboard,
  countrySelectionGrid,
  countryReadyKeyboard,
  serviceSelectionKeyboard,
  singleWhatsAppNumberKeyboard,
  multiNumbersCopyKeyboard,
  threeNumbersKeyboard,
  confirmReleaseKeyboard,
  countryInlineKeyboard: countrySelectionGrid,
  depositAmountKeyboard,
  manualDepositActionKeyboard,
  adminPaymentApprovalKeyboard,
};
