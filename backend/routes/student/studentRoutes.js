const express = require('express');
const router = express.Router();
const { requireAuth, requireRole } = require('../../middleware/auth');
const dashboardController = require('../../controllers/student/dashboardController');
const bookController = require('../../controllers/student/bookController');
const lessonController = require('../../controllers/student/lessonController');
const rescheduleController = require('../../controllers/student/rescheduleController');
const paymentController = require('../../controllers/student/studentPaymentController');
const notificationController = require('../../controllers/student/notificationController');

router.use(requireAuth, requireRole('student'));

router.get('/dashboard', dashboardController.get);
router.get('/book/coaches', bookController.getCoaches);
router.get('/book/slots', bookController.getSlots);
router.get('/book/dates', bookController.getAvailableDates);
router.get('/book/schedule-requests', bookController.getScheduleRequests);
router.get('/book/schedule-requests/active', bookController.getActiveScheduleRequests);
router.post('/book/schedule-requests', bookController.requestSchedule);
router.post('/book', bookController.book);
router.get('/book/band-bookings', bookController.getBandBookings);
router.post('/band-bookings', bookController.requestBandBooking);
router.post('/band-booking-reschedules/:id/respond', bookController.respondToBandReschedule);
router.get('/lessons', lessonController.list);
router.get('/lessons/:id/reschedule/dates', rescheduleController.getAvailableDates);
router.get('/lessons/:id', lessonController.getById);
router.post('/lessons/:id/reschedule', rescheduleController.submit);
router.post('/lessons/:id/reschedule/respond', lessonController.respondToReschedule);
router.get('/payments', paymentController.getAll);
router.get('/notifications', notificationController.get);
router.get('/ratings', notificationController.listRatings);
router.post('/ratings', notificationController.submitRating);

module.exports = router;