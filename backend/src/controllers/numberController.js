const numberService = require('../services/numberService');
const messageService = require('../services/messageService');
const whatsappCheckerService = require('../services/whatsappCheckerService');
const { PhoneNumber, Assignment } = require('../models');
const { getProvider } = require('../providers');
const { logAuditEvent } = require('../utils/auditLogger');

class NumberController {
  async getNumbers(req, res, next) {
    try {
      const { page, limit, status, countryId, search } = req.query;
      const result = await numberService.listNumbers({
        page: page ? parseInt(page, 10) : 1,
        limit: limit ? parseInt(limit, 10) : 20,
        status,
        countryId,
        search,
      });

      res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }

  async getNumberById(req, res, next) {
    try {
      const number = await numberService.getNumberById(req.params.id);
      if (!number) {
        return res.status(404).json({ success: false, message: 'Phone number not found.' });
      }

      res.status(200).json({
        success: true,
        number,
      });
    } catch (error) {
      next(error);
    }
  }

  async getAvailable(req, res, next) {
    try {
      const { countryCode, limit } = req.query;
      const numbers = await numberService.getAvailableNumbers({
        countryCode,
        limit: limit ? parseInt(limit, 10) : 50,
      });

      res.status(200).json({
        success: true,
        numbers,
      });
    } catch (error) {
      next(error);
    }
  }

  async createNumber(req, res, next) {
    try {
      const number = await numberService.addAuthorizedNumber(req.body);

      await logAuditEvent({
        req,
        action: 'ADD_NUMBER',
        targetType: 'PhoneNumber',
        targetId: number._id,
        details: { number: number.number, countryId: number.countryId },
      });

      res.status(201).json({
        success: true,
        number,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Update an existing phone number (Edit number, country, status)
   */
  async updateNumber(req, res, next) {
    try {
      const { id } = req.params;
      const { number, countryId, status, provider, capabilities } = req.body;

      const updateData = {};
      if (number) updateData.number = number.trim();
      if (countryId) updateData.countryId = countryId;
      if (status) updateData.status = status;
      if (provider) updateData.provider = provider;
      if (capabilities) updateData.capabilities = capabilities;

      const updated = await PhoneNumber.findByIdAndUpdate(
        id,
        { $set: updateData },
        { new: true, runValidators: true }
      ).populate('countryId', 'name flag code dialCode');

      if (!updated) {
        return res.status(404).json({ success: false, message: 'Phone number not found' });
      }

      await logAuditEvent({
        req,
        action: 'UPDATE_PHONE_NUMBER',
        targetId: updated._id,
        targetType: 'PhoneNumber',
        details: updateData,
      });

      res.status(200).json({
        success: true,
        message: 'Number updated successfully',
        number: updated,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Delete or retire a phone number from the fleet
   */
  async deleteNumber(req, res, next) {
    try {
      const { id } = req.params;
      const phone = await PhoneNumber.findByIdAndDelete(id);

      if (!phone) {
        return res.status(404).json({ success: false, message: 'Phone number not found' });
      }

      await Assignment.updateMany(
        { phoneNumberId: id, status: 'active' },
        { $set: { status: 'released', releasedAt: new Date(), releasedReason: 'admin_revoked' } }
      );

      await logAuditEvent({
        req,
        action: 'DELETE_PHONE_NUMBER',
        targetId: id,
        targetType: 'PhoneNumber',
        details: { number: phone.number },
      });

      res.status(200).json({
        success: true,
        message: 'Phone number removed from fleet',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Bulk upload numbers from a .txt file / pasted text
   */
  async bulkUpload(req, res, next) {
    try {
      const { rawText, countryId, provider } = req.body;
      if (!rawText || !String(rawText).trim()) {
        return res.status(400).json({ success: false, message: 'No phone numbers provided.' });
      }

      const activeProvider = provider || (getProvider().name === 'IprnEliteProvider' ? 'iprn-elite' : 'manual');
      const result = await numberService.bulkStockFromText(rawText, {
        provider: activeProvider,
        countryId: countryId || null,
      });

      await logAuditEvent({
        req,
        action: 'BULK_UPLOAD_NUMBERS',
        targetType: 'PhoneNumber',
        details: {
          addedTotal: result.addedTotal,
          duplicates: result.duplicates,
          invalid: result.invalid,
          unmatched: result.unmatched.length,
          countryId: countryId || 'auto',
        },
      });

      return res.status(200).json({
        success: true,
        message: `Added ${result.addedTotal} number(s). Skipped ${result.duplicates} duplicate(s), ${result.invalid} invalid, ${result.unmatched.length} unmatched.`,
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Bulk delete selected numbers or all numbers in a filtered country
   */
  async bulkDelete(req, res, next) {
    try {
      const { ids = [], countryId = '', status = '', deleteAllInCountry = false } = req.body || {};
      const query = {};

      if (Array.isArray(ids) && ids.length > 0) {
        query._id = { $in: ids };
      } else if (deleteAllInCountry && countryId) {
        query.countryId = countryId;
        if (status) query.status = status;
      } else {
        return res.status(400).json({
          success: false,
          message: 'Select numbers to delete or choose a country with deleteAllInCountry.',
        });
      }

      const matching = await PhoneNumber.find(query).select('_id').lean();
      const targetIds = matching.map((d) => d._id);
      if (targetIds.length === 0) {
        return res.status(200).json({
          success: true,
          deletedCount: 0,
          message: 'No matching numbers found to delete.',
        });
      }

      await Assignment.updateMany(
        { phoneNumberId: { $in: targetIds }, status: 'active' },
        { $set: { status: 'released', releasedAt: new Date(), releasedReason: 'admin_revoked' } }
      );
      const delRes = await PhoneNumber.deleteMany({ _id: { $in: targetIds } });

      await logAuditEvent({
        req,
        action: 'BULK_DELETE_NUMBERS',
        targetType: 'PhoneNumber',
        details: {
          deletedCount: delRes.deletedCount,
          countryId: countryId || null,
          status: status || null,
        },
      });

      return res.status(200).json({
        success: true,
        deletedCount: delRes.deletedCount,
        message: `Deleted ${delRes.deletedCount} number(s).`,
      });
    } catch (error) {
      next(error);
    }
  }

  async getWhatsAppStatus(req, res, next) {
    try {
      res.status(200).json({
        success: true,
        ...whatsappCheckerService.getStatus(),
      });
    } catch (error) {
      next(error);
    }
  }

  async connectWhatsApp(req, res, next) {
    try {
      const state = await whatsappCheckerService.connect();
      res.status(200).json({
        success: true,
        ...state,
      });
    } catch (error) {
      next(error);
    }
  }

  async requestWhatsAppPairingCode(req, res, next) {
    try {
      const { phoneNumber } = req.body || {};
      const state = await whatsappCheckerService.requestPairingCode('admin', phoneNumber);
      res.status(200).json({
        success: true,
        ...state,
      });
    } catch (error) {
      next(error);
    }
  }

  async disconnectWhatsApp(req, res, next) {
    try {
      const state = await whatsappCheckerService.disconnect();
      res.status(200).json({
        success: true,
        ...state,
      });
    } catch (error) {
      next(error);
    }
  }

  async checkWhatsAppNumbers(req, res, next) {
    try {
      const result = await whatsappCheckerService.checkAvailableInventory({
        limit: req.body?.limit ? parseInt(req.body.limit, 10) : 200,
        countryId: req.body?.countryId || null,
      });

      await logAuditEvent({
        req,
        action: 'WHATSAPP_CHECK_NUMBERS',
        targetType: 'PhoneNumber',
        details: result,
      });

      res.status(200).json({
        success: true,
        message: `Checked ${result.checked} number(s): ${result.whatsappActiveCount} sorted to WhatsApp Active, ${result.cleanCount} clean.`,
        result,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Simulate or send an OTP to a designated number
   */
  async simulateOtp(req, res, next) {
    try {
      const { number, service = 'whatsapp', otp } = req.body;
      if (!number) {
        return res.status(400).json({ success: false, message: 'Phone number is required.' });
      }

      const provider = getProvider();
      const targetService = (service || 'whatsapp').toLowerCase();
      const generatedOtp = otp
        ? { code: otp, message: `Your ${targetService === 'whatsapp' ? 'WhatsApp' : 'Telegram'} code is: ${otp}. Do not share this code.` }
        : provider.generateOtp(targetService);

      const result = await messageService.processInboundMessage({
        from: targetService === 'whatsapp' ? 'WhatsApp' : 'Telegram',
        to: number,
        body: generatedOtp.message,
        receivedAt: new Date(),
      });

      res.status(200).json({
        success: true,
        otp: generatedOtp.code,
        message: generatedOtp.message,
        result,
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new NumberController();
