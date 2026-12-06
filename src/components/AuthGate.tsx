import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

export const AuthGate: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to complete sign-in.';
      setErrorMsg(msg);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-14 bg-white border-b border-slate-200 px-6 lg:px-10 flex items-center justify-between gap-8">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Meridian CTMS
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600">
          <a href="#modules" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Clinical Modules
          </a>
          <a href="#compliance" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Data Governance
          </a>
        </nav>
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          {loading ? 'Signing in...' : 'Sign In'}
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        <section className="lg:col-span-7">
          <p className="text-xs font-medium text-blue-700 mb-3">
            Sponsor &amp; Investigative Site Operations
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight leading-[1.15] mb-5 max-w-2xl">
            Unified clinical trial management from site initiation to database lock.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
            Coordinate Phase I–IV protocols, site IRB readiness, subject randomization and visit windows, SAE safety reporting, and CRA monitoring reports in a single cloud-persisted workspace.
          </p>

          <div className="flex flex-wrap items-center gap-4 mb-10">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="inline-flex items-center gap-2.5 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <span>{loading ? 'Connecting workspace...' : 'Sign in with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <span className="text-xs text-slate-500 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-slate-400" />
              <span>Verified cloud workspace with role-based access rules</span>
            </span>
          </div>

          {errorMsg && (
            <div className="p-4 border border-red-200 bg-red-50 rounded-md text-sm text-red-800 mb-8">
              {errorMsg}
            </div>
          )}

          <div id="compliance" className="border-t border-slate-200 pt-6 grid grid-cols-3 gap-6 max-w-xl">
            <div>
              <p className="font-mono-tabular text-lg font-semibold text-slate-900">Phase I–IV</p>
              <p className="text-xs text-slate-500 mt-0.5">Multi-center protocol tracking</p>
            </div>
            <div>
              <p className="font-mono-tabular text-lg font-semibold text-slate-900">CTCAE v5</p>
              <p className="text-xs text-slate-500 mt-0.5">AE/SAE &amp; CAPA audit log</p>
            </div>
            <div>
              <p className="font-mono-tabular text-lg font-semibold text-slate-900">eTMF + MVR</p>
              <p className="text-xs text-slate-500 mt-0.5">Regulatory &amp; CRA sign-off</p>
            </div>
          </div>
        </section>

        <section id="modules" className="lg:col-span-5 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          <div className="px-6 py-4">
            <h2 className="text-sm font-semibold text-slate-900">Included Clinical Modules</h2>
          </div>
          <div className="px-6 py-4">
            <p className="text-sm font-medium text-slate-900">01. Trial Portfolio &amp; Investigative Sites</p>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Manage study phases, target accrual, IRB readiness, and site activation across global centers.
            </p>
          </div>
          <div className="px-6 py-4">
            <p className="text-sm font-medium text-slate-900">02. Subject Screening &amp; Visit Windows</p>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Track informed consent, treatment arm randomization, and protocol visit window compliance.
            </p>
          </div>
          <div className="px-6 py-4">
            <p className="text-sm font-medium text-slate-900">03. Safety Events (AE/SAE) &amp; Deviations</p>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Log adverse events with CTCAE grading, seriousness escalation, and protocol deviation CAPA plans.
            </p>
          </div>
          <div className="px-6 py-4">
            <p className="text-sm font-medium text-slate-900">04. Regulatory eTMF &amp; Monitoring Reports</p>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Track Form 1572, IRB expirations, and CRA SQV/SIV/IMV/COV reports with sign-off locks.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
};
