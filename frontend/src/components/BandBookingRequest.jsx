import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import BookingCalendar from './BookingCalendar.jsx';
import './BandBookingRequest.css';

const toAmPm = time => {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
};

const formatDate = date => new Date(`${date}T12:00:00`).toLocaleDateString('en-PH', {
  weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
});

export default function BandBookingRequest({
  requesterRole,
  requesterName = '',
  childName = '',
  isActive = true,
  weekDates,
  weekOffset,
  onShiftWeek
}) {
  const [bandRequests, setBandRequests] = useState([]);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [bookingError, setBookingError] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [respondingToReschedule, setRespondingToReschedule] = useState(null);
  const [endTimeSelection, setEndTimeSelection] = useState('');

  const from = weekDates[0]?.iso;
  const to = weekDates[weekDates.length - 1]?.iso;
  const startTime = selectedRequest?.start || selectedRequest?.startTime || '';
  const endTime = selectedRequest?.end || (startTime
    ? `${String(Number(startTime.slice(0, 2)) + 1).padStart(2, '0')}:00`
    : '');

  useEffect(() => {
    if (!isActive || !from || !to) return undefined;
    let active = true;
    const params = new URLSearchParams({ from, to });
    if (requesterRole === 'parent' && childName.trim()) {
      params.set('childName', childName.trim());
    }
    const refreshBookings = async () => {
      try {
        const response = await api.get(`/${requesterRole}/book/band-bookings?${params.toString()}`);
        if (active) {
          setBandRequests(response.bookings || []);
          setBookingError('');
        }
      } catch (requestError) {
        if (active) setBookingError(requestError.message);
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refreshBookings();
    };
    refreshBookings();
    const intervalId = window.setInterval(refreshWhenVisible, 60_000);
    window.addEventListener('focus', refreshBookings);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshBookings);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [childName, from, isActive, requesterRole, to]);

  useEffect(() => {
    if (!success) return undefined;
    const timeoutId = window.setTimeout(() => setSuccess(''), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [success]);

  useEffect(() => {
    if (!error) return undefined;
    const timeoutId = window.setTimeout(() => setError(''), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [error]);

  const cancelRequest = () => {
    if (!busy) setSelectedRequest(null);
  };

  const respondToReschedule = async (booking, decision) => {
    const proposal = booking.rescheduleProposal;
    if (!proposal || respondingToReschedule) return;
    setError('');
    setSuccess('');
    setRespondingToReschedule(proposal.id);
    try {
      const response = await api.post(
        `/${requesterRole}/band-booking-reschedules/${proposal.id}/respond`,
        { decision }
      );
      setBandRequests(current => current.map(item => {
        if (String(item.id) !== String(booking.id)) return item;
        if (response.status === 'accepted') {
          return {
            ...item,
            date: proposal.date,
            startTime: proposal.start,
            endTime: proposal.end,
            rescheduleProposal: null
          };
        }
        return { ...item, rescheduleProposal: null };
      }));
      setSuccess(response.status === 'accepted'
        ? 'Reschedule confirmed. It is now waiting for final admin approval.'
        : response.status === 'timed_out'
          ? 'The reschedule confirmation deadline passed.'
          : 'Reschedule declined. The original requested time was not changed.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRespondingToReschedule(null);
    }
  };

  const submitRequest = async event => {
    event.preventDefault();
    if (!selectedRequest || busy) return;

    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const requestBody = {
        date: selectedRequest.date,
        start: startTime,
        end: endTimeSelection || endTime,
        childName: childName.trim() || undefined,
        bandName: childName.trim() || requesterName.trim() || 'Band booking'
      };
      const response = await api.post(`/${requesterRole}/band-bookings`, requestBody);
      setBandRequests(current => [...current, {
        id: response.booking?.id || `${selectedRequest.date}-${startTime}-${Date.now()}`,
        date: selectedRequest.date,
        startTime,
        endTime: endTimeSelection || endTime,
        status: response.booking?.status || 'pending',
        requestedFor: childName || requesterName || 'Your account'
      }]);
      setSelectedRequest(null);
      setSuccess('Band request sent. Coaches will review the full time range, then it will go to admin for approval.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bandreq" hidden={!isActive}>
      <div className="bandreq__heading">
        <div>
          <h2>Request a Band Booking</h2>
          <p>Choose any future time range. All active band coaches must accept your request before admin approval. Request at least 48 hours ahead.</p>
        </div>
        <span className="bandreq__pending">Needs approval</span>
      </div>

      {success && <div className="bandreq__successToast app-toast" role="status" aria-live="polite">{success}</div>}
      {error && <div className="bandreq__errorToast app-toast" role="alert" aria-live="assertive">{error}</div>}

      {bandRequests.filter(booking => booking.rescheduleProposal?.status === 'pending_requester').map(booking => {
        const proposal = booking.rescheduleProposal;
        return (
          <div className="bandreq__rescheduleNotice" key={`reschedule-${proposal.id}`}>
            <div>
              <strong>Coach-approved reschedule proposal</strong>
              <p>
                For {booking.requestedFor || 'your band booking'}: {formatDate(proposal.date)}, {toAmPm(proposal.start)}–{toAmPm(proposal.end)}.
                All coaches accepted this same-length session. Confirm to update your request; it will still need final admin approval.
                Confirm at least 24 hours before the lesson.
              </p>
            </div>
            <div className="bandreq__rescheduleActions">
              <button
                type="button"
                className="bandreq__rescheduleDecline"
                disabled={respondingToReschedule === proposal.id}
                onClick={() => respondToReschedule(booking, 'decline')}>
                Decline
              </button>
              <button
                type="button"
                className="bandreq__rescheduleAccept"
                disabled={respondingToReschedule === proposal.id}
                onClick={() => respondToReschedule(booking, 'accept')}>
                {respondingToReschedule === proposal.id ? 'Sending…' : 'Confirm new time'}
              </button>
            </div>
          </div>
        );
      })}

      <BookingCalendar
        weekDates={weekDates}
        weekOffset={weekOffset}
        onShiftWeek={onShiftWeek}
        slots={[]}
        requests={[]}
        bandRequests={bandRequests}
        canRequest={!busy}
        maxRequestHour={16}
        minimumNoticeHours={48}
        requestType="band time"
        canBook={false}
        loading={false}
        showUpdates={false}
        hint=""
        onRequest={request => {
          const startHour = Number(request.startTime.slice(0, 2));
          const end = `${String(startHour + 1).padStart(2, '0')}:00`;
          setSelectedRequest({ ...request, end });
          setEndTimeSelection(end);
          setError('');
        }}
      />
      {bookingError && <p className="bandreq__error" role="alert">{bookingError}</p>}

      {selectedRequest && (
        <div className="bcal__overlay" onClick={cancelRequest}>
          <form
            className="bcal__modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bandreq-modal-title"
            onSubmit={submitRequest}
            onClick={event => event.stopPropagation()}>
            <h2 id="bandreq-modal-title">Request a band time</h2>
            <dl className="bcal__details">
              <div><dt>For</dt><dd>{childName || requesterName || 'Your account'}</dd></div>
              <div><dt>Date</dt><dd>{formatDate(selectedRequest.date)}</dd></div>
              <div><dt>Start</dt><dd>{toAmPm(startTime)}</dd></div>
              <div>
                <dt>End</dt>
                <dd>
                  <select
                    className="bcal__endtime"
                    value={endTimeSelection}
                    onChange={event => setEndTimeSelection(event.target.value)}>
                    {Array.from(
                      { length: 17 - Number(startTime.slice(0, 2)) },
                      (_, index) => Number(startTime.slice(0, 2)) + index + 1
                    ).map(hour => {
                      const time = `${String(hour).padStart(2, '0')}:00`;
                      return <option key={time} value={time}>{toAmPm(time)}</option>;
                    })}
                  </select>
                </dd>
              </div>
            </dl>
            <p className="bcal__modalsub">
              Choose the full session length. All active band coaches must accept; requested time is held while they respond. Send requests at least 48 hours ahead.
            </p>
            <div className="bcal__modalactions">
              <button type="button" className="bcal__cancel" onClick={cancelRequest} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="bcal__submit" disabled={busy}>
                {busy ? 'Sending…' : 'Send request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}