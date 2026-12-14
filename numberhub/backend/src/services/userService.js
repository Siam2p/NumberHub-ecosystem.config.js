const { User } = require('../models');

class UserService {
  /**
   * Find or create user from Telegram context
   */
  async findOrCreateTelegramUser(from) {
    const { user } = await this.findOrCreateTelegramUserWithMeta(from);
    return user;
  }

  /**
   * Find or create user from Telegram context and indicate if newly created
   */
  async findOrCreateTelegramUserWithMeta(from) {
    if (!from || !from.id) {
      throw new Error('Invalid Telegram user context');
    }

    const telegramId = from.id.toString();
    const existing = await User.findOne({ telegramId });
    const update = {
      username: from.username || '',
      firstName: from.first_name || '',
      lastName: from.last_name || '',
      lastActivityAt: new Date(),
    };

    const envAdmins = (process.env.ADMIN_TELEGRAM_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const isBootstrapAdmin = envAdmins.includes(telegramId);

    if (existing) {
      if (isBootstrapAdmin && existing.role !== 'admin') {
        update.role = 'admin';
        update.approvalStatus = 'approved';
        update.approvedAt = existing.approvedAt || new Date();
        update.approvedBy = existing.approvedBy || 'system';
      } else if (!existing.approvalStatus) {
        update.approvalStatus = existing.role === 'admin' ? 'approved' : 'pending';
        if (existing.role === 'admin') {
          update.approvedAt = new Date();
          update.approvedBy = 'system';
        }
      }
      const user = await User.findOneAndUpdate(
        { telegramId },
        { $set: update },
        { new: true }
      );
      return { user, isNew: false };
    }

    const user = await User.create({
      telegramId,
      ...update,
      role: isBootstrapAdmin ? 'admin' : 'user',
      approvalStatus: isBootstrapAdmin ? 'approved' : 'pending',
      approvedAt: isBootstrapAdmin ? new Date() : null,
      approvedBy: isBootstrapAdmin ? 'system' : '',
      isBlocked: false,
    });

    return { user, isNew: true };
  }

  async getUserByTelegramId(telegramId) {
    return User.findOne({ telegramId: telegramId.toString() });
  }

  async findUserByIdentifier(identifier) {
    const raw = String(identifier || '').trim();
    if (!raw) return null;

    const cleanUsername = raw.replace(/^@/, '');
    const conditions = [
      { telegramId: raw },
      { username: new RegExp(`^${cleanUsername.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    ];
    if (/^[a-f0-9]{24}$/i.test(raw)) {
      conditions.push({ _id: raw });
    }
    return User.findOne({ $or: conditions });
  }

  async getUserById(id) {
    return User.findById(id);
  }

  async listUsers({ page = 1, limit = 20, search = '', isBlocked, approvalStatus, role } = {}) {
    const andConditions = [];
    if (typeof isBlocked === 'boolean') {
      andConditions.push({ isBlocked });
    }
    if (approvalStatus === 'pending') {
      andConditions.push({
        role: { $ne: 'admin' },
        $or: [
          { approvalStatus: 'pending' },
          { approvalStatus: { $exists: false } },
          { approvalStatus: null },
        ],
      });
    } else if (approvalStatus === 'approved') {
      andConditions.push({
        $or: [{ approvalStatus: 'approved' }, { role: 'admin' }],
      });
    } else if (approvalStatus === 'rejected') {
      andConditions.push({ approvalStatus: 'rejected' });
    }
    if (role && ['user', 'admin'].includes(role)) {
      andConditions.push({ role });
    }
    if (search) {
      andConditions.push({
        $or: [
          { username: { $regex: search, $options: 'i' } },
          { firstName: { $regex: search, $options: 'i' } },
          { lastName: { $regex: search, $options: 'i' } },
          { telegramId: { $regex: search, $options: 'i' } },
        ],
      });
    }

    const query = andConditions.length > 0 ? { $and: andConditions } : {};

    const skip = (page - 1) * limit;
    const [users, total] = await Promise.all([
      User.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      User.countDocuments(query),
    ]);

    return {
      users,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getTelegramAdmins() {
    return User.find({ role: 'admin', isBlocked: false }).lean();
  }

  async getActiveApprovedUsers(limit = 50) {
    return User.find({
      isBlocked: false,
      $or: [{ approvalStatus: 'approved' }, { role: 'admin' }],
    })
      .sort({ lastActivityAt: -1 })
      .limit(limit)
      .lean();
  }

  async getPendingUsers(limit = 30) {
    return User.find({
      isBlocked: false,
      role: { $ne: 'admin' },
      $or: [
        { approvalStatus: 'pending' },
        { approvalStatus: { $exists: false } },
        { approvalStatus: null },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  async setUserRole(userId, role) {
    if (!['user', 'admin'].includes(role)) {
      throw new Error('Invalid role. Must be "user" or "admin".');
    }
    const update = { role };
    if (role === 'admin') {
      update.approvalStatus = 'approved';
      update.approvedAt = new Date();
    }
    const user = await User.findByIdAndUpdate(
      userId,
      { $set: update },
      { new: true }
    );
    if (!user) {
      throw new Error('User not found');
    }
    return user;
  }

  async setUserApprovalStatus(userId, approvalStatus, approvedBy = 'admin') {
    if (!['pending', 'approved', 'rejected'].includes(approvalStatus)) {
      throw new Error('Invalid approval status.');
    }
    const update = {
      approvalStatus,
      approvedAt: approvalStatus === 'approved' ? new Date() : null,
      approvedBy: approvalStatus === 'approved' ? String(approvedBy || 'admin') : '',
    };
    const user = await User.findByIdAndUpdate(
      userId,
      { $set: update },
      { new: true }
    );
    if (!user) {
      throw new Error('User not found');
    }
    return user;
  }

  async setUserBlockStatus(userId, isBlocked, reason = '') {
    const user = await User.findByIdAndUpdate(
      userId,
      { isBlocked, blockedReason: isBlocked ? reason : '' },
      { new: true }
    );
    if (!user) {
      throw new Error('User not found');
    }
    return user;
  }

  async setUserBalance(userId, balance) {
    const user = await User.findByIdAndUpdate(
      userId,
      { $set: { balance: Math.max(0, Number(balance) || 0) } },
      { new: true }
    );
    if (!user) {
      throw new Error('User not found');
    }
    return user;
  }

  async addUserBalance(userId, amount) {
    const delta = Number(amount);
    if (!Number.isFinite(delta) || delta <= 0) {
      throw new Error('Amount must be a positive number.');
    }
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }
    user.balance = Math.max(0, Number(user.balance || 0) + delta);
    await user.save();
    return user;
  }
}

module.exports = new UserService();
