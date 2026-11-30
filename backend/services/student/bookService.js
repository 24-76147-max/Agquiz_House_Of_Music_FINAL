const db = require('../../config/db');
const lessonModel = require('../../models/student/lessonModel');
const bandAvailabilityModel = require('../../models/admin/bandAvailabilityModel');
const { INSTRUMENTS, parseInstruments } = require('../../utils/instruments');
const { isAtLeast24HoursAhead } = require('../../utils/dateTime');

const LESSON_FEE = 500;
const httpError = (s, m) => Object.assign(new Error(m), { status: s });
const timeToMinutes = time => {
  const [hours, minutes] = time.slice(0, 5).split(':').map(Number);
  return hours * 60 + minutes;
};

const assertBookableCoach = async coachId => {
  const id = Number(coachId);
  if (!Number.isInteger(id) || id < 1) {
    throw httpError(400, 'Choose a valid teacher.');
  }
  const [rows] = await db.execute(
    `SELECT id FROM users
     WHERE id = ? AND role = 'coach' AND is_active = 1 AND password_set_at IS NOT NULL
     LIMIT 1`,
    [id]
  );
  if (!rows[0]) throw httpError(404, 'Teacher not found.');
};

exports.assertBookableCoach = assertBookableCoach;

exports.getCoaches = async () => {
  const [rows] = await db.execute(
    `SELECT u.id, TRIM(CONCAT(u.first_name,' ',u.last_name)) AS name,
       COALESCE(cp.instruments,'') AS instruments
     FROM users u JOIN coach_profiles cp ON cp.user_id = u.id
     WHERE u.role='coach' AND u.is_active=1 AND u.password_set_at IS NOT NULL
     ORDER BY u.first_name`
  );
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    instruments: parseInstruments(r.instruments)
  }));
};

// Return uploaded slots plus generic coach-busy intervals for calendar explanations.
exports.getBookingAvailability = async ({ coachId, date, studentId, excludeLessonId }) => {
  await assertBookableCoach(coachId);
  await bandAvailabilityModel.ensureTable();
  const [slots] = await db.execute(
    `SELECT s.id, s.is_booked,
       TIME_FORMAT(s.start_time,'%H:%i') AS start_time,
       TIME_FORMAT(s.end_time,'%H:%i') AS end_time
     FROM coach_available_slots s
     WHERE s.coach_id = ? AND s.slot_date = ? AND s.is_booked = 0
     ORDER BY s.start_time`,
    [coachId, date]
  );
  const [bookedSlots] = await db.execute(
    `SELECT TIME_FORMAT(s.start_time,'%H:%i') AS start_time,
       TIME_FORMAT(s.end_time,'%H:%i') AS end_time
     FROM coach_available_slots s
     WHERE s.coach_id = ? AND s.slot_date = ? AND s.is_booked = 1
     ORDER BY s.start_time`,
    [coachId, date]
  );

  const excludeCurrentLesson = excludeLessonId ? ' AND id != ?' : '';
  const coachParams = [coachId, date];
  if (excludeLessonId) coachParams.push(excludeLessonId);
  const [coachLessons] = await db.execute(
    `SELECT student_id, TIME_FORMAT(TIME(starts_at),'%H:%i') AS start_time,
       TIME_FORMAT(TIME(ends_at),'%H:%i') AS end_time
     FROM lessons
     WHERE coach_id = ? AND DATE(starts_at) = ?
       AND COALESCE(status, 'scheduled') NOT IN ('cancelled', 'completed')${excludeCurrentLesson}`,
    coachParams
  );

  const [[bandProfile]] = await db.execute(
    'SELECT COALESCE(in_band, 0) AS in_band FROM coach_profiles WHERE user_id = ? LIMIT 1',
    [coachId]
  );
  let bandBusyIntervals = [];
  if (Number(bandProfile?.in_band) === 1) {
    const [approvedBands] = await db.execute(
      `SELECT TIME_FORMAT(TIME(starts_at), '%H:%i') AS start_time,
         TIME_FORMAT(TIME(ends_at), '%H:%i') AS end_time
       FROM band_bookings
       WHERE status = 'approved' AND DATE(starts_at) = ?`,
      [date]
    );
    const [requestedBands] = await db.execute(
      `SELECT TIME_FORMAT(TIME(starts_at), '%H:%i') AS start_time,
         TIME_FORMAT(TIME(ends_at), '%H:%i') AS end_time
       FROM band_availability_slots
       WHERE status = 'requested' AND DATE(starts_at) = ?`,
      [date]
    );
    bandBusyIntervals = [...approvedBands, ...requestedBands].map(interval => ({
      date,
      startTime: interval.start_time,
      endTime: interval.end_time
    }));
  }

  let studentLessons = [];
  if (studentId) {
    const studentParams = [studentId, date];
    if (excludeLessonId) studentParams.push(excludeLessonId);
    const [rows] = await db.execute(
      `SELECT TIME_FORMAT(TIME(starts_at),'%H:%i') AS start_time,
         TIME_FORMAT(TIME(ends_at),'%H:%i') AS end_time
       FROM lessons
       WHERE student_id = ? AND DATE(starts_at) = ?
         AND COALESCE(status, 'scheduled') NOT IN ('cancelled', 'completed')${excludeCurrentLesson}`,
      studentParams
    );
    studentLessons = rows;
  }

  // Get coach instruments to attach to each slot
  const [[coachRow]] = await db.execute(
    `SELECT COALESCE(cp.instruments,'') AS instruments
     FROM coach_profiles cp WHERE cp.user_id = ?`, [coachId]
  );
  const coachInstruments = coachRow?.instruments
    ? parseInstruments(coachRow.instruments)
    : [];

  const isAvailable = slot => {
    const slotStart = timeToMinutes(slot.start_time);
    const slotEnd = timeToMinutes(slot.end_time);
    const overlapsLesson = lesson =>
      timeToMinutes(lesson.start_time) < slotEnd &&
      timeToMinutes(lesson.end_time) > slotStart;
    return !coachLessons.some(overlapsLesson)
      && !studentLessons.some(overlapsLesson)
      && !bandBusyIntervals.some(overlapsLesson);
  };

  const availableSlots = slots
    .filter(slot => isAvailable(slot) && isAtLeast24HoursAhead(date, slot.start_time))
    .map(slot => ({
      slotId: slot.id,
      hour: Number(slot.start_time.slice(0, 2)),
      start: slot.start_time,
      end: slot.end_time,
      instruments: coachInstruments,
      instrument: coachInstruments[0] || '',
      label: `${slot.start_time} – ${slot.end_time} · 60 mins`
    }));
  const coachBusyIntervals = [
    ...bandBusyIntervals,
    ...coachLessons
      .filter(lesson => !studentId || Number(lesson.student_id) !== Number(studentId))
      .map(lesson => ({
        date,
        startTime: lesson.start_time,
        endTime: lesson.end_time
      })),
    ...bookedSlots
      .filter(slot => !coachLessons.some(lesson =>
        timeToMinutes(lesson.start_time) < timeToMinutes(slot.end_time) &&
        timeToMinutes(lesson.end_time) > timeToMinutes(slot.start_time)
      ))
      .map(slot => ({
        date,
        startTime: slot.start_time,
        endTime: slot.end_time
      }))
  ];

  return { slots: availableSlots, coachBusyIntervals };
};

exports.getSlots = async options =>
  (await exports.getBookingAvailability(options)).slots;

// Include dates with posted slots or lessons so fully booked days show their busy times.
exports.getAvailableDates = async ({ coachId }) => {
  await assertBookableCoach(coachId);
  const [rows] = await db.execute(
    `SELECT DISTINCT DATE_FORMAT(slot_date,'%Y-%m-%d') AS date
     FROM (
       SELECT s.slot_date
       FROM coach_available_slots s
       WHERE s.coach_id = ? AND DATE(s.slot_date) >= CURDATE()
       UNION
       SELECT DATE(l.starts_at) AS slot_date
       FROM lessons l
       WHERE l.coach_id = ? AND DATE(l.starts_at) >= CURDATE()
         AND COALESCE(l.status, 'scheduled') NOT IN ('cancelled', 'completed')
     ) coach_dates
     ORDER BY date ASC`,
    [coachId, coachId]
  );
  return rows.map(row => row.date);
};

exports.getRescheduleAvailableDates = async ({ coachId, studentId }) => {
  const [rows] = await db.execute(
    `SELECT DISTINCT DATE_FORMAT(s.slot_date,'%Y-%m-%d') AS date
     FROM coach_available_slots s
     WHERE s.coach_id = ? AND s.slot_date >= CURDATE() AND s.is_booked = 0
       AND NOT EXISTS (
         SELECT 1 FROM lessons coach_lesson
         WHERE coach_lesson.coach_id = s.coach_id
           AND DATE(coach_lesson.starts_at) = s.slot_date
           AND COALESCE(coach_lesson.status, 'scheduled') NOT IN ('cancelled', 'completed')
           AND TIME(coach_lesson.starts_at) < s.end_time
           AND TIME(coach_lesson.ends_at) > s.start_time
       )
       AND NOT EXISTS (
         SELECT 1 FROM lessons student_lesson
         WHERE student_lesson.student_id = ?
           AND DATE(student_lesson.starts_at) = s.slot_date
           AND COALESCE(student_lesson.status, 'scheduled') NOT IN ('cancelled', 'completed')
           AND TIME(student_lesson.starts_at) < s.end_time
           AND TIME(student_lesson.ends_at) > s.start_time
       )
     ORDER BY s.slot_date ASC`,
    [coachId, studentId]
  );
  return rows.map(row => row.date);
};

exports.book = async ({ studentId, coachId, date, slotId, instrument }) => {
  if (!INSTRUMENTS.includes(instrument)) {
    throw httpError(400, 'Choose a valid instrument.');
  }

  await assertBookableCoach(coachId);
  const [coachRows] = await db.execute(
    `SELECT COALESCE(instruments, '') AS instruments FROM coach_profiles WHERE user_id = ?`,
    [coachId]
  );
  if (!parseInstruments(coachRows[0]?.instruments).includes(instrument)) {
    throw httpError(400, 'This teacher does not teach the selected instrument.');
  }

  const id = await lessonModel.createFromSlot({
    studentId,
    coachId,
    date,
    slotId,
    instrument,
    amount: LESSON_FEE
  });
  return { lessonId: id };
};