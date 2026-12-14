const { Assignment, PhoneNumber, User } = require('../models');
const { getProvider } = require('../providers');

class AssignmentService {
  /**
   * Assign an available number to a user with atomic lock
   */
  async assignNumber(userId, phoneNumberId, durationHours = 24) {
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User not found.');
    }
    if (user.isBlocked) {
      throw new Error(`User account is blocked: ${user.blockedReason || 'Terms violation'}`);
    }

    // Limit active numbers per user to prevent hoarding (e.g. max 5 active numbers)
    const activeCount = await Assignment.countDocuments({ userId, status: 'active' });
    if (activeCount >= 5) {
      throw new Error('Active number limit reached (maximum 5 numbers per user). Please release an existing number first.');
    }

    // 1. Atomic status update on PhoneNumber to ensure NO two users can grab the same number
    const updatedNumber = await PhoneNumber.findOneAndUpdate(
      { _id: phoneNumberId, status: 'available' },
      { $set: { status: 'assigned' } },
      { new: true }
    );

    if (!updatedNumber) {
      throw new Error('The selected phone number is no longer available. Please select another number.');
    }

    try {
      // 2. Call provider assign if needed
      const provider = getProvider();
      if (updatedNumber.providerNumberId) {
        await provider.assignNumber(updatedNumber.providerNumberId);
      }

      // 3. Create Assignment record
      const expiresAt = new Date(Date.now() + durationHours * 60 * 60 * 1000);
      const assignment = await Assignment.create({
        userId: user._id,
        phoneNumberId: updatedNumber._id,
        status: 'active',
        startedAt: new Date(),
        expiresAt,
      });

      // 4. Link current assignment to phone number
      updatedNumber.currentAssignmentId = assignment._id;
      await updatedNumber.save();

      return await Assignment.findById(assignment._id)
        .populate('userId', 'telegramId username firstName lastName')
        .populate({
          path: 'phoneNumberId',
          populate: { path: 'countryId', select: 'name code flag dialCode' },
        });
    } catch (err) {
      // Rollback phone number status if assignment creation fails
      await PhoneNumber.findByIdAndUpdate(phoneNumberId, {
        $set: { status: 'available', currentAssignmentId: null },
      });
      throw err;
    }
  }

  /**
   * Release an active assignment
   */
  async releaseAssignment(assignmentId, { reason = 'user_released', userId = null } = {}) {
    const query = { _id: assignmentId, status: 'active' };
    if (userId) {
      query.userId = userId;
    }

    const assignment = await Assignment.findOne(query);
    if (!assignment) {
      throw new Error('Active assignment not found or already released.');
    }

    // 1. Mark assignment as released
    assignment.status = 'released';
    assignment.releasedAt = new Date();
    assignment.releasedReason = reason;
    await assignment.save();

    // 2. Permanently move released number to its separate stack:
    // 'otp_used' if it received an OTP, or 'shown_used' if it was already shown to a user
    // (never returned to 'available' so no user ever sees it again).
    const existingPhone = await PhoneNumber.findById(assignment.phoneNumberId).select('hasReceivedOtp').lean();
    const nextStatus = existingPhone?.hasReceivedOtp ? 'otp_used' : 'shown_used';
    const phone = await PhoneNumber.findByIdAndUpdate(
      assignment.phoneNumberId,
      {
        $set: { status: nextStatus, currentAssignmentId: null },
      },
      { new: true }
    );

    // 3. Inform provider
    if (phone && phone.providerNumberId) {
      const provider = getProvider();
      await provider.releaseNumber(phone.providerNumberId).catch((e) => {
        console.warn(`[Assignment] Provider release notice failed: ${e.message}`);
      });
    }

    return assignment;
  }

  async getActiveAssignmentsForUser(userId) {
    return Assignment.find({ userId, status: 'active' })
      .populate({
        path: 'phoneNumberId',
        populate: { path: 'countryId', select: 'name code flag dialCode' },
      })
      .sort({ startedAt: -1 })
      .lean();
  }

  async getAssignmentHistoryForUser(userId, limit = 20) {
    return Assignment.find({ userId })
      .populate({
        path: 'phoneNumberId',
        populate: { path: 'countryId', select: 'name code flag dialCode' },
      })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  async getAssignmentById(id) {
    return Assignment.findById(id)
      .populate('userId', 'telegramId username firstName lastName')
      .populate({
        path: 'phoneNumberId',
        populate: { path: 'countryId', select: 'name code flag dialCode' },
      });
  }

  async listAssignments({ page = 1, limit = 20, status, userId, search } = {}) {
    const query = {};
    if (status) query.status = status;
    if (userId) query.userId = userId;

    const skip = (page - 1) * limit;
    const [assignments, total] = await Promise.all([
      Assignment.find(query)
        .populate('userId', 'telegramId username firstName lastName')
        .populate({
          path: 'phoneNumberId',
          populate: { path: 'countryId', select: 'name code flag dialCode' },
        })
        .sort({ startedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Assignment.countDocuments(query),
    ]);

    return {
      assignments,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}

module.exports = new AssignmentService();
