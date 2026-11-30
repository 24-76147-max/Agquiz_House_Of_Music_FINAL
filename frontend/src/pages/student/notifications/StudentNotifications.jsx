import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../../../services/api.js';
import './StudentNotifications.css';

export default function StudentNotifications() {
  const navigate = useNavigate();
  const location = useLocation();
  const isRatePage = location.pathname.startsWith('/student/rate');
  const [bellOpen, setBellOpen] = useState(false);
  const [notifs,   setNotifs]   = useState([]);
  const [rateCount, setRateCount] = useState(0);
  const [loading,  setLoading]  = useState(false);
  const ref = useRef(null);

  // Close on outside click
  useEffect(() => {
    const h = e => { if (ref.current && !ref.current.contains(e.target)) setBellOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  // Fetch counts on mount
  const fetchCounts = useCallback(() => {
    api.get('/student/notifications')
      .then(d => { setNotifs(d.notifications || []); setRateCount(d.unratedCount || 0); })
      .catch(() => {});
  }, []);

  useEffect(() => { fetchCounts(); }, [fetchCounts]);

  // Fetch when bell opened
  useEffect(() => {
    if (!bellOpen) return;
    setLoading(true);
    api.get('/student/notifications')
      .then(d => setNotifs(d.notifications || []))
      .catch(() => setNotifs([{ id:'err', type:'empty', text:'Could not load notifications.' }]))
      .finally(() => setLoading(false));
  }, [bellOpen]);

  const ICONS = {
    lesson:  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
    payment: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>,
    empty:   <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>,
  };

  const bellCount = notifs.filter(n => n.type !== 'empty').length;

  return (
    <div className="sn__wrap" ref={ref}>
      <button
        className="sn__rate"
        onClick={() => isRatePage
          ? navigate(location.state?.from || '/student/dashboard')
          : navigate('/student/rate', { state: { from: location.pathname } })}
        aria-label={isRatePage ? 'Close rating form' : 'Rate your coaches'}
        aria-pressed={isRatePage}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="#f5c842" stroke="#f5c842" strokeWidth="1.5">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
        {isRatePage ? 'Close' : 'Rate'}
        {!isRatePage && rateCount > 0 && <span className="sn__ratebadge">{rateCount}</span>}
      </button>

      {/* Bell button */}
      <button
        className="sn__bell"
        aria-label={bellCount ? `${bellCount} notifications` : 'Notifications'}
        onClick={() => setBellOpen(o => !o)}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#1c2456" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10 21h4"/>
        </svg>
        {bellCount > 0 && <span className="sn__dot" />}
      </button>

      {/* Bell dropdown */}
      {bellOpen && (
        <div className="sn__panel">
          <div className="sn__panelhead">
            <b>Notifications</b>
            {bellCount > 0 && <span className="sn__panelcount">{bellCount}</span>}
          </div>
          {loading && <div className="sn__loading">Loading…</div>}
          {!loading && notifs.map(n => (
            <div
              key={n.id}
              className={`sn__item sn__item--${n.type}`}
              onClick={() => { if (n.link) { setBellOpen(false); navigate(n.link); } }}
              style={{ cursor: n.link ? 'pointer' : 'default' }}
            >
              <span className="sn__itemicon">{ICONS[n.type] || ICONS.empty}</span>
              <div>
                <div className="sn__itemtext">{n.text}</div>
                {n.sub && <div className="sn__itemsub">{n.sub}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}