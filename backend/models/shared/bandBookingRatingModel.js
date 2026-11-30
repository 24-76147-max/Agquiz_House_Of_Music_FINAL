const db = require('../../config/db');

exports.ensureTable = async () => {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS band_booking_ratings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      band_booking_id INT NOT NULL,
      rater_id INT NOT NULL,
      teaching TINYINT NOT NULL,
      punctuality TINYINT NOT NULL,
      communication TINYINT NOT NULL,
      encouragement TINYINT NOT NULL,
      comment TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_band_booking_rating_rater (band_booking_id, rater_id),
      INDEX idx_band_booking_ratings_rater (rater_id),
      FOREIGN KEY (band_booking_id) REFERENCES band_bookings(id),
      FOREIGN KEY (rater_id) REFERENCES users(id)
    )
  `);
};

exports.listCompletedForRequester = async (requesterId, raterId) => {
  await exports.ensureTable();
  const [rows] = await db.execute(
    `SELECT b.id, b.for_name,
       DATE_FORMAT(b.starts_at, '%Y-%m-%d') AS date,
       TIME_FORMAT(b.starts_at, '%H:%i') AS start_time,
       TIME_FORMAT(b.ends_at, '%H:%i') AS end_time,
       EXISTS (
         SELECT 1 FROM band_booking_ratings r
         WHERE r.band_booking_id = b.id AND r.rater_id = ?
       ) AS rated
     FROM band_bookings b
     WHERE b.requested_by = ? AND b.status IN ('approved', 'completed')
       AND b.ends_at <= NOW()
     ORDER BY b.starts_at DESC`,
    [raterId, requesterId]
  );
  return rows;
};

exports.findCompletedForRequesterForUpdate = async (connection, bookingId, requesterId) => {
  const [rows] = await connection.execute(
    `SELECT id FROM band_bookings
     WHERE id = ? AND requested_by = ? AND status IN ('approved', 'completed')
       AND ends_at <= NOW()
     LIMIT 1 FOR UPDATE`,
    [bookingId, requesterId]
  );
  return rows[0] || null;
};

exports.findByBookingAndRater = async (connection, bookingId, raterId) => {
  const [rows] = await connection.execute(
    `SELECT id FROM band_booking_ratings
     WHERE band_booking_id = ? AND rater_id = ? LIMIT 1 FOR UPDATE`,
    [bookingId, raterId]
  );
  return rows[0] || null;
};

exports.create = async (connection, { bookingId, raterId, scores, comment }) => {
  await connection.execute(
    `INSERT INTO band_booking_ratings
       (band_booking_id, rater_id, teaching, punctuality, communication, encouragement, comment)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [bookingId, raterId, ...scores, comment]
  );
};