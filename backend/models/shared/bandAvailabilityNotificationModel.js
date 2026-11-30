const db = require('../../config/db');

exports.ensureTable = async () => {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS audience_notifications (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      event_key VARCHAR(120) NOT NULL,
      type VARCHAR(32) NOT NULL,
      message VARCHAR(255) NOT NULL,
      details VARCHAR(255) NULL,
      link VARCHAR(255) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_audience_notification_event (user_id, event_key),
      INDEX idx_audience_notifications_user_created (user_id, created_at),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
};

exports.createBookingApprovedNotification = async (connection, booking) => {
  const isParent = booking.requester_role === 'parent';
  const requesterType = isParent ? 'Your child’s' : 'Your';
  const rolePath = isParent ? 'parent' : 'student';
  const date = new Date(`${booking.date}T12:00:00`).toLocaleDateString('en-PH', {
    month: 'short', day: 'numeric', year: 'numeric'
  });
  const eventKey = `band-booking-approved-${booking.id}-${Date.now()}`;
  await connection.execute(
    `INSERT IGNORE INTO audience_notifications
       (user_id, event_key, type, message, details, link)
     VALUES (?, ?, 'lesson', ?, ?, ?)`,
    [
      booking.requested_by,
      eventKey,
      `${requesterType} band booking for ${booking.for_name} has been approved.`,
      `${date} · ${booking.start_time}–${booking.end_time}`,
      `/${rolePath}/lessons?bandBookingId=${booking.id}`
    ]
  );
};

exports.createCoachResponseFailureNotification = async (connection, booking, reason) => {
  const isParent = booking.requester_role === 'parent';
  const rolePath = isParent ? 'parent' : 'student';
  const date = new Date(`${booking.date}T12:00:00`).toLocaleDateString('en-PH', {
    month: 'short', day: 'numeric', year: 'numeric'
  });
  const eventKey = `band-booking-coach-response-failed-${booking.id}`;
  await connection.execute(
    `INSERT IGNORE INTO audience_notifications
       (user_id, event_key, type, message, details, link)
     VALUES (?, ?, 'lesson', ?, ?, ?)`,
    [
      booking.requested_by,
      eventKey,
      `Your band booking request for ${booking.for_name} could not be confirmed because ${reason}.`,
      `${date} · ${booking.start_time}–${booking.end_time}`,
      `/${rolePath}/book?mode=band`
    ]
  );
};

exports.createBandRescheduleConfirmationNotification = async (connection, booking, reschedule) => {
  const rolePath = booking.requester_role === 'parent' ? 'parent' : 'student';
  const date = new Date(`${reschedule.date}T12:00:00`).toLocaleDateString('en-PH', {
    month: 'short', day: 'numeric', year: 'numeric'
  });
  await connection.execute(
    `INSERT IGNORE INTO audience_notifications
       (user_id, event_key, type, message, details, link)
     VALUES (?, ?, 'lesson', ?, ?, ?)`,
    [
      booking.requested_by,
      `band-reschedule-confirm-${reschedule.id}`,
      `Coaches accepted the proposed band time for ${booking.for_name}. Confirm or decline the new schedule.`,
      `${date} · ${reschedule.start_time}–${reschedule.end_time}`,
      `/${rolePath}/book?mode=band`
    ]
  );
};

exports.createRescheduleExpiredNotification = async (connection, booking, reschedule) => {
  const rolePath = booking.requester_role === 'parent' ? 'parent' : 'student';
  const date = new Date(`${reschedule.date}T12:00:00`).toLocaleDateString('en-PH', {
    month: 'short', day: 'numeric', year: 'numeric'
  });
  await connection.execute(
    `INSERT IGNORE INTO audience_notifications
       (user_id, event_key, type, message, details, link)
     VALUES (?, ?, 'lesson', ?, ?, ?)`,
    [
      booking.requested_by,
      `band-reschedule-expired-${reschedule.id}`,
      `The proposed band reschedule for ${booking.for_name} expired before it was confirmed.`,
      `${date} · ${reschedule.start_time}–${reschedule.end_time}`,
      `/${rolePath}/book?mode=band`
    ]
  );
};

exports.createRescheduleCoachFailureNotification = async (connection, booking, reschedule) => {
  const rolePath = booking.requester_role === 'parent' ? 'parent' : 'student';
  const date = new Date(`${reschedule.date}T12:00:00`).toLocaleDateString('en-PH', {
    month: 'short', day: 'numeric', year: 'numeric'
  });
  await connection.execute(
    `INSERT IGNORE INTO audience_notifications
       (user_id, event_key, type, message, details, link)
     VALUES (?, ?, 'lesson', ?, ?, ?)`,
    [
      booking.requested_by,
      `band-reschedule-coach-failed-${reschedule.id}`,
      `The proposed band reschedule for ${booking.for_name} could not proceed because one or more coaches did not accept it.`,
      `${date} · ${reschedule.start_time}–${reschedule.end_time}`,
      `/${rolePath}/book?mode=band`
    ]
  );
};

exports.listForUser = async userId => {
  await exports.ensureTable();
  const [rows] = await db.execute(
    `SELECT id, type, message AS text, details AS sub, link
     FROM audience_notifications
     WHERE user_id = ?
     ORDER BY id DESC
     LIMIT 30`,
    [userId]
  );
  return rows.map(row => ({ ...row, id: `audience-${row.id}` }));
};