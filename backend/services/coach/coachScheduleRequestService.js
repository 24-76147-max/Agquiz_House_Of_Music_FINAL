const db = require('../../config/db');
const userModel = require('../../models/shared/userModel');
const childService = require('../parent/childService');
const childModel = require('../../models/parent/childModel');
const slotModel = require('../../models/coach/coachSlotModel');
const requestModel = require('../../models/coach/coachScheduleRequestModel');
const bookingService = require('../student/bookService');
const { INSTRUMENTS } = require('../../utils/instruments');
const { isFutureManilaTime, isAtLeast24HoursAhead } = require('../../utils/dateTime');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const pad = value => String(value).padStart(2, '0');
const isRequestBody = body =>
  Boolean(body) && typeof body === 'object' && !Array.isArray(body) &&
  Object.getPrototypeOf(body) === Object.prototype;
const validDate = date => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};

function validateTimeRequest({ date, startTime, instrument }) {
  if (!validDate(date)) throw httpError(400, 'Choose a valid date.');
  if (!/^(?:0[7-9]|1[0-7]):00$/.test(startTime || '')) {
    throw httpError(400, 'Choose an hourly start time between 7:00 AM and 5:00 PM.');
  }
  if (!isFutureManilaTime(date, startTime)) throw httpError(400, 'Choose a future schedule time.');
  if (!isAtLeast24HoursAhead(date, startTime)) {
    throw httpError(400, 'Schedule requests must be made at least 24 hours before the lesson.');
  }
  if (!INSTRUMENTS.includes(instrument)) throw httpError(400, 'Choose a valid instrument.');
}

async function validateCoach(coachId, instrument) {
  const id = Number(coachId);
  if (!Number.isInteger(id) || id < 1) throw httpError(400, 'Choose a teacher.');
  const coach = (await bookingService.getCoaches()).find(item => Number(item.id) === id);
  if (!coach) throw httpError(404, 'Teacher not found.');
  if (!coach.instruments.includes(instrument)) {
    throw httpError(400, 'This teacher does not teach the selected instrument.');
  }
  return coach;
}

async function validateNoConflicts({ coachId, requesterStudentId, date, startTime, endTime }) {
  const startsAt = `${date} ${startTime}:00`;
  const endsAt = `${date} ${endTime}:00`;
  const [slots] = await db.execute(
    `SELECT id FROM coach_available_slots
     WHERE coach_id = ? AND slot_date = ? AND start_time < ? AND end_time > ?
     LIMIT 1`,
    [coachId, date, endTime, startTime]
  );
  if (slots.length) throw httpError(409, 'The teacher already has a schedule at that time.');

  const [coachLessons] = await db.execute(
    `SELECT id FROM lessons
     WHERE coach_id = ? AND COALESCE(status, 'scheduled') NOT IN ('cancelled', 'completed')
       AND starts_at < ? AND ends_at > ?
     LIMIT 1`,
    [coachId, endsAt, startsAt]
  );
  if (coachLessons.length) throw httpError(409, 'The teacher already has a lesson at that time.');

  if (requesterStudentId) {
    const [studentLessons] = await db.execute(
      `SELECT id FROM lessons
       WHERE student_id = ? AND COALESCE(status, 'scheduled') NOT IN ('cancelled', 'completed')
         AND starts_at < ? AND ends_at > ?
       LIMIT 1`,
      [requesterStudentId, endsAt, startsAt]
    );
    if (studentLessons.length) throw httpError(409, 'This student already has a lesson at that time.');
  }
}

async function createRequest({
  coachId, requesterId, requesterRole, requestedFor, requesterStudentId, date, startTime, instrument
}) {
  validateTimeRequest({ date, startTime, instrument });
  const coach = await validateCoach(coachId, instrument);
  const normalizedCoachId = Number(coachId);
  const endTime = `${pad(Number(startTime.slice(0, 2)) + 1)}:00`;
  await validateNoConflicts({
    coachId: normalizedCoachId,
    requesterStudentId,
    date,
    startTime,
    endTime
  });

  await requestModel.ensureTable();
  const pendingOverlap = await requestModel.hasPendingOverlap(db, {
    requesterId,
    requesterRole,
    requestedFor,
    date,
    startTime,
    endTime
  });
  if (pendingOverlap) {
    throw httpError(409, 'You already have a pending schedule request during that time.');
  }

  const [existing] = await db.execute(
    `SELECT id FROM coach_schedule_requests
     WHERE requester_id = ? AND requester_role = ? AND coach_id = ?
       AND request_date = ? AND start_time = ? AND status = 'pending'
     LIMIT 1`,
    [requesterId, requesterRole, normalizedCoachId, date, startTime]
  );
  if (existing.length) throw httpError(409, 'You already have a pending request for that time.');
  const [timeRequest] = await db.execute(
    `SELECT id FROM coach_schedule_requests
     WHERE coach_id = ? AND request_date = ? AND start_time = ? AND status = 'pending'
     LIMIT 1`,
    [normalizedCoachId, date, startTime]
  );
  if (timeRequest.length) throw httpError(409, 'A request for this time is already being reviewed.');
  if (!isAtLeast24HoursAhead(date, startTime)) {
    throw httpError(400, 'Schedule requests must be made at least 24 hours before the lesson.');
  }

  const id = await requestModel.create({
    coachId: normalizedCoachId,
    requesterId,
    requesterRole,
    requestedFor,
    instrument,
    date,
    startTime,
    endTime
  });
  return {
    request: {
      id,
      coachId: normalizedCoachId,
      coachName: coach.name,
      requestedFor,
      instrument,
      date,
      startTime,
      endTime,
      status: 'pending'
    }
  };
}

exports.requestByStudent = async (studentId, body = {}) => {
  if (!isRequestBody(body)) throw httpError(400, 'Invalid schedule request.');
  const student = await userModel.findById(studentId);
  if (!student || student.role !== 'student' || Number(student.is_active) !== 1) {
    throw httpError(403, 'Only active student accounts can request a schedule.');
  }
  return createRequest({
    ...body,
    requesterId: studentId,
    requesterRole: 'student',
    requestedFor: `${student.first_name} ${student.last_name}`.trim(),
    requesterStudentId: studentId
  });
};

exports.requestByParent = async (parentId, body = {}) => {
  if (!isRequestBody(body)) throw httpError(400, 'Invalid schedule request.');
  const parent = await userModel.findById(parentId);
  if (!parent || parent.role !== 'parent' || Number(parent.is_active) !== 1) {
    throw httpError(403, 'Only active parent accounts can request a schedule.');
  }
  if (typeof body.requestedFor !== 'string' || !body.requestedFor.trim()) {
    throw httpError(400, 'Choose which child the request is for.');
  }
  const children = await childService.list(parentId);
  const child = children.find(item => item.name === body.requestedFor.trim());
  if (!child) throw httpError(403, 'Choose a child from your account.');
  return createRequest({
    ...body,
    requesterId: parentId,
    requesterRole: 'parent',
    requestedFor: child.name,
    requesterStudentId: await childModel.getStudentIdByName(child.name)
  });
};

exports.listPendingForCoach = async coachId =>
  ({ requests: await requestModel.listPendingForCoachAll(coachId) });

exports.listForRequester = async (requesterId, requesterRole, coachId) => {
  const id = Number(coachId);
  if (!Number.isInteger(id) || id < 1) throw httpError(400, 'Choose a teacher.');
  return { requests: await requestModel.listForRequester(requesterId, requesterRole, id) };
};

exports.listActiveForStudent = async studentId => ({
  requests: await requestModel.listActiveForRequester(studentId, 'student')
});

exports.listActiveForParent = async (parentId, requestedFor) => {
  if (typeof requestedFor !== 'string' || !requestedFor.trim()) {
    throw httpError(400, 'Choose which child these schedule requests are for.');
  }
  const children = await childService.list(parentId);
  const child = children.find(item => item.name === requestedFor.trim());
  if (!child) throw httpError(403, 'Choose a child from your account.');
  return {
    requests: await requestModel.listActiveForRequester(parentId, 'parent', child.name)
  };
};

exports.publish = async (coachId, requestId) => {
  await requestModel.ensureTable();
  await slotModel.createTable();
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [coachId]);
    const [rows] = await connection.execute(
      `SELECT id, coach_id, DATE_FORMAT(request_date, '%Y-%m-%d') AS date,
         TIME_FORMAT(start_time, '%H:%i') AS start_time,
         TIME_FORMAT(end_time, '%H:%i') AS end_time, status
       FROM coach_schedule_requests
       WHERE id = ? AND coach_id = ? LIMIT 1 FOR UPDATE`,
      [requestId, coachId]
    );
    const request = rows[0];
    if (!request) throw httpError(404, 'Schedule request not found.');
    if (request.status !== 'pending') throw httpError(409, 'This schedule request is no longer pending.');
    if (!isAtLeast24HoursAhead(request.date, request.start_time)) {
      throw httpError(400, 'This requested time is less than 24 hours away and can no longer be published.');
    }

    const [slots] = await connection.execute(
      `SELECT id FROM coach_available_slots
       WHERE coach_id = ? AND slot_date = ? AND start_time < ? AND end_time > ?
       LIMIT 1 FOR UPDATE`,
      [coachId, request.date, request.end_time, request.start_time]
    );
    const [lessons] = await connection.execute(
      `SELECT id FROM lessons
       WHERE coach_id = ? AND COALESCE(status, 'scheduled') NOT IN ('cancelled', 'completed')
         AND starts_at < ? AND ends_at > ?
       LIMIT 1 FOR UPDATE`,
      [coachId, `${request.date} ${request.end_time}:00`, `${request.date} ${request.start_time}:00`]
    );
    if (slots.length || lessons.length) {
      throw httpError(409, 'That time is no longer available on your schedule.');
    }

    const [createdSlot] = await connection.execute(
      `INSERT INTO coach_available_slots (coach_id, slot_date, start_time, end_time)
       VALUES (?, ?, ?, ?)`,
      [coachId, request.date, request.start_time, request.end_time]
    );
    await connection.execute(
      `UPDATE coach_schedule_requests
       SET status = 'published', slot_id = ?, decided_at = NOW()
       WHERE coach_id = ? AND request_date = ? AND start_time = ? AND status = 'pending'`,
      [createdSlot.insertId, coachId, request.date, request.start_time]
    );
    await connection.commit();
    return { slotId: createdSlot.insertId };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

exports.decline = async (coachId, requestId, reason) => {
  const declineReason = typeof reason === 'string' ? reason.trim() : '';
  if (!declineReason) throw httpError(400, 'Please provide a reason for declining this request.');
  if (declineReason.length > 500) throw httpError(400, 'The reason must be 500 characters or fewer.');

  await requestModel.ensureTable();
  const [result] = await db.execute(
    `UPDATE coach_schedule_requests
     SET status = 'declined', decline_reason = ?, decided_at = NOW()
     WHERE id = ? AND coach_id = ? AND status = 'pending'`,
    [declineReason, requestId, coachId]
  );
  if (!result.affectedRows) throw httpError(404, 'Pending schedule request not found.');
  return { ok: true };
};

exports.reschedule = async (coachId, requestId, body = {}) => {
  if (!isRequestBody(body)) throw httpError(400, 'Invalid reschedule request.');
  const { date, startTime } = body;
  validateTimeRequest({ date, startTime, instrument: 'Drums' });
  const endTime = `${pad(Number(startTime.slice(0, 2)) + 1)}:00`;
  await validateNoConflicts({ coachId, requesterStudentId: null, date, startTime, endTime });

  await requestModel.ensureTable();
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT id, instrument FROM coach_schedule_requests
       WHERE id = ? AND coach_id = ? AND status = 'pending' LIMIT 1 FOR UPDATE`,
      [requestId, coachId]
    );
    if (!rows.length) throw httpError(404, 'Pending schedule request not found.');

    const [conflictRequest] = await connection.execute(
      `SELECT id FROM coach_schedule_requests
       WHERE coach_id = ? AND request_date = ? AND start_time = ? AND status = 'pending'
         AND id != ? LIMIT 1`,
      [coachId, date, startTime, requestId]
    );
    if (conflictRequest.length) throw httpError(409, 'A schedule request already exists for that time.');

    await connection.execute(
      `UPDATE coach_schedule_requests
       SET request_date = ?, start_time = ?, end_time = ?, decline_reason = NULL
       WHERE id = ? AND coach_id = ? AND status = 'pending'`,
      [date, startTime, endTime, requestId, coachId]
    );
    await connection.commit();
    return { date, startTime, endTime };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};