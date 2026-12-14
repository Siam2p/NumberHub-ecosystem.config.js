const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');
const { validate, z } = require('../middleware/validate');

const loginSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
  }),
});

const updateCredentialsSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newEmail: z.string().email('Invalid email address').optional().or(z.literal('')),
    newName: z.string().min(1).optional().or(z.literal('')),
    newPassword: z.string().min(6, 'New password must be at least 6 characters').optional().or(z.literal('')),
  }),
});

router.post('/login', validate(loginSchema), authController.login);
router.post('/logout', authController.logout);
router.get('/me', requireAuth, authController.me);
router.patch('/credentials', requireAuth, validate(updateCredentialsSchema), authController.updateCredentials);

module.exports = router;
