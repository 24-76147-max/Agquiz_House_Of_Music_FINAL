import './BookingCalendar.css';

const BASE_HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const pad = value => String(value).padStart(2, '0');
const timeToMinutes = time => {
  const [hours, minutes] = time.slice(0, 5).split(':').map(Number);
  return hours * 60 + minutes;
};
const toAmPm = time => {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? 'AM' : 'PM'}`;
};
const isAtLeastHoursAhead = (date, time, hoursAhead) => {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.slice(0, 5).split(':').map(Number);
  return Date.UTC(year, month - 1, day, hour - 8, minute) - Date.now() >= hoursAhead * 60 * 60 * 1000;
};
const isFutureManilaEndTime = (date, time) => {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.slice(0, 5).split(':').map(Number);
  return Date.UTC(year, month - 1, day, hour - 8, minute) > Date.now();
};

function slotHour(slot) {
  return Number((slot.start || slot.startTime || '').slice(0, 2));
}

export default function BookingCalendar({
  weekDates,
  weekOffset,
  onShiftWeek,
  slots,
  requests,
  bandRequests = [],
  busyIntervals = [],
  coachBusyIntervals = [],
  canRequest,
  maxRequestHour = Number.POSITIVE_INFINITY,
  minimumNoticeHours = 24,
  requestType = 'schedule',
  canBook,
  loading,
  hint,
  showUpdates = true,
  focusSlot = null,
  onBook,
  onRequest
}) {
  const firstDay = weekDates[0];
  const lastDay = weekDates[weekDates.length - 1];
  const monthLabel = firstDay.month === lastDay.month && firstDay.year === lastDay.year
    ? `${firstDay.month} ${firstDay.year}`
    : `${firstDay.month} ${firstDay.day} – ${lastDay.month} ${lastDay.day}, ${lastDay.year}`;
  const hours = [...new Set([
    ...BASE_HOURS,
    ...slots.map(slotHour),
    ...requests.map(request => Number(request.startTime.slice(0, 2))),
    ...coachBusyIntervals.map(interval => Number(interval.startTime.slice(0, 2)))
  ])].sort((a, b) => a - b);
  const updates = requests.filter(request => request.status !== 'pending').slice(0, 3);

  return (
    <section className="bcal" aria-label="Weekly lesson calendar" aria-busy={loading}>
      <div className="bcal__toolbar">
        <button type="button" className="bcal__nav" onClick={() => onShiftWeek(weekOffset - 1)} aria-label="Previous week">‹</button>
        <strong>{monthLabel}</strong>
        <button type="button" className="bcal__nav" onClick={() => onShiftWeek(weekOffset + 1)} aria-label="Next week">›</button>
        <span className={`bcal__loading${loading ? '' : ' bcal__loading--hidden'}`}
          role="status" aria-hidden={!loading}>
          Updating schedule…
        </span>
        <div className="bcal__legend">
          <span><i className="bcal__legenddot bcal__legenddot--available" />Available</span>
          <span><i className="bcal__legenddot bcal__legenddot--pending" />Request pending</span>
        </div>
      </div>

      {showUpdates && updates.length > 0 && (
        <div className="bcal__updates" role="status">
          {updates.map(request => (
            <p key={request.id}>
              {request.requestedFor ? `For ${request.requestedFor}: ` : ''}
              {request.status === 'published'
                ? `Teacher ${request.coachName} published ${request.date} at ${toAmPm(request.startTime)}. Book it from the calendar if it is still available.`
                : request.status === 'declined'
                  ? `Your request for ${request.date} at ${toAmPm(request.startTime)} was declined${request.declineReason ? `: ${request.declineReason}` : '.'}`
                  : `Your requested time on ${request.date} at ${toAmPm(request.startTime)} has been booked.`}
            </p>
          ))}
        </div>
      )}

      <div className="bcal__scroll">
        <div className="bcal__grid">
          <div className="bcal__header">
            <div className="bcal__timehead">TIME</div>
            {weekDates.map(day => (
              <div key={day.iso} className="bcal__dayhead">
                <span>{day.name}</span>
                <strong>{day.day}</strong>
              </div>
            ))}
          </div>
          <div className="bcal__body">
            {hours.map(hour => (
              <div key={hour} className="bcal__row">
                <div className="bcal__time">{toAmPm(`${pad(hour)}:00`)}</div>
                {weekDates.map(day => {
                  const cellSlots = slots.filter(item =>
                    item.date === day.iso &&
                    slotHour(item) === hour &&
                    isAtLeastHoursAhead(item.date, item.start, 24) &&
                    isFutureManilaEndTime(item.date, item.end) &&
                    !busyIntervals.some(interval =>
                      interval.date === item.date &&
                      timeToMinutes(interval.startTime) < timeToMinutes(item.end) &&
                      timeToMinutes(interval.endTime) > timeToMinutes(item.start)
                    )
                  );
                  const blockedInterval = busyIntervals.find(interval =>
                    interval.date === day.iso &&
                    timeToMinutes(interval.startTime) < (hour + 1) * 60 &&
                    timeToMinutes(interval.endTime) > hour * 60 &&
                    isFutureManilaEndTime(interval.date, interval.endTime)
                  );
                  const cellRequests = requests.filter(item =>
                    item.date === day.iso &&
                    Number(item.startTime.slice(0, 2)) === hour &&
                    item.status === 'pending' &&
                    (!blockedInterval || blockedInterval.kind === 'request')
                  );
                  const cellBandRequests = bandRequests.filter(item =>
                    item.date === day.iso &&
                    timeToMinutes(item.startTime) < (hour + 1) * 60 &&
                    timeToMinutes(item.endTime) > hour * 60
                  );
                  const future = isAtLeastHoursAhead(day.iso, `${pad(hour)}:00`, minimumNoticeHours);

                  return (
                    <div key={day.iso} className="bcal__cell">
                      {cellSlots.map(slot => (
                        <button
                          key={`${slot.coachId}-${slot.slotId}`}
                          id={focusSlot &&
                            focusSlot.date === day.iso &&
                            Number(focusSlot.time.slice(0, 2)) === hour &&
                            String(focusSlot.coachId) === String(slot.coachId)
                            ? 'bcal__focused-slot'
                            : undefined}
                          type="button"
                          className={`bcal__slot${focusSlot &&
                            focusSlot.date === day.iso &&
                            Number(focusSlot.time.slice(0, 2)) === hour &&
                            String(focusSlot.coachId) === String(slot.coachId)
                            ? ' bcal__slot--focus'
                            : ''}`}
                          onClick={() => onBook(slot)}
                          disabled={!canBook}>
                          <span>Available · {slot.instrument}</span>
                          <strong>Teacher {slot.coachName}</strong>
                        </button>
                      ))}
                      {cellBandRequests.map(request => (
                        <div key={`band-request-${request.id}`}
                          className={`bcal__pending bcal__pending--band${request.status === 'approved' ? ' bcal__pending--band-approved' : ''}`}>
                          <span>{request.status === 'approved'
                            ? 'Band booking confirmed'
                            : request.status === 'declined'
                              ? 'Band request declined'
                              : request.coachResponses?.allAccepted
                                ? 'Coaches accepted · awaiting admin'
                                : `Coach responses · ${request.coachResponses?.accepted || 0}/${request.coachResponses?.total || '—'}`
                          }</span>
                          <small>{request.requestedFor || 'Band booking'}</small>
                        </div>
                      ))}
                      {cellRequests.map(request => (
                        <div key={`request-${request.id}`} className="bcal__pending"
                          title={`${request.requestedFor} · Teacher ${request.coachName} · ${request.instrument}`}>
                          <span>Pending · Teacher {request.coachName}</span>
                          <small>{request.requestedFor} · {request.instrument}</small>
                        </div>
                      ))}
                      {!cellSlots.length && !cellRequests.length && !cellBandRequests.length && blockedInterval ? (
                        <div
                          className="bcal__blocked"
                          title={`${blockedInterval.kind === 'request' ? 'Overlaps your pending request' : 'Overlaps your booked lesson'}: ${toAmPm(blockedInterval.startTime)} – ${toAmPm(blockedInterval.endTime)}`}>
                          <strong>{blockedInterval.kind === 'request'
                            ? `Request pending · ${blockedInterval.instrument}`
                            : blockedInterval.instrument
                              ? `Booked · ${blockedInterval.instrument}`
                              : 'Booked lesson'}
                          </strong>
                          {blockedInterval.coachName && <small>Teacher {blockedInterval.coachName}</small>}
                        </div>
                      ) : !cellSlots.length &&
                        !cellRequests.length &&
                        !cellBandRequests.length &&
                        canRequest &&
                        hour <= maxRequestHour &&
                        future ? (
                        <button
                          type="button"
                          className="bcal__request"
                          aria-label={`Request a ${requestType} on ${day.name} at ${toAmPm(`${pad(hour)}:00`)}`}
                          onClick={() => onRequest({ date: day.iso, startTime: `${pad(hour)}:00` })}>
                          + Request time
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {!canRequest && hint && <p className="bcal__hint">{hint}</p>}
    </section>
  );
}

export function ScheduleRequestModal({
  request,
  coaches,
  coachBusyIntervals = [],
  coachId,
  onCoachChange,
  instrument,
  requestedFor,
  busy,
  onCancel,
  onSubmit
}) {
  const dateLabel = new Date(`${request.date}T12:00:00`).toLocaleDateString('en-PH', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
  });
  const endHour = Number(request.startTime.slice(0, 2)) + 1;
  const endTime = `${pad(endHour)}:00`;
  const coach = coaches.find(item => String(item.id) === String(coachId));
  const startMinutes = timeToMinutes(request.startTime);
  const endMinutes = startMinutes + 60;
  const coachIsBusy = item => coachBusyIntervals.some(interval =>
    String(interval.coachId) === String(item.id) &&
    interval.date === request.date &&
    timeToMinutes(interval.startTime) < endMinutes &&
    timeToMinutes(interval.endTime) > startMinutes
  );
  const busyCoaches = coaches.filter(coachIsBusy);
  const allCoachesBusy = coaches.length > 0 && busyCoaches.length === coaches.length;

  return (
    <div className="bcal__overlay" onClick={busy ? undefined : onCancel}>
      <section
        className="bcal__modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bcal-request-title"
        onClick={event => event.stopPropagation()}>
        <h2 id="bcal-request-title">Request a schedule</h2>
        {busyCoaches.length > 0 && (
          <p className="bcal__availabilitynotice" role="status">
            {allCoachesBusy
              ? `No teacher is available at this time. ${busyCoaches.map(item => item.name).join(', ')} already have a lesson. Choose another time.`
              : `${busyCoaches.map(item => item.name).join(', ')} already have a lesson at this time and cannot be selected.`}
          </p>
        )}
        <dl className="bcal__details">
          {requestedFor && <div><dt>For</dt><dd>{requestedFor}</dd></div>}
          <div>
            <dt>Teacher</dt>
            <dd>
              {coaches.length > 1 ? (
                <select className="bcal__coachselect" value={coachId} onChange={event => onCoachChange(event.target.value)}>
                  <option value="">Choose a teacher</option>
                  {coaches.map(item => (
                    <option key={item.id} value={String(item.id)} disabled={coachIsBusy(item)}>
                      Teacher {item.name}{coachIsBusy(item) ? ' — already booked' : ''}
                    </option>
                  ))}
                </select>
              ) : coach && coachIsBusy(coach)
                ? `Teacher ${coach.name} — already booked`
                : `Teacher ${coach?.name || '—'}`}
            </dd>
          </div>
          <div><dt>Instrument</dt><dd>{instrument}</dd></div>
          <div><dt>Date</dt><dd>{dateLabel}</dd></div>
          <div><dt>Time</dt><dd>{toAmPm(request.startTime)} – {toAmPm(endTime)}</dd></div>
        </dl>
        <p className="bcal__modalsub">
          If the teacher is available and approves, they'll add this time to their schedule. You can then book it here.
        </p>
        <div className="bcal__modalactions">
          <button type="button" className="bcal__cancel" onClick={onCancel} disabled={busy}>Cancel</button>
          <button
            type="button"
            className="bcal__submit"
            onClick={onSubmit}
            disabled={busy || !coach || coachIsBusy(coach)}>
            {busy ? 'Sending…' : 'Send request'}
          </button>
        </div>
      </section>
    </div>
  );
}