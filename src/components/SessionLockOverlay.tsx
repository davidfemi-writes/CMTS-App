import React, { useCallback, useEffect, useRef, useState } from 'react';
import { reauthenticateWithPopup } from 'firebase/auth';
import { Lock, LogOut, ShieldAlert } from 'lucide-react';
import { AuditActor, recordAuditLog } from '../lib/ctmsService';
import { auth, googleProvider } from '../lib/firebase';

interface SessionLockOverlayProps {
  idleTimeoutMinutes: number;
  userEmail: string;
  displayName: string;
  workspaceId: string;
  actor: AuditActor;
  manualLockSignal: number;
  locked: boolean;
  onLockStateChange: (locked: boolean) => void;
  onSignOut: () => void;
}

export const SessionLockOverlay: React.FC<SessionLockOverlayProps> = ({
  idleTimeoutMinutes,
  userEmail,
  displayName,
  workspaceId,
  actor,
  manualLockSignal,
  locked,
  onLockStateChange,
  onSignOut,
}) => {
  const lastActivityRef = useRef<number>(Date.now());
  const loggedCurrentLockRef = useRef<boolean>(false);
  const lastManualSignalRef = useRef<number>(manualLockSignal);
  const [warningSeconds, setWarningSeconds] = useState<number | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const triggerLock = useCallback(
    (reason: 'idle_timeout' | 'manual') => {
      onLockStateChange(true);
      setWarningSeconds(null);
      setUnlockError(null);
      if (!loggedCurrentLockRef.current) {
        loggedCurrentLockRef.current = true;
        void recordAuditLog(workspaceId, actor, {
          module: 'Compliance & DOA',
          action: 'LOCK',
          entityType: 'UserSession',
          entityId: actor.uid,
          summary:
            reason === 'manual'
              ? `${actor.displayName} manually locked clinical session.`
              : `Clinical session auto-locked after ${idleTimeoutMinutes} minute(s) of inactivity per HIPAA idle timeout.`,
          signatureMeaning: 'HIPAA Session Timeout Enforcement',
        }).catch(() => {
          // Ignore audit failures while locking UI
        });
      }
    },
    [workspaceId, actor, idleTimeoutMinutes, onLockStateChange]
  );

  // Respond to manual lock button in shell
  useEffect(() => {
    if (manualLockSignal !== lastManualSignalRef.current) {
      lastManualSignalRef.current = manualLockSignal;
      if (manualLockSignal > 0 && !locked) {
        triggerLock('manual');
      }
    }
  }, [manualLockSignal, locked, triggerLock]);

  // Activity listener & idle countdown
  useEffect(() => {
    if (locked) return;

    const markActive = () => {
      const now = Date.now();
      if (now - lastActivityRef.current > 1000) {
        lastActivityRef.current = now;
        setWarningSeconds((prev) => (prev !== null ? null : prev));
      }
    };

    const events: (keyof WindowEventMap)[] = [
      'mousemove',
      'keydown',
      'mousedown',
      'touchstart',
      'scroll',
    ];
    for (const ev of events) {
      window.addEventListener(ev, markActive, { passive: true });
    }

    const timeoutMs = Math.max(1, idleTimeoutMinutes) * 60_000;
    const warnThresholdMs = Math.min(60_000, Math.floor(timeoutMs * 0.25));

    const timer = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const remaining = timeoutMs - elapsed;
      if (remaining <= 0) {
        triggerLock('idle_timeout');
      } else if (remaining <= warnThresholdMs) {
        setWarningSeconds(Math.ceil(remaining / 1000));
      } else {
        setWarningSeconds(null);
      }
    }, 1000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, markActive);
      }
      window.clearInterval(timer);
    };
  }, [locked, idleTimeoutMinutes, triggerLock]);

  const handleExtendSession = () => {
    lastActivityRef.current = Date.now();
    setWarningSeconds(null);
  };

  const handleUnlock = async () => {
    if (!auth.currentUser) return;
    setUnlocking(true);
    setUnlockError(null);
    try {
      await reauthenticateWithPopup(auth.currentUser, googleProvider);
      lastActivityRef.current = Date.now();
      loggedCurrentLockRef.current = false;
      onLockStateChange(false);
    } catch (error) {
      setUnlockError(
        error instanceof Error
          ? error.message
          : 'Google re-authentication failed. Please try again or sign out.'
      );
    } finally {
      setUnlocking(false);
    }
  };

  if (locked) {
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-900/95 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-lock-title"
      >
        <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 shadow-2xl space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-slate-700" />
            </div>
            <div>
              <h2 id="session-lock-title" className="text-base font-semibold text-slate-900">
                Clinical Session Locked
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Workspace data is hidden per HIPAA Security Rule idle timeout ({idleTimeoutMinutes} min).
              </p>
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs space-y-1">
            <p className="font-medium text-slate-900">{displayName}</p>
            <p className="font-mono-tabular text-slate-600">{userEmail}</p>
          </div>

          {unlockError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              {unlockError}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleUnlock}
              disabled={unlocking}
              className="w-full px-4 py-2.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 transition-colors"
            >
              {unlocking ? 'Verifying Google Identity...' : 'Re-authenticate with Google to Unlock'}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              disabled={unlocking}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out Completely</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (warningSeconds === null) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-40 max-w-sm bg-white border border-amber-300 rounded-lg shadow-lg p-4 space-y-3 no-print"
      role="alert"
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs">
          <p className="font-semibold text-slate-900">Idle Session Warning</p>
          <p className="text-slate-600 mt-0.5">
            Clinical workspace will lock in{' '}
            <strong className="font-mono-tabular text-amber-800">{warningSeconds}s</strong> to safeguard ePHI.
          </p>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => triggerLock('manual')}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
        >
          Lock Now
        </button>
        <button
          type="button"
          onClick={handleExtendSession}
          className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
        >
          Stay Signed In
        </button>
      </div>
    </div>
  );
};
