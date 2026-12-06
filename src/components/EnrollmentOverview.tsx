import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  computeLinearRegression,
  computeLinearTrend,
  downloadCsv,
  downloadJson,
  downloadMultiSectionCsv,
  shiftYearMonth,
} from '../lib/csvExport';
import { ClinicalSite, Subject, SubjectVisit, Trial, TrialPhase } from '../types/ctms';
import { ExportMenu } from './ExportMenu';
import { MacroRegion, parseSiteGeography, RegionalHeatMap } from './RegionalHeatMap';
import { StatusText } from './StatusText';

const TRIAL_PHASES: TrialPhase[] = ['Phase I', 'Phase II', 'Phase III', 'Phase IV'];

function getQuarterKey(dateStr: string): string | null {
  if (!dateStr || dateStr.length < 7) return null;
  const year = Number(dateStr.slice(0, 4));
  const month = Number(dateStr.slice(5, 7));
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return null;
  const quarter = Math.ceil(month / 3);
  return `${year}-Q${quarter}`;
}

function getQuarterDateBounds(quarterKey: string): { start: string; end: string } {
  const [yearStr, qStr] = quarterKey.split('-Q');
  const year = Number(yearStr);
  const q = Number(qStr);
  if (!Number.isFinite(year) || !Number.isFinite(q) || q < 1 || q > 4) {
    return { start: '', end: '' };
  }
  const startMonth = (q - 1) * 3 + 1;
  const endMonth = q * 3;
  const lastDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();
  return {
    start: `${year}-${String(startMonth).padStart(2, '0')}-01`,
    end: `${year}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

function formatQuarterLabel(quarterKey: string): string {
  const [yearStr, qStr] = quarterKey.split('-Q');
  const labels: Record<string, string> = {
    '1': 'Q1 (Jan–Mar)',
    '2': 'Q2 (Apr–Jun)',
    '3': 'Q3 (Jul–Sep)',
    '4': 'Q4 (Oct–Dec)',
  };
  return `${yearStr} ${labels[qStr] || `Q${qStr}`}`;
}

interface EnrollmentOverviewProps {
  trials: Trial[];
  sites: ClinicalSite[];
  subjects: Subject[];
  visits: SubjectVisit[];
  loading: boolean;
  selectedTrialId: string;
  onSelectTrialId: (trialId: string) => void;
  onNavigateSites?: (trialId: string) => void;
  onNavigateSubjects: (trialId: string) => void;
  onNavigatePortfolio: () => void;
}

interface ChartTooltipProps {
  active?: boolean;
  label?: string;
  payload?: Array<{
    name?: string;
    value?: number | string | null;
    color?: string;
    payload?: {
      isForecast?: boolean;
    };
  }>;
  suffix?: string;
}

const ClinicalTooltip: React.FC<ChartTooltipProps> = ({ active, label, payload, suffix = '' }) => {
  if (!active || !payload || payload.length === 0) return null;
  const visiblePayload = payload.filter((entry) => entry.value !== null && entry.value !== undefined);
  if (visiblePayload.length === 0) return null;
  const isForecast = Boolean(visiblePayload[0]?.payload?.isForecast);

  return (
    <div className="bg-white border border-slate-200 rounded-md px-3 py-2 shadow-sm text-xs">
      {label && (
        <p className="font-mono-tabular font-semibold text-slate-900 mb-1.5">
          {label}
          {isForecast ? ' · Forecast' : ''}
        </p>
      )}
      <div className="space-y-1">
        {visiblePayload.map((entry, idx) => {
          const isRate = String(entry.name || '').includes('%');
          return (
            <div key={`${entry.name}-${idx}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-600">
                <span
                  className="w-2 h-2 rounded-xs inline-block shrink-0"
                  style={{ backgroundColor: entry.color || '#2563EB' }}
                />
                <span>{entry.name}</span>
              </span>
              <span className="font-mono-tabular font-medium text-slate-900">
                {entry.value}
                {isRate ? '%' : suffix}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const ARM_COLORS: Record<string, string> = {
  'Treatment A': '#2563EB',
  Placebo: '#0EA5E9',
  'Open-Label': '#16A34A',
  Unassigned: '#94A3B8',
};

interface SiteRecruitmentRow {
  site: ClinicalSite;
  siteLabel: string;
  protocolCode: string;
  randomized: number;
  enrolled: number;
  inScreening: number;
  screenFailed: number;
  totalScreened: number;
  activeEnrolled: number;
  accrualPct: number;
  siteMonthlyRate: number;
  projectedTrendRate: number;
  pctOfProjectedTrend: number;
  belowThreshold: boolean;
}

interface SiteTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number | string;
    color?: string;
    payload?: SiteRecruitmentRow;
  }>;
  thresholdPct: number;
}

const SiteChartTooltip: React.FC<SiteTooltipProps> = ({ active, payload, thresholdPct }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-md px-3 py-2.5 shadow-sm text-xs min-w-[230px]">
      <div className="mb-2 border-b border-slate-100 pb-1.5">
        <p className="font-mono-tabular font-semibold text-slate-900">
          {row.site.siteNumber} · {row.protocolCode}
        </p>
        <p className="text-slate-600 mt-0.5 truncate max-w-[240px]">
          {row.site.institutionName}
        </p>
        <p className="text-[11px] text-slate-500">
          {row.site.cityCountry} · {row.site.status}
        </p>
      </div>
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600">
              <span
                className="w-2 h-2 rounded-xs inline-block shrink-0"
                style={{ backgroundColor: entry.color || '#2563EB' }}
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-mono-tabular font-medium text-slate-900">{entry.value}</span>
          </div>
        ))}
        <div className="pt-1.5 mt-1.5 border-t border-slate-100 flex items-center justify-between gap-4">
          <span className="text-slate-500">Total Screened</span>
          <span className="font-mono-tabular font-semibold text-slate-900">{row.totalScreened}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Target Accrual</span>
          <span className="font-mono-tabular text-slate-700">
            {row.activeEnrolled} / {row.site.targetEnrollment} ({row.accrualPct}%)
          </span>
        </div>
        {row.projectedTrendRate > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Pace vs. Trend</span>
            <span
              className={`font-mono-tabular font-medium ${
                row.belowThreshold ? 'text-red-600' : 'text-slate-700'
              }`}
            >
              {row.siteMonthlyRate.toFixed(2)} / {row.projectedTrendRate.toFixed(2)} mo ({row.pctOfProjectedTrend}%)
            </span>
          </div>
        )}
        {row.belowThreshold && (
          <p className="text-[11px] font-medium text-red-600 pt-1">
            Flagged: Below {thresholdPct}% of projected trend
          </p>
        )}
      </div>
    </div>
  );
};

export const EnrollmentOverview: React.FC<EnrollmentOverviewProps> = ({
  trials,
  sites,
  subjects,
  visits,
  loading,
  selectedTrialId,
  onSelectTrialId,
  onNavigateSites,
  onNavigateSubjects,
  onNavigatePortfolio,
}) => {
  const [trialScopeMode, setTrialScopeMode] = useState<'active' | 'all'>('active');
  const [selectedPhase, setSelectedPhase] = useState<'ALL' | TrialPhase>('ALL');
  const [selectedQuarter, setSelectedQuarter] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [forecastHorizon, setForecastHorizon] = useState<3 | 6 | 12>(6);
  const [alertThresholdPct, setAlertThresholdPct] = useState<number>(20);
  const [dismissedSiteIds, setDismissedSiteIds] = useState<string[]>([]);

  const availableQuarters = useMemo(() => {
    const qSet = new Set<string>();
    for (const s of subjects) {
      const q = getQuarterKey(s.screeningDate);
      if (q) qSet.add(q);
    }
    for (const v of visits) {
      const q = getQuarterKey(v.actualDate || v.scheduledDate);
      if (q) qSet.add(q);
    }
    return Array.from(qSet).sort();
  }, [subjects, visits]);

  const hasDateFilter = Boolean(startDate || endDate);

  const handleSelectQuarter = (quarterKey: string) => {
    if (quarterKey === 'ALL') {
      setSelectedQuarter('ALL');
      setStartDate('');
      setEndDate('');
      return;
    }
    if (quarterKey === 'CUSTOM') {
      setSelectedQuarter('CUSTOM');
      return;
    }
    const bounds = getQuarterDateBounds(quarterKey);
    setSelectedQuarter(quarterKey);
    setStartDate(bounds.start);
    setEndDate(bounds.end);
  };

  const handleStartDateChange = (value: string) => {
    setStartDate(value);
    if (!value && !endDate) {
      setSelectedQuarter('ALL');
    } else {
      setSelectedQuarter('CUSTOM');
    }
  };

  const handleEndDateChange = (value: string) => {
    setEndDate(value);
    if (!startDate && !value) {
      setSelectedQuarter('ALL');
    } else {
      setSelectedQuarter('CUSTOM');
    }
  };

  const handleResetFilters = () => {
    setSelectedPhase('ALL');
    setSelectedQuarter('ALL');
    setStartDate('');
    setEndDate('');
  };

  const scopedTrials = useMemo(() => {
    const base =
      trialScopeMode === 'active'
        ? trials.filter((t) => t.status === 'Active' || t.status === 'Recruiting')
        : trials;
    return base.filter((t) => {
      if (selectedTrialId !== 'ALL' && t.id !== selectedTrialId) return false;
      if (selectedPhase !== 'ALL' && t.phase !== selectedPhase) return false;
      return true;
    });
  }, [trials, trialScopeMode, selectedTrialId, selectedPhase]);

  const scopedTrialIds = useMemo(() => new Set(scopedTrials.map((t) => t.id)), [scopedTrials]);

  const scopedSubjects = useMemo(
    () =>
      subjects.filter((s) => {
        if (!scopedTrialIds.has(s.trialId)) return false;
        if (startDate && (!s.screeningDate || s.screeningDate < startDate)) return false;
        if (endDate && (!s.screeningDate || s.screeningDate > endDate)) return false;
        return true;
      }),
    [subjects, scopedTrialIds, startDate, endDate]
  );

  const scopedVisits = useMemo(
    () =>
      visits.filter((v) => {
        if (!scopedTrialIds.has(v.trialId)) return false;
        const vDate = v.actualDate || v.scheduledDate;
        if (startDate && (!vDate || vDate < startDate)) return false;
        if (endDate && (!vDate || vDate > endDate)) return false;
        return true;
      }),
    [visits, scopedTrialIds, startDate, endDate]
  );

  const metrics = useMemo(() => {
    const totalScreened = scopedSubjects.length;
    const screenFailed = scopedSubjects.filter((s) => s.status === 'Screen Failed').length;
    const passedScreening = scopedSubjects.filter(
      (s) =>
        s.status === 'Enrolled' ||
        s.status === 'Randomized' ||
        s.status === 'Completed' ||
        s.status === 'Withdrawn'
    ).length;
    const resolvedScreening = passedScreening + screenFailed;
    const screeningSuccessRate =
      resolvedScreening > 0 ? Math.round((passedScreening / resolvedScreening) * 1000) / 10 : 0;

    const randomizedCount = scopedSubjects.filter(
      (s) => s.status === 'Randomized' || s.status === 'Completed'
    ).length;
    const eligibleForRand = scopedSubjects.filter((s) => s.status !== 'Screen Failed').length;
    const randomizationRate =
      eligibleForRand > 0 ? Math.round((randomizedCount / eligibleForRand) * 1000) / 10 : 0;

    const onTimeVisits = scopedVisits.filter((v) => v.windowStatus === 'Completed On Time').length;
    const outOfWindowVisits = scopedVisits.filter((v) => v.windowStatus === 'Out of Window').length;
    const missedVisits = scopedVisits.filter((v) => v.windowStatus === 'Missed').length;
    const resolvedVisits = onTimeVisits + outOfWindowVisits + missedVisits;
    const visitComplianceRate =
      resolvedVisits > 0 ? Math.round((onTimeVisits / resolvedVisits) * 1000) / 10 : 0;

    const totalTarget = scopedTrials.reduce((sum, t) => sum + t.targetEnrollment, 0);
    const totalEnrolled = hasDateFilter
      ? passedScreening
      : scopedTrials.reduce((sum, t) => sum + t.enrolledCount, 0);
    const accrualPct =
      totalTarget > 0 ? Math.round((totalEnrolled / totalTarget) * 1000) / 10 : 0;

    return {
      totalScreened,
      passedScreening,
      screenFailed,
      resolvedScreening,
      screeningSuccessRate,
      randomizedCount,
      eligibleForRand,
      randomizationRate,
      onTimeVisits,
      outOfWindowVisits,
      missedVisits,
      resolvedVisits,
      visitComplianceRate,
      totalTarget,
      totalEnrolled,
      accrualPct,
    };
  }, [scopedTrials, scopedSubjects, scopedVisits]);

  const perTrialRows = useMemo(() => {
    return scopedTrials.map((t) => {
      const tSubj = scopedSubjects.filter((s) => s.trialId === t.id);
      const tVisits = scopedVisits.filter((v) => v.trialId === t.id);

      const passed = tSubj.filter(
        (s) =>
          s.status === 'Enrolled' ||
          s.status === 'Randomized' ||
          s.status === 'Completed' ||
          s.status === 'Withdrawn'
      ).length;
      const failed = tSubj.filter((s) => s.status === 'Screen Failed').length;
      const inScreening = tSubj.filter((s) => s.status === 'Screening').length;
      const randomized = tSubj.filter(
        (s) => s.status === 'Randomized' || s.status === 'Completed'
      ).length;
      const resolvedScr = passed + failed;
      const passRate = resolvedScr > 0 ? Math.round((passed / resolvedScr) * 100) : 0;

      const onTime = tVisits.filter((v) => v.windowStatus === 'Completed On Time').length;
      const outWin = tVisits.filter((v) => v.windowStatus === 'Out of Window').length;
      const missed = tVisits.filter((v) => v.windowStatus === 'Missed').length;
      const scheduled = tVisits.filter((v) => v.windowStatus === 'Scheduled').length;
      const resolvedVis = onTime + outWin + missed;
      const complianceRate = resolvedVis > 0 ? Math.round((onTime / resolvedVis) * 100) : 0;

      return {
        trial: t,
        protocol: t.protocolCode,
        totalScreened: tSubj.length,
        passed,
        inScreening,
        screenFailed: failed,
        randomized,
        passRate,
        onTime,
        outOfWindow: outWin,
        missed,
        scheduled,
        resolvedVis,
        complianceRate,
      };
    });
  }, [scopedTrials, scopedSubjects, scopedVisits]);

  const monthlyTrendData = useMemo(() => {
    const monthsSet = new Set<string>();
    for (const s of scopedSubjects) {
      if (s.screeningDate && s.screeningDate.length >= 7) {
        monthsSet.add(s.screeningDate.slice(0, 7));
      }
    }
    for (const v of scopedVisits) {
      const d = v.actualDate || v.scheduledDate;
      if (d && d.length >= 7) {
        monthsSet.add(d.slice(0, 7));
      }
    }

    const sortedMonths = Array.from(monthsSet).sort();
    if (sortedMonths.length === 0) return [];

    let cumScreened = 0;
    let cumRandomized = 0;

    const rawPoints = sortedMonths.map((month) => {
      const monthSubjects = scopedSubjects.filter(
        (s) => s.screeningDate && s.screeningDate.slice(0, 7) === month
      );
      const monthPassed = monthSubjects.filter(
        (s) =>
          s.status === 'Enrolled' ||
          s.status === 'Randomized' ||
          s.status === 'Completed' ||
          s.status === 'Withdrawn'
      ).length;
      const monthFailed = monthSubjects.filter((s) => s.status === 'Screen Failed').length;
      const monthRandomized = monthSubjects.filter(
        (s) => s.status === 'Randomized' || s.status === 'Completed'
      ).length;

      cumScreened += monthSubjects.length;
      cumRandomized += monthRandomized;

      const resolvedMonthScr = monthPassed + monthFailed;
      const monthlyPassRate =
        resolvedMonthScr > 0 ? Math.round((monthPassed / resolvedMonthScr) * 100) : null;

      const monthVisits = scopedVisits.filter((v) => {
        const d = v.actualDate || v.scheduledDate;
        return d && d.slice(0, 7) === month && v.windowStatus !== 'Scheduled';
      });
      const monthOnTime = monthVisits.filter(
        (v) => v.windowStatus === 'Completed On Time'
      ).length;
      const monthlyComplianceRate =
        monthVisits.length > 0 ? Math.round((monthOnTime / monthVisits.length) * 100) : null;

      return {
        month,
        monthlyScreened: monthSubjects.length,
        cumulativeScreened: cumScreened,
        cumulativeRandomized: cumRandomized,
        monthlyPassRate,
        monthlyComplianceRate,
      };
    });

    const screenedTrend = computeLinearTrend(rawPoints.map((p) => p.cumulativeScreened));
    const randomizedTrend = computeLinearTrend(rawPoints.map((p) => p.cumulativeRandomized));

    // Interpolate linear compliance trend across months that have resolved visits
    const complianceValues = rawPoints.map((p) =>
      p.monthlyComplianceRate !== null ? p.monthlyComplianceRate : 0
    );
    const hasMultipleCompliance =
      rawPoints.filter((p) => p.monthlyComplianceRate !== null).length >= 2;
    const complianceRegression = hasMultipleCompliance
      ? computeLinearTrend(complianceValues)
      : complianceValues;

    return rawPoints.map((p, idx) => ({
      ...p,
      screenedTrend: screenedTrend[idx],
      randomizedTrend: randomizedTrend[idx],
      complianceTrend: hasMultipleCompliance
        ? Math.min(100, Math.round(complianceRegression[idx]))
        : null,
    }));
  }, [scopedSubjects, scopedVisits]);

  const recruitmentForecast = useMemo(() => {
    type ForecastSeriesPoint = {
      month: string;
      isForecast: boolean;
      monthlyScreened: number | null;
      cumulativeScreened: number | null;
      cumulativeEnrolled: number | null;
      cumulativeRandomized: number | null;
      screenedTrend: number | null;
      predictedScreened: number | null;
      predictedEnrolled: number | null;
    };

    const screeningMonths = scopedSubjects
      .map((s) => (s.screeningDate && s.screeningDate.length >= 7 ? s.screeningDate.slice(0, 7) : ''))
      .filter(Boolean)
      .sort();

    if (screeningMonths.length === 0) {
      return {
        series: [] as ForecastSeriesPoint[],
        lastObservedMonth: '',
        observationMonths: 1,
        historicalScreeningRate: 0,
        estimatedRecruitmentRate: 0,
        horizonProjectedScreened: 0,
        horizonProjectedEnrolled: 0,
        monthsToTarget: null as number | null,
        projectedTargetMonth: null as string | null,
        targetAlreadyMet: metrics.totalTarget > 0 && metrics.totalEnrolled >= metrics.totalTarget,
      };
    }

    const firstMonth = screeningMonths[0];
    const lastMonth = screeningMonths[screeningMonths.length - 1];
    const contiguousMonths: string[] = [];
    let cursor = firstMonth;
    let guard = 0;
    while (cursor <= lastMonth && guard < 120) {
      contiguousMonths.push(cursor);
      cursor = shiftYearMonth(cursor, 1);
      guard += 1;
    }

    let cumScreened = 0;
    let cumEnrolled = 0;
    let cumRandomized = 0;

    const historical = contiguousMonths.map((month) => {
      const mSubjects = scopedSubjects.filter(
        (s) => s.screeningDate && s.screeningDate.slice(0, 7) === month
      );
      const mPassed = mSubjects.filter(
        (s) =>
          s.status === 'Enrolled' ||
          s.status === 'Randomized' ||
          s.status === 'Completed' ||
          s.status === 'Withdrawn'
      ).length;
      const mRandomized = mSubjects.filter(
        (s) => s.status === 'Randomized' || s.status === 'Completed'
      ).length;

      cumScreened += mSubjects.length;
      cumEnrolled += mPassed;
      cumRandomized += mRandomized;

      return {
        month,
        monthlyScreened: mSubjects.length,
        cumulativeScreened: cumScreened,
        cumulativeEnrolled: cumEnrolled,
        cumulativeRandomized: cumRandomized,
      };
    });

    const regression = computeLinearRegression(historical.map((p) => p.cumulativeScreened));
    const avgMonthlyScreening = cumScreened / contiguousMonths.length;
    const rawRate =
      contiguousMonths.length >= 2 && regression.slope > 0 ? regression.slope : avgMonthlyScreening;
    const historicalScreeningRate = Math.round(rawRate * 10) / 10;

    const passRatio =
      metrics.resolvedScreening > 0 ? metrics.screeningSuccessRate / 100 : 1;
    const estimatedRecruitmentRate = Math.round(rawRate * passRatio * 10) / 10;

    const lastHist = historical[historical.length - 1];
    const series: ForecastSeriesPoint[] = historical.map((p, idx) => ({
      month: p.month,
      isForecast: false,
      monthlyScreened: p.monthlyScreened,
      cumulativeScreened: p.cumulativeScreened,
      cumulativeEnrolled: p.cumulativeEnrolled,
      cumulativeRandomized: p.cumulativeRandomized,
      screenedTrend: regression.fitted[idx],
      predictedScreened: idx === historical.length - 1 ? p.cumulativeScreened : null,
      predictedEnrolled: idx === historical.length - 1 ? p.cumulativeEnrolled : null,
    }));

    for (let h = 1; h <= forecastHorizon; h++) {
      const futureMonth = shiftYearMonth(lastHist.month, h);
      const projScreened = Math.round((lastHist.cumulativeScreened + rawRate * h) * 10) / 10;
      const projEnrolled =
        Math.round((lastHist.cumulativeEnrolled + rawRate * passRatio * h) * 10) / 10;
      series.push({
        month: futureMonth,
        isForecast: true,
        monthlyScreened: null,
        cumulativeScreened: null,
        cumulativeEnrolled: null,
        cumulativeRandomized: null,
        screenedTrend: null,
        predictedScreened: projScreened,
        predictedEnrolled: projEnrolled,
      });
    }

    const lastForecastPoint = series[series.length - 1];
    const remainingTarget = Math.max(0, metrics.totalTarget - metrics.totalEnrolled);
    const targetAlreadyMet = metrics.totalTarget > 0 && remainingTarget === 0;
    const effectiveRecruitRate = rawRate * passRatio;
    const monthsToTarget =
      metrics.totalTarget > 0 && !targetAlreadyMet && effectiveRecruitRate > 0
        ? Math.ceil(remainingTarget / effectiveRecruitRate)
        : null;
    const projectedTargetMonth =
      monthsToTarget !== null ? shiftYearMonth(lastHist.month, monthsToTarget) : null;

    return {
      series,
      lastObservedMonth: lastHist.month,
      observationMonths: Math.max(1, contiguousMonths.length),
      historicalScreeningRate,
      estimatedRecruitmentRate,
      horizonProjectedScreened: Math.round(lastForecastPoint.predictedScreened || 0),
      horizonProjectedEnrolled: Math.round(lastForecastPoint.predictedEnrolled || 0),
      monthsToTarget,
      projectedTargetMonth,
      targetAlreadyMet,
    };
  }, [scopedSubjects, forecastHorizon, metrics]);

  const randomizationChartData = useMemo(() => {
    const counts: Record<string, number> = {
      'Treatment A': 0,
      Placebo: 0,
      'Open-Label': 0,
      Unassigned: 0,
    };
    for (const s of scopedSubjects) {
      if (s.status === 'Screen Failed') continue;
      counts[s.randomizationArm] = (counts[s.randomizationArm] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([name, value]) => ({
        name,
        value,
        color: ARM_COLORS[name] || '#64748B',
      }))
      .filter((d) => d.value > 0);
  }, [scopedSubjects]);

  const totalArmSubjects = useMemo(
    () => randomizationChartData.reduce((sum, item) => sum + item.value, 0),
    [randomizationChartData]
  );

  const siteRecruitmentRows = useMemo<SiteRecruitmentRow[]>(() => {
    const trialCodeMap = new Map(scopedTrials.map((t) => [t.id, t.protocolCode]));
    const activeSites = sites.filter(
      (site) =>
        scopedTrialIds.has(site.trialId) &&
        (site.status === 'Enrolling' || site.status === 'Initiated')
    );

    const numberCounts = new Map<string, number>();
    let totalActiveSiteTarget = 0;
    for (const s of activeSites) {
      numberCounts.set(s.siteNumber, (numberCounts.get(s.siteNumber) || 0) + 1);
      totalActiveSiteTarget += Math.max(0, s.targetEnrollment);
    }

    const obsMonths = Math.max(1, recruitmentForecast.observationMonths);
    const portfolioTrendRate = recruitmentForecast.estimatedRecruitmentRate;

    return activeSites
      .map((site) => {
        const protocolCode = trialCodeMap.get(site.trialId) || site.trialId;
        const siteSubjects = scopedSubjects.filter(
          (subj) =>
            subj.siteId === site.id ||
            (subj.trialId === site.trialId && subj.siteNumber === site.siteNumber)
        );
        const randomized = siteSubjects.filter(
          (subj) => subj.status === 'Randomized' || subj.status === 'Completed'
        ).length;
        const enrolled = siteSubjects.filter(
          (subj) => subj.status === 'Enrolled' || subj.status === 'Withdrawn'
        ).length;
        const inScreening = siteSubjects.filter((subj) => subj.status === 'Screening').length;
        const screenFailed = siteSubjects.filter(
          (subj) => subj.status === 'Screen Failed'
        ).length;
        const totalScreened = siteSubjects.length;
        const activeEnrolled = randomized + enrolled;
        const accrualPct =
          site.targetEnrollment > 0
            ? Math.round((activeEnrolled / site.targetEnrollment) * 100)
            : 0;
        const hasDuplicateNumber = (numberCounts.get(site.siteNumber) || 0) > 1;

        const targetShare =
          totalActiveSiteTarget > 0
            ? Math.max(0, site.targetEnrollment) / totalActiveSiteTarget
            : activeSites.length > 0
              ? 1 / activeSites.length
              : 0;
        const rawProjectedTrendRate = portfolioTrendRate * targetShare;
        const rawSiteMonthlyRate = activeEnrolled / obsMonths;

        const projectedTrendRate = Math.round(rawProjectedTrendRate * 100) / 100;
        const siteMonthlyRate = Math.round(rawSiteMonthlyRate * 100) / 100;
        const pctOfProjectedTrend =
          rawProjectedTrendRate > 0
            ? Math.round((rawSiteMonthlyRate / rawProjectedTrendRate) * 100)
            : 100;
        const belowThreshold =
          rawProjectedTrendRate > 0 && pctOfProjectedTrend < alertThresholdPct;

        return {
          site,
          siteLabel: hasDuplicateNumber ? `${site.siteNumber} (${protocolCode})` : site.siteNumber,
          protocolCode,
          randomized,
          enrolled,
          inScreening,
          screenFailed,
          totalScreened,
          activeEnrolled,
          accrualPct,
          siteMonthlyRate,
          projectedTrendRate,
          pctOfProjectedTrend,
          belowThreshold,
        };
      })
      .sort((a, b) => {
        if (b.activeEnrolled !== a.activeEnrolled) return b.activeEnrolled - a.activeEnrolled;
        if (b.totalScreened !== a.totalScreened) return b.totalScreened - a.totalScreened;
        return a.site.siteNumber.localeCompare(b.site.siteNumber);
      });
  }, [
    sites,
    scopedTrials,
    scopedTrialIds,
    scopedSubjects,
    recruitmentForecast.observationMonths,
    recruitmentForecast.estimatedRecruitmentRate,
    alertThresholdPct,
  ]);

  const flaggedSites = useMemo(
    () =>
      siteRecruitmentRows
        .filter((r) => r.belowThreshold)
        .sort((a, b) => a.pctOfProjectedTrend - b.pctOfProjectedTrend),
    [siteRecruitmentRows]
  );

  const visibleFlaggedSites = useMemo(
    () => flaggedSites.filter((r) => !dismissedSiteIds.includes(r.site.id)),
    [flaggedSites, dismissedSiteIds]
  );

  const handleDismissAlert = (siteId: string) => {
    setDismissedSiteIds((prev) => (prev.includes(siteId) ? prev : [...prev, siteId]));
  };

  const regionalPerformanceRows = useMemo(() => {
    const regionMap = new Map<
      MacroRegion,
      {
        region: MacroRegion;
        siteCount: number;
        activeSiteCount: number;
        totalScreened: number;
        activeEnrolled: number;
        targetEnrollment: number;
      }
    >();

    for (const site of sites) {
      if (!scopedTrialIds.has(site.trialId)) continue;
      const geo = parseSiteGeography(site.cityCountry);
      const isActive = site.status === 'Enrolling' || site.status === 'Initiated';
      const siteSubjects = scopedSubjects.filter(
        (subj) =>
          subj.siteId === site.id ||
          (subj.trialId === site.trialId && subj.siteNumber === site.siteNumber)
      );
      const activeEnrolled = siteSubjects.filter(
        (subj) =>
          subj.status === 'Randomized' ||
          subj.status === 'Completed' ||
          subj.status === 'Enrolled' ||
          subj.status === 'Withdrawn'
      ).length;

      const cur = regionMap.get(geo.region) || {
        region: geo.region,
        siteCount: 0,
        activeSiteCount: 0,
        totalScreened: 0,
        activeEnrolled: 0,
        targetEnrollment: 0,
      };
      cur.siteCount += 1;
      if (isActive) cur.activeSiteCount += 1;
      cur.totalScreened += siteSubjects.length;
      cur.activeEnrolled += activeEnrolled;
      cur.targetEnrollment += site.targetEnrollment;
      regionMap.set(geo.region, cur);
    }

    return Array.from(regionMap.values()).map((r) => ({
      ...r,
      accrualPct:
        r.targetEnrollment > 0
          ? Math.round((r.activeEnrolled / r.targetEnrollment) * 1000) / 10
          : 0,
    }));
  }, [sites, scopedTrialIds, scopedSubjects]);

  const handleExportCsv = () => {
    downloadCsv(
      'meridian-enrollment-overview.csv',
      [
        'Protocol',
        'Phase',
        'Status',
        'Screened',
        'Passed Screening',
        'Screen Failed',
        'Screening Pass %',
        'Randomized',
        'On-Time Visits',
        'Out-of-Window Visits',
        'Missed Visits',
        'Visit Compliance %',
        'Target Enrollment',
      ],
      perTrialRows.map((r) => [
        r.protocol,
        r.trial.phase,
        r.trial.status,
        r.totalScreened,
        r.passed,
        r.screenFailed,
        `${r.passRate}%`,
        r.randomized,
        r.onTime,
        r.outOfWindow,
        r.missed,
        r.resolvedVis > 0 ? `${r.complianceRate}%` : 'N/A',
        r.trial.targetEnrollment,
      ])
    );
  };

  const handleExportJson = () => {
    downloadJson('meridian-enrollment-metrics.json', {
      exportedAt: new Date().toISOString(),
      scope: trialScopeMode,
      selectedTrialId,
      filters: {
        trialPhase: selectedPhase,
        calendarQuarter: selectedQuarter,
        startDate: startDate || null,
        endDate: endDate || null,
      },
      summaryMetrics: metrics,
      monthlyTrends: monthlyTrendData,
      predictiveForecast: {
        horizonMonths: forecastHorizon,
        lastObservedMonth: recruitmentForecast.lastObservedMonth,
        historicalScreeningRatePerMonth: recruitmentForecast.historicalScreeningRate,
        estimatedRecruitmentRatePerMonth: recruitmentForecast.estimatedRecruitmentRate,
        horizonProjectedScreened: recruitmentForecast.horizonProjectedScreened,
        horizonProjectedEnrolled: recruitmentForecast.horizonProjectedEnrolled,
        monthsToTarget: recruitmentForecast.monthsToTarget,
        projectedTargetMonth: recruitmentForecast.projectedTargetMonth,
        timeline: recruitmentForecast.series,
      },
      activeSiteRecruitment: siteRecruitmentRows.map((r) => ({
        siteNumber: r.site.siteNumber,
        institutionName: r.site.institutionName,
        cityCountry: r.site.cityCountry,
        protocolCode: r.protocolCode,
        siteStatus: r.site.status,
        randomized: r.randomized,
        enrolled: r.enrolled,
        inScreening: r.inScreening,
        screenFailed: r.screenFailed,
        totalScreened: r.totalScreened,
        targetEnrollment: r.site.targetEnrollment,
        accrualPct: r.accrualPct,
        siteMonthlyRate: r.siteMonthlyRate,
        projectedTrendRate: r.projectedTrendRate,
        pctOfProjectedTrend: r.pctOfProjectedTrend,
        belowThreshold: r.belowThreshold,
      })),
      siteThresholdAlerts: {
        thresholdPct: alertThresholdPct,
        flaggedCount: flaggedSites.length,
        flaggedSites: flaggedSites.map((r) => ({
          siteNumber: r.site.siteNumber,
          institutionName: r.site.institutionName,
          principalInvestigator: r.site.principalInvestigator,
          protocolCode: r.protocolCode,
          siteMonthlyRate: r.siteMonthlyRate,
          projectedTrendRate: r.projectedTrendRate,
          pctOfProjectedTrend: r.pctOfProjectedTrend,
        })),
      },
      regionalPerformance: regionalPerformanceRows,
      perTrialBreakdown: perTrialRows.map((r) => ({
        protocolCode: r.protocol,
        phase: r.trial.phase,
        status: r.trial.status,
        totalScreened: r.totalScreened,
        passedScreening: r.passed,
        screenFailed: r.screenFailed,
        screeningPassRatePct: r.passRate,
        randomized: r.randomized,
        visitComplianceRatePct: r.resolvedVis > 0 ? r.complianceRate : null,
        targetEnrollment: r.trial.targetEnrollment,
      })),
    });
  };

  const handleExportFullBundle = () => {
    const trialCodeById = new Map(scopedTrials.map((t) => [t.id, t.protocolCode]));
    downloadMultiSectionCsv('meridian-recruitment-dossier.csv', [
      {
        title: 'Recruitment Summary by Protocol',
        headers: ['Protocol', 'Phase', 'Status', 'Screened', 'Pass %', 'Randomized', 'Visit Compliance %', 'Target'],
        rows: perTrialRows.map((r) => [
          r.protocol,
          r.trial.phase,
          r.trial.status,
          r.totalScreened,
          `${r.passRate}%`,
          r.randomized,
          r.resolvedVis > 0 ? `${r.complianceRate}%` : 'N/A',
          r.trial.targetEnrollment,
        ]),
      },
      {
        title: `Predictive Recruitment Forecast (${forecastHorizon}-Month Horizon)`,
        headers: [
          'Month',
          'Period Type',
          'Monthly Screened',
          'Cumulative Screened',
          'Cumulative Randomized',
          'Historical Trend',
          'Predicted Screened',
          'Predicted Enrolled',
        ],
        rows: recruitmentForecast.series.map((p) => [
          p.month,
          p.isForecast ? 'Forecast' : 'Observed',
          p.monthlyScreened ?? '—',
          p.cumulativeScreened ?? '—',
          p.cumulativeRandomized ?? '—',
          p.screenedTrend ?? '—',
          p.predictedScreened ?? '—',
          p.predictedEnrolled ?? '—',
        ]),
      },
      {
        title: 'Regional Recruitment Heat Map Summary',
        headers: ['Region', 'Total Sites', 'Active Sites', 'Screened', 'Enrolled', 'Target Enrollment', 'Accrual %'],
        rows: regionalPerformanceRows.map((r) => [
          r.region,
          r.siteCount,
          r.activeSiteCount,
          r.totalScreened,
          r.activeEnrolled,
          r.targetEnrollment,
          `${r.accrualPct}%`,
        ]),
      },
      {
        title: `Investigator Site Threshold Alerts (<${alertThresholdPct}% of Projected Trend)`,
        headers: [
          'Site #',
          'Institution',
          'Principal Investigator',
          'Protocol',
          'Actual Rate (subj/mo)',
          'Projected Trend Rate (subj/mo)',
          '% of Projected Trend',
          'Status',
        ],
        rows: flaggedSites.map((r) => [
          r.site.siteNumber,
          r.site.institutionName,
          r.site.principalInvestigator,
          r.protocolCode,
          r.siteMonthlyRate.toFixed(2),
          r.projectedTrendRate.toFixed(2),
          `${r.pctOfProjectedTrend}%`,
          `Below ${alertThresholdPct}% Threshold`,
        ]),
      },
      {
        title: 'Active Site Recruitment Performance',
        headers: [
          'Site #',
          'Institution',
          'Location',
          'Protocol',
          'Site Status',
          'Randomized',
          'Enrolled',
          'In Screening',
          'Screen Failed',
          'Total Screened',
          'Target Enrollment',
          'Accrual %',
          'Pace vs. Trend %',
        ],
        rows: siteRecruitmentRows.map((r) => [
          r.site.siteNumber,
          r.site.institutionName,
          r.site.cityCountry,
          r.protocolCode,
          r.site.status,
          r.randomized,
          r.enrolled,
          r.inScreening,
          r.screenFailed,
          r.totalScreened,
          r.site.targetEnrollment,
          `${r.accrualPct}%`,
          `${r.pctOfProjectedTrend}%`,
        ]),
      },
      {
        title: 'Monthly Recruitment & Compliance Trends',
        headers: ['Month', 'Monthly Screened', 'Cumulative Screened', 'Screened Linear Trend', 'Cumulative Randomized', 'Randomized Linear Trend', 'Monthly Pass %', 'Monthly Visit Compliance %'],
        rows: monthlyTrendData.map((m) => [
          m.month,
          m.monthlyScreened,
          m.cumulativeScreened,
          m.screenedTrend,
          m.cumulativeRandomized,
          m.randomizedTrend,
          m.monthlyPassRate !== null ? `${m.monthlyPassRate}%` : 'N/A',
          m.monthlyComplianceRate !== null ? `${m.monthlyComplianceRate}%` : 'N/A',
        ]),
      },
      {
        title: 'Subject Recruitment Roster',
        headers: ['Subject ID', 'Protocol', 'Site #', 'Screening Date', 'Consent Date', 'Randomization Arm', 'Status'],
        rows: scopedSubjects.map((s) => [
          s.subjectCode,
          trialCodeById.get(s.trialId) || s.trialId,
          s.siteNumber,
          s.screeningDate,
          s.consentDate || 'Pending',
          s.randomizationArm,
          s.status,
        ]),
      },
      {
        title: 'Protocol Visit Compliance Log',
        headers: ['Subject ID', 'Protocol', 'Visit Code', 'Visit Name', 'Scheduled Date', 'Actual Date', 'Window Status'],
        rows: scopedVisits.map((v) => [
          v.subjectCode,
          trialCodeById.get(v.trialId) || v.trialId,
          v.visitCode,
          v.visitName,
          v.scheduledDate,
          v.actualDate || '—',
          v.windowStatus,
        ]),
      },
    ]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Enrollment Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Screening yield, randomization balance, accrual velocity trends, and visit compliance across trials.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto no-print">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setTrialScopeMode('active')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                trialScopeMode === 'active'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Active Trials
            </button>
            <button
              type="button"
              onClick={() => setTrialScopeMode('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                trialScopeMode === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Trials ({trials.length})
            </button>
          </div>

          <ExportMenu
            moduleName="Enrollment Overview"
            onExportCsv={handleExportCsv}
            onExportJson={handleExportJson}
            onExportFullBundle={handleExportFullBundle}
            fullBundleLabel="Recruitment Dossier (CSV)"
            disabled={perTrialRows.length === 0}
          />
        </div>
      </div>

      {/* Phase & Calendar Quarter / Date-Range Filter Toolbar */}
      <section
        aria-label="Enrollment filters"
        className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3 no-print"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
            Trial Phase
          </span>
          <div
            className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md overflow-x-auto"
            role="group"
            aria-label="Filter by trial phase"
          >
            <button
              type="button"
              onClick={() => setSelectedPhase('ALL')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                selectedPhase === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Phases
            </button>
            {TRIAL_PHASES.map((phase) => (
              <button
                key={phase}
                type="button"
                onClick={() => setSelectedPhase(phase)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  selectedPhase === phase
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {phase}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label
            htmlFor="enrollment-quarter-select"
            className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0"
          >
            Period
          </label>
          <select
            id="enrollment-quarter-select"
            value={selectedQuarter}
            onChange={(e) => handleSelectQuarter(e.target.value)}
            className="h-8 px-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            <option value="ALL">All Quarters</option>
            {availableQuarters.map((q) => (
              <option key={q} value={q}>
                {formatQuarterLabel(q)}
              </option>
            ))}
            {selectedQuarter === 'CUSTOM' && <option value="CUSTOM">Custom Date Range</option>}
          </select>

          <div className="flex items-center gap-1.5">
            <label htmlFor="enrollment-start-date" className="sr-only">
              Start date
            </label>
            <input
              id="enrollment-start-date"
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => handleStartDateChange(e.target.value)}
              className="h-8 px-2 text-xs font-mono-tabular text-slate-800 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <span className="text-xs text-slate-400">to</span>
            <label htmlFor="enrollment-end-date" className="sr-only">
              End date
            </label>
            <input
              id="enrollment-end-date"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => handleEndDateChange(e.target.value)}
              className="h-8 px-2 text-xs font-mono-tabular text-slate-800 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {(selectedPhase !== 'ALL' || hasDateFilter) && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Reset
            </button>
          )}
        </div>
      </section>

      {/* 4-Column High-Level Recruitment KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Screening Success Rate</p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1.5">
            {metrics.resolvedScreening > 0 ? `${metrics.screeningSuccessRate}%` : '—'}
          </p>
          <p className="font-mono-tabular text-xs text-slate-500 mt-1">
            {metrics.passedScreening} passed · {metrics.screenFailed} screen failed
          </p>
        </div>

        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Randomization Progress</p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1.5">
            {metrics.eligibleForRand > 0 ? `${metrics.randomizationRate}%` : '—'}
          </p>
          <p className="font-mono-tabular text-xs text-slate-500 mt-1">
            {metrics.randomizedCount} randomized of {metrics.eligibleForRand} eligible
          </p>
        </div>

        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Visit Window Compliance</p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1.5">
            {metrics.resolvedVisits > 0 ? `${metrics.visitComplianceRate}%` : '—'}
          </p>
          <p className="font-mono-tabular text-xs text-slate-500 mt-1">
            {metrics.onTimeVisits} on-time · {metrics.outOfWindowVisits} out-of-window
          </p>
        </div>

        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">
            {hasDateFilter ? 'Period Target Accrual' : 'Active Target Accrual'}
          </p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1.5">
            {metrics.totalEnrolled}{' '}
            <span className="text-xs font-normal text-slate-500">
              / {metrics.totalTarget} ({metrics.accrualPct}%)
            </span>
          </p>
          <p className="font-mono-tabular text-xs text-slate-500 mt-1">
            Across {scopedTrials.length} {scopedTrials.length === 1 ? 'protocol' : 'protocols'}
            {selectedPhase !== 'ALL' ? ` · ${selectedPhase}` : ''}
          </p>
        </div>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
          <div className="lg:col-span-5 h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
        </div>
      ) : scopedTrials.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-lg px-6 py-14 text-center">
          <h2 className="text-base font-semibold text-slate-900">
            No trials match the current phase or scope filter
          </h2>
          <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">
            Switch to All Phases, include planning-stage trials, or reset the study scope to view enrollment analytics.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {selectedPhase !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedPhase('ALL')}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                Show All Phases
              </button>
            )}
            {trialScopeMode === 'active' && trials.length > 0 && (
              <button
                type="button"
                onClick={() => setTrialScopeMode('all')}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Show All Trials ({trials.length})
              </button>
            )}
            {selectedTrialId !== 'ALL' && (
              <button
                type="button"
                onClick={() => onSelectTrialId('ALL')}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Reset Study Scope
              </button>
            )}
            {trials.length === 0 && (
              <button
                type="button"
                onClick={onNavigatePortfolio}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                Go to Portfolio
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* Investigator Site Notification Threshold Monitor */}
          {siteRecruitmentRows.length > 0 && (
            <section
              aria-label="Investigator site recruitment threshold notifications"
              className={`bg-white border rounded-lg overflow-hidden ${
                visibleFlaggedSites.length > 0 ? 'border-amber-300' : 'border-slate-200'
              }`}
            >
              <div
                className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  visibleFlaggedSites.length > 0
                    ? 'bg-amber-50/50 border-b border-amber-200/70'
                    : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  {visibleFlaggedSites.length > 0 ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Investigator Site Threshold Monitor
                      </h2>
                      <span
                        className={`text-xs font-mono-tabular font-medium ${
                          visibleFlaggedSites.length > 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {visibleFlaggedSites.length > 0
                          ? `· ${visibleFlaggedSites.length} ${
                              visibleFlaggedSites.length === 1 ? 'site' : 'sites'
                            } below ${alertThresholdPct}% of projected trend`
                          : `· All ${siteRecruitmentRows.length} active ${
                              siteRecruitmentRows.length === 1 ? 'site' : 'sites'
                            } at or above ${alertThresholdPct}% of trend`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Compares each active site&apos;s monthly enrollment pace against its target-weighted share of the projected trend line.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 self-start sm:self-center shrink-0 no-print">
                  {dismissedSiteIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDismissedSiteIds([])}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap shrink-0"
                    >
                      Restore dismissed ({dismissedSiteIds.length})
                    </button>
                  )}
                  <label
                    htmlFor="site-alert-threshold"
                    className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0"
                  >
                    Alert Threshold
                  </label>
                  <select
                    id="site-alert-threshold"
                    value={alertThresholdPct}
                    onChange={(e) => setAlertThresholdPct(Number(e.target.value))}
                    className="h-8 px-2.5 text-xs font-mono-tabular font-medium text-slate-800 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    {[10, 15, 20, 25, 30, 50].map((pct) => (
                      <option key={pct} value={pct}>
                        &lt; {pct}% of trend
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {visibleFlaggedSites.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                        <th className="py-2 px-5 whitespace-nowrap">Clinical Site</th>
                        <th className="py-2 px-4 whitespace-nowrap">Protocol &amp; PI</th>
                        <th className="py-2 px-4 text-right whitespace-nowrap">Actual Pace</th>
                        <th className="py-2 px-4 text-right whitespace-nowrap">Projected Trend</th>
                        <th className="py-2 px-4 text-right whitespace-nowrap">% of Trend</th>
                        <th className="py-2 px-4 whitespace-nowrap">Alert Status</th>
                        <th className="py-2 px-5 text-right whitespace-nowrap no-print">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {visibleFlaggedSites.map((row) => (
                        <tr key={row.site.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-5 whitespace-nowrap">
                            <span className="font-mono-tabular font-semibold text-slate-900">
                              {row.site.siteNumber}
                            </span>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {row.site.institutionName} · {row.site.cityCountry}
                            </p>
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className="font-mono-tabular text-slate-800">
                              {row.protocolCode}
                            </span>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {row.site.principalInvestigator}
                            </p>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                            {row.siteMonthlyRate.toFixed(2)} / mo
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {row.activeEnrolled} / {row.site.targetEnrollment} enrolled
                            </p>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                            {row.projectedTrendRate.toFixed(2)} / mo
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-red-600 whitespace-nowrap">
                            {row.pctOfProjectedTrend}%
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className="text-xs font-medium text-red-700">
                              Below {alertThresholdPct}% Trend
                            </span>
                          </td>
                          <td className="py-2.5 px-5 text-right whitespace-nowrap no-print">
                            <div className="inline-flex items-center gap-3">
                              {onNavigateSites && (
                                <button
                                  type="button"
                                  onClick={() => onNavigateSites(row.site.trialId)}
                                  className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                                >
                                  Review Site
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDismissAlert(row.site.id)}
                                className="text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap shrink-0"
                              >
                                Dismiss
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Time-Series Trend Lines & Predictive Forecast Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Cumulative Recruitment &amp; Predictive Forecast
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Historical screening accrual with forward projection derived from current screening velocity and pass rate.
                  </p>
                </div>

                <div
                  className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md self-start shrink-0 no-print"
                  role="group"
                  aria-label="Forecast horizon"
                >
                  {([3, 6, 12] as const).map((months) => (
                    <button
                      key={months}
                      type="button"
                      onClick={() => setForecastHorizon(months)}
                      className={`px-2.5 py-1 text-xs font-mono-tabular font-medium rounded transition-colors whitespace-nowrap ${
                        forecastHorizon === months
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      +{months}M
                    </button>
                  ))}
                </div>
              </div>

              {recruitmentForecast.series.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 py-2.5 mb-4 border-y border-slate-100 text-xs">
                  <div>
                    <span className="text-slate-500">Historical Screening Pace</span>
                    <p className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                      {recruitmentForecast.historicalScreeningRate} / mo
                      <span className="font-normal text-slate-500">
                        {' '}
                        · {recruitmentForecast.estimatedRecruitmentRate} enrolled/mo
                      </span>
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">+{forecastHorizon}M Forecast Total</span>
                    <p className="font-mono-tabular font-semibold text-violet-700 mt-0.5">
                      {recruitmentForecast.horizonProjectedScreened} screened
                      <span className="font-normal text-slate-500">
                        {' '}
                        · {recruitmentForecast.horizonProjectedEnrolled} enrolled
                      </span>
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Est. Target Completion</span>
                    <p className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                      {recruitmentForecast.targetAlreadyMet
                        ? 'Target Met'
                        : recruitmentForecast.projectedTargetMonth
                          ? `${recruitmentForecast.projectedTargetMonth} (${recruitmentForecast.monthsToTarget} mo)`
                          : '—'}
                    </p>
                  </div>
                </div>
              )}

              {recruitmentForecast.series.length === 0 ? (
                <div className="flex-1 min-h-[250px] flex items-center justify-center text-xs text-slate-500">
                  Screen subjects to generate historical velocity and predictive enrollment forecasts.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={recruitmentForecast.series}
                      margin={{ top: 12, right: 14, left: -12, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="month"
                        tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
                        axisLine={{ stroke: '#CBD5E1' }}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<ClinicalTooltip />} />
                      <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                      {recruitmentForecast.lastObservedMonth && (
                        <ReferenceLine
                          x={recruitmentForecast.lastObservedMonth}
                          stroke="#94A3B8"
                          strokeDasharray="3 3"
                          label={{
                            value: 'Forecast →',
                            position: 'insideTopRight',
                            fill: '#64748B',
                            fontSize: 10,
                            fontFamily: 'IBM Plex Mono',
                          }}
                        />
                      )}
                      <Bar
                        dataKey="monthlyScreened"
                        name="Monthly Screened"
                        fill="#E2E8F0"
                        radius={[3, 3, 0, 0]}
                        maxBarSize={22}
                      />
                      <Line
                        type="monotone"
                        dataKey="cumulativeScreened"
                        name="Observed Screened"
                        stroke="#0F172A"
                        strokeWidth={2}
                        dot={{ r: 3, fill: '#0F172A' }}
                      />
                      <Line
                        type="monotone"
                        dataKey="cumulativeRandomized"
                        name="Observed Randomized"
                        stroke="#2563EB"
                        strokeWidth={2}
                        dot={{ r: 3, fill: '#2563EB' }}
                      />
                      <Line
                        type="linear"
                        dataKey="screenedTrend"
                        name="Historical Trend"
                        stroke="#64748B"
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                      />
                      <Line
                        type="linear"
                        dataKey="predictedScreened"
                        name="Predicted Screened"
                        stroke="#7C3AED"
                        strokeWidth={2}
                        strokeDasharray="6 4"
                        dot={{ r: 3, fill: '#FFFFFF', stroke: '#7C3AED', strokeWidth: 1.5 }}
                      />
                      <Line
                        type="linear"
                        dataKey="predictedEnrolled"
                        name="Predicted Enrolled"
                        stroke="#0D9488"
                        strokeWidth={2}
                        strokeDasharray="6 4"
                        dot={{ r: 3, fill: '#FFFFFF', stroke: '#0D9488', strokeWidth: 1.5 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Screening Yield &amp; Visit Compliance Trend (%)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Monthly screening pass rate and on-time visit compliance against the 85% target threshold.
                </p>
              </div>

              {monthlyTrendData.length === 0 ? (
                <div className="flex-1 min-h-[250px] flex items-center justify-center text-xs text-slate-500">
                  Log screening dispositions and protocol visits to view compliance trend lines.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={monthlyTrendData}
                      margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="month"
                        tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
                        axisLine={{ stroke: '#CBD5E1' }}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tickFormatter={(val: number) => `${val}%`}
                        tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<ClinicalTooltip />} />
                      <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                      <ReferenceLine
                        y={85}
                        stroke="#D97706"
                        strokeDasharray="4 4"
                        label={{
                          value: '85% Target',
                          position: 'insideTopRight',
                          fill: '#B45309',
                          fontSize: 10,
                          fontFamily: 'IBM Plex Mono',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="monthlyPassRate"
                        name="Screening Pass %"
                        stroke="#2563EB"
                        strokeWidth={2}
                        connectNulls
                        dot={{ r: 3.5, fill: '#2563EB' }}
                      />
                      <Line
                        type="monotone"
                        dataKey="monthlyComplianceRate"
                        name="Visit Compliance %"
                        stroke="#16A34A"
                        strokeWidth={2}
                        connectNulls
                        dot={{ r: 3.5, fill: '#16A34A' }}
                      />
                      <Line
                        type="linear"
                        dataKey="complianceTrend"
                        name="Compliance Trend %"
                        stroke="#15803D"
                        strokeWidth={1.5}
                        strokeDasharray="5 4"
                        connectNulls
                        dot={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          {/* Protocol Funnel + Pass Rate Overlay (7 cols) & Randomization Distribution (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Subject Screening &amp; Pass Rate Trend by Protocol
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Stacked enrollment counts paired with protocol screening pass rate (%) trend line.
                  </p>
                </div>
              </div>

              {scopedSubjects.length === 0 ? (
                <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center">
                  <p className="text-sm font-medium text-slate-700">
                    {hasDateFilter
                      ? 'No subjects screened in the selected date range'
                      : 'No subjects screened yet'}
                  </p>
                  {hasDateFilter ? (
                    <button
                      type="button"
                      onClick={() => handleSelectQuarter('ALL')}
                      className="mt-3 text-xs font-medium text-blue-700 hover:underline"
                    >
                      Clear date filter
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigateSubjects(scopedTrials[0].id)}
                      className="mt-3 text-xs font-medium text-blue-700 hover:underline"
                    >
                      Screen first subject
                    </button>
                  )}
                </div>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={perTrialRows}
                      margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="protocol"
                        tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
                        axisLine={{ stroke: '#CBD5E1' }}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="count"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="rate"
                        orientation="right"
                        domain={[0, 100]}
                        tickFormatter={(val: number) => `${val}%`}
                        tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<ClinicalTooltip />} />
                      <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                      <Bar
                        yAxisId="count"
                        dataKey="randomized"
                        name="Randomized"
                        stackId="a"
                        fill="#2563EB"
                        radius={[0, 0, 0, 0]}
                        maxBarSize={48}
                      />
                      <Bar
                        yAxisId="count"
                        dataKey="inScreening"
                        name="In Screening"
                        stackId="a"
                        fill="#D97706"
                        radius={[0, 0, 0, 0]}
                        maxBarSize={48}
                      />
                      <Bar
                        yAxisId="count"
                        dataKey="screenFailed"
                        name="Screen Failed"
                        stackId="a"
                        fill="#DC2626"
                        radius={[3, 3, 0, 0]}
                        maxBarSize={48}
                      />
                      <Line
                        yAxisId="rate"
                        type="monotone"
                        dataKey="passRate"
                        name="Screening Pass %"
                        stroke="#0F172A"
                        strokeWidth={2}
                        dot={{ r: 4, fill: '#0F172A', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Randomization Arm Allocation
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Distribution of non-failed subjects across treatment arms and pending cohorts.
                </p>
              </div>

              {randomizationChartData.length === 0 ? (
                <div className="flex-1 min-h-[260px] flex items-center justify-center text-xs text-slate-500">
                  No eligible subjects allocated yet.
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-between gap-4">
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={randomizationChartData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={80}
                          paddingAngle={2}
                        >
                          {randomizationChartData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} stroke="#FFFFFF" strokeWidth={2} />
                          ))}
                        </Pie>
                        <Tooltip content={<ClinicalTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="border-t border-slate-100 pt-3 divide-y divide-slate-100 text-xs">
                    {randomizationChartData.map((arm) => {
                      const pct =
                        totalArmSubjects > 0
                          ? Math.round((arm.value / totalArmSubjects) * 100)
                          : 0;
                      return (
                        <div key={arm.name} className="py-1.5 flex items-center justify-between">
                          <span className="flex items-center gap-2 text-slate-700 font-medium">
                            <span
                              className="w-2.5 h-2.5 rounded-xs inline-block"
                              style={{ backgroundColor: arm.color }}
                            />
                            <span>{arm.name}</span>
                          </span>
                          <span className="font-mono-tabular text-slate-900">
                            {arm.value}{' '}
                            <span className="text-slate-400">({pct}%)</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Secondary Chart: Active Clinical Site Recruitment Comparison */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Subject Recruitment Across Active Clinical Sites
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Site-level recruitment breakdown across initiated and enrolling sites, ranked by active enrollment.
                </p>
              </div>
              {siteRecruitmentRows.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-slate-500 whitespace-nowrap">
                  <span>
                    {siteRecruitmentRows.length} active{' '}
                    {siteRecruitmentRows.length === 1 ? 'site' : 'sites'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Top: {siteRecruitmentRows[0].site.siteNumber}</span>
                  {flaggedSites.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-red-600 font-medium">
                        {flaggedSites.length} below {alertThresholdPct}% trend
                      </span>
                    </>
                  )}
                  {onNavigateSites && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateSites(selectedTrialId !== 'ALL' ? selectedTrialId : 'ALL')
                        }
                        className="font-sans font-medium text-blue-700 hover:underline no-print"
                      >
                        Manage Sites
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {siteRecruitmentRows.length === 0 ? (
              <div className="min-h-[220px] flex flex-col items-center justify-center text-center">
                <p className="text-sm font-medium text-slate-700">
                  No active clinical sites in the selected scope
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-md">
                  Initiate or activate an IRB-approved site to compare site-level subject recruitment performance.
                </p>
                {onNavigateSites && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigateSites(selectedTrialId !== 'ALL' ? selectedTrialId : 'ALL')
                    }
                    className="mt-3 text-xs font-medium text-blue-700 hover:underline"
                  >
                    Open Site Directory
                  </button>
                )}
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={siteRecruitmentRows}
                    margin={{ top: 8, right: 16, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="siteLabel"
                      tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<SiteChartTooltip thresholdPct={alertThresholdPct} />} />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                    <Bar
                      dataKey="randomized"
                      name="Randomized"
                      stackId="site"
                      fill="#2563EB"
                      radius={[0, 0, 0, 0]}
                      maxBarSize={44}
                    />
                    <Bar
                      dataKey="enrolled"
                      name="Enrolled"
                      stackId="site"
                      fill="#0EA5E9"
                      radius={[0, 0, 0, 0]}
                      maxBarSize={44}
                    />
                    <Bar
                      dataKey="inScreening"
                      name="In Screening"
                      stackId="site"
                      fill="#D97706"
                      radius={[0, 0, 0, 0]}
                      maxBarSize={44}
                    />
                    <Bar
                      dataKey="screenFailed"
                      name="Screen Failed"
                      stackId="site"
                      fill="#DC2626"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={44}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Geographical Heat Map Visualization */}
          <RegionalHeatMap
            trials={scopedTrials}
            sites={sites}
            subjects={scopedSubjects}
            observationMonths={recruitmentForecast.observationMonths}
            portfolioTrendRate={recruitmentForecast.estimatedRecruitmentRate}
            alertThresholdPct={alertThresholdPct}
            selectedTrialId={selectedTrialId}
            onNavigateSites={onNavigateSites}
          />

          {/* Visit Breakdown & Study Compliance Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Protocol Visit Window Breakdown
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  On-time vs. out-of-window, missed, and upcoming scheduled visits with compliance % line.
                </p>
              </div>

              {scopedVisits.length === 0 ? (
                <div className="flex-1 min-h-[240px] flex items-center justify-center text-xs text-slate-500">
                  No protocol visits scheduled across selected trials.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={perTrialRows}
                      margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="protocol"
                        tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
                        axisLine={{ stroke: '#CBD5E1' }}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="vcount"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="vrate"
                        orientation="right"
                        domain={[0, 100]}
                        tickFormatter={(val: number) => `${val}%`}
                        tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<ClinicalTooltip />} />
                      <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                      <Bar
                        yAxisId="vcount"
                        dataKey="onTime"
                        name="On Time"
                        fill="#16A34A"
                        radius={[3, 3, 0, 0]}
                        maxBarSize={26}
                      />
                      <Bar
                        yAxisId="vcount"
                        dataKey="outOfWindow"
                        name="Out of Window"
                        fill="#D97706"
                        radius={[3, 3, 0, 0]}
                        maxBarSize={26}
                      />
                      <Bar
                        yAxisId="vcount"
                        dataKey="missed"
                        name="Missed"
                        fill="#DC2626"
                        radius={[3, 3, 0, 0]}
                        maxBarSize={26}
                      />
                      <Bar
                        yAxisId="vcount"
                        dataKey="scheduled"
                        name="Scheduled"
                        fill="#CBD5E1"
                        radius={[3, 3, 0, 0]}
                        maxBarSize={26}
                      />
                      <Line
                        yAxisId="vrate"
                        type="monotone"
                        dataKey="complianceRate"
                        name="Compliance %"
                        stroke="#0F172A"
                        strokeWidth={2}
                        dot={{ r: 3.5, fill: '#0F172A', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Study Recruitment &amp; Compliance Matrix
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Click any protocol to inspect subject screening and visit schedules.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto flex-1">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                      <th className="py-2.5 px-4 whitespace-nowrap">Protocol</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Screened</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Pass Rate</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Randomized</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Visit Compliance</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Accrual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {perTrialRows.map((row) => (
                      <tr key={row.trial.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onNavigateSubjects(row.trial.id)}
                            className="hover:text-blue-700 hover:underline text-left"
                          >
                            {row.protocol}
                          </button>
                          <p className="text-[11px] font-sans font-normal text-slate-500 mt-0.5">
                            {row.trial.phase} · {row.trial.therapeuticArea}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusText value={row.trial.status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                          {row.totalScreened}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                          {row.passed + row.screenFailed > 0 ? `${row.passRate}%` : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                          {row.randomized}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                          {row.resolvedVis > 0 ? `${row.complianceRate}%` : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                          {row.trial.enrolledCount} / {row.trial.targetEnrollment}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
