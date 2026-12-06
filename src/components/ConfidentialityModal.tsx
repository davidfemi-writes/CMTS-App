import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AuditActor, recordPrivacyAttestation } from '../lib/ctmsService';
import { PRIVACY_POLICY_VERSION, ROLE_LABELS } from '../types/ctms';

interface ConfidentialityModalProps {
  open: boolean;
  uid: string;
  workspaceId: string;
  workspaceName: string;
  actor: AuditActor;
  onAttested: (attestedIso: string, version: string) => void;
  onSignOut: () => void;
  onError: (message: string) => void;
}

export const ConfidentialityModal: React.FC<ConfidentialityModalProps> = ({
  open,
  uid,
  workspaceId,
  workspaceName,
  actor,
  onAttested,
  onSignOut,
  onError,
}) => {
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreed) return;
    setSubmitting(true);
    try {
      const attestedIso = await recordPrivacyAttestation(uid, workspaceId, actor);
      onAttested(attestedIso, PRIVACY_POLICY_VERSION);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Unable to record confidentiality attestation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confidentiality-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2.5 bg-slate-50/70">
          <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0" />
          <div>
            <h2 id="confidentiality-modal-title" className="text-base font-semibold text-slate-900">
              HIPAA, ICH-GCP &amp; Privacy Confidentiality Attestation
            </h2>
            <p className="text-xs text-slate-500">
              {workspaceName} · Policy v{PRIVACY_POLICY_VERSION}
            </p>
          </div>
        </div>

        <form onSubmit={handleConfirm} className="p-6 space-y-4">
          <div className="text-xs text-slate-700 space-y-2.5 bg-slate-50 border border-slate-200 rounded-md p-4 leading-relaxed">
            <p>
              <strong>Authorized User:</strong> {actor.displayName} ({ROLE_LABELS[actor.role]})
            </p>
            <ul className="list-disc pl-4 space-y-1.5">
              <li>
                <strong>HIPAA Safeguards &amp; Minimum Necessary:</strong> Only coded participant identifiers (such as <span className="font-mono-tabular">SUBJ-###-###</span>) may be recorded. Direct patient identifiers (full legal names, SSNs, street addresses, or full dates of birth) must never be entered into clinical narratives.
              </li>
              <li>
                <strong>ICH-GCP E6 &amp; FDA 21 CFR Part 11:</strong> All creations, updates, electronic signatures, exports, and privacy redactions are permanently attributed to your verified identity in the append-only audit trail.
              </li>
              <li>
                <strong>Site-Scoped Confidentiality &amp; Safe Harbor Exports:</strong> Access is restricted to your assigned site scope, idle sessions lock automatically, and exports apply Safe Harbor redaction unless explicitly authorized.
              </li>
            </ul>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              required
              className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>
              I acknowledge and agree to uphold HIPAA Security &amp; Privacy standards, ICH-GCP E6 data integrity rules, and GDPR participant confidentiality obligations while accessing {workspaceName}.
            </span>
          </label>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onSignOut}
              disabled={submitting}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              Sign Out
            </button>
            <button
              type="submit"
              disabled={!agreed || submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              {submitting ? 'Recording Attestation...' : 'Acknowledge & Enter Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
