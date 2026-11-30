const express = require('express');
const router = express.Router();
const { requireAuth, requireRole } = require('../../middleware/auth');
const dashCtrl    = require('../../controllers/coach/coachDashboardController');
const schedCtrl   = require('../../controllers/coach/coachScheduleController');
const studCtrl    = require('../../controllers/coach/coachStudentController');
const bookCtrl    = require('../../controllers/coach/coachBookingController');
const payCtrl     = require('../../controllers/coach/coachPaymentController');
const notificationCtrl = require('../../controllers/coach/coachNotificationController');
const bandBookingService = require('../../services/admin/bandBookingService');

router.use(requireAuth, requireRole('coach'));

router.get('/dashboard',                   dashCtrl.get);
router.get('/schedule',                    schedCtrl.getWeek);
router.post('/schedule/slots',             schedCtrl.createSlot);
router.delete('/schedule/slots/:id',       schedCtrl.deleteSlot);
router.post('/schedule-requests/:id/publish', schedCtrl.publishRequest);
router.post('/schedule-requests/:id/decline', schedCtrl.declineRequest);
router.post('/schedule-requests/:id/reschedule', schedCtrl.rescheduleRequest);
router.post('/schedule/template',          schedCtrl.saveTemplate);
router.post('/schedule/apply-template',    schedCtrl.applyTemplate);
router.get('/students',                    studCtrl.list);
router.get('/bookings',                    bookCtrl.list);
router.post('/band-bookings/:id/respond', async (req, res, next) => {
  try {
    const result = await bandBookingService.respondToCoachRequest(
      Number(req.params.id),
      req.user.id,
      req.body?.decision
    );
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
});
router.post('/band-booking-reschedules/:id/respond', async (req, res, next) => {
  try {
    const result = await bandBookingService.respondToCoachReschedule(
      Number(req.params.id),
      req.user.id,
      req.body?.decision
    );
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
});
router.post('/bookings/:id/complete',      bookCtrl.markCompleted);
router.post('/bookings/:id/reschedule',    bookCtrl.requestReschedule);
router.post('/bookings/reschedule/:id/accept',   bookCtrl.acceptReschedule);
router.post('/bookings/reschedule/:id/suggest',  bookCtrl.suggestReschedule);
router.get('/payments',                    payCtrl.list);
router.post('/payments/:id/paid',          payCtrl.markPaid);
router.get('/notifications',               notificationCtrl.get);

module.exports = router;