const db = require('../../config/db');

exports.ensureTable = async () => {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS coach_schedule_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      coach_id INT NOT NULL,
      requester_id INT NOT NULL,
      requester_role VARCHAR(16) NOT NULL,
      requested_for VARCHAR(100) NOT NULL,
      instrument VARCHAR(32) NOT NULL,
      request_date DATE NOT NULL,
      start_time TIME NOT NULL,
      end_time TIME NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'pending',
      slot_id INT NULL,
      decline_reason VARCHAR(500) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      decided_at DATETIME NULL,
      INDEX idx_coach_schedule_requests_coach_date (coach_id, request_date, status),
      INDEX idx_coach_schedule_requests_requester (requester_id, requester_role, created_at)
    )
  `);
};

exports.create = async ({
  coachId, requesterId, requesterRole, requestedFor, instrument, date, startTime, endTime
}) => {
  await exports.ensureTable();
  const [result] = await db.execute(
    `INSERT INTO coach_schedule_requests
       (coach_id, requester_id, requester_role, requested_for, instrument, request_date, start_time, end_time)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [coachId, requesterId, requesterRole, requestedFor, instrument, date, startTime, endTime]
  );
  return result.insertId;
};

exports.listPendingForCoach = async (coachId, dateFrom, dateTo) => {
  await exports.ensureTable();
  const [rows] = await db.execute(
    `SELECT r.id, r.coach_id AS coachId, r.requester_id AS requesterId,
       r.requester_role AS requesterRole,
       TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS requesterName,
       r.requested_for AS requestedFor, r.instrument,
       DATE_FORMAT(r.request_date, '%Y-%m-%d') AS date,
       TIME_FORMAT(r.start_time, '%H:%i') AS startTime,
       TIME_FORMAT(r.end_time, '%H:%i') AS endTime,
       r.status, r.created_at AS createdAt
     FROM coach_schedule_requests r
     JOIN users u ON u.id = r.requester_id
     WHERE r.coach_id = ? AND r.status = 'pending'
       AND r.request_date BETWEEN ? AND ?
     ORDER BY r.request_date, r.start_time, r.created_at`,
    [coachId, dateFrom, dateTo]
  );
  return rows;
};

exports.listPendingForCoachAll = async coachId => {
  await exports.ensureTable();
  const [rows] = await db.execute(
    `SELECT r.id, r.coach_id AS coachId, r.requester_id AS requesterId,
       r.requester_role AS requesterRole,
       TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS requesterName,
       r.requested_for AS requestedFor, r.instrument,
       DATE_FORMAT(r.request_date, '%Y-%m-%d') AS date,
       TIME_FORMAT(r.start_time, '%H:%i') AS startTime,
       TIME_FORMAT(r.end_time, '%H:%i') AS endTime,
       r.status, r.created_at AS createdAt
     FROM coach_schedule_requests r
     JOIN users u ON u.id = r.requester_id
     WHERE r.coach_id = ? AND r.status = 'pending'
     ORDER BY r.request_date, r.start_time, r.created_at`,
    [coachId]
  );
  return rows;
};

exports.listForRequester = async (requesterId, requesterRole, coachId) => {
  await exports.ensureTable();
  const [rows] = await db.execute(
    `SELECT r.id, r.coach_id AS coachId,
       TRIM(CONCAT(c.first_name, ' ', c.last_name)) AS coachName,
       r.requested_for AS requestedFor, r.instrument,
       DATE_FORMAT(r.request_date, '%Y-%m-%d') AS date,
       TIME_FORMAT(r.start_time, '%H:%i') AS startTime,
       TIME_FORMAT(r.end_time, '%H:%i') AS endTime,
       r.status, r.decline_reason AS declineReason,
       r.created_at AS createdAt
     FROM coach_schedule_requests r
     JOIN users c ON c.id = r.coach_id
     WHERE r.requester_id = ? AND r.requester_role = ? AND r.coach_id = ?
     ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.created_at DESC
     LIMIT 50`,
    [requesterId, requesterRole, coachId]
  );
  return rows;
};

exports.listActiveForRequester = async (requesterId, requesterRole, requestedFor) => {
  await exports.ensureTable();
  const childFilter = requesterRole === 'parent' ? 'AND r.requested_for = ?' : '';
  const params = [requesterId, requesterRole];
  if (requesterRole === 'parent') params.push(requestedFor);
  const [rows] = await db.execute(
    `SELECT r.id, r.coach_id AS coachId,
       TRIM(CONCAT(c.first_name, ' ', c.last_name)) AS coachName,
       r.requested_for AS requestedFor, r.instrument,
       DATE_FORMAT(r.request_date, '%Y-%m-%d') AS date,
       TIME_FORMAT(r.start_time, '%H:%i') AS startTime,
       TIME_FORMAT(r.end_time, '%H:%i') AS endTime,
       r.status
     FROM coach_schedule_requests r
     JOIN users c ON c.id = r.coach_id
     WHERE r.requester_id = ? AND r.requester_role = ?
       AND r.status = 'pending' AND r.request_date >= CURDATE()
       ${childFilter}
     ORDER BY r.request_date, r.start_time`,
    params
  );
  return rows;
};

exports.listUpdatesForRequester = async (requesterId, requesterRole) => {
  await exports.ensureTable();
  const childFilter = requesterRole === 'parent' ? 'AND r.requested_for IS NOT NULL' : '';
  const [rows] = await db.execute(
    `SELECT r.id, r.coach_id AS coachId, r.requested_for AS requestedFor, r.instrument,
       r.status, r.decline_reason AS declineReason,
       TRIM(CONCAT(c.first_name, ' ', c.last_name)) AS coachName,
       DATE_FORMAT(r.request_date, '%Y-%m-%d') AS date,
       TIME_FORMAT(r.start_time, '%h:%i %p') AS startTime,
       TIME_FORMAT(r.start_time, '%H:%i') AS startTime24,
       r.decided_at AS decidedAt
     FROM coach_schedule_requests r
     JOIN users c ON c.id = r.coach_id
     WHERE r.requester_id = ? AND r.requester_role = ?
       AND r.status IN ('published', 'declined')
       ${childFilter}
     ORDER BY COALESCE(r.decided_at, r.created_at) DESC
     LIMIT 30`,
    [requesterId, requesterRole]
  );
  return rows;
};

exports.hasPendingOverlap = async (connection, {
  requesterId, requesterRole, requestedFor, date, startTime, endTime
}) => {
  const childFilter = requesterRole === 'parent' ? 'AND requested_for = ?' : '';
  const params = [requesterId, requesterRole, date, endTime, startTime];
  if (requesterRole === 'parent') params.push(requestedFor);
  const [rows] = await connection.execute(
    `SELECT id FROM coach_schedule_requests
     WHERE requester_id = ? AND requester_role = ? AND request_date = ?
       AND status = 'pending' AND start_time < ? AND end_time > ?
       ${childFilter}
     LIMIT 1`,
    params
  );
  return rows.length > 0;
};