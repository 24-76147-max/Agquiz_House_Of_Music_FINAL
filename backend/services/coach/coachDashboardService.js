const lessonModel = require('../../models/coach/coachLessonModel');
const userModel   = require('../../models/shared/userModel');

exports.get = async coachId => {
  const [stats, today, upcoming, user] = await Promise.all([
    lessonModel.getStats(coachId),
    lessonModel.getToday(coachId),
    lessonModel.getUpcoming(coachId),
    userModel.findById(coachId)
  ]);
  return {
    coachName: user ? `${user.first_name} ${user.last_name}` : 'Coach',
    stats: {
      today:    Number(stats.today || 0),
      upcoming: Number(stats.upcoming || 0),
      students: Number(stats.students || 0),
      pendingConfirm: Number(stats.pending_confirm || 0)
    },
    todayLessons:    today.map(lessonModel.shape),
    upcomingLessons: upcoming.map(lessonModel.shape)
  };
};