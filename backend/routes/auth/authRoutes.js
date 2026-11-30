const express = require('express');
const router = express.Router();
const authController = require('../../controllers/auth/authController');
const {
  validateSignup,
  validateLogin,
  validatePasswordResetEmail,
  validatePasswordResetCode,
  validatePasswordReset
} = require('../../middleware/validate');
const { requireAuth } = require('../../middleware/auth');

router.post('/signup', validateSignup, authController.signup);
router.post('/login', validateLogin, authController.login);
router.post('/forgot-password', validatePasswordResetEmail, authController.requestPasswordReset);
router.post('/verify-reset-code', validatePasswordResetCode, authController.verifyPasswordResetCode);
router.post('/reset-password', validatePasswordReset, authController.resetPassword);
router.get('/me', requireAuth, authController.me);

module.exports = router;