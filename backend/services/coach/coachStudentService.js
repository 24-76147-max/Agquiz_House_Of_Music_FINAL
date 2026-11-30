const lessonModel = require('../../models/coach/coachLessonModel');

const fmtDate = d => new Date(d).toLocaleDateString('en-PH',
  { month: 'long', day: 'numeric', year: 'numeric' });
const fmtTime = d => new Date(d).toLocaleTimeString('en-PH',
  { hour: '2-digit', minute: '2-digit', hour12: true });

exports.list = async coachId => {
  const rows = await lessonModel.getStudents(coachId);
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    email: r.email,
    nextLessonDate: r.next_lesson_at ? fmtDate(r.next_lesson_at) : null,
    nextLessonTime: r.next_lesson_at
      ? `${fmtTime(r.next_lesson_at)} - ${fmtTime(r.next_lesson_end)}` : null,
    lessonStatus: r.last_status || 'scheduled',
    paymentStatus: r.last_payment || 'unpaid'
  }));
};