const notificationModel = require('../../models/coach/coachNotificationModel');
const bandBookingService = require('../../services/admin/bandBookingService');

exports.get = async (req, res, next) => {
  try {
    await bandBookingService.expireCoachResponses();
    const notifications = await notificationModel.getRecent(req.user.id);
    res.json({ success: true, notifications });
  } catch (error) {
    next(error);
  }
};