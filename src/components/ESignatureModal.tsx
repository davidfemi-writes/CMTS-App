import React, { useEffect, useState } from 'react';
import { reauthenticateWithPopup } from 'firebase/auth';
import { FileSignature, ShieldCheck, X } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { SCHEMA_LIMITS, SIGNATURE_MEANINGS } from '../types/ctms';

interface ESignatureModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  actionSummary: string;
  defaultMeaning?: string;
  allowedMeanings?: readonly string[];
  requireStrictReAuth: boolean;
  actorName: string;
  actorRoleLabel: string;
  onConfirm: (meta: { signatureMeaning: string; reasonForChange: string }) => Promise<void>;
}

export const ESignatureModal: React.FC<ESignatureModalProps> = ({
  open,
  onClose,
  title,
  actionSummary,
  defaultMeaning,
  allowedMeanings,
  requireStrictReAuth,
  actorName,
  actorRoleLabel,
  onConfirm,
}) => {
  const meanings = allowedMeanings && allowedMeanings.length > 0 ? allowedMeanings : SIGNATURE_MEANINGS;
  const [signatureMeaning, setSignatureMeaning] = useState(
    defaultMeaning || meanings[0]
  );
  const [reasonForChange, setReasonForChange] = useState('');
  const [typedName, setTypedName] = useState('');
  const [attested, setAttested] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSignatureMeaning(defaultMeaning || meanings[0]);
      setReasonForChange('');
      setTypedName('');
      setAttested(false);
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [open, defaultMeaning, meanings]);

  if (!open) return null;

  const expectedName = actorName.trim();
  const nameMatches = typedName.trim().toLowerCase() === expectedName.toLowerCase();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!nameMatches) {
      setErrorMsg(`Typed signer name must match "${expectedName}".`);
      return;
    }
    if (reasonForChange.trim().length < 4) {
      setErrorMsg('Please provide a clear reason for change / attestation (at least 4 characters).');
      return;
    }
    if (!attested) {
      setErrorMsg('You must confirm the 21 CFR Part 11 electronic signature attestation.');
      return;
    }

    setSubmitting(true);
    try {
      if (requireStrictReAuth && auth.currentUser) {
        await reauthenticateWithPopup(auth.currentUser, googleProvider);
      }
      await onConfirm({
        signatureMeaning: signatureMeaning.trim(),
        reasonForChange: reasonForChange.trim(),
      });
      onClose();
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Electronic signature verification failed.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="esign-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSignature className="w-4 h-4 text-blue-700 shrink-0" />
            <div className="min-w-0">
              <h2 id="esign-modal-title" className="text-sm font-semibold text-slate-900 truncate">
                {title}
              </h2>
              <p className="text-[11px] text-slate-500">FDA 21 CFR Part 11 Electronic Signature</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close electronic signature dialog"
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs space-y-1">
            <p className="font-medium text-slate-900">{actionSummary}</p>
            <p className="text-slate-600">
              Signer: <strong className="text-slate-900">{actorName}</strong> · {actorRoleLabel}
              {auth.currentUser?.email ? ` (${auth.currentUser.email})` : ''}
            </p>
          </div>

          {requireStrictReAuth && (
            <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-md flex items-start gap-2 text-xs text-blue-900">
              <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <span>
                Strict Re-Authentication is enabled: confirming this signature will prompt Google identity verification.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Meaning of Signature
            </label>
            <select
              value={signatureMeaning}
              onChange={(e) => setSignatureMeaning(e.target.value)}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
            >
              {meanings.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Reason for Change / Attestation Note
            </label>
            <textarea
              rows={2}
              required
              maxLength={SCHEMA_LIMITS.REASON_MAX}
              value={reasonForChange}
              onChange={(e) => setReasonForChange(e.target.value)}
              placeholder="Document source verification, CAPA review, or authorization basis..."
              className="w-full p-2.5 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Type Full Name to Sign (<span className="font-mono-tabular text-slate-600">{expectedName}</span>)
            </label>
            <input
              type="text"
              required
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              placeholder={expectedName}
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={attested}
              onChange={(e) => setAttested(e.target.checked)}
              required
              className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>
              I certify under FDA 21 CFR Part 11 that this electronic signature is the legally binding equivalent of my handwritten signature.
            </span>
          </label>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !nameMatches || !attested || reasonForChange.trim().length < 4}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Verifying & Signing...' : 'Confirm & Sign'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
