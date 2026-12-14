const numberService = require('../services/numberService');
const whatsappCheckerService = require('../services/whatsappCheckerService');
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

  async updateNumber(req, res, next) {
    try {
      const number = await numberService.updateAuthorizedNumber(req.params.id, req.body);

      await logAuditEvent({
        req,
        action: 'UPDATE_NUMBER',
        targetType: 'PhoneNumber',
        targetId: number._id,
        details: { number: number.number, status: number.status },
      });

      res.status(200).json({
        success: true,
        number,
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteNumber(req, res, next) {
    try {
      const deleted = await numberService.deleteAuthorizedNumber(req.params.id);

      await logAuditEvent({
        req,
        action: 'DELETE_NUMBER',
        targetType: 'PhoneNumber',
        targetId: deleted._id,
        details: { number: deleted.number },
      });

      res.status(200).json({
        success: true,
        message: `Deleted ${deleted.number}`,
      });
    } catch (error) {
      next(error);
    }
  }

  async bulkDeleteNumbers(req, res, next) {
    try {
      const { ids, countryId, status } = req.body || {};
      const result = await numberService.bulkDeleteNumbers({ ids, countryId, status });

      await logAuditEvent({
        req,
        action: 'BULK_DELETE_NUMBERS',
        targetType: 'PhoneNumber',
        details: { deletedCount: result.deletedCount, countryId: countryId || null, idsCount: ids?.length || 0 },
      });

      res.status(200).json({
        success: true,
        message: `Deleted ${result.deletedCount} number(s).`,
        deletedCount: result.deletedCount,
      });
    } catch (error) {
      next(error);
    }
  }

  async bulkUpload(req, res, next) {
    try {
      const { rawText } = req.body;
      const result = await numberService.bulkStockFromText(rawText, { provider: 'manual' });

      let notifiedUsers = 0;
      if (result.addedTotal > 0 && result.byCountry.length > 0) {
        try {
          const { notifyUsersRestock } = require('../bot');
          notifiedUsers = await notifyUsersRestock(result.byCountry);
        } catch (notifErr) {
          console.warn('[NumberController] Restock notify error:', notifErr.message);
        }
      }

      await logAuditEvent({
        req,
        action: 'BULK_UPLOAD_NUMBERS',
        targetType: 'PhoneNumber',
        details: {
          addedTotal: result.addedTotal,
          duplicates: result.duplicates,
          invalid: result.invalid,
          unmatchedCount: result.unmatched.length,
          notifiedUsers,
        },
      });

      res.status(200).json({
        success: true,
        message: `Uploaded ${result.addedTotal} number(s). Notified ${notifiedUsers} user(s).`,
        result: {
          ...result,
          notifiedUsers,
        },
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
}

module.exports = new NumberController();
