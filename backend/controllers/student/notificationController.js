const lessonModel = require('../../models/student/lessonModel');
const db = require('../../config/db');
const { getManilaDateTime, isInRescheduleReminderWindow } = require('../../utils/dateTime');
const { lessonInstruments } = require('../../utils/instruments');
const bandBookingRatingService = require('../../services/shared/bandBookingRatingService');
const scheduleRequestModel = require('../../models/coach/coachScheduleRequestModel');
const bandAvailabilityNotificationModel = require('../../models/shared/bandAvailabilityNotificationModel');

const wrap = fn => async (req, res, next) => {
  try { res.json({ success: true, ...(await fn(req)) }); } catch (err) { next(err); }
};

const fmtDate = d => new Date(d).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
const fmtTime = d => new Date(d).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', hour12: true });

exports.get = wrap(async req => {
  const studentId = req.user.id;
  const upcoming = await lessonModel.getUpcoming(studentId);
  const unpaid   = await lessonModel.getUnpaid(studentId);
  const scheduleUpdates = await scheduleRequestModel.listUpdatesForRequester(studentId, 'student');

  // Count lessons not yet rated
  const [ratedRows] = await db.execute(
    `SELECT COUNT(DISTINCT r.lesson_id) AS total FROM ratings r
     JOIN lessons l ON l.id = r.lesson_id WHERE l.student_id = ?`, [studentId]
  );
  const [completedRows] = await db.execute(
    `SELECT COUNT(*) AS total FROM lessons WHERE student_id = ? AND status = 'completed'`, [studentId]
  );
  const unratedBandBookings = await bandBookingRatingService.list(studentId);
  const unratedCount = Number(completedRows[0].total) - Number(ratedRows[0].total)
    + unratedBandBookings.filter(booking => !booking.rated).length;

  const notifs = [];
  const toSqlDateTime = date => {
    const parts = getManilaDateTime(date);
    return `${parts.date} ${parts.time}:${parts.seconds}`;
  };

  const reminderLessons = upcoming.filter(lesson => isInRescheduleReminderWindow(lesson.starts_at_local));
  reminderLessons.forEach(lesson => {
    notifs.push({
      id: `reschedule-reminder-${lesson.id}`,
      type: 'lesson',
      text: 'Your scheduled session is in 2 days. Still keeping it? If plans change, you can reschedule up to 24 hours before.',
      sub: `${fmtDate(lesson.starts_at)} · ${fmtTime(lesson.starts_at)}`,
      link: `/student/lessons?lessonId=${lesson.id}`
    });
  });

  const [bandBookings] = await db.execute(
    `SELECT id, for_name,
       DATE_FORMAT(starts_at, '%Y-%m-%d %H:%i:%s') AS starts_at_local,
       DATE_FORMAT(starts_at, '%b %e, %Y') AS date_label,
       TIME_FORMAT(starts_at, '%h:%i %p') AS start_label
     FROM band_bookings
     WHERE requested_by = ? AND status = 'approved'
       AND starts_at > ? AND starts_at <= ?
     ORDER BY starts_at`,
    [
      studentId,
      toSqlDateTime(new Date()),
      toSqlDateTime(new Date(Date.now() + 48 * 60 * 60 * 1000))
    ]
  );
  const [expiredBandBookings] = await db.execute(
    `SELECT id, for_name,
       DATE_FORMAT(starts_at, '%b %e, %Y') AS date_label,
       TIME_FORMAT(starts_at, '%h:%i %p') AS start_label
     FROM band_bookings
     WHERE requested_by = ? AND status = 'expired'
     ORDER BY decided_at DESC
     LIMIT 10`,
    [studentId]
  );
  expiredBandBookings.forEach(booking => {
    notifs.push({
      id: `band-expired-${booking.id}`,
      type: 'lesson',
      text: `Your band booking request for ${booking.for_name} expired because its requested start time passed before the studio reviewed it.`,
      sub: `${booking.date_label} · ${booking.start_label}`,
      link: '/student/book'
    });
  });
  bandBookings.filter(booking => isInRescheduleReminderWindow(booking.starts_at_local)).forEach(booking => {
    notifs.push({
      id: `band-reminder-${booking.id}`,
      type: 'lesson',
      text: 'Your band booking is coming up in the next 2 days. Contact the studio if you need to reschedule.',
      sub: `${booking.date_label} · ${booking.start_label}`,
      link: `/student/lessons?bandBookingId=${booking.id}`
    });
  });

  // Upcoming lesson reminders (next 2)
  upcoming.filter(lesson => !reminderLessons.some(reminder => reminder.id === lesson.id)).slice(0, 2).forEach(l => {
    notifs.push({
      id: `lesson-${l.id}`,
      type: 'lesson',
      text: `Upcoming: ${lessonInstruments(l.lesson_instrument, l.coach_instruments)[0] || 'Drum'} Lesson with ${l.coach_name}`,
      sub: `${fmtDate(l.starts_at)} · ${fmtTime(l.starts_at)}`,
      link: `/student/lessons?lessonId=${l.id}`
    });
  });

  // Point each unpaid reminder to its matching lesson in payment history.
  unpaid.forEach(lesson => {
    notifs.push({
      id: `payment-${lesson.id}`,
      type: 'payment',
      text: `Unpaid ${lessonInstruments(lesson.lesson_instrument, lesson.coach_instruments)[0] || 'Drum'} lesson with ${lesson.coach_name}`,
      sub: `${fmtDate(lesson.starts_at)} · ₱${Number(lesson.amount || 500).toLocaleString('en-PH')}`,
      link: `/student/payments?lessonId=${lesson.id}`
    });
  });

  scheduleUpdates.forEach(update => {
    notifs.push({
      id: `schedule-${update.status}-${update.id}`,
      type: 'lesson',
      text: update.status === 'published'
        ? `Teacher ${update.coachName} published ${update.date} at ${update.startTime}. Book it from the calendar if it is still available.`
        : `Teacher ${update.coachName} declined your schedule request for ${update.date} at ${update.startTime}.${update.declineReason ? ` ${update.declineReason}` : ''}`,
      sub: `${update.instrument} · Schedule request`,
      link: '/student/book'
    });
  });

  notifs.unshift(...await bandAvailabilityNotificationModel.listForUser(studentId));

  if (notifs.length === 0) {
    notifs.push({ id: 'empty', type: 'empty', text: 'All caught up! Nothing to do right now.' });
  }

  return { notifications: notifs, unratedCount: Math.max(0, unratedCount) };
});

exports.listRatings = wrap(async req => ({
  lessons: (await lessonModel.getCompletedForRating(req.user.id)).map(lesson => ({
    id: lesson.id,
    coachId: lesson.coach_id,
    coachName: lesson.coach_name,
    instruments: lessonInstruments(lesson.lesson_instrument, lesson.coach_instruments),
    dateShort: fmtDate(lesson.starts_at),
    dateLabel: fmtDate(lesson.starts_at),
    timeLabel: `${fmtTime(lesson.starts_at)} – ${fmtTime(lesson.ends_at)}`,
    rated: Number(lesson.is_rated) === 1
  })),
  bandBookings: await bandBookingRatingService.list(req.user.id)
}));

exports.submitRating = wrap(async req => {
  if (req.body?.bandBookingId !== undefined) {
    return bandBookingRatingService.submit(req.user.id, req.body);
  }

  const { lessonId, teaching, punctuality, communication, encouragement, comment } = req.body;
  const studentId = req.user.id;

  // Verify the lesson belongs to this student and is completed
  const [rows] = await db.execute(
    `SELECT id, coach_id FROM lessons WHERE id = ? AND student_id = ? AND status = 'completed' LIMIT 1`,
    [lessonId, studentId]
  );
  if (!rows[0]) throw Object.assign(new Error('Lesson not found or not completed.'), { status: 404 });

  // Check not already rated
  const [existing] = await db.execute(
    `SELECT id FROM ratings WHERE lesson_id = ? AND rater_id = ? LIMIT 1`, [lessonId, studentId]
  );
  if (existing[0]) throw Object.assign(new Error('You have already rated this lesson.'), { status: 400 });

  // Validate scores
  const scores = [teaching, punctuality, communication, encouragement].map(Number);
  if (scores.some(s => s < 1 || s > 5 || !Number.isInteger(s))) {
    throw Object.assign(new Error('Each rating must be between 1 and 5.'), { status: 400 });
  }

  await db.execute(
    `INSERT INTO ratings (lesson_id, coach_id, rater_id, teaching, punctuality, communication, encouragement, comment)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [lessonId, rows[0].coach_id, studentId, scores[0], scores[1], scores[2], scores[3], comment || null]
  );

  return { message: 'Rating submitted.' };
});