import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { getSession, logout } from '../../services/auth.js';
import CoachNotifications from './notifications/CoachNotifications.jsx';
import './coachlayout.css';

const NAV = [
  { to: 'dashboard', label: 'Dashboard',   icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg> },
  { to: 'schedule',  label: 'My Schedule', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg> },
  { to: 'bookings',  label: 'Bookings',    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg> },
  { to: 'payments',  label: 'Payments',    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg> },
  { to: 'students',  label: 'My Students', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg> },
];

export default function CoachLayout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [dialog, setDialog] = useState(null);
  const user     = getSession()?.user;
  const name     = user?.name || 'Coach';
  const initials = name.split(' ').map(w => w[0]).slice(0,2).join('').toUpperCase();
  const pageLabels = {
    '/coach/dashboard': 'Dashboard',
    '/coach/schedule': 'My Schedule',
    '/coach/students': 'My Students',
    '/coach/bookings': 'Bookings',
    '/coach/payments': 'Payments'
  };
  const pageLabel = Object.entries(pageLabels).find(([path]) => pathname.startsWith(path))?.[1] || "Tutor's Workspace";
  const todayLabel = new Date().toLocaleDateString('en-PH', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila'
  });

  useEffect(() => {
    if (!dialog) return undefined;
    const handleKeyDown = event => {
      if (event.key === 'Escape') setDialog(null);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [dialog]);

  const closeDialog = () => setDialog(null);
  const confirmLogout = () => {
    logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="cl">
      <aside className="cl__side">
        {/* Brand */}
        <div className="cl__brand">
          <img src="/images/RemDrumStudiologo.png" alt="" className="cl__brandimg" onError={e => { e.currentTarget.hidden = true; }} />
          <span className="cl__brandname">
            <span className="cl__rem">Rem</span><span className="cl__drum">Drum</span><span className="cl__studio">Studio</span>
          </span>
        </div>

        <div className="cl__label">TUTOR'S WORKSPACE</div>

        <nav className="cl__nav">
          {NAV.map(({ to, label, icon }) => (
            <NavLink key={to} to={`/coach/${to}`} className={({ isActive }) => `cl__link ${isActive ? 'on' : ''}`}>
              <span className="cl__icon">{icon}</span>{label}
            </NavLink>
          ))}
        </nav>

        <div className="cl__user">
          <button
            type="button"
            className="cl__profile"
            onClick={() => setDialog('profile')}
            aria-haspopup="dialog"
            aria-expanded={dialog === 'profile'}
          >
            <span className="cl__avatar" aria-hidden="true">{initials}</span>
            <span className="cl__userinfo">
              <b>{name}</b>
              <small>Tutor</small>
            </span>
          </button>
          <button type="button" className="cl__logout" onClick={() => setDialog('logout')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
            Log out
          </button>
        </div>
      </aside>

      <div className="cl__main">
        <header className="cl__topbar">
          <div className="cl__topinfo">
            <span className="cl__toppage">{pageLabel}</span>
            <span className="cl__topdate">{todayLabel}</span>
          </div>
          <CoachNotifications />
        </header>
        <Outlet />
      </div>

      {dialog && (
        <div className="cl__overlay" onClick={closeDialog}>
          {dialog === 'profile' ? (
            <section
              className="cl__dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="cl-profile-title"
              onClick={event => event.stopPropagation()}
            >
              <div className="cl__profilehero">
                <span className="cl__profileavatar" aria-hidden="true">{initials}</span>
                <div>
                  <h2 id="cl-profile-title">Profile</h2>
                  <p>Your account information</p>
                </div>
                <button type="button" className="cl__close" onClick={closeDialog} aria-label="Close profile">×</button>
              </div>
              <dl className="cl__details">
                <div><dt>Name</dt><dd>{name}</dd></div>
                <div><dt>Email</dt><dd>{user?.email || '—'}</dd></div>
                <div><dt>Account type</dt><dd>Coach / Tutor</dd></div>
              </dl>
              <div className="cl__dialogactions">
                <button type="button" className="cl__dialogbtn cl__dialogbtn--primary" onClick={closeDialog}>Close</button>
              </div>
            </section>
          ) : (
            <section
              className="cl__dialog cl__logoutdialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="cl-logout-title"
              onClick={event => event.stopPropagation()}
            >
              <h2 id="cl-logout-title">Log out?</h2>
              <p>Are you sure you want to log out?</p>
              <div className="cl__dialogactions">
                <button type="button" className="cl__dialogbtn" onClick={closeDialog}>Cancel</button>
                <button type="button" className="cl__dialogbtn cl__dialogbtn--primary" onClick={confirmLogout}>Log out</button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}