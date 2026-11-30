const EMAIL = /^\S+@\S+\.\S+$/;
const text = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max;
const bad = (res, message) => res.status(400).json({ success: false, message });

exports.validateSignup = (req, res, next) => {
  const { role, firstName, lastName, email, password } = req.body || {};
  if (role !== 'student') return bad(res, 'Please choose Student.');
  if (!text(firstName, 50) || !text(lastName, 50)) return bad(res, 'Please enter your first and last name.');
  if (!EMAIL.test(String(email || '').trim()) || String(email).length > 150) return bad(res, 'Please enter a valid email.');
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
    return bad(res, 'Password must be 8 to 72 characters.');
  }
  next();
};

exports.validateLogin = (req, res, next) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
    return bad(res, 'Please enter your email and password.');
  }
  next();
};

exports.validatePasswordResetEmail = (req, res, next) => {
  const email = req.body?.email;
  if (!EMAIL.test(String(email || '').trim()) || String(email).length > 150) {
    return bad(res, 'Please enter a valid email address.');
  }
  next();
};

exports.validatePasswordResetCode = (req, res, next) => {
  const { email, code } = req.body || {};
  if (!EMAIL.test(String(email || '').trim()) || String(email).length > 150 ||
      typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return bad(res, 'Enter a valid email address and 6-digit verification code.');
  }
  next();
};

exports.validatePasswordReset = (req, res, next) => {
  const { email, resetToken, password } = req.body || {};
  if (!EMAIL.test(String(email || '').trim()) || String(email).length > 150 ||
      typeof resetToken !== 'string' || !/^[a-f\d]{64}$/i.test(resetToken)) {
    return bad(res, 'Your password reset session is invalid. Request a new code.');
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
    return bad(res, 'Password must be 8 to 72 characters.');
  }
  next();
};

exports.validateProfile = (req, res, next) => {
  const { email } = req.body || {};
  if (!EMAIL.test(String(email || '').trim()) || String(email).length > 150) {
    return bad(res, 'Please enter a valid email address.');
  }
  next();
};