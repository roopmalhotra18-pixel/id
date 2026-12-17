/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { EditorStudio } from './components/EditorStudio';
import { StudioAuthGate } from './components/StudioAuthGate';
import { TeacherPortal } from './components/TeacherPortal';
import { isAuthorizedOwnerEmail, SUPPORT_PHONE } from './defaults';
import { AuthUser, PlatformPublicStatus, PlatformSettings } from './types';
import { parseApiJson } from './utils/apiClient';

function readPortalTokenFromUrl(): string | null {
  const clean = (raw: string | null | undefined): string | null => {
    if (!raw) return null;
    const trimmed = raw.trim().replace(/[.,;)\/]+$/, '');
    return /^[a-zA-Z0-9_-]{6,64}$/.test(trimmed) ? trimmed : null;
  };

  const params = new URLSearchParams(window.location.search);
  const queryToken = clean(params.get('portal'));
  if (queryToken) return queryToken;

  const pathMatch = window.location.pathname.match(/^\/portal\/([^/?#]+)/i);
  if (pathMatch) {
    const pathToken = clean(decodeURIComponent(pathMatch[1]));
    if (pathToken) return pathToken;
  }

  return null;
}

export default function App() {
  const [portalToken] = useState<string | null>(() => readPortalTokenFromUrl());
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [platformStatus, setPlatformStatus] = useState<PlatformPublicStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const loadPlatformStatus = useCallback(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);
    setStatusError(null);
    fetch('/api/auth/status', { signal: controller.signal })
      .then(async (r) => {
        const data = await parseApiJson<PlatformPublicStatus & { error?: string }>(r);
        if (!r.ok || typeof data?.allowPublicSignup !== 'boolean') {
          throw new Error(data?.error || 'Unable to verify server status.');
        }
        setStatusError(null);
        setPlatformStatus(data);
      })
      .catch(() => {
        setStatusError(
          'Server status check timed out or failed. You can still sign up or sign in below.'
        );
        setPlatformStatus((prev) =>
          prev
            ? { ...prev, allowPublicSignup: true }
            : {
                allowPublicSignup: true,
                hasSuperAdmin: false,
                hasEnvSuperAdmin: false,
                hasUsers: false,
                supportPhone: SUPPORT_PHONE,
                platformNotice: '',
              }
        );
      })
      .finally(() => {
        window.clearTimeout(timer);
      });
  }, []);

  useEffect(() => {
    // Strictly skip auth status check when opened as an isolated Teacher Portal link
    if (portalToken) return;
    loadPlatformStatus();
  }, [portalToken, loadPlatformStatus]);

  const handleLogout = useCallback(async () => {
    const tok = authToken;
    setAuthToken(null);
    setCurrentUser(null);
    setSessionNotice(null);
    if (tok) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tok}` },
        });
      } catch {
        // ignore network error on logout
      }
    }
    loadPlatformStatus();
  }, [authToken, loadPlatformStatus]);

  const handleSessionExpired = useCallback(() => {
    setAuthToken(null);
    setCurrentUser(null);
    setSessionNotice(
      'Your session could not be verified (401). Please sign in again—if you host on Netlify or serverless, ensure DATABASE_URL and SESSION_SECRET are configured.'
    );
    loadPlatformStatus();
  }, [loadPlatformStatus]);

  // Completely isolated Teacher Portal experience
  if (portalToken) {
    return <TeacherPortal shareToken={portalToken} />;
  }

  if (!platformStatus) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="text-xs font-medium text-slate-500">Loading CardCraft Studio...</div>
      </div>
    );
  }

  if (!authToken || !currentUser) {
    return (
      <StudioAuthGate
        status={platformStatus}
        statusError={statusError}
        sessionNotice={sessionNotice}
        onRetryStatus={loadPlatformStatus}
        onAuthenticated={(token, user) => {
          setSessionNotice(null);
          setAuthToken(token);
          setCurrentUser(user);
        }}
      />
    );
  }

  if (currentUser.role === 'super_admin' && isAuthorizedOwnerEmail(currentUser.email)) {
    return (
      <AdminDashboard
        token={authToken}
        adminUser={currentUser}
        onSettingsUpdated={(updated: PlatformSettings) => {
          setPlatformStatus((prev) =>
            prev
              ? {
                  ...prev,
                  allowPublicSignup: updated.allowPublicSignup,
                  supportPhone: updated.supportPhone,
                  platformNotice: updated.platformNotice,
                }
              : prev
          );
        }}
        onLogout={handleLogout}
        onSessionExpired={handleSessionExpired}
      />
    );
  }

  return (
    <EditorStudio
      token={authToken}
      user={currentUser}
      supportPhone={platformStatus.supportPhone || SUPPORT_PHONE}
      platformNotice={platformStatus.platformNotice || ''}
      onUserUpdated={setCurrentUser}
      onLogout={handleLogout}
      onSessionExpired={handleSessionExpired}
    />
  );
}
