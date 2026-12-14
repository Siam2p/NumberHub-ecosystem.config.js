const { Message, Assignment, PhoneNumber, Country, User } = require('../models');
const config = require('../config');
const { extractOtpCode } = require('../utils/otp');

class MessageService {
  /**
   * Process inbound authorized SMS / forwarded OTP
   */
  async processInboundMessage({
    providerMessageId,
    from = 'OTP',
    to,
    body,
    otp,
    audioBuffer = null,
    audioFilename = 'call.wav',
    receivedAt = new Date(),
  }) {
    // 1. Normalize recipient phone number
    const rawTo = String(to || '').replace(/\s+/g, '').trim();
    const candidates = rawTo.startsWith('+') ? [rawTo] : [rawTo, `+${rawTo}`];

    // 2. Locate phone number in inventory
    const phone = await PhoneNumber.findOne({ number: { $in: candidates } });
    if (!phone) {
      console.warn(`[SMS] Received message for unregistered number: ${rawTo}`);
      return { success: false, reason: 'unregistered_number' };
    }
    const normalizedTo = phone.number;

    // 3. Find active assignment for this phone number
    const assignment = await Assignment.findOne({
      phoneNumberId: phone._id,
      status: 'active',
    }).populate('userId');

    if (!assignment) {
      console.warn(`[SMS] Number ${normalizedTo} received SMS but has no active assignment.`);
      return { success: false, reason: 'no_active_assignment' };
    }

    // 4. Duplicate message check
    if (providerMessageId) {
      const existingMsg = await Message.findOne({ providerMessageId });
      if (existingMsg) {
        console.log(`[SMS] Duplicate webhook ignored for message ID: ${providerMessageId}`);
        return { success: true, duplicate: true, message: existingMsg };
      }
    }

    // 5. Calculate data retention expiration
    const retentionDays = config.retentionDays || 7;
    const retentionExpiresAt = new Date(Date.now() + retentionDays * 24 * 60 * 60 * 1000);

    // 6. Store message securely
    const resolvedOtp = String(otp || extractOtpCode(body) || '').trim();
    const message = await Message.create({
      assignmentId: assignment._id,
      providerMessageId,
      from,
      to: normalizedTo,
      body,
      otpCode: resolvedOtp,
      receivedAt,
      retentionExpiresAt,
    });

    console.log(`[SMS] Successfully stored incoming message ${message._id} for assignment ${assignment._id}`);

    // Mark phone number as having received an OTP so it is never reassigned again
    if (!phone.hasReceivedOtp || phone.status === 'available') {
      await PhoneNumber.findByIdAndUpdate(phone._id, {
        $set: {
          hasReceivedOtp: true,
          ...(phone.status === 'available' ? { status: 'otp_used' } : {}),
        },
      });
    }

    // 7. Deduct balance for the received OTP / SMS
    const country = phone.countryId
      ? await Country.findById(phone.countryId).select('flag name code price').lean()
      : null;
    const price = Number(country?.price ?? 0.1);
    let chargedAmount = 0;
    let remainingBalance = assignment.userId?.balance ?? 0;

    if (assignment.userId && price > 0) {
      const currentBalance = Number(assignment.userId.balance || 0);
      chargedAmount = Math.min(currentBalance, price);
      remainingBalance = Math.max(0, Number((currentBalance - price).toFixed(4)));
      await User.findByIdAndUpdate(assignment.userId._id, {
        $set: { balance: remainingBalance },
      });
    }

    // 8. Dispatch notification to Telegram user if bot is active
    let notified = false;
    try {
      const { notifyUserNewMessage } = require('../bot');
      if (assignment.userId && assignment.userId.telegramId) {
        await notifyUserNewMessage(assignment.userId.telegramId, {
          from,
          to: normalizedTo,
          body,
          otp,
          audioBuffer,
          audioFilename,
          receivedAt,
          assignmentId: assignment._id,
          countryFlag: country?.flag || '🏳️',
          chargedAmount,
          remainingBalance,
        });
        notified = true;
      }
    } catch (notifErr) {
      console.error(`[SMS] Failed to send Telegram notification: ${notifErr.message}`);
    }

    return {
      success: true,
      duplicate: false,
      message,
      notified,
      chargedAmount,
      remainingBalance,
      userTelegramId: assignment.userId?.telegramId,
    };
  }

  async getMessagesForAssignment(assignmentId) {
    return Message.find({ assignmentId }).sort({ receivedAt: -1 }).lean();
  }

  async getMessagesForUser(userId, limit = 50) {
    // Find all assignments belonging to the user
    const assignments = await Assignment.find({ userId }).select('_id');
    const assignmentIds = assignments.map((a) => a._id);

    return Message.find({ assignmentId: { $in: assignmentIds } })
      .populate({
        path: 'assignmentId',
        populate: { path: 'phoneNumberId', select: 'number' },
      })
      .sort({ receivedAt: -1 })
      .limit(limit)
      .lean();
  }

  async getMessagesForUserSince(userId, since, limit = 50) {
    const assignments = await Assignment.find({ userId }).select('_id').lean();
    const query = { assignmentId: { $in: assignments.map((a) => a._id) } };
    if (since) {
      query.receivedAt = { $gte: since };
    }

    return Message.find(query)
      .populate({
        path: 'assignmentId',
        populate: { path: 'phoneNumberId', select: 'number' },
      })
      .sort({ receivedAt: -1 })
      .limit(limit)
      .lean();
  }

  async getUserCallStats(userId) {
    const [assignments, user] = await Promise.all([
      Assignment.find({ userId }).select('_id').lean(),
      User.findById(userId).select('archivedLifetimeCalls archivedDailyCalls').lean(),
    ]);
    const assignmentIds = assignments.map((a) => a._id);

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    let today = 0;
    let liveSeven = 0;
    let liveThirty = 0;
    let liveLifetime = 0;

    if (assignmentIds.length > 0) {
      const baseQuery = { assignmentId: { $in: assignmentIds } };
      [today, liveSeven, liveThirty, liveLifetime] = await Promise.all([
        Message.countDocuments({ ...baseQuery, receivedAt: { $gte: startOfDay } }),
        Message.countDocuments({ ...baseQuery, receivedAt: { $gte: sevenDaysAgo } }),
        Message.countDocuments({ ...baseQuery, receivedAt: { $gte: thirtyDaysAgo } }),
        Message.countDocuments(baseQuery),
      ]);
    }

    const archivedDaily = Array.isArray(user?.archivedDailyCalls) ? user.archivedDailyCalls : [];
    const sevenDayStr = sevenDaysAgo.toISOString().slice(0, 10);
    const thirtyDayStr = thirtyDaysAgo.toISOString().slice(0, 10);

    let archivedSeven = 0;
    let archivedThirty = 0;
    for (const item of archivedDaily) {
      if (!item?.date) continue;
      if (item.date >= sevenDayStr) archivedSeven += Number(item.count || 0);
      if (item.date >= thirtyDayStr) archivedThirty += Number(item.count || 0);
    }

    const archivedLifetime = Number(user?.archivedLifetimeCalls || 0);

    return {
      today,
      sevenDays: liveSeven + archivedSeven,
      thirtyDays: liveThirty + archivedThirty,
      lifetime: liveLifetime + archivedLifetime,
    };
  }

  /**
   * Clear detailed OTP message history from previous days after midnight (12:00 AM)
   * while preserving per-user total/7d/30d OTP counts.
   */
  async clearOtpHistoryAtMidnight() {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const oldMessages = await Message.find({ receivedAt: { $lt: startOfToday } })
      .populate('assignmentId', 'userId')
      .select('assignmentId receivedAt')
      .lean();

    if (oldMessages.length === 0) return { clearedCount: 0 };

    // Group counts by userId and YYYY-MM-DD date
    const userTotals = new Map();
    const userDaily = new Map();

    for (const msg of oldMessages) {
      const uid = msg.assignmentId?.userId ? String(msg.assignmentId.userId) : null;
      if (!uid) continue;
      userTotals.set(uid, (userTotals.get(uid) || 0) + 1);

      const dateStr = new Date(msg.receivedAt).toISOString().slice(0, 10);
      if (!userDaily.has(uid)) userDaily.set(uid, new Map());
      const dMap = userDaily.get(uid);
      dMap.set(dateStr, (dMap.get(dateStr) || 0) + 1);
    }

    const thirtyDaysAgoStr = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    for (const [uid, addTotal] of userTotals.entries()) {
      const userDoc = await User.findById(uid).select('archivedLifetimeCalls archivedDailyCalls');
      if (!userDoc) continue;

      const dailyMap = new Map();
      for (const item of userDoc.archivedDailyCalls || []) {
        if (item.date && item.date >= thirtyDaysAgoStr) {
          dailyMap.set(item.date, Number(item.count || 0));
        }
      }
      const addedMap = userDaily.get(uid);
      if (addedMap) {
        for (const [d, c] of addedMap.entries()) {
          if (d >= thirtyDaysAgoStr) {
            dailyMap.set(d, (dailyMap.get(d) || 0) + c);
          }
        }
      }

      userDoc.archivedLifetimeCalls = Number(userDoc.archivedLifetimeCalls || 0) + addTotal;
      userDoc.archivedDailyCalls = Array.from(dailyMap.entries()).map(([date, count]) => ({ date, count }));
      await userDoc.save();
    }

    const res = await Message.deleteMany({ _id: { $in: oldMessages.map((m) => m._id) } });
    console.log(`[Retention] Midnight cleanup cleared ${res.deletedCount || 0} OTP history records while preserving counts.`);
    return { clearedCount: res.deletedCount || 0 };
  }

  async countMessagesForUser(userId, since = null) {
    const assignments = await Assignment.find({ userId }).select('_id').lean();
    const query = { assignmentId: { $in: assignments.map((assignment) => assignment._id) } };

    if (since) {
      query.receivedAt = { $gte: since };
    }

    return Message.countDocuments(query);
  }

  async listMessages({ page = 1, limit = 20, search, assignmentId } = {}) {
    const query = {};
    if (assignmentId) query.assignmentId = assignmentId;
    if (search) {
      query.$or = [
        { from: { $regex: search, $options: 'i' } },
        { to: { $regex: search, $options: 'i' } },
        { body: { $regex: search, $options: 'i' } },
      ];
    }

    const skip = (page - 1) * limit;
    const [messages, total] = await Promise.all([
      Message.find(query)
        .populate({
          path: 'assignmentId',
          populate: [
            { path: 'userId', select: 'telegramId username firstName lastName' },
            { path: 'phoneNumberId', select: 'number' },
          ],
        })
        .sort({ receivedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Message.countDocuments(query),
    ]);

    return {
      messages,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  /**
   * Cleanup messages that exceeded retention policy
   */
  async cleanupExpiredMessages() {
    const now = new Date();
    const result = await Message.deleteMany({ retentionExpiresAt: { $lte: now } });
    if (result.deletedCount > 0) {
      console.log(`[Retention] Cleaned up ${result.deletedCount} expired messages.`);
    }
    return result;
  }
}

module.exports = new MessageService();
