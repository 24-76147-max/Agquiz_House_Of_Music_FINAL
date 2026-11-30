const db = require('../../config/db');
const ratingModel = require('../../models/shared/bandBookingRatingModel');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const fmtDateShort = date => new Date(`${date}T12:00:00`).toLocaleDateString('en-PH', {
  weekday: 'short',
  day: 'numeric',
  month: 'short'
});
const fmtTime = time => {
  const [hours, minutes] = time.split(':').map(Number);
  const suffix = hours < 12 ? 'AM' : 'PM';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${suffix}`;
};

exports.list = async requesterId => {
  const rows = await ratingModel.listCompletedForRequester(requesterId, requesterId);
  return rows.map(row => ({
    id: `band-${row.id}`,
    bandBookingId: row.id,
    isBandBooking: true,
    bandName: row.for_name,
    coachId: null,
    coachName: 'Studio Band',
    instruments: ['Studio Band'],
    dateShort: fmtDateShort(row.date),
    dateLabel: fmtDateShort(row.date),
    timeLabel: `${fmtTime(row.start_time)} – ${fmtTime(row.end_time)}`,
    rated: Number(row.rated) === 1
  }));
};

exports.submit = async (requesterId, body) => {
  const bookingId = Number(body?.bandBookingId);
  if (!Number.isInteger(bookingId) || bookingId < 1) {
    throw httpError(400, 'A valid completed band booking is required.');
  }

  const scores = ['teaching', 'punctuality', 'communication', 'encouragement']
    .map(key => Number(body[key]));
  if (scores.some(score => !Number.isInteger(score) || score < 1 || score > 5)) {
    throw httpError(400, 'Each rating must be between 1 and 5.');
  }

  await ratingModel.ensureTable();
  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const booking = await ratingModel.findCompletedForRequesterForUpdate(
      connection,
      bookingId,
      requesterId
    );
    if (!booking) throw httpError(404, 'Completed band booking not found for this account.');

    const existing = await ratingModel.findByBookingAndRater(
      connection,
      bookingId,
      requesterId
    );
    if (existing) throw httpError(400, 'This band booking has already been rated.');

    const comment = typeof body.comment === 'string' ? body.comment.trim() || null : null;
    await ratingModel.create(connection, {
      bookingId,
      raterId: requesterId,
      scores,
      comment
    });

    await connection.commit();
    transactionStarted = false;
    return { message: 'Studio Band rating submitted.' };
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};