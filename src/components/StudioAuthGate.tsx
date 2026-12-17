import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Headphones,
  Info,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { isAuthorizedOwnerEmail, OWNER_EMAIL, OWNER_NAME, SUPPORT_PHONE } from '../defaults';
import { AuthUser, PlatformPublicStatus } from '../types';
import { parseApiJson } from '../utils/apiClient';
import { SupportModal } from './SupportModal';

interface StudioAuthGateProps {
  status: PlatformPublicStatus;
  statusError?: string | null;
  sessionNotice?: string | null;
  onRetryStatus?: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

type AuthMode = 'login' | 'signup' | 'admin_login' | 'admin_claim';

export const StudioAuthGate: React.FC<StudioAuthGateProps> = ({
  status,
  statusError,
  sessionNotice,
  onRetryStatus,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<AuthMode>(() =>
    status.hasUsers === false && status.allowPublicSignup ? 'signup' : 'login'
  );
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);

  const supportPhone = status.supportPhone || SUPPORT_PHONE;
  const isAdminMode = mode === 'admin_login' || mode === 'admin_claim';
  const signupEnabled = statusError ? true : status.allowPublicSignup !== false;

  const switchMode = (next: AuthMode) => {
    setError('');
    setPassword('');
    if (next === 'admin_login' || next === 'admin_claim') {
      setEmail(OWNER_EMAIL);
      setFullName(OWNER_NAME);
    } else if (isAdminMode) {
      setEmail('');
      setFullName('');
    }
    setMode(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const normalizedEmail = isAdminMode
      ? OWNER_EMAIL
      : email.replace(/\s+/g, '').toLowerCase();
    const trimmedName = fullName.trim();
    const trimmedBusiness = businessName.trim();
    setEmail(normalizedEmail);

    if (mode === 'signup') {
      if (trimmedName.length < 2) {
        setError('Please enter your Full Name (at least 2 characters).');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        setError('Please enter a valid Email Address.');
        return;
      }
      if (isAuthorizedOwnerEmail(normalizedEmail)) {
        setError(
          'This email is reserved for the site owner. Use the Owner Admin Console to claim or sign in.'
        );
        return;
      }
      if (password.length < 8 || password.length > 72) {
        setError('Password must be at least 8 characters long.');
        return;
      }
    } else if (mode === 'login') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        setError('Please enter a valid Email Address.');
        return;
      }
      if (!password) {
        setError('Please enter your password.');
        return;
      }
    } else if (mode === 'admin_claim') {
      if (password.length < 8 || password.length > 72) {
        setError('Owner password must be between 8 and 72 characters.');
        return;
      }
    } else if (mode === 'admin_login' && !password) {
      setError('Please enter your owner password or passcode.');
      return;
    }

    setBusy(true);
    try {
      let endpoint = '/api/auth/login';
      let payload: Record<string, string> = { email: normalizedEmail, password };

      if (mode === 'signup') {
        endpoint = '/api/auth/signup';
        payload = {
          fullName: trimmedName,
          businessName: trimmedBusiness,
          email: normalizedEmail,
          password,
        };
      } else if (mode === 'admin_login') {
        endpoint = '/api/admin/login';
        payload = { email: OWNER_EMAIL, password };
      } else if (mode === 'admin_claim') {
        endpoint = '/api/admin/claim';
        payload = { fullName: OWNER_NAME, email: OWNER_EMAIL, password };
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await parseApiJson<{
        token?: string;
        user?: AuthUser;
        error?: string;
        message?: string;
      }>(res);
      if (!res.ok || !body.token || !body.user) {
        throw new Error(
          body.error ||
            body.message ||
            (res.status === 404 || res.status === 405
              ? `Authentication API (${endpoint}) returned HTTP ${res.status}. Make sure the Node server or Netlify Functions backend is deployed.`
              : res.status >= 500
                ? `Server error (${res.status}) during authentication. Check backend server logs or database configuration.`
                : `Authentication failed (HTTP ${res.status}). Please verify your credentials and try again.`)
        );
      }
      onAuthenticated(body.token, body.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach the server. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4">
        {sessionNotice && (
          <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{sessionNotice}</span>
          </div>
        )}

        {statusError && (
          <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{statusError}</span>
            </div>
            {onRetryStatus && (
              <button
                type="button"
                onClick={onRetryStatus}
                className="h-7 px-2.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold inline-flex items-center gap-1 shrink-0 hover:bg-amber-100"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            )}
          </div>
        )}

        {status.platformNotice && (
          <div className="px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{status.platformNotice}</span>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
          {/* Header */}
          <div className="mb-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 text-blue-700">
                {isAdminMode ? (
                  <ShieldCheck className="w-4 h-4" />
                ) : mode === 'signup' ? (
                  <UserPlus className="w-4 h-4" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
                <span className="text-[11px] font-semibold tracking-wider uppercase">
                  {mode === 'admin_claim'
                    ? 'Owner Console First-Time Setup'
                    : mode === 'admin_login'
                      ? 'Super-Admin Portal'
                      : mode === 'signup'
                        ? 'Create Independent Account'
                        : 'Private Workspace Sign In'}
                </span>
              </div>

              {isAdminMode && (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                >
                  <ArrowLeft className="w-3 h-3" />
                  User Login
                </button>
              )}
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-display">
              CardCraft <span className="text-blue-700">Studio</span>
            </h1>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              {isAdminMode
                ? `Restricted exclusively to site owner ${OWNER_NAME} (${OWNER_EMAIL}) to manage registered users, plans, and platform support.`
                : mode === 'signup'
                  ? 'Start with a 1-day (24-hour) free trial of CardCraft Studio ($13/mo or $116/yr thereafter) with private Customers, Batches, and Teacher Intake Portals.'
                  : 'Sign in to access your private ID card studio and customer directory.'}
            </p>
          </div>

          {isAdminMode && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-slate-900 text-white text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-slate-300 font-semibold">
                    Verified Site Owner Only
                  </div>
                  <div className="font-medium truncate">
                    {OWNER_NAME} · {OWNER_EMAIL}
                  </div>
                </div>
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>
              {mode === 'admin_login' && status.hasEnvSuperAdmin && (
                <div className="text-[11px] text-slate-300 pt-1 border-t border-slate-700/80">
                  Use your configured <span className="font-mono text-white">SUPER_ADMIN_PASSCODE</span> server secret (or your claimed owner password).
                </div>
              )}
            </div>
          )}

          {/* Standard User Tabs */}
          {!isAdminMode && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl mb-5">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                disabled={!signupEnabled}
                onClick={() => switchMode('signup')}
                className={`h-8 rounded-lg text-xs font-semibold transition-colors disabled:opacity-45 ${
                  mode === 'signup'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {signupEnabled ? 'Create Account' : 'Signup Closed'}
              </button>
            </div>
          )}

          {status.hasUsers === false && mode === 'signup' && !error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
              No accounts exist on this server yet. Create your private account below to get started.
            </div>
          )}

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-1.5">
              <div>{error}</div>
              {!isAdminMode && isAuthorizedOwnerEmail(email) && (
                <button
                  type="button"
                  onClick={() => switchMode(status.hasSuperAdmin ? 'admin_login' : 'admin_claim')}
                  className="font-semibold text-blue-700 hover:underline block"
                >
                  Open Owner Admin Console &rarr;
                </button>
              )}
              {mode === 'login' && !isAuthorizedOwnerEmail(email) && signupEnabled && (
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-semibold text-blue-700 hover:underline block"
                >
                  Switch to Create Account &rarr;
                </button>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Ananya Verma"
                  className="w-full h-10 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            )}

            {mode === 'admin_claim' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Authorized Owner Name
                </label>
                <input
                  type="text"
                  readOnly
                  value={OWNER_NAME}
                  className="w-full h-10 px-3.5 rounded-lg border border-slate-200 bg-slate-50 text-sm font-medium text-slate-700 cursor-not-allowed focus:outline-none"
                />
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Company / Print Studio Name
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Apex Identity Solutions"
                  className="w-full h-10 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {isAdminMode ? 'Locked Owner Email' : 'Email Address'}{' '}
                <span className="text-red-600">*</span>
              </label>
              <input
                type="email"
                required
                readOnly={isAdminMode}
                maxLength={120}
                autoFocus={mode === 'login'}
                value={isAdminMode ? OWNER_EMAIL : email}
                onChange={(e) => {
                  if (!isAdminMode) {
                    setEmail(e.target.value.replace(/\s+/g, ''));
                  }
                }}
                placeholder="you@company.com"
                className={`w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm focus:outline-none ${
                  isAdminMode
                    ? 'bg-slate-50 font-medium text-slate-700 cursor-not-allowed'
                    : 'bg-white text-slate-900 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600'
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Password{' '}
                {(mode === 'signup' || mode === 'admin_claim') && (
                  <span className="text-slate-400 font-normal">(min 8 characters)</span>
                )}
              </label>
              <input
                type="password"
                required
                minLength={mode === 'signup' || mode === 'admin_claim' ? 8 : 1}
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full h-10 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full h-10 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {busy
                ? 'Please wait...'
                : mode === 'signup'
                  ? 'Create Private Account'
                  : mode === 'admin_claim'
                    ? 'Claim Owner Console'
                    : mode === 'admin_login'
                      ? 'Sign In to Owner Console'
                      : 'Sign In to Dashboard'}
            </button>
          </form>

          {/* Admin Mode Switcher */}
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
            {isAdminMode ? (
              !status.hasSuperAdmin ? (
                <button
                  type="button"
                  onClick={() =>
                    switchMode(mode === 'admin_claim' ? 'admin_login' : 'admin_claim')
                  }
                  className="text-blue-700 hover:underline font-medium"
                >
                  {mode === 'admin_claim'
                    ? 'Already have env admin credentials? Sign in'
                    : 'First time setup? Claim Owner Console'}
                </button>
              ) : (
                <span className="text-slate-400">Protected Super-Admin Session</span>
              )
            ) : (
              <button
                type="button"
                onClick={() =>
                  switchMode(status.hasSuperAdmin ? 'admin_login' : 'admin_claim')
                }
                className="text-slate-500 hover:text-slate-900 font-medium inline-flex items-center gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-blue-700" />
                Owner Admin Console
              </button>
            )}

            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="text-blue-700 hover:underline font-medium inline-flex items-center gap-1"
            >
              <Headphones className="w-3.5 h-3.5" />
              Help &amp; Support
            </button>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-3 text-xs text-slate-500">
            <span>24/7 Support Helpline</span>
            <a
              href={`tel:${supportPhone}`}
              className="font-mono font-semibold text-slate-800 hover:text-blue-700"
            >
              {supportPhone}
            </a>
          </div>
        </div>
      </div>

      <footer className="mt-6 text-center text-[11px] text-slate-500">
        &copy; {new Date().getFullYear()} CardCraft Studio · Multi-Tenant SaaS Platform · All Rights Reserved
      </footer>

      {supportOpen && (
        <SupportModal
          source="login_gate"
          schoolName="Account & Studio Support"
          supportPhone={supportPhone}
          onClose={() => setSupportOpen(false)}
        />
      )}
    </div>
  );
};
