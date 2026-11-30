import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../services/api.js';
import './CoachNotifications.css';

export default function CoachNotifications() {
  const navigate = useNavigate();
  const [bellOpen, setBellOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [respondingTo, setRespondingTo] = useState(null);
  const ref = useRef(null);

  const fetchNotifications = useCallback(() => api.get('/coach/notifications')
    .then(data => setNotifications(data.notifications || []))
    .catch(() => setNotifications([{
      id: 'error',
      type: 'empty',
      message: 'Could not load notifications.'
    }])), []);

  useEffect(() => {
    fetchNotifications();
    const handleUpdate = () => fetchNotifications();
    window.addEventListener('coach-notifications-updated', handleUpdate);
    return () => window.removeEventListener('coach-notifications-updated', handleUpdate);
  }, [fetchNotifications]);

  useEffect(() => {
    const handleOutsideClick = event => {
      if (ref.current && !ref.current.contains(event.target)) setBellOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const bellCount = notifications.filter(notification => notification.type !== 'empty').length;
  const toggleBell = () => {
    if (!bellOpen) {
      setLoading(true);
      fetchNotifications().finally(() => setLoading(false));
    }
    setBellOpen(open => !open);
  };

  const respondToBandRequest = async (notification, decision) => {
    if (respondingTo) return;
    const requestId = notification.bandBookingRescheduleId || notification.bandBookingRequestId;
    setRespondingTo(requestId);
    try {
      const endpoint = notification.bandBookingRescheduleId
        ? `/coach/band-booking-reschedules/${requestId}/respond`
        : `/coach/band-bookings/${requestId}/respond`;
      const result = await api.post(
        endpoint,
        { decision }
      );
      setNotifications(current => current.map(item =>
        item.id === notification.id
          ? {
            ...item,
            actionable: false,
            responseStatus: result.response,
            message: notification.bandBookingRescheduleId
              ? `You ${result.response} the proposed band reschedule.`
              : `You ${result.response} the band booking request.`,
            sub: `${item.sub} · ${result.acceptedCount}/${result.requiredCount} coaches accepted`
          }
          : item
      ));
      window.dispatchEvent(new Event('coach-notifications-updated'));
    } catch (error) {
      setNotifications(current => current.map(item =>
        item.id === notification.id ? { ...item, responseError: error.message } : item
      ));
    } finally {
      setRespondingTo(null);
    }
  };

  return (
    <div className="cn__wrap" ref={ref}>
      <button
        className="cn__bell"
        aria-label={bellCount ? `${bellCount} notifications` : 'Notifications'}
        aria-expanded={bellOpen}
        onClick={toggleBell}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#1c2456" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10 21h4" />
        </svg>
        {bellCount > 0 && <span className="cn__dot" />}
      </button>

      {bellOpen && (
        <div className="cn__panel">
          <div className="cn__panelhead">
            <b>Notifications</b>
            {bellCount > 0 && <span className="cn__panelcount">{bellCount}</span>}
          </div>
          {loading && <div className="cn__loading">Loading…</div>}
          {!loading && notifications.length === 0 && (
            <div className="cn__item cn__item--empty">
              <span className="cn__itemicon">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </span>
              <div className="cn__itemtext">No notifications yet.</div>
            </div>
          )}
          {!loading && notifications.map(notification => (
            <div
              key={notification.id}
              className={`cn__item cn__item--${notification.type}`}
              onClick={() => {
                if (!notification.link) return;
                setBellOpen(false);
                navigate(notification.link);
              }}
              style={{ cursor: notification.link ? 'pointer' : 'default' }}>
              <span className="cn__itemicon">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              </span>
              <div>
                <div className="cn__itemtext">{notification.message}</div>
                {notification.sub && <div className="cn__itemsub">{notification.sub}</div>}
                {notification.actionable && (
                  <div className="cn__bandactions" onClick={event => event.stopPropagation()}>
                    {notification.responseError && <small role="alert">{notification.responseError}</small>}
                    <button
                      type="button"
                      disabled={respondingTo === (notification.bandBookingRescheduleId || notification.bandBookingRequestId)}
                      onClick={() => respondToBandRequest(notification, 'accept')}>
                      {respondingTo === (notification.bandBookingRescheduleId || notification.bandBookingRequestId) ? 'Sending…' : 'Accept'}
                    </button>
                    <button
                      type="button"
                      disabled={respondingTo === (notification.bandBookingRescheduleId || notification.bandBookingRequestId)}
                      onClick={() => respondToBandRequest(notification, 'decline')}>
                      Decline
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}