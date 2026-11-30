import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../../services/api.js';
import { getSession } from '../../../services/auth.js';
import BandBookingRequest from '../../../components/BandBookingRequest.jsx';
import BookingCalendar, { ScheduleRequestModal } from '../../../components/BookingCalendar.jsx';
import './bookSession.css';

const LESSON_FEE     = 500;
const peso           = n => `₱${Number(n).toLocaleString('en-PH')}`;
const INSTRUMENT_CHOICES = ['Guitar', 'Bass', 'Voice', 'Piano', 'Drums'];

const DAYS   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MONTHS = ['January','February','March','April','May','June','July',
                'August','September','October','November','December'];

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

function getWeekDates(offset = 0) {
  const [year, month, day] = getManilaDate().split('-').map(Number);
  const today = new Date(year, month - 1, day, 12);
  today.setDate(today.getDate() + offset * 7);
  const dow = today.getDay();
  const monday = new Date(today);
  monday.setDate(today.getDate() - (dow === 0 ? 6 : dow - 1));
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    dates.push({
      iso:   localIsoDate(d),
      day:   d.getDate(),
      name:  DAYS[d.getDay()],
      month: MONTHS[d.getMonth()],
      year:  d.getFullYear(),
    });
  }
  return dates;
}

const toDate   = iso => iso?.includes('T') ? new Date(iso) : new Date((iso||'') + 'T12:00:00');
const fmtShort = iso => toDate(iso).toLocaleDateString('en-PH', { month:'short', day:'numeric', year:'numeric' });
const toAmPm   = t => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ap = h < 12 ? 'AM' : 'PM';
  const hr = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${hr}:${String(m).padStart(2,'0')} ${ap}`;
};
const timeToMinutes = time => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/* ── Confirm booking overlay ── */
function BookConfirm({ slot, instrument, coach, user, onConfirm, onCancel, loading }) {
  return (
    <div className="bs__overlay" onClick={onCancel}>
      <div className="bs__confirmcard" onClick={e => e.stopPropagation()}>
        <h3 className="bs__confirmcardtitle">Confirm Booking</h3>
        <p className="bs__confirmcardsub">Please review your session details before confirming.</p>

        <div className="bs__confirmcardrows">
          <div className="bs__confirmcardrow"><span>Student</span><b>{user?.name || '—'}</b></div>
          <div className="bs__confirmcardrow"><span>Teacher</span><b>Teacher {coach.name}</b></div>
          <div className="bs__confirmcardrow"><span>Instrument</span><b>{instrument}</b></div>
          <div className="bs__confirmcardrow"><span>Date</span><b>{slot.dateLabel}</b></div>
          <div className="bs__confirmcardrow"><span>Time</span><b>{toAmPm(slot.start)} – {toAmPm(slot.end)}</b></div>
          <div className="bs__confirmcardrow"><span>Duration</span><b>60 minutes</b></div>
          <div className="bs__confirmcardfee"><span>Lesson Fee</span><b>{peso(LESSON_FEE)}</b></div>
        </div>

        <div className="bs__confirmcardnote">
          Pay cash to Teacher {coach.name.split(' ')[0]} after the lesson. Nothing is charged now.
        </div>

        <div className="bs__confirmcardbtns">
          <button className="bs__confirmcardcancel" onClick={onCancel} disabled={loading}>
            Cancel
          </button>
          <button className="bs__confirmcardok" onClick={onConfirm} disabled={loading}>
            {loading ? 'Booking…' : 'Confirm Booking'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Receipt overlay — REMOVED (toast replaces it) ── */

export default function BookSession() {
  const [searchParams] = useSearchParams();
  const user = getSession()?.user;

  const [coaches, setCoaches]           = useState([]);
  const [instrument, setInstrument]     = useState('Guitar');
  const [allSlots, setAllSlots]         = useState([]);
  const [coachBusyIntervals, setCoachBusyIntervals] = useState([]);
  const [busyIntervals, setBusyIntervals] = useState([]);
  const [scheduleRequests, setScheduleRequests] = useState([]);
  const [coachesLoaded, setCoachesLoaded] = useState(false);
  const [loadedSlotsKey, setLoadedSlotsKey] = useState('');
  const [loadedRequestsKey, setLoadedRequestsKey] = useState('');
  const [weekOffset, setWeekOffset]     = useState(0);
  const [confirmSlot, setConfirmSlot]   = useState(null);
  const [requestSlot, setRequestSlot]   = useState(null);
  const [requestCoachId, setRequestCoachId] = useState('');
  const [requestBusy, setRequestBusy]   = useState(false);
  const [loading, setLoading]           = useState(false);
  const [error, setError]               = useState('');
  const [flash, setFlash]               = useState('');
  const [bookingMode, setBookingMode]   = useState(() => searchParams.get('mode') === 'band' ? 'band' : 'solo');
  const bookingRevision = useRef(0);

  const weekDates  = getWeekDates(weekOffset);

  const availableInstruments = INSTRUMENT_CHOICES;

  // All coaches who teach the selected instrument
  const matchedCoaches = useMemo(
    () => coaches.filter(c => c.instruments.includes(instrument)),
    [coaches, instrument]
  );
  const dataKey = `${instrument}:${matchedCoaches.map(c => c.id).join(',')}:${weekOffset}`;
  const slotsLoaded = Boolean(matchedCoaches.length && loadedSlotsKey === dataKey);
  const requestsLoaded = Boolean(matchedCoaches.length && loadedRequestsKey === dataKey);
  const bookingDataLoading = Boolean(matchedCoaches.length && (!slotsLoaded || !requestsLoaded));
  const confirmCoach = coaches.find(c => String(c.id) === String(confirmSlot?.coachId));
  const requestCoach = matchedCoaches.find(c => String(c.id) === String(requestCoachId));
  const isTimeBlocked = (date, start, end, intervals = busyIntervals) =>
    intervals.some(interval =>
      interval.date === date &&
      timeToMinutes(interval.startTime) < timeToMinutes(end) &&
      timeToMinutes(interval.endTime) > timeToMinutes(start)
    );
  const isCoachTimeBlocked = (coachId, date, start, end) =>
    coachBusyIntervals.some(interval =>
      String(interval.coachId) === String(coachId) &&
      interval.date === date &&
      timeToMinutes(interval.startTime) < timeToMinutes(end) &&
      timeToMinutes(interval.endTime) > timeToMinutes(start)
    );

  // Load all coaches once and use their instruments to filter schedules.
  useEffect(() => {
    api.get('/student/book/coaches')
      .then(d => {
        const list = d.coaches || [];
        setCoaches(list);
        setCoachesLoaded(true);
      })
      .catch(e => setError(e.message));
  }, []);

  // Load schedules from every coach who teaches the selected instrument.
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const requestRevision = bookingRevision.current;
      try {
        const currentWeek = new Set(getWeekDates(weekOffset).map(day => day.iso));
        const [coachData, lessonData, activeRequestData] = await Promise.all([
          Promise.all(matchedCoaches.map(async currentCoach => {
            const [dateData, requestData] = await Promise.all([
              api.get(`/student/book/dates?coachId=${currentCoach.id}`),
              api.get(`/student/book/schedule-requests?coachId=${currentCoach.id}`)
            ]);
            const dates = (dateData.dates || []).filter(date => currentWeek.has(date));
            const slotGroups = await Promise.all(dates.map(async date => {
              const result = await api.get(`/student/book/slots?coachId=${currentCoach.id}&date=${date}`);
              return {
                slots: (result.slots || []).map(slot => ({
                  ...slot,
                  coachId: currentCoach.id,
                  coachName: currentCoach.name,
                  instrument,
                  date,
                  dateLabel: fmtShort(date)
                })),
                coachBusyIntervals: (result.coachBusyIntervals || []).map(interval => ({
                  ...interval,
                  coachId: currentCoach.id,
                  coachName: currentCoach.name
                }))
              };
            }));
            return {
              slots: slotGroups.flatMap(group => group.slots),
              coachBusyIntervals: slotGroups.flatMap(group => group.coachBusyIntervals),
              requests: (requestData.requests || []).filter(request => request.instrument === instrument)
            };
          })),
          api.get('/student/lessons?tab=calendar'),
          api.get('/student/book/schedule-requests/active')
        ]);
        if (!active || requestRevision !== bookingRevision.current) return;
        setAllSlots(coachData.flatMap(item => item.slots));
        setCoachBusyIntervals(coachData.flatMap(item => item.coachBusyIntervals));
        setScheduleRequests(coachData.flatMap(item => item.requests));
        const scheduledIntervals = (lessonData.lessons || []).flatMap(lesson => {
          if (!lesson.startsAtLocal || !lesson.endsAtLocal) return [];
          return [{
            date: lesson.startsAtLocal.slice(0, 10),
            startTime: lesson.startsAtLocal.slice(11, 16),
            endTime: lesson.endsAtLocal.slice(11, 16),
            instrument: lesson.instruments?.[0] || '',
            coachName: lesson.coachName,
            kind: 'lesson'
          }];
        });
        const pendingRequestIntervals = (activeRequestData.requests || []).map(request => ({
          date: request.date,
          startTime: request.startTime,
          endTime: request.endTime,
          instrument: request.instrument,
          coachName: request.coachName,
          kind: 'request'
        }));
        setBusyIntervals([...scheduledIntervals, ...pendingRequestIntervals]);
        setLoadedSlotsKey(dataKey);
        setLoadedRequestsKey(dataKey);
      } catch (e) {
        if (!active || requestRevision !== bookingRevision.current) return;
        setAllSlots([]);
        setCoachBusyIntervals([]);
        setScheduleRequests([]);
        setBusyIntervals([]);
        setError(e.message);
        setLoadedSlotsKey(dataKey);
        setLoadedRequestsKey(dataKey);
      }
    };
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    refresh();
    const intervalId = window.setInterval(refreshIfVisible, 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [dataKey, instrument, matchedCoaches, weekOffset]);

  const handleInstrumentPick = ins => {
    if (ins === instrument) return;
    setInstrument(ins);
    setAllSlots([]);
    setCoachBusyIntervals([]);
    setScheduleRequests([]);
    setConfirmSlot(null);
    setRequestSlot(null);
    setRequestCoachId('');
  };

  const handleBook = async () => {
    if (!confirmSlot || !confirmCoach) return;
    setLoading(true); setError('');
    try {
      const [lessonData, activeRequestData] = await Promise.all([
        api.get(`/student/lessons?tab=calendar&_=${Date.now()}`),
        api.get(`/student/book/schedule-requests/active?_=${Date.now()}`)
      ]);
      const scheduledIntervals = (lessonData.lessons || []).flatMap(lesson => {
        if (!lesson.startsAtLocal || !lesson.endsAtLocal) return [];
        return [{
          date: lesson.startsAtLocal.slice(0, 10),
          startTime: lesson.startsAtLocal.slice(11, 16),
          endTime: lesson.endsAtLocal.slice(11, 16),
          instrument: lesson.instruments?.[0] || '',
          coachName: lesson.coachName,
          kind: 'lesson'
        }];
      });
      const pendingRequestIntervals = (activeRequestData.requests || []).map(request => ({
        date: request.date,
        startTime: request.startTime,
        endTime: request.endTime,
        instrument: request.instrument,
        coachName: request.coachName,
        kind: 'request'
      }));
      const currentBusyIntervals = [...scheduledIntervals, ...pendingRequestIntervals];
      setBusyIntervals(currentBusyIntervals);
      if (isTimeBlocked(confirmSlot.date, confirmSlot.start, confirmSlot.end, currentBusyIntervals)) {
        setError('You already have a lesson scheduled during that time. Choose another slot.');
        setConfirmSlot(null);
        return;
      }

      await api.post('/student/book', {
        coachId: confirmCoach.id,
        instrument,
        date:    confirmSlot.date,
        hour:    confirmSlot.hour,
        slotId:  confirmSlot.slotId,
      });
      bookingRevision.current += 1;
      setConfirmSlot(null);
      const bookedStart = timeToMinutes(confirmSlot.start);
      const bookedEnd = timeToMinutes(confirmSlot.end);
      setAllSlots(current => current.filter(slot =>
        slot.date !== confirmSlot.date ||
        timeToMinutes(slot.start) >= bookedEnd ||
        timeToMinutes(slot.end) <= bookedStart
      ));
      setBusyIntervals(current => [...current, {
        date: confirmSlot.date,
        startTime: confirmSlot.start,
        endTime: confirmSlot.end,
        instrument,
        coachName: confirmCoach.name
      }]);
      setFlash('Booked successfully! Check My Lessons for details.');
      setTimeout(() => setFlash(''), 4000);
    } catch (e) { setError(e.message); setConfirmSlot(null); }
    finally { setLoading(false); }
  };

  const handleRequestSchedule = async () => {
    if (!requestSlot || !requestCoach) return;
    const requestEnd = `${String(Number(requestSlot.startTime.slice(0, 2)) + 1).padStart(2, '0')}:00`;
    if (isCoachTimeBlocked(requestCoach.id, requestSlot.date, requestSlot.startTime, requestEnd)) {
      setError(`Teacher ${requestCoach.name} is already booked at that time. Choose another teacher or time.`);
      setRequestSlot(null);
      return;
    }
    if (isTimeBlocked(requestSlot.date, requestSlot.startTime, requestEnd)) {
      setError('You already have a lesson scheduled during that time.');
      setRequestSlot(null);
      return;
    }
    setRequestBusy(true);
    setError('');
    try {
      const result = await api.post('/student/book/schedule-requests', {
        coachId: requestCoach.id,
        instrument,
        ...requestSlot
      });
      setScheduleRequests(current => [result.request, ...current]);
      setRequestSlot(null);
      setRequestCoachId('');
      setFlash('Request sent! Your teacher will review it.');
      setTimeout(() => setFlash(''), 4000);
    } catch (e) {
      setError(e.message);
    } finally {
      setRequestBusy(false);
    }
  };

  const openScheduleRequest = slot => {
    const endTime = `${String(Number(slot.startTime.slice(0, 2)) + 1).padStart(2, '0')}:00`;
    if (isTimeBlocked(slot.date, slot.startTime, endTime)) {
      setError('You already have a lesson scheduled during that time.');
      return;
    }
    setRequestSlot(slot);
    setRequestCoachId(matchedCoaches.length === 1 ? String(matchedCoaches[0].id) : '');
  };

  const openBookingConfirmation = slot => {
    if (isTimeBlocked(slot.date, slot.start, slot.end)) {
      setError('You already have a lesson scheduled during that time.');
      return;
    }
    setConfirmSlot({ ...slot, instrument });
  };

  const switchBookingMode = mode => {
    if (mode === bookingMode) return;
    setBookingMode(mode);
    setConfirmSlot(null);
    setRequestSlot(null);
    setRequestCoachId('');
    setError('');
  };

  const pageHeader = (
    <div className="bs__pagehead">
      <div>
        <h1>Book a Session</h1>
        <p className="bs__sub">Choose a solo lesson or a band booking below. Requests need at least 24 hours&apos; notice.</p>
      </div>
    </div>
  );

  return (
    <div className="bs">
      {pageHeader}

      <div className="bs__booking-switch" role="group" aria-label="Booking type">
        <button
          type="button"
          className={bookingMode === 'solo' ? 'on' : ''}
          aria-pressed={bookingMode === 'solo'}
          onClick={() => switchBookingMode('solo')}>
          Solo lesson
        </button>
        <button
          type="button"
          className={bookingMode === 'band' ? 'on' : ''}
          aria-pressed={bookingMode === 'band'}
          onClick={() => switchBookingMode('band')}>
          Band booking
        </button>
      </div>

      <div hidden={bookingMode !== 'solo'}>
        {error && <p className="bs__alert">{error}</p>}
        {flash && <p className="bs__flash app-toast" role="status" aria-live="polite">{flash}</p>}

        {/* Confirm overlay */}
        {confirmSlot && confirmCoach && (
          <BookConfirm
            slot={confirmSlot}
            instrument={instrument}
            coach={confirmCoach}
            user={user}
            loading={loading}
            onConfirm={handleBook}
            onCancel={() => setConfirmSlot(null)}
          />
        )}
        {requestSlot && matchedCoaches.length > 0 && (
          <ScheduleRequestModal
            request={requestSlot}
            coaches={matchedCoaches}
            coachBusyIntervals={slotsLoaded ? coachBusyIntervals : []}
            coachId={requestCoachId}
            onCoachChange={setRequestCoachId}
            instrument={instrument}
            busy={requestBusy}
            onCancel={() => setRequestSlot(null)}
            onSubmit={handleRequestSchedule}
          />
        )}

        {/* ── Step 1 — Pick an Instrument ── */}
        <div className="bs__stepbox">
          <div className="bs__stephead">
            <div className="bs__stepnum">1</div>
            <div className="bs__steptitleblock">
              <span className="bs__steplabel">Pick an Instrument</span>
              <span className="bs__stepsub">We'll show available schedules from teachers who teach this instrument.</span>
            </div>
          </div>
          <div className="bs__inspills">
            {availableInstruments.map(ins => (
              <button
                key={ins}
                className={`bs__inspill ${instrument === ins ? 'on' : ''}`}
                onClick={() => handleInstrumentPick(ins)}
              >
                {ins}
              </button>
            ))}
          </div>
          {coachesLoaded && matchedCoaches.length === 0 && (
            <p className="bs__no-coach" role="status">
              No coach available for {instrument}
            </p>
          )}
        </div>

        {/* ── Step 2 — Pick a Schedule ── */}
        <div className="bs__stepbox">
          <div className="bs__stephead">
            <div className="bs__stepnum">2</div>
            <div className="bs__steptitleblock">
              <span className="bs__steplabel">Pick a Schedule</span>
              <span className="bs__stepsub">Choose from all available schedules for {instrument}.</span>
            </div>
          </div>

          <BookingCalendar
            weekDates={weekDates}
            weekOffset={weekOffset}
            onShiftWeek={setWeekOffset}
            slots={slotsLoaded ? allSlots : []}
            coachBusyIntervals={slotsLoaded ? coachBusyIntervals : []}
            requests={requestsLoaded ? scheduleRequests : []}
            busyIntervals={busyIntervals}
            canRequest={Boolean(matchedCoaches.length && !bookingDataLoading)}
            canBook={Boolean(matchedCoaches.length && !bookingDataLoading)}
            loading={bookingDataLoading}
            hint=""
            onBook={openBookingConfirmation}
            onRequest={openScheduleRequest}
          />
        </div>
      </div>

      <BandBookingRequest
        requesterRole="student"
        requesterName={user?.name}
        isActive={bookingMode === 'band'}
        weekDates={weekDates}
        weekOffset={weekOffset}
        onShiftWeek={setWeekOffset}
      />
    </div>
  );
}