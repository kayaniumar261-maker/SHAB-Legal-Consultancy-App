import { tr, useLocale } from '../i18n/locale';
import { LanguageSwitcher } from '../i18n/LanguageSwitcher';

import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';

import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import { shabLogoUrl } from '../constants/branding';
import { getAuthSetupRedirectUrl } from '../services/authRedirectService';
import './Login.css';

export function Login() {
  const interfaceLanguage = useLocale();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      navigate('/', { replace: true });
    }
  }, [user, navigate]);

  if (authLoading) {
    return (
      <div className="login-loading-screen">
        <div className="login-loading-card">
          <p>{tr("Loading...")}</p>
        </div>
      </div>
    );
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) throw signInError;
      navigate('/', { replace: true });
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordReset() {
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError('Enter your email address first.');
      return;
    }
    try {
      setLoading(true);
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: getAuthSetupRedirectUrl(),
      });
      if (resetError) throw resetError;
      setNotice('If this account exists, a secure password-reset email has been sent.');
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : 'Unable to request a password reset.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-language"><LanguageSwitcher /></div>
      <div className="login-card">
        <div className="login-brand">
          <div className="login-logo-shell">
            <img
              className="login-logo"
              src={shabLogoUrl}
              alt="SHAB Legal Consultants FZC"
            />
          </div>

          <p className="login-eyebrow">{tr("SHAB Legal Consultants FZC")}</p>

          <h1>{tr("Secure Practice Management System")}</h1>

          <p className="login-description">{tr("Sign in with your email and password to access your practice dashboard.")}</p>
        </div>

        <p><Link to="/portal">Client portal sign in</Link></p>
        <form className="login-form" onSubmit={handleSubmit}>
          <label className="login-label" htmlFor="email">{tr("Email address")}</label>
          <input dir="ltr"
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="login-input"
            placeholder="name@company.com"
            required
          />

          <label className="login-label" htmlFor="password">{tr("Password")}</label>
          <input dir="ltr"
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="login-input"
            placeholder={tr("Enter your password")}
            required
          />

          {error && (
            <div className="login-error" role="alert">
              {tr(error)}
            </div>
          )}

          {notice && <div className="login-notice" role="status">{tr(notice)}</div>}

          <button type="button" className="login-link-button" onClick={handlePasswordReset} disabled={loading}>{tr("Forgot password?")}</button>

          <button
            type="submit"
            className="login-submit"
            disabled={loading}
          >
            {loading ? tr("Signing in…") : tr("Sign In")}
          </button>
        </form>
      </div>
    </div>
  );
}
