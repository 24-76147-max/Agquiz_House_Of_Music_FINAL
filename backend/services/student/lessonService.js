const lessonModel = require('../../models/student/lessonModel');
const rescheduleModel = require('../../models/student/rescheduleModel');
const proposalModel = require('../../models/coach/coachRescheduleProposalModel');
const db = require('../../config/db');
const { lessonInstruments } = require('../../utils/instruments');
const { isWithinRescheduleCutoff } = require('../../utils/dateTime');
const httpError = (s, m) => Object.assign(new Error(m), { status: s });

const localDate = dateTime => {
  const [year, month, day] = dateTime.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day, 12);
};
const fmtDate = dateTime => localDate(dateTime).toLocaleDateString('en-PH', {
  weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
});
const fmtTime = dateTime => {
  const [hour, minute] = dateTime.slice(11, 16).split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
};
const fmtDateShort = dateTime => localDate(dateTime).toLocaleDateString('en-PH', {
  weekday: 'short', day: 'numeric', month: 'short'
});
const fmtMonth = dateTime => localDate(dateTime).toLocaleDateString('en-PH', { month: 'short' }).toUpperCase();
const fmtDay = dateTime => localDate(dateTime).getDate();

const shape = (r, reschedule = null, requester = 'student') => ({
  id: r.id,
  coachId: r.coach_id,
  coachName: r.coach_name,
  studentName: r.student_name,
  instruments: lessonInstruments(r.lesson_instrument, r.coach_instruments),
  startsAt: r.starts_at,
  startsAtLocal: r.starts_at_local,
  canReschedule: !isWithinRescheduleCutoff(r.starts_at_local),
  endsAt: r.ends_at,
  endsAtLocal: r.ends_at_local,
  status: r.status || 'scheduled',
  paymentStatus: r.payment_status,
  amount: Number(r.amount || 500),
  dateLabel: fmtDate(r.starts_at_local),
  dateShort: fmtDateShort(r.starts_at_local),
  timeLabel: `${fmtTime(r.starts_at_local)} – ${fmtTime(r.ends_at_local)}`,
  monthAbbr: fmtMonth(r.starts_at_local),
  dayNum: fmtDay(r.starts_at_local),
  reschedule: reschedule ? {
    id: reschedule.id,
    newStartsAt: reschedule.new_starts_at_local,
    newEndsAt: reschedule.new_ends_at_local,
    newDateLabel: fmtDate(reschedule.new_starts_at_local),
    newTimeLabel: `${fmtTime(reschedule.new_starts_at_local)} – ${fmtTime(reschedule.new_ends_at_local)}`,
    reason: reschedule.reason,
    status: reschedule.status,
    requester,
    createdAt: reschedule.created_at
  } : null
});

exports.getUpcoming = async studentId => {
  const rows = await lessonModel.getUpcoming(studentId);
  const lessons = await Promise.all(rows.map(async r => {
    const [studentRequest, coachProposal] = await Promise.all([
      rescheduleModel.findByLesson(r.id),
      proposalModel.findPendingByLesson(r.id, studentId)
    ]);
    return coachProposal
      ? shape(r, coachProposal, 'coach')
      : shape(r, studentRequest);
  }));
  return lessons;
};

exports.getUpcomingBandBookings = async studentId => {
  const [rows] = await db.execute(
    `SELECT id, for_name, starts_at, ends_at,
       DATE_FORMAT(starts_at, '%Y-%m-%d %H:%i:%s') AS starts_at_local,
       DATE_FORMAT(ends_at, '%Y-%m-%d %H:%i:%s') AS ends_at_local
     FROM band_bookings
     WHERE requested_by = ? AND status = 'approved' AND starts_at > NOW()
     ORDER BY starts_at ASC`,
    [studentId]
  );
  return rows.map(row => ({
    id: `band-${row.id}`,
    bandBookingId: row.id,
    lessonType: 'band',
    bandName: row.for_name,
    studentName: row.for_name,
    coachName: 'Studio Band',
    instruments: ['Studio Band'],
    startsAt: row.starts_at,
    startsAtLocal: row.starts_at_local,
    endsAt: row.ends_at,
    endsAtLocal: row.ends_at_local,
    status: 'scheduled',
    canReschedule: false,
    dateLabel: fmtDate(row.starts_at_local),
    dateShort: fmtDateShort(row.starts_at_local),
    timeLabel: `${fmtTime(row.starts_at_local)} – ${fmtTime(row.ends_at_local)}`,
    monthAbbr: fmtMonth(row.starts_at_local),
    dayNum: fmtDay(row.starts_at_local)
  }));
};

exports.getScheduled = async studentId => {
  const rows = await lessonModel.getScheduled(studentId);
  return rows.map(r => shape(r));
};

exports.getPast = async studentId => {
  const rows = await lessonModel.getPast(studentId);
  return rows.map(r => shape(r));
};

exports.getById = async (id, studentId) => {
  const r = await lessonModel.findById(id, studentId);
  if (!r) throw httpError(404, 'Lesson not found.');
  const [studentRequest, coachProposal] = await Promise.all([
    rescheduleModel.findByLesson(r.id),
    proposalModel.findPendingByLesson(r.id, studentId)
  ]);
  return coachProposal
    ? shape(r, coachProposal, 'coach')
    : shape(r, studentRequest);
};

exports.respondToCoachProposal = async (lessonId, studentId, decision) => {
  if (!['approve', 'decline'].includes(decision)) {
    throw httpError(400, 'Choose whether to approve or decline the proposed time.');
  }
  const lesson = await lessonModel.findById(lessonId, studentId);
  if (!lesson) throw httpError(404, 'Lesson not found.');
  if (decision === 'approve' && isWithinRescheduleCutoff(lesson.starts_at_local)) {
    throw httpError(400, 'Rescheduling is unavailable within 24 hours of the lesson.');
  }
  return proposalModel.respond(lessonId, studentId, decision);
};