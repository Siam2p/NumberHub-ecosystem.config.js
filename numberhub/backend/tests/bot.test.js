const {
  mainKeyboard,
  mainWithAdminKeyboard,
  adminKeyboard,
  getUserKeyboard,
  pendingApprovalInlineKeyboard,
  adminUserActionsKeyboard,
  countryInlineKeyboard,
  numberSelectionKeyboard,
  assignedNumberKeyboard,
} = require('../src/bot/keyboards');
const { getBotStatus } = require('../src/bot');

describe('Telegram Bot Components', () => {
  it('should generate the reference-style main reply keyboard', () => {
    expect(mainKeyboard).toBeDefined();
    expect(mainKeyboard.reply_markup).toBeDefined();
    const rows = mainKeyboard.reply_markup.keyboard;
    expect(rows.length).toBe(4);

    const allButtons = rows.flat().map((btn) => (typeof btn === 'string' ? btn : btn.text));
    expect(allButtons).toContain('📱 Get Number');
    expect(allButtons).toContain('🟢 Connect WS');
    expect(allButtons).toContain('📅 Today Calls');
    expect(allButtons).toContain('📊 Total Calls');
    expect(allButtons).toContain('💼 Balance');
    expect(allButtons).toContain('❌ Report Failed OTP');
  });

  it('should generate the admin reply keyboard and role-based user keyboard', () => {
    const adminRows = adminKeyboard.reply_markup.keyboard;
    const adminButtons = adminRows.flat().map((btn) => (typeof btn === 'string' ? btn : btn.text));
    expect(adminButtons).toContain('🗄 Number Stock');
    expect(adminButtons).toContain('📊 Today Total Calls');
    expect(adminButtons).toContain('👤 User Info');
    expect(adminButtons).toContain('📈 Active Users');
    expect(adminButtons).toContain('🚫 Ban User');
    expect(adminButtons).toContain('🔐 Unban User');
    expect(adminButtons).toContain('📢 Broadcast');
    expect(adminButtons).toContain('🔗 Invite Link');
    expect(adminButtons).toContain('⏳ Pending Requests');
    expect(adminButtons).toContain('📱 User Menu');

    expect(getUserKeyboard({ role: 'admin' })).toBe(mainWithAdminKeyboard);
    expect(getUserKeyboard({ role: 'user' })).toBe(mainKeyboard);
  });

  it('should generate pending approval and admin user action inline keyboards', () => {
    const pendingKb = pendingApprovalInlineKeyboard('123456');
    expect(pendingKb.reply_markup.inline_keyboard[0][0].callback_data).toBe('adm_approve_123456');
    expect(pendingKb.reply_markup.inline_keyboard[0][1].callback_data).toBe('adm_reject_123456');

    const userKb = adminUserActionsKeyboard({
      telegramId: '123456',
      isBlocked: false,
      approvalStatus: 'pending',
      role: 'user',
    });
    const callbacks = userKb.reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
    expect(callbacks).toContain('adm_add_bal_123456');
    expect(callbacks).toContain('adm_ban_123456');
    expect(callbacks).toContain('adm_approve_123456');
    expect(callbacks).toContain('adm_reject_123456');
    expect(callbacks).toContain('adm_role_admin_123456');
  });

  it('should generate country inline keyboard', () => {
    const countries = [
      { name: 'United States', code: 'US', flag: '🇺🇸', price: 0.1 },
      { name: 'United Kingdom', code: 'GB', flag: '🇬🇧', price: 0.16 },
    ];
    const kb = countryInlineKeyboard(countries);
    expect(kb.reply_markup.inline_keyboard.length).toBe(1);
    expect(kb.reply_markup.inline_keyboard[0][0].text).toContain('United States');
    expect(kb.reply_markup.inline_keyboard[0][0].text).toContain('$0.10');
    expect(kb.reply_markup.inline_keyboard[0][0].callback_data).toBe('country_US');
    expect(kb.reply_markup.inline_keyboard[0][1].text).toContain('United Kingdom');
  });

  it('should report bot status correctly', () => {
    const status = getBotStatus();
    expect(status).toHaveProperty('configured');
    expect(status).toHaveProperty('running');
  });
});
