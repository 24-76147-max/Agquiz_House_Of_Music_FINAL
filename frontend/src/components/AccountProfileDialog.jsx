import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { getSession, saveSession } from '../services/auth.js';
import './AccountProfileDialog.css';

export default function AccountProfileDialog({ user, role, onClose, onUpdated }) {
  const [email, setEmail] = useState(user?.email || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving]);

  const updateEmail = event => {
    setEmail(event.target.value);
    setError('');
  };

  const submit = async event => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const session = getSession();
      if (!session?.token) throw new Error('Your session expired. Please log in again.');

      const result = await api.patch('/auth/profile', { email: email.trim() });
      const remember = Boolean(localStorage.getItem('rds_session'));
      saveSession({ token: session.token, user: result.user }, remember);
      onUpdated(result.user);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not update your profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="account-profile__overlay" onClick={() => { if (!saving) onClose(); }}>
      <section
        className="account-profile__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-profile-title"
        onClick={event => event.stopPropagation()}
      >
        <div className="account-profile__heading">
          <div>
            <h2 id="account-profile-title">Profile</h2>
            <p>Update your account email address.</p>
          </div>
          <button type="button" className="account-profile__close" onClick={() => { if (!saving) onClose(); }} aria-label="Close profile" disabled={saving}>×</button>
        </div>
        <form className="account-profile__form" onSubmit={submit}>
          <div className="account-profile__name">
            <span>Name</span>
            <strong>{user?.name || '—'}</strong>
          </div>
          <label>
            Email address
            <input name="email" type="email" value={email} onChange={updateEmail} maxLength="150" required autoFocus />
          </label>
          <div className="account-profile__type">
            Account type <strong>{role === 'parent' ? 'Parent' : 'Student'}</strong>
          </div>
          {error && <p className="account-profile__error" role="alert">{error}</p>}
          <div className="account-profile__actions">
            <button type="button" className="account-profile__button" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="account-profile__button account-profile__button--primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}