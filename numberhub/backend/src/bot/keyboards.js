const { Markup } = require('telegraf');

/**
 * Main persistent reply keyboard
 */
const mainKeyboard = Markup.keyboard([
  ['📱 Get Number', '🟢 Connect WS'],
  ['📅 Today Calls', '📊 Total Calls'],
  ['💼 Balance'],
  ['❌ Report Failed OTP'],
]).resize();

/**
 * Main keyboard with Admin Panel shortcut for admin users
 */
const mainWithAdminKeyboard = Markup.keyboard([
  ['📱 Get Number', '🟢 Connect WS'],
  ['📅 Today Calls', '📊 Total Calls'],
  ['💼 Balance', '🛡️ Admin Panel'],
  ['❌ Report Failed OTP'],
]).resize();

/**
 * Admin persistent reply keyboard matching the admin UI layout
 */
const adminKeyboard = Markup.keyboard([
  [{ text: '🗄 Number Stock', style: 'primary' }, { text: '📊 Today Total Calls' }],
  [{ text: '👤 User Info' }, { text: '📈 Active Users', style: 'primary' }],
  [{ text: '🚫 Ban User', style: 'danger' }, { text: '🔐 Unban User' }],
  [{ text: '📢 Broadcast' }, { text: '🔗 Invite Link', style: 'success' }],
  [{ text: '📥 Stock Numbers', style: 'success' }, { text: '⏳ Pending Requests' }],
  [{ text: '📱 User Menu' }],
]).resize();

const getUserKeyboard = (user) => {
  return user?.role === 'admin' ? mainWithAdminKeyboard : mainKeyboard;
};

/**
 * Inline keyboard for approving/rejecting a pending user request
 */
const pendingApprovalInlineKeyboard = (telegramId) => {
  return Markup.inlineKeyboard([
    [
      { text: '✅ Approve', callback_data: `adm_approve_${telegramId}`, style: 'success' },
      { text: '❌ Reject', callback_data: `adm_reject_${telegramId}`, style: 'danger' },
    ],
  ]);
};

/**
 * Inline keyboard for admin actions on a specific user
 */
const adminUserActionsKeyboard = (targetUser) => {
  const tid = targetUser.telegramId;
  const rows = [
    [
      { text: '➕ Add balance', callback_data: `adm_add_bal_${tid}`, style: 'success' },
      targetUser.isBlocked
        ? { text: '🔓 Unban', callback_data: `adm_unban_${tid}`, style: 'success' }
        : { text: '🚫 Ban', callback_data: `adm_ban_${tid}`, style: 'danger' },
    ],
  ];

  if (targetUser.approvalStatus !== 'approved') {
    rows.push([
      { text: '✅ Approve', callback_data: `adm_approve_${tid}`, style: 'success' },
      { text: '❌ Reject', callback_data: `adm_reject_${tid}`, style: 'danger' },
    ]);
  }

  rows.push([
    targetUser.role === 'admin'
      ? { text: '👤 Make User', callback_data: `adm_role_user_${tid}` }
      : { text: '👑 Make Admin', callback_data: `adm_role_admin_${tid}`, style: 'primary' },
  ]);

  return Markup.inlineKeyboard(rows);
};

/**
 * Inline keyboard displaying countries and their available inventory.
 */
const countryInlineKeyboard = (countries) => {
  const buttons = countries.map((country) =>
    Markup.button.callback(
      `${country.flag || '🏳️'} ${country.name} · $${Number(country.price || 0.1).toFixed(2)}`,
      `country_${country.code}`
    )
  );

  const rows = [];
  for (let index = 0; index < buttons.length; index += 2) {
    rows.push(buttons.slice(index, index + 2));
  }

  return Markup.inlineKeyboard(rows);
};

/**
 * Inline keyboard displaying assigned numbers with native tap-to-copy buttons
 * plus Change Country / Change Number controls.
 */
const assignedNumbersCopyKeyboard = (assignments, countryFlag, countryCode, waStatusMap = null) => {
  const rows = assignments.map((assignment) => {
    const num = assignment.phoneNumberId?.number || assignment.number || '';
    const digits = String(num).replace(/\D/g, '');
    let prefix = countryFlag || '🏳️';
    if (waStatusMap && waStatusMap.has(digits)) {
      prefix = waStatusMap.get(digits) ? '🔴' : '🟢';
    }
    return [
      {
        text: `${prefix} ${num}`,
        copy_text: { text: num },
      },
    ];
  });

  rows.push([
    Markup.button.callback('🌍 Change Country', 'nav_countries'),
    Markup.button.callback('🔄 Change Number', `change_num_${countryCode}`),
  ]);

  return Markup.inlineKeyboard(rows);
};

/**
 * Inline keyboard for copying an incoming OTP code
 */
const otpCopyKeyboard = (otpCode) => {
  return Markup.inlineKeyboard([
    [
      {
        text: `📋 ${otpCode}`,
        copy_text: { text: String(otpCode) },
      },
    ],
  ]);
};

/**
 * Inline keyboard for selecting an active number to report as failed OTP
 */
const reportFailedOtpKeyboard = (assignments) => {
  const rows = assignments.map((assignment) => {
    const phone = assignment.phoneNumberId;
    const flag = phone?.countryId?.flag || '📞';
    return [
      Markup.button.callback(
        `${flag} ${phone?.number || 'Unknown'}`,
        `report_otp_${assignment._id}`
      ),
    ];
  });

  rows.push([Markup.button.callback('❌ Cancel', 'cancel_report_otp')]);
  return Markup.inlineKeyboard(rows);
};

/**
 * Inline keyboard displaying available numbers for a country (legacy/manual)
 */
const numberSelectionKeyboard = (numbers, countryCode) => {
  const buttons = numbers.map((n) => [
    Markup.button.callback(`📋 ${n.number}`, `assign_${n._id}`),
  ]);

  buttons.push([
    Markup.button.callback('🌍 Change Country', 'nav_countries'),
    Markup.button.callback('🔄 Change Number', `numbers_${countryCode}`),
  ]);

  return Markup.inlineKeyboard(buttons);
};

/**
 * Actions for an active assigned number
 */
const assignedNumberKeyboard = (assignmentId) => {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('📥 Check Messages', `sms_${assignmentId}`),
      Markup.button.callback('🗑️ Release Number', `release_${assignmentId}`),
    ],
    [Markup.button.callback('🔄 Refresh Status', `refresh_${assignmentId}`)],
  ]);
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

module.exports = {
  mainKeyboard,
  mainWithAdminKeyboard,
  adminKeyboard,
  getUserKeyboard,
  pendingApprovalInlineKeyboard,
  adminUserActionsKeyboard,
  countryInlineKeyboard,
  assignedNumbersCopyKeyboard,
  otpCopyKeyboard,
  reportFailedOtpKeyboard,
  numberSelectionKeyboard,
  assignedNumberKeyboard,
  confirmReleaseKeyboard,
};
