const express = require('express');
const router = express.Router();
const numberController = require('../controllers/numberController');
const { requireAuth } = require('../middleware/auth');
const { validate, z } = require('../middleware/validate');

const createNumberSchema = z.object({
  body: z.object({
    number: z.string().min(5),
    countryId: z.string().length(24),
    provider: z.string().optional(),
    capabilities: z.array(z.string()).optional(),
  }),
});

const bulkUploadSchema = z.object({
  body: z.object({
    rawText: z.string().min(5),
  }),
});

const updateNumberSchema = z.object({
  body: z.object({
    number: z.string().min(5).optional(),
    countryId: z.string().length(24).optional(),
    status: z.enum(['available', 'assigned', 'suspended', 'maintenance', 'otp_used', 'whatsapp_active', 'shown_used']).optional(),
    provider: z.string().optional(),
  }),
});

// Available numbers for allocation
router.get('/available', numberController.getAvailable);

// WhatsApp checker endpoints (must be registered before /:id)
router.get('/whatsapp/status', requireAuth, numberController.getWhatsAppStatus);
router.post('/whatsapp/connect', requireAuth, numberController.connectWhatsApp);
router.post('/whatsapp/pairing-code', requireAuth, numberController.requestWhatsAppPairingCode);
router.post('/whatsapp/disconnect', requireAuth, numberController.disconnectWhatsApp);
router.post('/whatsapp/check', requireAuth, numberController.checkWhatsAppNumbers);

// Protected inventory endpoints
router.get('/', requireAuth, numberController.getNumbers);
router.get('/:id', requireAuth, numberController.getNumberById);
router.post('/', requireAuth, validate(createNumberSchema), numberController.createNumber);
router.patch('/:id', requireAuth, validate(updateNumberSchema), numberController.updateNumber);
router.delete('/:id', requireAuth, numberController.deleteNumber);
const bulkDeleteSchema = z.object({
  body: z.object({
    ids: z.array(z.string().length(24)).optional(),
    countryId: z.string().length(24).optional(),
    status: z.string().optional(),
  }),
});

router.post('/bulk-upload', requireAuth, validate(bulkUploadSchema), numberController.bulkUpload);
router.post('/bulk-delete', requireAuth, validate(bulkDeleteSchema), numberController.bulkDeleteNumbers);

module.exports = router;
