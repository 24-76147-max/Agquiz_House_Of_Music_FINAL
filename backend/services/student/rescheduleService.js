const lessonModel = require('../../models/student/lessonModel');
const rescheduleModel = require('../../models/student/rescheduleModel');
const coachProposalModel = require('../../models/coach/coachRescheduleProposalModel');
const bookService = require('./bookService');
const { isWithinRescheduleCutoff } = require('../../utils/dateTime');
const httpError = (s, m) => Object.assign(new Error(m), { status: s });
const pad = n => String(n).padStart(2, '0');

exports.getAvailableDates = async ({ lessonId, studentId }) => {
  const lesson = await lessonModel.findById(lessonId, studentId);
  if (!lesson) throw httpError(404, 'Lesson not found.');
  if (lesson.status !== 'scheduled') throw httpError(400, 'Only scheduled lessons can be rescheduled.');
  if (isWithinRescheduleCutoff(lesson.starts_at_local)) {
    throw httpError(400, 'Rescheduling is unavailable within 24 hours of the lesson.');
  }
  const availableDates = await bookService.getRescheduleAvailableDates({
    coachId: lesson.coach_id,
    studentId
  });
  return { availableDates };
};

exports.submit = async ({ lessonId, studentId, date, hour, reason }) => {
  const normalizedReason = typeof reason === 'string' ? reason.trim() : '';
  if (!normalizedReason) throw httpError(400, 'Please provide a reason for your reschedule request.');

  const lesson = await lessonModel.findById(lessonId, studentId);
  if (!lesson) throw httpError(404, 'Lesson not found.');
  if (lesson.status !== 'scheduled') throw httpError(400, 'Only scheduled lessons can be rescheduled.');
  if (isWithinRescheduleCutoff(lesson.starts_at_local)) {
    throw httpError(400, 'Rescheduling is unavailable within 24 hours of the lesson.');
  }
  if (await coachProposalModel.findPendingByLesson(lessonId, studentId)) {
    throw httpError(409, 'Please respond to your tutor’s reschedule proposal first.');
  }

  const existing = await rescheduleModel.findByLesson(lessonId);
  if (existing) await rescheduleModel.cancelByLesson(lessonId);

  const newStartsAt = `${date} ${pad(hour)}:00:00`;
  const newEndsAt = `${date} ${pad(hour + 1)}:00:00`;

  const slots = await bookService.getSlots({ coachId: lesson.coach_id, date, studentId, excludeLessonId: lessonId });
  const slotFree = slots.some(s => s.hour === hour);
  if (!slotFree) throw httpError(409, 'That slot is not available for the coach.');

  const id = await rescheduleModel.create({
    lessonId, studentId, coachId: lesson.coach_id,
    newStartsAt, newEndsAt, reason: normalizedReason
  });
  return { rescheduleId: id };
};

// Parent version — no studentId check, looks up lesson by ID only
exports.submitByCoachId = async ({ lessonId, coachId, date, hour, reason }) => {
  const db = require('../../config/db');
  const normalizedReason = typeof reason === 'string' ? reason.trim() : '';
  if (!normalizedReason) throw httpError(400, 'Please provide a reason for your reschedule request.');
  const [rows] = await db.execute(
    `SELECT id, coach_id, student_id, status,
       DATE_FORMAT(starts_at, '%Y-%m-%d %H:%i:%s') AS starts_at_local
     FROM lessons WHERE id=? LIMIT 1`, [lessonId]
  );
  const lesson = rows[0];
  if (!lesson) throw httpError(404, 'Lesson not found.');
  if (lesson.status !== 'scheduled') throw httpError(400, 'Only scheduled lessons can be rescheduled.');
  if (isWithinRescheduleCutoff(lesson.starts_at_local)) {
    throw httpError(400, 'Rescheduling is unavailable within 24 hours of the lesson.');
  }
  if (await coachProposalModel.findPendingByLesson(lessonId, lesson.student_id)) {
    throw httpError(409, 'Please respond to the tutor’s reschedule proposal first.');
  }

  const existing = await rescheduleModel.findByLesson(lessonId);
  if (existing) await rescheduleModel.cancelByLesson(lessonId);

  const newStartsAt = `${date} ${pad(hour)}:00:00`;
  const newEndsAt   = `${date} ${pad(hour + 1)}:00:00`;

  const slots = await bookService.getSlots({ coachId: lesson.coach_id, date, studentId: lesson.student_id, excludeLessonId: lessonId });
  const slotFree = slots.some(s => s.hour === hour);
  if (!slotFree) throw httpError(409, 'That slot is not available for the coach.');

  const id = await rescheduleModel.create({
    lessonId, studentId: lesson.student_id, coachId: lesson.coach_id,
    newStartsAt, newEndsAt, reason: normalizedReason
  });
  return { rescheduleId: id };
};