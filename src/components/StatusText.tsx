import React from 'react';

type Tone = 'nominal' | 'active' | 'warning' | 'critical' | 'neutral';

const POSITIVE_STATES = new Set([
  'Active',
  'Enrolling',
  'Approved',
  'Completed',
  'Completed On Time',
  'Randomized',
  'Signed Off',
  'Resolved',
  'Paid',
  'Disbursed',
  'Signed',
  'Confirmed',
  'Converted',
]);

const ACTIVE_STATES = new Set([
  'Recruiting',
  'Initiated',
  'Enrolled',
  'Submitted',
  'CAPA Active',
  'Scheduled',
  'In Progress',
  'Pre-Qualified',
  'Screen Scheduled',
  'Sent',
  'Medium',
]);

const WARNING_STATES = new Set([
  'Planning',
  'Pending',
  'Pending IRB',
  'Screening',
  'Draft',
  'Under Review',
  'Out of Window',
  'Expiring',
  'On Hold',
  'Open',
  'Findings Open',
  'CAPA Review',
  'In Review',
  'Pending Sign-Off',
  'Re-Consent Required',
  'Reschedule Requested',
  'New Lead',
  'High',
  'Major',
  'Grade 2',
  'Grade 3',
  'Pending Review',
]);

const CRITICAL_STATES = new Set([
  'SAE',
  'Critical',
  'Expired',
  'Missed',
  'Reported to IRB',
  'Screen Failed',
  'Withdrawn',
  'Urgent',
  'Revoked',
  'Ineligible',
  'Voided',
  'Grade 4',
  'Grade 5',
]);

function resolveTone(value: string): Tone {
  if (CRITICAL_STATES.has(value)) return 'critical';
  if (POSITIVE_STATES.has(value)) return 'nominal';
  if (ACTIVE_STATES.has(value)) return 'active';
  if (WARNING_STATES.has(value)) return 'warning';
  return 'neutral';
}

const TONE_STYLES: Record<Tone, { text: string; glyph: string }> = {
  nominal: { text: 'text-emerald-700', glyph: '●' },
  active: { text: 'text-blue-700', glyph: '◐' },
  warning: { text: 'text-amber-700', glyph: '▲' },
  critical: { text: 'text-red-700', glyph: '■' },
  neutral: { text: 'text-slate-600', glyph: '○' },
};

interface StatusTextProps {
  value: string;
  toneOverride?: Tone;
}

export const StatusText: React.FC<StatusTextProps> = ({ value, toneOverride }) => {
  const tone = toneOverride || resolveTone(value);
  const style = TONE_STYLES[tone];

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${style.text}`}>
      <span aria-hidden="true" className="text-[10px] leading-none">
        {style.glyph}
      </span>
      <span>{value}</span>
    </span>
  );
};
