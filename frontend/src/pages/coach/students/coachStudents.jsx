import { useEffect, useState } from 'react';
import { api } from '../../../services/api.js';
import '../coach.css';
import './coachStudents.css';

export default function CoachStudents() {
  const [students, setStudents] = useState([]);
  const [search, setSearch]     = useState('');
  const [filter, setFilter]     = useState('All Students');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(true);
  const [selectedStudent, setSelectedStudent] = useState(null);

  useEffect(() => {
    api.get('/coach/students')
      .then(d => setStudents(d.students))
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const initials = name => name.split(' ').map(w => w[0]).slice(0,2).join('').toUpperCase();

  const filtered = students.filter(s => {
    const matchSearch = s.name.toLowerCase().includes(search.toLowerCase()) ||
                        s.email.toLowerCase().includes(search.toLowerCase());
    const matchFilter = filter === 'All Students' ||
      (filter === 'Active' && s.lessonStatus === 'scheduled') ||
      (filter === 'Completed' && s.lessonStatus === 'completed');
    return matchSearch && matchFilter;
  });

  if (error) return <div className="cp"><p className="cp__alert">{error}</p></div>;

  return (
    <div className="cp cst">
      <h1>My Students</h1>
      <p className="cp__sub">Only students assigned to your lessons are shown.</p>

      <div className="cst__toolbar">
        <input className="cst__search" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="cst__filter" value={filter} onChange={e => setFilter(e.target.value)}>
          {['All Students','Active','Completed'].map(o => <option key={o}>{o}</option>)}
        </select>
      </div>

      <div className="cp__section cst__section">
        <div className="cp__row cst__row cst__thead">
          <span>STUDENT</span><span>NEXT LESSON</span><span>STATUS</span><span></span>
        </div>
        {loading && <p className="cp__muted" style={{padding:'20px'}}>Loading…</p>}
        {!loading && filtered.length === 0 && <p className="cp__empty">No students found.</p>}
        {filtered.map(s => (
          <div key={s.id} className="cp__row cp__rowhover cst__row">
            <div className="cst__student">
              <div className="cst__avatar">{initials(s.name)}</div>
              <div>
                <b>{s.name}</b>
                <small>{s.email}</small>
              </div>
            </div>
            <div className="cp__datetime">
              {s.nextLessonDate
                ? <><b>{s.nextLessonDate}</b><small>{s.nextLessonTime}</small></>
                : <small>No upcoming lesson</small>}
            </div>
            <div className="cp__badges cst__badges">
              <span className={`cp__badge cp__badge--${s.lessonStatus === 'scheduled' ? 'confirmed' : 'completed'}`}>
                {s.lessonStatus === 'scheduled' ? 'Active' : 'Completed'}
              </span>
              <span className={`cp__badge cp__badge--${s.paymentStatus}`}>
                {s.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
              </span>
            </div>
            <div className="cp__acts">
              <button type="button" className="cp__btn" onClick={() => setSelectedStudent(s)}>
                View Student
              </button>
            </div>
          </div>
        ))}
      </div>

      {selectedStudent && (
        <div className="cst__overlay" onClick={() => setSelectedStudent(null)}>
          <section
            className="cst__dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cst-dialog-title"
            onClick={event => event.stopPropagation()}>
            <div className="cst__dialoghead">
              <div>
                <h2 id="cst-dialog-title">Student details</h2>
                <p>{selectedStudent.name}</p>
              </div>
              <button type="button" className="cst__close" onClick={() => setSelectedStudent(null)} aria-label="Close student details">
                ×
              </button>
            </div>
            <dl className="cst__details">
              <div><dt>Email</dt><dd>{selectedStudent.email}</dd></div>
              <div>
                <dt>Next lesson</dt>
                <dd>
                  {selectedStudent.nextLessonDate
                    ? `${selectedStudent.nextLessonDate} · ${selectedStudent.nextLessonTime}`
                    : 'No upcoming lesson'}
                </dd>
              </div>
              <div>
                <dt>Lesson status</dt>
                <dd>{selectedStudent.lessonStatus === 'scheduled' ? 'Active' : 'Completed'}</dd>
              </div>
              <div>
                <dt>Payment status</dt>
                <dd>{selectedStudent.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}</dd>
              </div>
            </dl>
          </section>
        </div>
      )}
    </div>
  );
}