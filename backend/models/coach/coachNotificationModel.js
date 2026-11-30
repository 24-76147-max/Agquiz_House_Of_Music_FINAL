const db = require('../../config/db');
const { getManilaDateTime, isInRescheduleReminderWindow } = require('../../utils/dateTime');
const bandBookingResponseModel = require('../admin/bandBookingResponseModel');
const bandBookingRescheduleModel = require('../admin/bandBookingRescheduleModel');

exports.ensureTable = async () => {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS coach_notifications (
      id INT AUTO_INCREMENT PRIMARY KEY,
      coach_id INT NOT NULL,
      event_key VARCHAR(100) NOT NULL,
      type VARCHAR(32) NOT NULL,
      message VARCHAR(255) NOT NULL,
      details VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_coach_notification_event (coach_id, event_key),
      INDEX idx_coach_notifications_created (coach_id, created_at),
      FOREIGN KEY (coach_id) REFERENCES users(id)
    )
  `);
};

exports.createExpiredSlotNotifications = async (connection, coachId, slots) => {
  if (!slots.length) return;

  const values = slots.map(() => '(?, ?, ?, ?, ?)').join(', ');
  const params = slots.flatMap(slot => [
    coachId,
    `expired-slot-${slot.id}-${slot.slot_date_iso}`,
    'schedule',
    `Available slot for ${slot.slot_date} was removed because it expired.`,
    `${slot.start_time} – ${slot.end_time}`
  ]);

  await connection.execute(
    `INSERT INTO coach_notifications (coach_id, event_key, type, message, details)
     VALUES ${values}`,
    params
  );
};

exports.createBandBookingNotifications = async (connection, coaches, booking) => {
  if (!coaches.length) return;
  const values = coaches.map(() => '(?, ?, ?, ?, ?)').join(', ');
  const params = coaches.flatMap(coach => [
    coach.id,
    `band-booking-approved-${booking.id}`,
    'schedule',
    `Band booking confirmed for ${booking.for_name}.`,
    `${booking.date} · ${booking.start_time}–${booking.end_time}`
  ]);
  await connection.execute(
    `INSERT IGNORE INTO coach_notifications (coach_id, event_key, type, message, details)
     VALUES ${values}`,
    params
  );
};

exports.createBandBookingRequestNotifications = async (connection, coaches, booking) => {
  if (!coaches.length) return;
  const values = coaches.map(() => '(?, ?, ?, ?, ?)').join(', ');
  const params = coaches.flatMap(coach => [
    coach.id,
    `band-booking-requested-${booking.id}`,
    'schedule',
    `Band booking request for ${booking.for_name} needs your response.`,
    `${booking.date} · ${booking.start_time}–${booking.end_time}`
  ]);
  await connection.execute(
    `INSERT IGNORE INTO coach_notifications (coach_id, event_key, type, message, details)
     VALUES ${values}`,
    params
  );
};

exports.createBandBookingRescheduleNotifications = async (connection, coaches, booking, reschedule) => {
  if (!coaches.length) return;
  const values = coaches.map(() => '(?, ?, ?, ?, ?)').join(', ');
  const params = coaches.flatMap(coach => [
    coach.id,
    `band-booking-reschedule-requested-${reschedule.id}`,
    'schedule',
    `Admin proposes a new time for the band booking for ${booking.for_name}. Please accept or decline.`,
    `${reschedule.date} · ${reschedule.start_time}–${reschedule.end_time}`
  ]);
  await connection.execute(
    `INSERT IGNORE INTO coach_notifications (coach_id, event_key, type, message, details)
     VALUES ${values}`,
    params
  );
};

exports.getRecent = async coachId => {
  await exports.ensureTable();
  await bandBookingResponseModel.ensureTable();
  await bandBookingRescheduleModel.ensureTable();
  const [rows] = await db.execute(
    `SELECT id, event_key, type, message, details AS sub, created_at
     FROM coach_notifications
     WHERE coach_id = ?
     ORDER BY id DESC
     LIMIT 50`,
    [coachId]
  );
  const requestIds = rows.map(row => /^band-booking-requested-(\d+)$/.exec(row.event_key)?.[1]).filter(Boolean);
  const rescheduleIds = rows.map(row =>
    /^band-booking-reschedule-requested-(\d+)$/.exec(row.event_key)?.[1]
  ).filter(Boolean);
  const responsesByBooking = new Map();
  const responsesByReschedule = new Map();
  if (requestIds.length) {
    const [responses] = await db.execute(
      `SELECT r.booking_id, r.status AS response_status, b.status AS booking_status,
         b.for_name, DATE_FORMAT(b.starts_at, '%Y-%m-%d') AS booking_date,
         TIME_FORMAT(b.starts_at, '%H:%i') AS start_time,
         TIME_FORMAT(b.ends_at, '%H:%i') AS end_time
       FROM band_booking_coach_responses r
       JOIN band_bookings b ON b.id = r.booking_id
       WHERE r.coach_id = ? AND r.booking_id IN (${requestIds.map(() => '?').join(',')})`,
      [coachId, ...requestIds]
    );
    responses.forEach(response => responsesByBooking.set(Number(response.booking_id), response));
  }
  if (rescheduleIds.length) {
    const responses = await bandBookingRescheduleModel.getForCoachNotifications(rescheduleIds, coachId);
    responses.forEach(response => responsesByReschedule.set(Number(response.reschedule_id), response));
  }
  const toSqlDateTime = date => {
    const parts = getManilaDateTime(date);
    return `${parts.date} ${parts.time}:${parts.seconds}`;
  };
  const [lessons] = await db.execute(
    `SELECT l.id,
       DATE_FORMAT(l.starts_at, '%Y-%m-%d %H:%i:%s') AS starts_at_local,
       DATE_FORMAT(l.starts_at, '%b %e, %Y') AS date_label,
       TIME_FORMAT(l.starts_at, '%h:%i %p') AS start_label,
       TRIM(CONCAT(s.first_name, ' ', s.last_name)) AS student_name
     FROM lessons l
     JOIN users s ON s.id = l.student_id
     WHERE l.coach_id = ? AND l.status = 'scheduled'
       AND l.starts_at > ? AND l.starts_at <= ?
     ORDER BY l.starts_at`,
    [
      coachId,
      toSqlDateTime(new Date()),
      toSqlDateTime(new Date(Date.now() + 48 * 60 * 60 * 1000))
    ]
  );
  const reminders = lessons
    .filter(lesson => isInRescheduleReminderWindow(lesson.starts_at_local))
    .map(lesson => ({
      id: `lesson-reminder-${lesson.id}`,
      type: 'lesson',
      message: `Your lesson with ${lesson.student_name} is coming up in the next 2 days. Need to reschedule? Send a request at least 24 hours ahead.`,
      sub: `${lesson.date_label} · ${lesson.start_label}`,
      link: `/coach/bookings?lessonId=${lesson.id}`
    }));
  const savedNotifications = rows.map(notification => {
    const requestMatch = /^band-booking-requested-(\d+)$/.exec(notification.event_key);
    const rescheduleMatch = /^band-booking-reschedule-requested-(\d+)$/.exec(notification.event_key);
    const response = requestMatch ? responsesByBooking.get(Number(requestMatch[1])) : null;
    const rescheduleResponse = rescheduleMatch
      ? responsesByReschedule.get(Number(rescheduleMatch[1]))
      : null;
    return {
    ...notification,
    ...(requestMatch && response ? {
      bandBookingRequestId: Number(requestMatch[1]),
      responseStatus: response.response_status,
      actionable: response.booking_status === 'pending' && response.response_status === 'pending'
    } : {}),
    ...(rescheduleMatch && rescheduleResponse ? {
      bandBookingRescheduleId: Number(rescheduleMatch[1]),
      responseStatus: rescheduleResponse.response_status,
      actionable: rescheduleResponse.reschedule_status === 'pending_coaches' &&
        rescheduleResponse.response_status === 'pending'
    } : {}),
    message: response && response.response_status !== 'pending'
      ? `You ${response.response_status === 'accepted' ? 'accepted' : response.response_status === 'declined' ? 'declined' : 'did not respond to'} the band booking request for ${response.for_name}.`
      : rescheduleResponse && rescheduleResponse.response_status !== 'pending'
        ? `You ${rescheduleResponse.response_status === 'accepted' ? 'accepted' : rescheduleResponse.response_status === 'declined' ? 'declined' : 'did not respond to'} the proposed band reschedule for ${rescheduleResponse.for_name}.`
        : notification.message,
    sub: response
      ? `${response.booking_date} · ${response.start_time}–${response.end_time}`
      : rescheduleResponse
        ? `${rescheduleResponse.date} · ${rescheduleResponse.start_time}–${rescheduleResponse.end_time}`
        : notification.sub,
    link: (() => {
      if (rescheduleMatch) {
        return `/coach/schedule?bandBookingRescheduleId=${rescheduleMatch[1]}&date=${rescheduleResponse?.date || ''}`;
      }
      if (requestMatch) {
        return `/coach/schedule?bandBookingRequestId=${requestMatch[1]}&date=${response?.booking_date || ''}`;
      }
      const bandBooking = /^band-booking-approved-(\d+)$/.exec(notification.event_key);
      if (bandBooking) {
        const date = notification.sub?.match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
        return `/coach/schedule?bandBookingId=${bandBooking[1]}${date ? `&date=${date}` : ''}`;
      }

      const expiredSlot = /^expired-slot-(\d+)(?:-(\d{4}-\d{2}-\d{2}))?$/.exec(notification.event_key);
      if (expiredSlot) {
        const dateLabel = notification.message.match(/for (.+?) was removed/)?.[1];
        const parsedDate = dateLabel ? new Date(dateLabel) : null;
        const parsedIsoDate = parsedDate && !Number.isNaN(parsedDate.getTime())
          ? `${parsedDate.getFullYear()}-${String(parsedDate.getMonth() + 1).padStart(2, '0')}-${String(parsedDate.getDate()).padStart(2, '0')}`
          : '';
        const date = expiredSlot[2]
          || notification.message.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1]
          || parsedIsoDate;
        const params = new URLSearchParams({ expiredSlotId: expiredSlot[1] });
        if (date) params.set('date', date);
        if (notification.sub) params.set('time', notification.sub);
        return `/coach/schedule?${params.toString()}`;
      }

      return notification.type === 'schedule' ? '/coach/schedule' : '/coach/bookings';
    })()
  };
  });
  return [...reminders, ...savedNotifications];
};