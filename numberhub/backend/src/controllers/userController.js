const userService = require('../services/userService');
const { logAuditEvent } = require('../utils/auditLogger');

class UserController {
  async getUsers(req, res, next) {
    try {
      const { page, limit, search, isBlocked, approvalStatus, role } = req.query;
      const parsedIsBlocked =
        isBlocked === 'true' ? true : isBlocked === 'false' ? false : undefined;

      const result = await userService.listUsers({
        page: page ? parseInt(page, 10) : 1,
        limit: limit ? parseInt(limit, 10) : 20,
        search,
        isBlocked: parsedIsBlocked,
        approvalStatus,
        role,
      });

      res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }

  async getUserById(req, res, next) {
    try {
      const user = await userService.getUserById(req.params.id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }

      res.status(200).json({
        success: true,
        user,
      });
    } catch (error) {
      next(error);
    }
  }

  async blockUser(req, res, next) {
    try {
      const { id } = req.params;
      const { isBlocked, reason } = req.body;

      if (typeof isBlocked !== 'boolean') {
        return res.status(400).json({
          success: false,
          message: 'Field "isBlocked" must be a boolean.',
        });
      }

      const user = await userService.setUserBlockStatus(id, isBlocked, reason);

      await logAuditEvent({
        req,
        action: isBlocked ? 'BLOCK_USER' : 'UNBLOCK_USER',
        targetType: 'User',
        targetId: user._id,
        details: { telegramId: user.telegramId, reason },
      });

      res.status(200).json({
        success: true,
        message: `User ${isBlocked ? 'blocked' : 'unblocked'} successfully.`,
        user,
      });
    } catch (error) {
      next(error);
    }
  }

  async updateBalance(req, res, next) {
    try {
      const { id } = req.params;
      const { balance } = req.body;
      const user = await userService.setUserBalance(id, balance);

      await logAuditEvent({
        req,
        action: 'UPDATE_USER_BALANCE',
        targetType: 'User',
        targetId: user._id,
        details: { telegramId: user.telegramId, balance: user.balance },
      });

      res.status(200).json({
        success: true,
        message: 'User balance updated successfully.',
        user,
      });
    } catch (error) {
      next(error);
    }
  }

  async updateRole(req, res, next) {
    try {
      const { id } = req.params;
      const { role } = req.body;
      const user = await userService.setUserRole(id, role);

      await logAuditEvent({
        req,
        action: 'UPDATE_USER_ROLE',
        targetType: 'User',
        targetId: user._id,
        details: { telegramId: user.telegramId, role: user.role },
      });

      try {
        const { notifyUserRoleChange } = require('../bot');
        if (notifyUserRoleChange && user.telegramId) {
          await notifyUserRoleChange(user.telegramId, user.role);
        }
      } catch (notifErr) {
        console.warn('[UserController] Failed to notify user of role change:', notifErr.message);
      }

      res.status(200).json({
        success: true,
        message: `User role updated to ${user.role}.`,
        user,
      });
    } catch (error) {
      next(error);
    }
  }

  async updateApproval(req, res, next) {
    try {
      const { id } = req.params;
      const { approvalStatus } = req.body;
      const approvedBy = req.admin?.email || 'admin';
      const user = await userService.setUserApprovalStatus(id, approvalStatus, approvedBy);

      await logAuditEvent({
        req,
        action: `USER_APPROVAL_${approvalStatus.toUpperCase()}`,
        targetType: 'User',
        targetId: user._id,
        details: { telegramId: user.telegramId, approvalStatus: user.approvalStatus },
      });

      try {
        const { notifyUserApproval } = require('../bot');
        if (notifyUserApproval && user.telegramId) {
          await notifyUserApproval(user.telegramId, user.approvalStatus, user.role);
        }
      } catch (notifErr) {
        console.warn('[UserController] Failed to notify user of approval change:', notifErr.message);
      }

      res.status(200).json({
        success: true,
        message: `User request ${user.approvalStatus}.`,
        user,
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new UserController();
