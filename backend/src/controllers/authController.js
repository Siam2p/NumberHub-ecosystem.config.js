const crypto = require('crypto');
const { Admin } = require('../models');
const { generateToken } = require('../middleware/auth');
const { logAuditEvent } = require('../utils/auditLogger');
const { sendEmail, isMailConfigured } = require('../utils/mailer');

const hashOtp = (otp) => crypto.createHash('sha256').update(String(otp)).digest('hex');

class AuthController {
  async login(req, res, next) {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({
          success: false,
          message: 'Email and password are required.',
        });
      }

      const admin = await Admin.findOne({ email: email.toLowerCase().trim() });
      if (!admin || !admin.isActive) {
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials or inactive account.',
        });
      }

      const isMatch = await admin.comparePassword(password);
      if (!isMatch) {
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials.',
        });
      }

      admin.lastLogin = new Date();
      await admin.save();

      const token = generateToken(admin);

      await logAuditEvent({
        req,
        admin,
        action: 'ADMIN_LOGIN',
        targetType: 'Admin',
        targetId: admin._id,
      });

      res.status(200).json({
        success: true,
        message: 'Logged in successfully.',
        token,
        admin: {
          id: admin._id,
          email: admin.email,
          name: admin.name,
          role: admin.role,
          lastLogin: admin.lastLogin,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async logout(req, res) {
    res.status(200).json({
      success: true,
      message: 'Logged out successfully.',
    });
  }

  async me(req, res) {
    res.status(200).json({
      success: true,
      admin: {
        id: req.admin._id,
        email: req.admin.email,
        name: req.admin.name,
        role: req.admin.role,
        lastLogin: req.admin.lastLogin,
      },
    });
  }

  /**
   * Update authenticated admin email, name, and/or password (requires currentPassword)
   */
  async updateProfile(req, res, next) {
    try {
      const { currentPassword, newEmail, newPassword, name } = req.body;
      const admin = await Admin.findById(req.admin._id);
      if (!admin) {
        return res.status(404).json({ success: false, message: 'Admin account not found.' });
      }

      if (!currentPassword) {
        return res.status(400).json({ success: false, message: 'Current password is required.' });
      }

      const isMatch = await admin.comparePassword(currentPassword);
      if (!isMatch) {
        return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
      }

      const changedFields = [];

      if (newEmail && newEmail.toLowerCase().trim() !== admin.email) {
        const normalizedEmail = newEmail.toLowerCase().trim();
        const exists = await Admin.findOne({ email: normalizedEmail, _id: { $ne: admin._id } });
        if (exists) {
          return res.status(409).json({ success: false, message: 'That email is already in use.' });
        }
        admin.email = normalizedEmail;
        changedFields.push('email');
      }

      if (name && name.trim()) {
        admin.name = name.trim();
        changedFields.push('name');
      }

      if (newPassword) {
        if (String(newPassword).length < 6) {
          return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
        }
        admin.passwordHash = await Admin.hashPassword(newPassword);
        changedFields.push('password');
      }

      await admin.save();

      await logAuditEvent({
        req,
        admin,
        action: 'ADMIN_PROFILE_UPDATE',
        targetType: 'Admin',
        targetId: admin._id,
        details: { changedFields },
      });

      const token = generateToken(admin);
      res.status(200).json({
        success: true,
        message: changedFields.length
          ? `Updated successfully (${changedFields.join(', ')}).`
          : 'No changes detected.',
        token,
        admin: {
          id: admin._id,
          email: admin.email,
          name: admin.name,
          role: admin.role,
          lastLogin: admin.lastLogin,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Send a 6-digit password recovery OTP to the admin's Gmail / email address
   */
  async forgotPassword(req, res, next) {
    try {
      const { email } = req.body;
      if (!email) {
        return res.status(400).json({ success: false, message: 'Email is required.' });
      }

      if (!isMailConfigured()) {
        return res.status(503).json({
          success: false,
          message: 'Gmail SMTP is not configured yet. Set GMAIL_USER and GMAIL_APP_PASSWORD in backend/.env.',
        });
      }

      const normalizedEmail = email.toLowerCase().trim();
      const admin = await Admin.findOne({ email: normalizedEmail, isActive: true });

      // Always return generic success message to avoid leaking registered emails
      if (!admin) {
        return res.status(200).json({
          success: true,
          message: 'If that admin email exists, a 6-digit recovery OTP has been sent.',
        });
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      admin.resetOtpHash = hashOtp(otp);
      admin.resetOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
      admin.resetOtpAttempts = 0;
      await admin.save();

      await sendEmail({
        to: admin.email,
        subject: 'NumberHub Admin Password Recovery OTP',
        text: `Your NumberHub admin password recovery OTP is: ${otp}\n\nThis code expires in 10 minutes. If you did not request this, ignore this email.`,
        html:
          `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">` +
          `<h2 style="margin:0 0 12px;color:#0f172a;">Password Recovery OTP</h2>` +
          `<p style="color:#475569;font-size:14px;">Use the 6-digit code below to reset your NumberHub Admin password:</p>` +
          `<div style="font-size:32px;font-weight:700;letter-spacing:6px;text-align:center;padding:16px;margin:20px 0;background:#eef2ff;color:#4f46e5;border-radius:10px;">${otp}</div>` +
          `<p style="color:#64748b;font-size:12px;">This code expires in <b>10 minutes</b>. If you did not request this, you can safely ignore this email.</p>` +
          `</div>`,
      });

      await logAuditEvent({
        req,
        admin,
        action: 'ADMIN_PASSWORD_RESET_REQUESTED',
        targetType: 'Admin',
        targetId: admin._id,
      });

      return res.status(200).json({
        success: true,
        message: 'A 6-digit recovery OTP has been sent to your email.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Verify recovery OTP and set a new admin password
   */
  async resetPassword(req, res, next) {
    try {
      const { email, otp, newPassword } = req.body;
      if (!email || !otp || !newPassword) {
        return res.status(400).json({
          success: false,
          message: 'Email, OTP code, and new password are required.',
        });
      }

      const admin = await Admin.findOne({ email: email.toLowerCase().trim(), isActive: true });
      if (!admin || !admin.resetOtpHash || !admin.resetOtpExpiresAt) {
        return res.status(400).json({ success: false, message: 'Invalid or expired OTP.' });
      }

      if (admin.resetOtpExpiresAt < new Date()) {
        admin.resetOtpHash = null;
        admin.resetOtpExpiresAt = null;
        admin.resetOtpAttempts = 0;
        await admin.save();
        return res.status(400).json({ success: false, message: 'OTP has expired. Please request a new code.' });
      }

      if (admin.resetOtpAttempts >= 5) {
        admin.resetOtpHash = null;
        admin.resetOtpExpiresAt = null;
        admin.resetOtpAttempts = 0;
        await admin.save();
        return res.status(429).json({ success: false, message: 'Too many invalid attempts. Please request a new OTP.' });
      }

      if (hashOtp(String(otp).trim()) !== admin.resetOtpHash) {
        admin.resetOtpAttempts += 1;
        await admin.save();
        return res.status(400).json({ success: false, message: 'Invalid OTP code.' });
      }

      admin.passwordHash = await Admin.hashPassword(newPassword);
      admin.resetOtpHash = null;
      admin.resetOtpExpiresAt = null;
      admin.resetOtpAttempts = 0;
      await admin.save();

      await logAuditEvent({
        req,
        admin,
        action: 'ADMIN_PASSWORD_RESET_COMPLETED',
        targetType: 'Admin',
        targetId: admin._id,
      });

      return res.status(200).json({
        success: true,
        message: 'Password reset successfully. You can now log in with your new password.',
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new AuthController();
