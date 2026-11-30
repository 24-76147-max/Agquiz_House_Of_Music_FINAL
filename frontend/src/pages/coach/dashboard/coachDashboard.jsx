import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../services/api.js';
import '../coach.css';
import './coachDashboard.css';

export default function CoachDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/coach/dashboard').then(setData).catch(e => setError(e.message));
  }, []);

  if (error) return <div className="cp"><p className="cp__alert">{error}</p></div>;
  if (!data)  return <div className="cp"><p className="cp__muted">Loading…</p></div>;

  const { coachName, stats, todayLessons, upcomingLessons } = data;
  const firstName = coachName.split(' ')[0];

  return (
    <div className="cp cd">
      <div className="cp__topbar">
        <div>
          <h1>Welcome Back, Coach {firstName}!</h1>
          <p className="cp__sub">Here's your teaching schedule and studio activity.</p>
        </div>
        <button className="cd__managebtn" onClick={() => navigate('/coach/schedule')}>Manage Schedule</button>
      </div>

      {/* Stats */}
      <div className="cd__statslabel">TODAY'S OVERVIEW</div>
      <div className="cp__stats">
        <div className="cp__stat"><div className="cp__statlabel">Today's Lessons</div><div className="cp__statval">{stats.today}</div></div>
        <div className="cp__stat"><div className="cp__statlabel">Upcoming Lessons</div><div className="cp__statval">{stats.upcoming}</div></div>
        <div className="cp__stat"><div className="cp__statlabel">My Students</div><div className="cp__statval">{stats.students}</div></div>
        <div className="cp__stat"><div className="cp__statlabel">Pending Confirmation</div><div className="cp__statval">{stats.pendingConfirm}</div></div>
      </div>

      {/* Today */}
      <div className="cp__section">
        <div className="cp__sechead">
          <div className="cp__seclabel">CURRENT DAY</div>
          <div className="cp__sectitle">Today's Schedule</div>
        </div>
        {todayLessons.length === 0 && <p className="cp__empty">No lessons scheduled for today.</p>}
        {todayLessons.map(l => (
          <div key={l.id} className="cp__row cp__rowhover">
            <div className="cp__datetime"><b>{l.dateLabel}</b><small>{l.timeLabel}</small></div>
            <div className="cp__lesson"><b>{l.instruments[0] || 'Drum'} Lesson</b><small>{l.studentName}</small></div>
            <div className="cp__badges">
              <span className={`cp__badge cp__badge--${l.status === 'completed' ? 'completed' : 'confirmed'}`}>
                {l.status === 'completed' ? 'Completed' : 'Confirmed'}
              </span>
              <span className={`cp__badge cp__badge--${l.paymentStatus}`}>
                {l.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
              </span>
            </div>
            <div className="cp__acts">
              <button className="cp__btn" onClick={() => navigate('/coach/bookings')}>View Details</button>
            </div>
          </div>
        ))}
      </div>

      {/* Upcoming */}
      <div className="cp__section">
        <div className="cp__sechead">
          <div className="cp__seclabel">COMING NEXT</div>
          <div className="cp__sectitle">Upcoming Lessons</div>
        </div>
        {upcomingLessons.length === 0 && <p className="cp__empty">No upcoming lessons.</p>}
        {upcomingLessons.map(l => (
          <div key={l.id} className="cp__row cp__rowhover">
            <div className="cp__datetime"><b>{l.dateLabel}</b><small>{l.timeLabel}</small></div>
            <div className="cp__lesson"><b>{l.instruments[0] || 'Drum'} Lesson</b><small>{l.studentName}</small></div>
            <div className="cp__badges">
              <span className={`cp__badge cp__badge--${l.status === 'scheduled' ? 'confirmed' : l.status}`}>
                {l.status === 'scheduled' ? 'Confirmed' : 'Pending'}
              </span>
              <span className={`cp__badge cp__badge--${l.paymentStatus}`}>
                {l.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
              </span>
            </div>
            <div className="cp__acts">
              <button className="cp__btn" onClick={() => navigate('/coach/bookings')}>View Details</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}