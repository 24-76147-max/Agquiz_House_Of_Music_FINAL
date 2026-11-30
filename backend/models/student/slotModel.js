const db = require('../../config/db');

exports.getBookedHours = async (coachId, dateFrom, dateTo) => {
  const [rows] = await db.execute(
    `SELECT DATE_FORMAT(starts_at,'%Y-%m-%d') AS date, HOUR(starts_at) AS hour
     FROM lessons WHERE coach_id = ? AND status != 'cancelled'
     AND DATE(starts_at) BETWEEN ? AND ?`,
    [coachId, dateFrom, dateTo]
  );
  return rows;
};

exports.getBandBookedHours = async (dateFrom, dateTo) => {
  const [rows] = await db.execute(
    `SELECT DATE_FORMAT(starts_at,'%Y-%m-%d') AS date, HOUR(starts_at) AS hour
     FROM band_bookings WHERE status = 'approved'
     AND DATE(starts_at) BETWEEN ? AND ?`,
    [dateFrom, dateTo]
  );
  return rows;
};

exports.getStudentBookedHours = async (studentId, dateFrom, dateTo) => {
  const [rows] = await db.execute(
    `SELECT DATE_FORMAT(starts_at,'%Y-%m-%d') AS date, HOUR(starts_at) AS hour
     FROM lessons WHERE student_id = ? AND status != 'cancelled'
     AND DATE(starts_at) BETWEEN ? AND ?`,
    [studentId, dateFrom, dateTo]
  );
  return rows;
};