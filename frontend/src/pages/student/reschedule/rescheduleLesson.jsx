import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../services/api.js';
import Staff from '../Staff.jsx';
import '../staff.css';
import './rescheduleLesson.css';

const getManilaDate = () => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date()).map(part => [part.type, part.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const localIsoDate = date =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const getWeekMonthLabel = week => {
  if (!week?.length) return '';
  const firstDate = new Date(`${week[0].iso}T12:00:00`);
  const lastDate = new Date(`${week[week.length - 1].iso}T12:00:00`);
  const firstMonth = firstDate.toLocaleDateString('en-PH', { month: 'long' });
  const lastMonth = lastDate.toLocaleDateString('en-PH', { month: 'long' });
  const firstYear = firstDate.getFullYear();
  const lastYear = lastDate.getFullYear();

  if (firstMonth === lastMonth && firstYear === lastYear) return `${firstMonth} ${firstYear}`;
  if (firstYear === lastYear) return `${firstMonth} – ${lastMonth} ${lastYear}`;
  return `${firstMonth} ${firstYear} – ${lastMonth} ${lastYear}`;
};

const toDayOption = (iso, scheduledDates) => {
  const date = new Date(`${iso}T12:00:00`);
  return {
    iso,
    label: date.toLocaleDateString('en-PH', { weekday: 'short' }),
    day: date.getDate(),
    isPast: iso <= getManilaDate(),
    hasSchedule: scheduledDates.has(iso)
  };
};

function getDays(lastAvailableDate, scheduledDates) {
  const [year, month, day] = getManilaDate().split('-').map(Number);
  const today = new Date(year, month - 1, day, 12);
  const weekStart = new Date(today);
  weekStart.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const endDate = new Date(today);
  endDate.setDate(today.getDate() + 30);

  if (lastAvailableDate) {
    const lastScheduledDate = new Date(`${lastAvailableDate}T12:00:00`);
    if (lastScheduledDate > endDate) endDate.setTime(lastScheduledDate.getTime());
  }
  endDate.setDate(endDate.getDate() + 6 - ((endDate.getDay() + 6) % 7));

  const days = [];
  const currentDate = new Date(weekStart);
  while (currentDate <= endDate) {
    days.push(toDayOption(localIsoDate(currentDate), scheduledDates));
    currentDate.setDate(currentDate.getDate() + 1);
  }
  return days;
}

export default function RescheduleLesson({ audience = 'student' }) {
  const isParent = audience === 'parent';
  const { id } = useParams();
  const navigate = useNavigate();
  const [lesson, setLesson] = useState(null);
  const [days, setDays] = useState([]);
  const [visibleWeekIndex, setVisibleWeekIndex] = useState(0);
  const [selectedDay, setSelectedDay] = useState('');
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [daysLoading, setDaysLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const lessonRequest = isParent
      ? api.get('/parent/lessons').then(data =>
        [...data.upcoming, ...data.completed].find(item => String(item.id) === String(id))
      )
      : api.get(`/student/lessons/${id}`).then(data => data.lesson);
    lessonRequest
      .then(result => {
        if (!result) throw new Error('Lesson not found.');
        setLesson(result);
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id, isParent]);

  useEffect(() => {
    if (!lesson || !lesson.canReschedule || lesson.reschedule) return;
    let active = true;
    api.get(`${isParent ? '/parent' : '/student'}/lessons/${id}/reschedule/dates`)
      .then(d => {
        if (!active) return;
        const availableDates = (d.availableDates || []).filter(date => date > getManilaDate());
        const scheduledDates = new Set(availableDates);
        const lastAvailableDate = availableDates.reduce(
          (latest, date) => date > latest ? date : latest,
          ''
        );
        const upcomingDays = getDays(lastAvailableDate, scheduledDates);
        setDays(upcomingDays);
        setVisibleWeekIndex(0);
        setSelectedDay(upcomingDays.find(date => !date.isPast)?.iso || '');
      })
      .catch(e => {
        if (!active) return;
        setDays([]);
        setError(e.message);
      })
      .finally(() => {
        if (active) setDaysLoading(false);
      });
    return () => { active = false; };
  }, [lesson, isParent]);

  useEffect(() => {
    if (!lesson || !lesson.canReschedule || lesson.reschedule || !selectedDay) return;
    setSlotsLoading(true); setSlots([]); setSelectedSlot(null);
    const slotsUrl = isParent
      ? `/parent/book/slotsByDate?coachId=${lesson.coachId}&date=${selectedDay}&childName=${encodeURIComponent(lesson.studentName)}`
      : `/student/book/slots?coachId=${lesson.coachId}&date=${selectedDay}`;
    api.get(slotsUrl)
      .then(d => {
        const availableSlots = d.slots || [];
        setSlots(availableSlots);
        if (availableSlots.length > 0) {
          setDays(currentDays => currentDays.map(day =>
            day.iso === selectedDay && !day.hasSchedule
              ? { ...day, hasSchedule: true }
              : day
          ));
        }
      })
      .catch(e => { setSlots([]); setError(e.message); })
      .finally(() => setSlotsLoading(false));
  }, [isParent, lesson?.coachId, lesson?.studentName, selectedDay]);

  const handleSubmit = async () => {
    if (!selectedSlot) return;
    if (!reason.trim()) {
      setError('Please provide a reason for your reschedule request.');
      return;
    }
    setSubmitting(true); setError('');
    try {
      await api.post(
        `${isParent ? '/parent' : '/student'}/lessons/${id}/reschedule`,
        { date: selectedDay, hour: selectedSlot.hour, reason }
      );
      setSuccess('Your reschedule request has been sent to your teacher!');
      setLesson(prev => prev ? { ...prev, reschedule: { status: 'pending', newDateLabel: selectedDay, newTimeLabel: `${selectedSlot.start} – ${selectedSlot.end}`, createdAt: new Date().toISOString() } } : prev);
    } catch (e) { setError(e.message); }
    finally { setSubmitting(false); }
  };

  const weeks = [];
  for (let index = 0; index < days.length; index += 7) {
    weeks.push(days.slice(index, index + 7));
  }
  const monthLabel = getWeekMonthLabel(weeks[visibleWeekIndex]);
  const handleCalendarScroll = event => {
    const { clientWidth, scrollLeft } = event.currentTarget;
    if (!clientWidth) return;
    const nextIndex = Math.round(scrollLeft / clientWidth);
    setVisibleWeekIndex(Math.max(0, Math.min(nextIndex, weeks.length - 1)));
  };

  if (loading) return <div className="rs"><p className="rs__muted">Loading…</p></div>;
  if (!lesson) return <div className="rs"><p className="rs__alert">{error || 'Lesson not found.'}</p></div>;

  const coachName = lesson.coachName?.trim() || (lesson.coachId ? `Coach #${lesson.coachId}` : 'Coach');

  return (
    <div className="rs">
      <div className="rs__header">
        <div>
          <h1>Ask to Reschedule</h1>
          <p className="rs__breadcrumb">
            My Lessons / {isParent ? `${lesson.studentName} / ` : ''}
            {lesson.instruments[0] || 'Drum'} Lesson / Reschedule Request
          </p>
        </div>
        
      </div>
      <Staff />

      {error && <p className="rs__alert">{error}</p>}

      {/* Pending banner */}
      {(lesson.reschedule || success) && (
        <div className="rs__banner">
          <div>
            <b>Your request has been sent to Teacher {coachName.split(' ')[0]}!</b>
            <div className="rs__bannermeta">
              {lesson.reschedule?.createdAt && <>Sent: {new Date(lesson.reschedule.createdAt).toLocaleDateString('en-PH', { day: 'numeric', month: 'long', year: 'numeric' })} · </>}
              Waiting for your tutor's response.
            </div>
          </div>
          <span className="rs__pendingbadge">Pending Confirmation</span>
        </div>
      )}

      {/* Original lesson */}
      <div className="rs__card">
        <div className="rs__cardhead"><b>Original Lesson</b><span className="rs__stillbooked">Still Booked</span></div>
        <div className="rs__cardgrid">
          {isParent && <div><span>Child:</span><b>{lesson.studentName}</b></div>}
          <div><span>Lesson:</span><b>{lesson.instruments[0] || 'Drum'} Lesson</b></div>
          <div><span>Teacher:</span><b>{coachName}</b></div>
          <div><span>Date:</span><b>{lesson.dateLabel}</b></div>
          <div><span>Time:</span><b>{lesson.timeLabel}</b></div>
        </div>
      </div>

      {!lesson.canReschedule && !lesson.reschedule && (
        <p className="rs__alert">Rescheduling closes 24 hours before the lesson.</p>
      )}
      {lesson.canReschedule && !lesson.reschedule && (
        <p className="rs__muted">
          Choose a posted time and provide a reason. Your current lesson stays booked until your teacher responds.
        </p>
      )}

      {/* New slot selection or requested replacement */}
      {lesson.reschedule ? (
        <div className="rs__card">
          <div className="rs__cardhead"><b>Requested Replacement</b></div>
          <div className="rs__held">
            <div>
              <b>{lesson.reschedule.newDateLabel}</b>
              <div>{lesson.reschedule.newTimeLabel}</div>
            </div>
            <span className="rs__heldbadge">Held</span>
          </div>
          <p className="rs__heldnote">This slot is held for your request and cannot be booked by another student.</p>
        </div>
      ) : lesson.canReschedule ? (
        <div className="rs__card">
          <div className="rs__cardhead">
            <b>Pick a New Time</b>
            <span className="rs__month">{monthLabel}</span>
          </div>
          <div className="rs__days" role="group" aria-label="Available future dates" aria-busy={daysLoading} onScroll={handleCalendarScroll}>
            {daysLoading && <p className="rs__muted">Loading dates…</p>}
            {!daysLoading && weeks.map(week => (
              <div className="rs__week" key={week[0].iso}>
                {week.map(d => (
                  <button
                    key={d.iso}
                    type="button"
                    className={`rs__day ${d.iso === selectedDay ? 'on' : ''}`}
                    aria-label={`${d.label} ${d.day}${d.hasSchedule ? ', teacher has posted a schedule' : ''}`}
                    aria-pressed={d.iso === selectedDay}
                    disabled={d.isPast}
                    onClick={() => setSelectedDay(d.iso)}>
                    <span>{d.label}</span><span>{d.day}</span>
                    {d.hasSchedule && <i className="rs__scheduleDot" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            ))}
            {!daysLoading && !error && days.length === 0 && (
              <p className="rs__muted">No upcoming dates with available lesson times.</p>
            )}
          </div>
          <div className="rs__slots">
            {slotsLoading && <p className="rs__muted">Loading slots…</p>}
            {!slotsLoading && slots.length === 0 && <p className="rs__muted">No available slots on this day.</p>}
            {slots.map(s => (
              <div key={s.hour} className={`rs__slot ${selectedSlot?.hour === s.hour ? 'on' : ''}`} onClick={() => setSelectedSlot(s)}>
                <span className={`rs__radio ${selectedSlot?.hour === s.hour ? 'on' : ''}`} />
                <div>
                  <div className="rs__slotdate">{new Date(selectedDay + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
                  <div className="rs__slottime">{s.start} - {s.end} · 60 mins</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Reason */}
      {(lesson.canReschedule || lesson.reschedule) && (
        <div className="rs__card">
          <div className="rs__cardhead"><b>Reason for Reschedule (required)</b></div>
          <textarea className="rs__reason" rows={4} value={reason} onChange={e => setReason(e.target.value)} placeholder="Tell your teacher why you need to reschedule…" required />
        </div>
      )}

      {/* Nav buttons */}
      <div className="rs__nav">
        <button
          className={`rs__navbtn${isParent ? ' rs__navbtn--text' : ''}`}
          onClick={() => navigate(isParent ? '/parent/lessons' : '/student/lessons')}>
          {isParent ? 'Back to My Lessons' : '←'}
        </button>
        {!lesson.reschedule && lesson.canReschedule && (
          <button
            className={`rs__navbtn${isParent ? ' rs__navbtn--text' : ''}`}
            onClick={handleSubmit}
            disabled={!selectedSlot || !reason.trim() || submitting}>
            {submitting ? 'Sending…' : isParent ? 'Send reschedule request' : '→'}
          </button>
        )}
      </div>
    </div>
  );
}