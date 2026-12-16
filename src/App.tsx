/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { EditorStudio } from './components/EditorStudio';
import { StudioAuthGate } from './components/StudioAuthGate';
import { TeacherPortal } from './components/TeacherPortal';
import { StudioAuthStatus } from './types';

function readPortalTokenFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('portal');
  if (token && /^[a-zA-Z0-9_-]{6,64}$/.test(token)) {
    return token;
  }
  return null;
}

export default function App() {
  const [portalToken] = useState<string | null>(() => readPortalTokenFromUrl());
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<StudioAuthStatus | null>(null);

  useEffect(() => {
    // Strictly skip Editor auth check when opened as a Teacher Portal link
    if (portalToken) return;
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((data: StudioAuthStatus) => setAuthStatus(data))
      .catch(() =>
        setAuthStatus({
          mode: 'locked',
          authenticated: false,
          studioName: 'CardCraft Studio',
        })
      );
  }, [portalToken]);

  // Completely isolated Teacher Portal experience
  if (portalToken) {
    return <TeacherPortal shareToken={portalToken} />;
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="text-xs font-medium text-slate-500">Loading CardCraft Studio...</div>
      </div>
    );
  }

  if (!authToken) {
    return (
      <StudioAuthGate
        status={authStatus}
        onAuthenticated={(token, studioName) => {
          setAuthToken(token);
          setAuthStatus((prev) =>
            prev ? { ...prev, mode: 'locked', authenticated: true, studioName } : prev
          );
        }}
      />
    );
  }

  return (
    <EditorStudio
      token={authToken}
      studioName={authStatus.studioName}
      onLockStudio={() => setAuthToken(null)}
      onSessionExpired={() => setAuthToken(null)}
    />
  );
}
