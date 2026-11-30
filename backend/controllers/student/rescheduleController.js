const rescheduleService = require('../../services/student/rescheduleService');
const wrap = fn => async (req, res, next) => {
  try { res.json({ success: true, ...(await fn(req)) }); } catch (err) { next(err); }
};

exports.getAvailableDates = wrap(async req =>
  rescheduleService.getAvailableDates({
    lessonId: Number(req.params.id),
    studentId: req.user.id
  })
);

exports.submit = wrap(async req => {
  const { date, hour, reason } = req.body;
  if (!date || hour === undefined) throw Object.assign(new Error('date and hour are required.'), { status: 400 });
  return rescheduleService.submit({
    lessonId: Number(req.params.id),
    studentId: req.user.id,
    date, hour: Number(hour), reason
  });
});