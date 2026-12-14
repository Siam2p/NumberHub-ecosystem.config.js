const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { requireAuth } = require('../middleware/auth');
const { validate, z } = require('../middleware/validate');

const blockSchema = z.object({
  body: z.object({
    isBlocked: z.boolean(),
    reason: z.string().optional(),
  }),
});

const balanceSchema = z.object({
  body: z.object({
    balance: z.number().min(0),
  }),
});

const roleSchema = z.object({
  body: z.object({
    role: z.enum(['user', 'admin']),
  }),
});

const approvalSchema = z.object({
  body: z.object({
    approvalStatus: z.enum(['pending', 'approved', 'rejected']),
  }),
});

router.use(requireAuth);

router.get('/', userController.getUsers);
router.get('/:id', userController.getUserById);
router.patch('/:id/block', validate(blockSchema), userController.blockUser);
router.patch('/:id/balance', validate(balanceSchema), userController.updateBalance);
router.patch('/:id/role', validate(roleSchema), userController.updateRole);
router.patch('/:id/approval', validate(approvalSchema), userController.updateApproval);

module.exports = router;
