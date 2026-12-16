import React, { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { StudioAuthStatus } from '../types';

interface StudioAuthGateProps {
  status: StudioAuthStatus;
  onAuthenticated: (token: string, studioName: string) => void;
}

export const StudioAuthGate: React.FC<StudioAuthGateProps> = ({
  status,
  onAuthenticated,
}) => {
  const isClaim = status.mode === 'needs_claim';
  const [studioName, setStudioName] = useState(status.studioName || 'CardCraft Studio');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const endpoint = isClaim ? '/api/auth/claim' : '/api/auth/login';
      const payload = isClaim ? { studioName, passcode } : { passcode };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || 'Authentication failed.');
      }
      onAuthenticated(body.token, body.studioName || studioName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unlock studio.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
        <div className="mb-6">
          <div className="flex items-center gap-2 text-blue-700 mb-2">
            {isClaim ? <ShieldCheck className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span className="text-[11px] font-semibold tracking-wider uppercase">
              {isClaim ? 'First-Run Studio Setup' : 'Editor Workspace Locked'}
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-display">
            {isClaim ? 'Claim Your CardCraft Studio' : status.studioName}
          </h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            {isClaim
              ? 'Set a private editor passcode so your ID card templates, client batches, and print exports stay strictly separate from shared teacher links.'
              : 'Enter your editor passcode to manage school batches, design ID cards, and export print sheets.'}
          </p>
        </div>

        {error && (
          <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isClaim && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Studio / Print House Name
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                placeholder="e.g. Apex Identity Press"
                className="w-full h-10 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {isClaim ? 'Create Editor Passcode (min 4 characters)' : 'Editor Passcode'}
            </label>
            <input
              type="password"
              required
              minLength={4}
              maxLength={64}
              autoFocus
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter passcode"
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full h-10 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {busy
              ? 'Verifying...'
              : isClaim
                ? 'Claim & Open Editor Studio'
                : 'Unlock Editor Studio'}
          </button>
        </form>
      </div>

      <footer className="mt-6 text-center text-[11px] text-slate-500">
        © {new Date().getFullYear()} {status.studioName || 'CardCraft Studio'} · Commercial Identity
        Card Production Platform · All Rights Reserved
      </footer>
    </div>
  );
};
