import React, { useMemo, useState } from 'react';
import { ClinicalSite, Subject, Trial } from '../types/ctms';

export type MacroRegion =
  | 'North America'
  | 'Europe'
  | 'Asia-Pacific'
  | 'Latin America'
  | 'Middle East & Africa';

type PerformanceTier = 'high' | 'ontrack' | 'under' | 'pending' | 'empty';
type HeatMetricMode = 'trend' | 'accrual' | 'screened';

export interface SiteGeoRecord {
  site: ClinicalSite;
  protocolCode: string;
  region: MacroRegion;
  lon: number;
  lat: number;
  x: number;
  y: number;
  randomized: number;
  enrolled: number;
  inScreening: number;
  screenFailed: number;
  totalScreened: number;
  activeEnrolled: number;
  accrualPct: number;
  pctOfProjectedTrend: number;
  isActiveSite: boolean;
  tier: PerformanceTier;
}

export interface RegionalSummary {
  region: MacroRegion;
  siteCount: number;
  activeSiteCount: number;
  totalScreened: number;
  activeEnrolled: number;
  targetEnrollment: number;
  accrualPct: number;
  avgTrendPct: number | null;
  underperformingCount: number;
  tier: PerformanceTier;
}

interface RegionalHeatMapProps {
  trials: Trial[];
  sites: ClinicalSite[];
  subjects: Subject[];
  observationMonths: number;
  portfolioTrendRate: number;
  alertThresholdPct: number;
  selectedTrialId: string;
  onNavigateSites?: (trialId: string) => void;
}

const MAP_W = 960;
const MAP_H = 440;

function projectLonLat(lon: number, lat: number): [number, number] {
  const x = ((lon + 180) / 360) * MAP_W;
  const y = ((82 - lat) / 140) * MAP_H;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

function buildPolygonPath(coords: Array<[number, number]>): string {
  return (
    coords
      .map(([lon, lat], idx) => {
        const [x, y] = projectLonLat(lon, lat);
        return `${idx === 0 ? 'M' : 'L'}${x},${y}`;
      })
      .join(' ') + ' Z'
  );
}

const REGION_POLYGONS: Array<{ region: MacroRegion; paths: string[] }> = [
  {
    region: 'North America',
    paths: [
      buildPolygonPath([
        [-168, 66],
        [-162, 70],
        [-138, 70],
        [-124, 72],
        [-95, 70],
        [-82, 66],
        [-78, 54],
        [-64, 59],
        [-55, 52],
        [-66, 45],
        [-70, 42],
        [-75, 36],
        [-81, 30],
        [-80, 25],
        [-83, 29],
        [-90, 29],
        [-97, 26],
        [-96, 19],
        [-88, 21],
        [-84, 11],
        [-78, 8],
        [-82, 9],
        [-93, 15],
        [-105, 20],
        [-112, 28],
        [-117, 32],
        [-124, 41],
        [-124, 49],
        [-136, 58],
        [-152, 60],
        [-165, 61],
      ]),
      buildPolygonPath([
        [-52, 60],
        [-42, 60],
        [-20, 70],
        [-22, 81],
        [-45, 83],
        [-68, 77],
        [-56, 68],
      ]),
    ],
  },
  {
    region: 'Latin America',
    paths: [
      buildPolygonPath([
        [-78, 9],
        [-72, 12],
        [-62, 10],
        [-50, 1],
        [-35, -6],
        [-38, -14],
        [-40, -22],
        [-48, -28],
        [-54, -34],
        [-64, -41],
        [-67, -52],
        [-72, -55],
        [-75, -46],
        [-71, -30],
        [-70, -18],
        [-81, -5],
        [-79, 2],
      ]),
    ],
  },
  {
    region: 'Europe',
    paths: [
      buildPolygonPath([
        [-9, 37],
        [-9, 43],
        [-2, 44],
        [-4, 48],
        [2, 51],
        [8, 54],
        [8, 57],
        [12, 56],
        [10, 59],
        [5, 61],
        [14, 68],
        [28, 71],
        [32, 69],
        [40, 66],
        [52, 66],
        [58, 58],
        [52, 50],
        [44, 44],
        [36, 45],
        [29, 41],
        [24, 38],
        [19, 40],
        [16, 38],
        [12, 42],
        [8, 44],
        [3, 43],
        [-5, 36],
      ]),
      buildPolygonPath([
        [-6, 50],
        [1, 51],
        [2, 53],
        [-2, 58],
        [-6, 58],
        [-5, 54],
      ]),
      buildPolygonPath([
        [-10, 52],
        [-6, 52],
        [-6, 55],
        [-9, 54],
      ]),
    ],
  },
  {
    region: 'Middle East & Africa',
    paths: [
      buildPolygonPath([
        [-17, 15],
        [-13, 28],
        [-6, 36],
        [10, 37],
        [12, 33],
        [25, 32],
        [33, 31],
        [36, 37],
        [44, 37],
        [50, 30],
        [58, 24],
        [54, 17],
        [44, 13],
        [51, 12],
        [45, 2],
        [40, -10],
        [35, -24],
        [28, -33],
        [18, -34],
        [14, -22],
        [12, -6],
        [9, 4],
        [2, 6],
        [-8, 5],
        [-16, 11],
      ]),
    ],
  },
  {
    region: 'Asia-Pacific',
    paths: [
      buildPolygonPath([
        [58, 58],
        [72, 72],
        [105, 76],
        [140, 72],
        [172, 66],
        [162, 56],
        [142, 54],
        [136, 44],
        [128, 38],
        [122, 38],
        [121, 31],
        [114, 22],
        [108, 16],
        [104, 1],
        [100, 6],
        [96, 16],
        [88, 22],
        [80, 8],
        [72, 20],
        [66, 25],
        [58, 25],
        [52, 30],
        [44, 37],
        [50, 44],
        [58, 50],
      ]),
      buildPolygonPath([
        [130, 32],
        [135, 34],
        [141, 38],
        [145, 44],
        [140, 42],
        [136, 36],
      ]),
      buildPolygonPath([
        [96, 5],
        [105, -6],
        [115, -8],
        [118, -2],
        [108, 2],
      ]),
      buildPolygonPath([
        [120, 14],
        [122, 18],
        [126, 8],
        [122, 6],
      ]),
      buildPolygonPath([
        [114, -22],
        [122, -16],
        [134, -12],
        [142, -11],
        [150, -22],
        [154, -28],
        [150, -37],
        [140, -38],
        [130, -32],
        [115, -34],
        [113, -26],
      ]),
      buildPolygonPath([
        [167, -46],
        [172, -43],
        [178, -37],
        [174, -35],
        [170, -42],
      ]),
    ],
  },
];

const CITY_GEO_LOOKUP: Record<string, { region: MacroRegion; lon: number; lat: number }> = {
  boston: { region: 'North America', lon: -71.06, lat: 42.36 },
  cleveland: { region: 'North America', lon: -81.69, lat: 41.5 },
  'san francisco': { region: 'North America', lon: -122.42, lat: 37.77 },
  'new york': { region: 'North America', lon: -74.01, lat: 40.71 },
  chicago: { region: 'North America', lon: -87.63, lat: 41.88 },
  houston: { region: 'North America', lon: -95.37, lat: 29.76 },
  seattle: { region: 'North America', lon: -122.33, lat: 47.61 },
  los: { region: 'North America', lon: -118.24, lat: 34.05 },
  toronto: { region: 'North America', lon: -79.38, lat: 43.65 },
  montreal: { region: 'North America', lon: -73.57, lat: 45.5 },
  vancouver: { region: 'North America', lon: -123.12, lat: 49.28 },
  london: { region: 'Europe', lon: -0.13, lat: 51.51 },
  oxford: { region: 'Europe', lon: -1.26, lat: 51.75 },
  cambridge: { region: 'Europe', lon: 0.12, lat: 52.21 },
  berlin: { region: 'Europe', lon: 13.4, lat: 52.52 },
  munich: { region: 'Europe', lon: 11.58, lat: 48.14 },
  zurich: { region: 'Europe', lon: 8.54, lat: 47.37 },
  basel: { region: 'Europe', lon: 7.59, lat: 47.56 },
  paris: { region: 'Europe', lon: 2.35, lat: 48.86 },
  amsterdam: { region: 'Europe', lon: 4.9, lat: 52.37 },
  madrid: { region: 'Europe', lon: -3.7, lat: 40.42 },
  barcelona: { region: 'Europe', lon: 2.17, lat: 41.39 },
  milan: { region: 'Europe', lon: 9.19, lat: 45.46 },
  rome: { region: 'Europe', lon: 12.5, lat: 41.9 },
  stockholm: { region: 'Europe', lon: 18.07, lat: 59.33 },
  warsaw: { region: 'Europe', lon: 21.01, lat: 52.23 },
  tokyo: { region: 'Asia-Pacific', lon: 139.69, lat: 35.69 },
  osaka: { region: 'Asia-Pacific', lon: 135.5, lat: 34.69 },
  seoul: { region: 'Asia-Pacific', lon: 126.98, lat: 37.57 },
  singapore: { region: 'Asia-Pacific', lon: 103.82, lat: 1.35 },
  beijing: { region: 'Asia-Pacific', lon: 116.41, lat: 39.9 },
  shanghai: { region: 'Asia-Pacific', lon: 121.47, lat: 31.23 },
  mumbai: { region: 'Asia-Pacific', lon: 72.88, lat: 19.08 },
  sydney: { region: 'Asia-Pacific', lon: 151.21, lat: -33.87 },
  melbourne: { region: 'Asia-Pacific', lon: 144.96, lat: -37.81 },
  'sao paulo': { region: 'Latin America', lon: -46.63, lat: -23.55 },
  'mexico city': { region: 'Latin America', lon: -99.13, lat: 19.43 },
  'buenos aires': { region: 'Latin America', lon: -58.38, lat: -34.6 },
  'tel aviv': { region: 'Middle East & Africa', lon: 34.78, lat: 32.09 },
  dubai: { region: 'Middle East & Africa', lon: 55.27, lat: 25.2 },
  johannesburg: { region: 'Middle East & Africa', lon: 28.05, lat: -26.2 },
};

const COUNTRY_GEO_LOOKUP: Record<string, { region: MacroRegion; lon: number; lat: number }> = {
  us: { region: 'North America', lon: -96.5, lat: 38.5 },
  usa: { region: 'North America', lon: -96.5, lat: 38.5 },
  'united states': { region: 'North America', lon: -96.5, lat: 38.5 },
  ca: { region: 'North America', lon: -102.0, lat: 54.0 },
  canada: { region: 'North America', lon: -102.0, lat: 54.0 },
  mx: { region: 'Latin America', lon: -102.0, lat: 23.0 },
  mexico: { region: 'Latin America', lon: -102.0, lat: 23.0 },
  br: { region: 'Latin America', lon: -51.9, lat: -14.2 },
  brazil: { region: 'Latin America', lon: -51.9, lat: -14.2 },
  ar: { region: 'Latin America', lon: -63.6, lat: -34.4 },
  uk: { region: 'Europe', lon: -1.5, lat: 52.5 },
  gb: { region: 'Europe', lon: -1.5, lat: 52.5 },
  'united kingdom': { region: 'Europe', lon: -1.5, lat: 52.5 },
  de: { region: 'Europe', lon: 10.4, lat: 51.1 },
  germany: { region: 'Europe', lon: 10.4, lat: 51.1 },
  ch: { region: 'Europe', lon: 8.2, lat: 46.8 },
  switzerland: { region: 'Europe', lon: 8.2, lat: 46.8 },
  fr: { region: 'Europe', lon: 2.2, lat: 46.2 },
  france: { region: 'Europe', lon: 2.2, lat: 46.2 },
  es: { region: 'Europe', lon: -3.7, lat: 40.4 },
  spain: { region: 'Europe', lon: -3.7, lat: 40.4 },
  it: { region: 'Europe', lon: 12.6, lat: 42.8 },
  italy: { region: 'Europe', lon: 12.6, lat: 42.8 },
  nl: { region: 'Europe', lon: 5.3, lat: 52.1 },
  se: { region: 'Europe', lon: 17.6, lat: 60.1 },
  pl: { region: 'Europe', lon: 19.1, lat: 51.9 },
  jp: { region: 'Asia-Pacific', lon: 138.3, lat: 36.2 },
  japan: { region: 'Asia-Pacific', lon: 138.3, lat: 36.2 },
  kr: { region: 'Asia-Pacific', lon: 127.8, lat: 36.5 },
  cn: { region: 'Asia-Pacific', lon: 104.2, lat: 35.8 },
  sg: { region: 'Asia-Pacific', lon: 103.8, lat: 1.35 },
  in: { region: 'Asia-Pacific', lon: 78.9, lat: 20.6 },
  au: { region: 'Asia-Pacific', lon: 133.8, lat: -25.3 },
  australia: { region: 'Asia-Pacific', lon: 133.8, lat: -25.3 },
  nz: { region: 'Asia-Pacific', lon: 174.8, lat: -41.3 },
  il: { region: 'Middle East & Africa', lon: 34.9, lat: 31.4 },
  ae: { region: 'Middle East & Africa', lon: 54.0, lat: 24.0 },
  za: { region: 'Middle East & Africa', lon: 24.9, lat: -28.5 },
};

export function parseSiteGeography(cityCountry: string): {
  region: MacroRegion;
  lon: number;
  lat: number;
} {
  const normalized = cityCountry.trim().toLowerCase();
  const parts = normalized.split(',').map((p) => p.trim());
  const cityPart = parts[0] || '';
  const countryPart = parts[parts.length - 1] || '';

  for (const [cityKey, geo] of Object.entries(CITY_GEO_LOOKUP)) {
    if (cityPart.includes(cityKey) || normalized.includes(cityKey)) {
      return geo;
    }
  }
  if (COUNTRY_GEO_LOOKUP[countryPart]) {
    return COUNTRY_GEO_LOOKUP[countryPart];
  }
  for (const [countryKey, geo] of Object.entries(COUNTRY_GEO_LOOKUP)) {
    if (normalized.endsWith(countryKey) || normalized.includes(countryKey)) {
      return geo;
    }
  }
  return { region: 'North America', lon: -96.5, lat: 38.5 };
}

const TIER_STYLES: Record<
  PerformanceTier,
  {
    label: string;
    regionFill: string;
    regionStroke: string;
    markerFill: string;
    markerHalo: string;
    textClass: string;
    barClass: string;
  }
> = {
  high: {
    label: 'High-Performing',
    regionFill: '#DCFCE7',
    regionStroke: '#16A34A',
    markerFill: '#16A34A',
    markerHalo: '#86EFAC',
    textClass: 'text-emerald-700',
    barClass: 'bg-emerald-600',
  },
  ontrack: {
    label: 'On-Track',
    regionFill: '#DBEAFE',
    regionStroke: '#2563EB',
    markerFill: '#2563EB',
    markerHalo: '#93C5FD',
    textClass: 'text-blue-700',
    barClass: 'bg-blue-600',
  },
  under: {
    label: 'Under-Performing',
    regionFill: '#FEE2E2',
    regionStroke: '#DC2626',
    markerFill: '#DC2626',
    markerHalo: '#FCA5A5',
    textClass: 'text-red-700',
    barClass: 'bg-red-600',
  },
  pending: {
    label: 'Pending Activation',
    regionFill: '#E2E8F0',
    regionStroke: '#64748B',
    markerFill: '#64748B',
    markerHalo: '#CBD5E1',
    textClass: 'text-slate-600',
    barClass: 'bg-slate-400',
  },
  empty: {
    label: 'No Sites',
    regionFill: '#F1F5F9',
    regionStroke: '#CBD5E1',
    markerFill: '#94A3B8',
    markerHalo: '#E2E8F0',
    textClass: 'text-slate-400',
    barClass: 'bg-slate-300',
  },
};

export const ALL_MACRO_REGIONS: MacroRegion[] = [
  'North America',
  'Europe',
  'Asia-Pacific',
  'Latin America',
  'Middle East & Africa',
];

export const RegionalHeatMap: React.FC<RegionalHeatMapProps> = ({
  trials,
  sites,
  subjects,
  observationMonths,
  portfolioTrendRate,
  alertThresholdPct,
  selectedTrialId,
  onNavigateSites,
}) => {
  const [heatMetric, setHeatMetric] = useState<HeatMetricMode>('trend');
  const [siteFilterMode, setSiteFilterMode] = useState<'scoped' | 'active'>('scoped');
  const [focusedRegion, setFocusedRegion] = useState<MacroRegion | null>(null);
  const [hoveredSiteId, setHoveredSiteId] = useState<string | null>(null);

  const { siteGeoRecords, regionalSummaries } = useMemo(() => {
    const trialCodeMap = new Map(trials.map((t) => [t.id, t.protocolCode]));
    const scopedTrialIds = new Set(trials.map((t) => t.id));

    const eligibleSites = sites.filter((s) => {
      if (!scopedTrialIds.has(s.trialId)) return false;
      if (siteFilterMode === 'active') {
        return s.status === 'Enrolling' || s.status === 'Initiated';
      }
      return true;
    });

    const activeSites = eligibleSites.filter(
      (s) => s.status === 'Enrolling' || s.status === 'Initiated'
    );
    const totalActiveTarget = activeSites.reduce(
      (sum, s) => sum + Math.max(0, s.targetEnrollment),
      0
    );
    const obsMonths = Math.max(1, observationMonths);

    const records: SiteGeoRecord[] = eligibleSites.map((site) => {
      const geo = parseSiteGeography(site.cityCountry);
      const [x, y] = projectLonLat(geo.lon, geo.lat);
      const protocolCode = trialCodeMap.get(site.trialId) || site.trialId;
      const isActiveSite = site.status === 'Enrolling' || site.status === 'Initiated';

      const siteSubjects = subjects.filter(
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
      const activeEnrolled = randomized + enrolled;
      const accrualPct =
        site.targetEnrollment > 0
          ? Math.round((activeEnrolled / site.targetEnrollment) * 100)
          : 0;

      const targetShare =
        totalActiveTarget > 0
          ? Math.max(0, site.targetEnrollment) / totalActiveTarget
          : activeSites.length > 0
            ? 1 / activeSites.length
            : 0;
      const expectedRate = portfolioTrendRate * targetShare;
      const actualRate = activeEnrolled / obsMonths;
      const pctOfProjectedTrend =
        isActiveSite && expectedRate > 0 ? Math.round((actualRate / expectedRate) * 100) : 100;

      let tier: PerformanceTier = 'pending';
      if (!isActiveSite) {
        tier = 'pending';
      } else if (heatMetric === 'trend') {
        if (expectedRate > 0 && pctOfProjectedTrend < alertThresholdPct) tier = 'under';
        else if (pctOfProjectedTrend >= 100) tier = 'high';
        else tier = 'ontrack';
      } else if (heatMetric === 'accrual') {
        if (accrualPct >= 5) tier = 'high';
        else if (accrualPct > 0) tier = 'ontrack';
        else tier = 'under';
      } else {
        if (siteSubjects.length >= 3) tier = 'high';
        else if (siteSubjects.length >= 1) tier = 'ontrack';
        else tier = 'under';
      }

      return {
        site,
        protocolCode,
        region: geo.region,
        lon: geo.lon,
        lat: geo.lat,
        x,
        y,
        randomized,
        enrolled,
        inScreening,
        screenFailed,
        totalScreened: siteSubjects.length,
        activeEnrolled,
        accrualPct,
        pctOfProjectedTrend,
        isActiveSite,
        tier,
      };
    });

    const summaries: RegionalSummary[] = ALL_MACRO_REGIONS.map((region) => {
      const rSites = records.filter((r) => r.region === region);
      const rActive = rSites.filter((r) => r.isActiveSite);
      const totalScreened = rSites.reduce((sum, r) => sum + r.totalScreened, 0);
      const activeEnrolled = rSites.reduce((sum, r) => sum + r.activeEnrolled, 0);
      const targetEnrollment = rSites.reduce((sum, r) => sum + r.site.targetEnrollment, 0);
      const accrualPct =
        targetEnrollment > 0 ? Math.round((activeEnrolled / targetEnrollment) * 1000) / 10 : 0;

      const avgTrendPct =
        rActive.length > 0
          ? Math.round(
              rActive.reduce((sum, r) => sum + r.pctOfProjectedTrend, 0) / rActive.length
            )
          : null;
      const underperformingCount = rActive.filter(
        (r) => r.pctOfProjectedTrend < alertThresholdPct
      ).length;

      let tier: PerformanceTier = 'empty';
      if (rSites.length === 0) {
        tier = 'empty';
      } else if (rActive.length === 0) {
        tier = 'pending';
      } else if (heatMetric === 'trend') {
        if (avgTrendPct !== null && avgTrendPct < alertThresholdPct) tier = 'under';
        else if (avgTrendPct !== null && avgTrendPct >= 100) tier = 'high';
        else if (underperformingCount > 0 && activeEnrolled === 0) tier = 'under';
        else tier = 'ontrack';
      } else if (heatMetric === 'accrual') {
        if (accrualPct >= 4) tier = 'high';
        else if (accrualPct > 0) tier = 'ontrack';
        else tier = 'under';
      } else {
        if (totalScreened >= 3) tier = 'high';
        else if (totalScreened >= 1) tier = 'ontrack';
        else tier = 'under';
      }

      return {
        region,
        siteCount: rSites.length,
        activeSiteCount: rActive.length,
        totalScreened,
        activeEnrolled,
        targetEnrollment,
        accrualPct,
        avgTrendPct,
        underperformingCount,
        tier,
      };
    });

    return { siteGeoRecords: records, regionalSummaries: summaries };
  }, [trials, sites, subjects, observationMonths, portfolioTrendRate, alertThresholdPct, heatMetric, siteFilterMode]);

  const regionTierMap = useMemo(() => {
    const map = new Map<MacroRegion, RegionalSummary>();
    for (const r of regionalSummaries) map.set(r.region, r);
    return map;
  }, [regionalSummaries]);

  const visibleGeoRecords = useMemo(
    () =>
      focusedRegion
        ? siteGeoRecords.filter((r) => r.region === focusedRegion)
        : siteGeoRecords,
    [siteGeoRecords, focusedRegion]
  );

  const inspectedSite = useMemo(
    () => siteGeoRecords.find((r) => r.site.id === hoveredSiteId) || null,
    [siteGeoRecords, hoveredSiteId]
  );

  const populatedRegions = useMemo(
    () =>
      regionalSummaries
        .filter((r) => r.siteCount > 0)
        .sort((a, b) => {
          const aScore = a.avgTrendPct ?? -1;
          const bScore = b.avgTrendPct ?? -1;
          return bScore - aScore;
        }),
    [regionalSummaries]
  );

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Geographical Recruitment Heat Map
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Regional site performance comparing high-performing vs. under-performing investigative hubs at a glance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto no-print">
          <div
            className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md"
            role="group"
            aria-label="Heat map metric"
          >
            {(
              [
                { id: 'trend', label: 'Trend Pace' },
                { id: 'accrual', label: 'Accrual %' },
                { id: 'screened', label: 'Screened' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setHeatMetric(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  heatMetric === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md"
            role="group"
            aria-label="Map site status scope"
          >
            <button
              type="button"
              onClick={() => setSiteFilterMode('scoped')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                siteFilterMode === 'scoped'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Sites
            </button>
            <button
              type="button"
              onClick={() => setSiteFilterMode('active')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                siteFilterMode === 'active'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Active Only
            </button>
          </div>
        </div>
      </div>

      {siteGeoRecords.length === 0 ? (
        <div className="min-h-[240px] flex flex-col items-center justify-center text-center">
          <p className="text-sm font-medium text-slate-700">
            No clinical sites available for geographical mapping
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md">
            Register investigative sites with city and country locations to visualize regional recruitment density.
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
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          {/* World SVG Choropleth + Site Markers (8 cols) */}
          <div className="xl:col-span-8 flex flex-col justify-between gap-3">
            <div className="relative bg-slate-50 border border-slate-200/80 rounded-md overflow-hidden">
              <svg
                viewBox={`0 0 ${MAP_W} ${MAP_H}`}
                className="w-full h-auto block select-none"
                role="img"
                aria-label="Global clinical trial recruitment heat map"
              >
                {/* Latitude / Longitude graticule */}
                {[-30, 0, 30, 60].map((lat) => {
                  const [, y] = projectLonLat(0, lat);
                  return (
                    <line
                      key={`lat-${lat}`}
                      x1={0}
                      y1={y}
                      x2={MAP_W}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeWidth={0.75}
                      strokeDasharray={lat === 0 ? undefined : '3 3'}
                    />
                  );
                })}
                {[-120, -60, 0, 60, 120].map((lon) => {
                  const [x] = projectLonLat(lon, 0);
                  return (
                    <line
                      key={`lon-${lon}`}
                      x1={x}
                      y1={0}
                      x2={x}
                      y2={MAP_H}
                      stroke="#E2E8F0"
                      strokeWidth={0.75}
                      strokeDasharray="3 3"
                    />
                  );
                })}

                {/* Macro-region choropleth polygons */}
                {REGION_POLYGONS.map(({ region, paths }) => {
                  const summary = regionTierMap.get(region);
                  const tier = summary?.tier || 'empty';
                  const style = TIER_STYLES[tier];
                  const isDimmed = focusedRegion !== null && focusedRegion !== region;
                  return (
                    <g
                      key={region}
                      onClick={() =>
                        setFocusedRegion((prev) => (prev === region ? null : region))
                      }
                      className="cursor-pointer transition-opacity duration-150"
                      style={{ opacity: isDimmed ? 0.38 : 1 }}
                    >
                      {paths.map((d, idx) => (
                        <path
                          key={`${region}-${idx}`}
                          d={d}
                          fill={style.regionFill}
                          stroke={style.regionStroke}
                          strokeWidth={focusedRegion === region ? 1.5 : 0.9}
                          strokeLinejoin="round"
                        />
                      ))}
                    </g>
                  );
                })}

                {/* Individual clinical site heat markers */}
                {visibleGeoRecords.map((rec, idx) => {
                  const style = TIER_STYLES[rec.tier];
                  const radius = Math.min(11, Math.max(5.5, 5.5 + rec.totalScreened * 1.1));
                  const isHovered = hoveredSiteId === rec.site.id;

                  // Place label below if a neighboring marker lies nearby above or closely to the left
                  const hasCloseUpperNeighbor = visibleGeoRecords.some(
                    (other, oIdx) =>
                      oIdx !== idx &&
                      Math.abs(other.x - rec.x) < 52 &&
                      other.y <= rec.y &&
                      rec.y - other.y < 24
                  );
                  const labelY = hasCloseUpperNeighbor ? radius + 13 : -radius - 6;

                  return (
                    <g
                      key={rec.site.id}
                      transform={`translate(${rec.x}, ${rec.y})`}
                      onMouseEnter={() => setHoveredSiteId(rec.site.id)}
                      onMouseLeave={() => setHoveredSiteId(null)}
                      onClick={() => onNavigateSites?.(rec.site.trialId)}
                      className="cursor-pointer"
                    >
                      <circle
                        r={radius + 5}
                        fill={style.markerHalo}
                        fillOpacity={isHovered ? 0.65 : 0.35}
                      />
                      <circle
                        r={isHovered ? radius + 1.5 : radius}
                        fill={style.markerFill}
                        stroke="#FFFFFF"
                        strokeWidth={1.75}
                      />
                      <text
                        y={labelY}
                        textAnchor="middle"
                        className="font-mono-tabular"
                        fontSize={10}
                        fontWeight={600}
                        fill="#0F172A"
                      >
                        {rec.site.siteNumber}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Map Legend & Live Site Inspection Readout */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-4 text-slate-600">
                {(
                  [
                    { key: 'high', label: 'High-Performing' },
                    { key: 'ontrack', label: 'On-Track' },
                    { key: 'under', label: `Under-Performing (<${alertThresholdPct}%)` },
                    { key: 'pending', label: 'Pending IRB / Inactive' },
                  ] as const
                ).map((item) => (
                  <span key={item.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span
                      className="w-2.5 h-2.5 rounded-xs inline-block border"
                      style={{
                        backgroundColor: TIER_STYLES[item.key].markerFill,
                        borderColor: TIER_STYLES[item.key].regionStroke,
                      }}
                    />
                    <span>{item.label}</span>
                  </span>
                ))}
              </div>

              <div className="font-mono-tabular text-slate-600">
                {inspectedSite ? (
                  <span>
                    <strong className="text-slate-900">{inspectedSite.site.siteNumber}</strong> ·{' '}
                    {inspectedSite.site.cityCountry} · {inspectedSite.activeEnrolled}/
                    {inspectedSite.site.targetEnrollment} enrolled ·{' '}
                    {inspectedSite.isActiveSite
                      ? `${inspectedSite.pctOfProjectedTrend}% of trend`
                      : inspectedSite.site.status}
                  </span>
                ) : (
                  <span className="text-slate-400">
                    Hover a site marker to inspect metrics or click a region to filter
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Regional Breakdown Matrix (4 cols) */}
          <div className="xl:col-span-4 border-t xl:border-t-0 xl:border-l border-slate-100 pt-4 xl:pt-0 xl:pl-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold text-slate-900">
                  Regional Performance Breakdown
                </h3>
                {focusedRegion && (
                  <button
                    type="button"
                    onClick={() => setFocusedRegion(null)}
                    className="text-xs font-medium text-blue-700 hover:underline no-print"
                  >
                    All Regions
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100">
                {populatedRegions.map((reg) => {
                  const style = TIER_STYLES[reg.tier];
                  const isSelected = focusedRegion === reg.region;
                  const barPct =
                    heatMetric === 'trend'
                      ? Math.min(100, Math.max(4, reg.avgTrendPct ?? 0))
                      : heatMetric === 'accrual'
                        ? Math.min(100, Math.max(4, reg.accrualPct))
                        : Math.min(100, Math.max(4, reg.totalScreened * 20));

                  return (
                    <button
                      key={reg.region}
                      type="button"
                      onClick={() =>
                        setFocusedRegion((prev) => (prev === reg.region ? null : reg.region))
                      }
                      className={`w-full text-left py-3 px-2 rounded transition-colors ${
                        isSelected ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {reg.region}
                        </span>
                        <span className={`text-[11px] font-medium ${style.textClass}`}>
                          {style.label}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-1 font-mono-tabular text-[11px] text-slate-500">
                        <span>
                          {reg.siteCount} {reg.siteCount === 1 ? 'site' : 'sites'} ·{' '}
                          {reg.activeSiteCount} active
                        </span>
                        <span className="text-slate-700">
                          {reg.activeEnrolled} / {reg.targetEnrollment} ({reg.accrualPct}%)
                        </span>
                      </div>

                      <div className="mt-2 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${style.barClass}`}
                          style={{ width: `${reg.activeSiteCount === 0 ? 0 : barPct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-1.5 font-mono-tabular text-[11px] text-slate-500">
                        <span>{reg.totalScreened} screened</span>
                        <span>
                          {reg.avgTrendPct !== null
                            ? `${reg.avgTrendPct}% avg trend pace`
                            : 'Awaiting activation'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {onNavigateSites && (
              <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between text-xs no-print">
                <span className="text-slate-500">
                  {populatedRegions.length}{' '}
                  {populatedRegions.length === 1 ? 'region' : 'regions'} active
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onNavigateSites(selectedTrialId !== 'ALL' ? selectedTrialId : 'ALL')
                  }
                  className="font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Inspect Regional Sites
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
