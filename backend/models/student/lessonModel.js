const db = require('../../config/db');
const lessonInstrumentModel = require('../shared/lessonInstrumentModel');
const coachScheduleRequestModel = require('../coach/coachScheduleRequestModel');
const bandAvailabilityModel = require('../admin/bandAvailabilityModel');
const { isAtLeast24HoursAhead } = require('../../utils/dateTime');
const httpError = (status, message) => Object.assign(new Error(message), { status });

const JOIN = `
  SELECT l.id, l.coach_id, l.student_id, l.starts_at, l.ends_at, l.status, l.payment_status, l.instrument AS lesson_instrument,
    DATE_FORMAT(l.starts_at, '%Y-%m-%d %H:%i:%s') AS starts_at_local,
    DATE_FORMAT(l.ends_at, '%Y-%m-%d %H:%i:%s') AS ends_at_local,
    l.amount, l.notes, l.created_at,
    TRIM(CONCAT(c.first_name,' ',c.last_name)) AS coach_name,
    TRIM(CONCAT(s.first_name,' ',s.last_name)) AS student_name,
    COALESCE(cp.instruments,'') AS coach_instruments
  FROM lessons l
  JOIN users c ON c.id = l.coach_id
  JOIN users s ON s.id = l.student_id
  LEFT JOIN coach_profiles cp ON cp.user_id = l.coach_id`;

const queryLessons = async (sql, params) => {
  await lessonInstrumentModel.ensureColumn();
  const [rows] = await db.execute(sql, params);
  return rows;
};

exports.getUpcoming = async studentId => {
  return queryLessons(
    `${JOIN} WHERE l.student_id = ? AND l.status = 'scheduled' AND l.starts_at > NOW() ORDER BY l.starts_at ASC`,
    [studentId]
  );
};

exports.getScheduled = async studentId => {
  return queryLessons(
    `${JOIN} WHERE l.student_id = ? AND COALESCE(l.status, 'scheduled') = 'scheduled' ORDER BY l.starts_at ASC`,
    [studentId]
  );
};

exports.getPast = async studentId => {
  return queryLessons(
    `${JOIN} WHERE l.student_id = ? AND l.status IN ('completed','cancelled') ORDER BY l.starts_at DESC`,
    [studentId]
  );
};

exports.getCompletedForRating = async studentId => {
  await lessonInstrumentModel.ensureColumn();
  const [rows] = await db.execute(
    `SELECT l.id, l.coach_id, l.starts_at, l.ends_at, l.instrument AS lesson_instrument,
       TRIM(CONCAT(c.first_name,' ',c.last_name)) AS coach_name,
       COALESCE(cp.instruments,'') AS coach_instruments,
       EXISTS (
         SELECT 1 FROM ratings r
         WHERE r.lesson_id = l.id AND r.rater_id = l.student_id
       ) AS is_rated
     FROM lessons l
     JOIN users c ON c.id = l.coach_id
     LEFT JOIN coach_profiles cp ON cp.user_id = l.coach_id
     WHERE l.student_id = ? AND l.status = 'completed'
     ORDER BY l.starts_at DESC`,
    [studentId]
  );
  return rows;
};

exports.findById = async (id, studentId) => {
  const rows = await queryLessons(
    `${JOIN} WHERE l.id = ? AND l.student_id = ? LIMIT 1`,
    [id, studentId]
  );
  return rows[0] || null;
};

exports.getStats = async studentId => {
  const [rows] = await db.execute(
    `SELECT
      SUM(CASE WHEN l.status='scheduled' AND l.starts_at > NOW() THEN 1 ELSE 0 END) AS upcoming,
      SUM(CASE WHEN l.status='completed' THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN l.payment_status='unpaid' AND l.status!='cancelled' THEN COALESCE(l.amount,0) ELSE 0 END) AS unpaid_total
    FROM lessons l WHERE l.student_id = ?`,
    [studentId]
  );
  return rows[0];
};

exports.getUnpaid = async studentId => {
  return queryLessons(
    `${JOIN} WHERE l.student_id = ? AND l.payment_status = 'unpaid' AND l.status != 'cancelled' ORDER BY l.starts_at ASC`,
    [studentId]
  );
};

exports.getNextLesson = async studentId => {
  const rows = await queryLessons(
    `${JOIN} WHERE l.student_id = ? AND l.status = 'scheduled' AND l.starts_at > NOW() ORDER BY l.starts_at ASC LIMIT 1`,
    [studentId]
  );
  return rows[0] || null;
};

exports.createFromSlot = async ({
  studentId, coachId, slotId, date, instrument, amount = 500,
  requesterId, requesterRole = 'student', requestedFor
}) => {
  const normalizedStudentId = Number(studentId);
  const normalizedCoachId = Number(coachId);
  const normalizedSlotId = Number(slotId);
  const normalizedRequesterId = Number(requesterId ?? normalizedStudentId);
  if (![normalizedStudentId, normalizedCoachId, normalizedSlotId, normalizedRequesterId]
    .every(id => Number.isInteger(id) && id > 0) ||
      !['student', 'parent'].includes(requesterRole) ||
      (requesterRole === 'parent' && (typeof requestedFor !== 'string' || !requestedFor.trim()))) {
    throw httpError(400, 'Choose a valid student, teacher, and time slot.');
  }

  await lessonInstrumentModel.ensureColumn();
  await coachScheduleRequestModel.ensureTable();
  await bandAvailabilityModel.ensureTable();
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const accountIds = [...new Set([normalizedStudentId, normalizedCoachId])].sort((a, b) => a - b);
    for (const accountId of accountIds) {
      const [accounts] = await connection.execute(
        'SELECT id, role, is_active, password_set_at FROM users WHERE id = ? FOR UPDATE',
        [accountId]
      );
      if (!accounts[0]) throw httpError(404, 'Student or teacher not found.');
      if (accountId === normalizedCoachId &&
          (accounts[0].role !== 'coach' || !accounts[0].is_active || !accounts[0].password_set_at)) {
        throw httpError(404, 'Teacher not found.');
      }
    }

    const [slots] = await connection.execute(
      `SELECT id, TIME_FORMAT(start_time, '%H:%i') AS start_time,
         TIME_FORMAT(end_time, '%H:%i') AS end_time
       FROM coach_available_slots
       WHERE id = ? AND coach_id = ? AND slot_date = ? AND is_booked = 0
       LIMIT 1 FOR UPDATE`,
      [normalizedSlotId, normalizedCoachId, date]
    );
    if (!slots[0]) throw httpError(409, 'That slot is no longer available. Please choose another time.');

    const startsAt = `${date} ${slots[0].start_time}:00`;
    const endsAt = `${date} ${slots[0].end_time}:00`;
    if (!isAtLeast24HoursAhead(date, slots[0].start_time)) {
      throw httpError(400, 'Bookings must be made at least 24 hours before the lesson.');
    }
    const pendingRequestConflict = await coachScheduleRequestModel.hasPendingOverlap(connection, {
      requesterId: normalizedRequesterId,
      requesterRole,
      requestedFor,
      date,
      startTime: slots[0].start_time,
      endTime: slots[0].end_time
    });
    if (pendingRequestConflict) {
      throw httpError(409, 'You have a pending schedule request during that time. Wait for the teacher or choose another time.');
    }

    const [studentConflicts] = await connection.execute(
      `SELECT id FROM lessons
       WHERE student_id = ? AND COALESCE(status, 'scheduled') NOT IN ('cancelled', 'completed')
         AND starts_at < ? AND ends_at > ?
       LIMIT 1 FOR UPDATE`,
      [normalizedStudentId, endsAt, startsAt]
    );
    if (studentConflicts[0]) {
      throw httpError(409, 'This student already has a lesson scheduled during that time. Please choose a different time.');
    }

    const [coachConflicts] = await connection.execute(
      `SELECT id FROM lessons
       WHERE coach_id = ? AND COALESCE(status, 'scheduled') NOT IN ('cancelled', 'completed')
         AND starts_at < ? AND ends_at > ?
       LIMIT 1 FOR UPDATE`,
      [normalizedCoachId, endsAt, startsAt]
    );
    if (coachConflicts[0]) {
      throw httpError(409, 'This teacher already has a lesson scheduled during that time. Please choose another slot.');
    }

    const [[coachProfile]] = await connection.execute(
      'SELECT COALESCE(in_band, 0) AS in_band FROM coach_profiles WHERE user_id = ? LIMIT 1',
      [normalizedCoachId]
    );
    if (Number(coachProfile?.in_band) === 1) {
      const [confirmedBandConflicts] = await connection.execute(
        `SELECT id FROM band_bookings
         WHERE status = 'approved' AND starts_at < ? AND ends_at > ?
         LIMIT 1 FOR UPDATE`,
        [endsAt, startsAt]
      );
      const [reservedBandConflicts] = await connection.execute(
        `SELECT id FROM band_availability_slots
         WHERE status = 'requested' AND starts_at < ? AND ends_at > ?
         LIMIT 1 FOR UPDATE`,
        [endsAt, startsAt]
      );
      if (confirmedBandConflicts[0] || reservedBandConflicts[0]) {
        throw httpError(409, 'This teacher is reserved for a band booking during that time. Please choose another slot.');
      }
    }

    const [result] = await connection.execute(
      `INSERT INTO lessons (student_id, coach_id, instrument, starts_at, ends_at, status, payment_status, amount)
       VALUES (?, ?, ?, ?, ?, 'scheduled', 'unpaid', ?)`,
      [normalizedStudentId, normalizedCoachId, instrument, startsAt, endsAt, amount]
    );
    const [updated] = await connection.execute(
      'UPDATE coach_available_slots SET is_booked = 1 WHERE id = ? AND is_booked = 0',
      [normalizedSlotId]
    );
    if (updated.affectedRows !== 1) {
      throw httpError(409, 'That slot is no longer available. Please choose another time.');
    }

    await connection.commit();
    transactionStarted = false;
    return result.insertId;
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};