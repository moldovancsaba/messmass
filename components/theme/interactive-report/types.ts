import type { CameraProofEntry } from '@/lib/hashtagReport/cameraProof';

export interface MatchItem {
  id: string;
  matchName: string;
  cleanName: string;
  date: string;
  kickoffTime?: string;
  partnerName: string;
  partnerRole?: 'home' | 'away';
  venue: string;
  sport: 'Football' | 'Ice Hockey' | 'Basketball' | 'Handball' | 'Other';
  submitted: number;
  approved: number;
  rejected: number;
  hostess: number;
  selfies: number;
  approvalRate: number;
  venueCapacity?: number;
  attendance?: number;
  /** People the AI saw in this event's photos (one per person per photo: sightings, not different people). */
  peopleDetected?: number;
  homeScore?: number | null;
  visitorScore?: number | null;
  outcome?: 'home_win' | 'draw' | 'away_win' | 'scheduled' | 'unrecorded';
  weather?: {
    tempC: number;
    condition: string;
    weatherCode: number;
    precipitationMm: number;
    windKmh: number;
    isIndoor: boolean;
    source: string;
  };
  capacityUtilizationRate?: number | null;
  visualCaptureRate?: number | null;
  demographics?: {
    male?: number;
    female?: number;
    genAlpha?: number;
    genYZ?: number;
    genX?: number;
    boomer?: number;
  };
}

export interface TimelinePeriod {
  id: string;
  name: string;
  shortName: string;
  type: 'monthly' | 'weekly' | 'sport';
  date: string;
  slug: string;
  allPhotos: number;
  hostessPhotos: number;
  selfies: number;
  registered: number;
  optIns: number;
  optInRate: number | null;
  qr: number;
  url: number;
  social: number;
  cta1: number;
  cta2: number;
  ctaTotal: number;
}

export interface SportBreakdown {
  sport: string;
  matchesCount: number;
  photos: number;
  approved: number;
  hostess: number;
  hostessRatio: number;
}

export interface FunnelStep {
  step: string;
  value: number;
  detail: string;
}

export interface DemographicsData {
  male: number;
  female: number;
  totalAudience: number;
  maleRatio: number;
  femaleRatio: number;
  /** Age groups as measured by the vision analysis (children/teens/adults/seniors). Empty when nothing was measured. */
  generations: Array<{ label: string; percent: number; count: number }>;
}

export interface VisionProgressData {
  totalImages: number;
  processedCount: number;
  percent: number;
  status: 'running' | 'idle' | 'completed';
  currentSport: string;
  currentFile: string;
  lastUpdated: string;
  /** Photos with a recorded PP/GTC & image-rights opt-in, as Fanmass counted them; absent until Fanmass sends it. */
  optInImages?: number;
  /** Photos with a recorded marketing communication opt-in (optional marketing checkbox accepted). */
  marketingOptInImages?: number;
  /** Photos that could carry a marketing opt-in: Camera photos with an opt-in record. Library photos cannot. */
  marketingOptInBase?: number;
  /** Photos where the user clicked the in-flow pop-up CTA banner. */
  ctaClickImages?: number;
  aggregates: {
    totalPeople: number;
    genders: {
      male: number;
      female: number;
      malePct: number;
      femalePct: number;
    };
    ageGroups: {
      children: number;
      teens: number;
      adults: number;
      seniors: number;
    };
    topBrands: Array<{
      brand: string;
      count: number;
      logoUrl?: string;
      darkLogoUrl?: string;
      category?: string;
      accentColor?: string;
    }>;
    topClubs: Array<{
      club: string;
      count: number;
      logoUrl?: string;
      partnerId?: string;
      partnerSlug?: string;
      partnerName?: string;
      sport?: string;
      homeVenue?: string;
      venueCapacity?: number;
      website?: string;
    }>;
    topVenues?: Array<{ venue: string; count: number }>;
    topEmotions: Array<{ emotion: string; count: number }>;
    referenceMarks?: Record<string, number>;
    countryMarks?: Record<string, number>;
    detectedMerchandise?: Record<string, number>;
    fansWithMerch?: number;
    merchandise?: Array<{ item: string; count: number; percentage: number }>;
    sportsBreakdown: Record<
      string,
      {
        images: number;
        people: number;
        genders?: {
          male: number;
          female: number;
          malePct?: number;
          femalePct?: number;
        };
        ageGroups?: {
          children: number;
          teens: number;
          adults: number;
          seniors: number;
        };
        topBrands?: Array<{ brand: string; count: number; logoUrl?: string }>;
        distinctBrandsCount?: number;
        topEmotions?: Array<{ emotion: string; count: number }>;
        valence?: number;
      }
    >;
  };
  /** Brands and clubs Fanmass read from Camera photos, with the text that proves each one (lib/hashtagReport/cameraProof.ts). */
  cameraProof?: CameraProofEntry[];
  recentImages: Array<{
    fileName: string;
    sport: string;
    peopleCount: number;
    emotions: string[];
    brands: string[];
    clubs: string[];
    scene: string;
  }>;
}

export interface ScopeHeader {
  type: 'hashtag' | 'partner' | 'event' | 'global' | 'filter' | 'organization';
  id: string;
  name: string;
  viewSlug?: string;
  emoji?: string;
  subtitle?: string;
  organizationId?: string;
  hashtags?: string[];
}

export interface InteractiveReportData {
  success: boolean;
  scope?: ScopeHeader;
  partner: {
    id: string;
    name: string;
    viewSlug: string;
    emoji: string;
    logoUrl?: string;
  };
  style: {
    name: string;
    heroBackground: string;
    pieColor1: string;
    pieColor2: string;
    textColor?: string;
    kpiIconColor?: string;
    barColor1?: string;
    barColor2?: string;
    headingColor?: string;
  };
  summary: {
    totalPhotos: number;
    hostessPhotos: number;
    selfies: number;
    hostessShare: number;
    selfieShare: number;
    totalRegistered: number;
    totalOptIns: number;
    /** Average photos captured per registered fan (totalPhotos / totalRegistered), null when registrations = 0. */
    avgPhotosPerUser?: number | null;
    /** Opted in / unique users (else registrations), null when there is nothing to divide by. */
    optInRate: number | null;
    /** The two counts behind optInRate, over the events that have both. */
    optInMatched?: number;
    optInBase?: number;
    /** Approved / submitted in photo vetting, null when nothing was submitted. Not a brand-safety measure. */
    vettingApprovalRate: number | null;
    totalCtaClicks: number;
    totalMatches: number;
    eventsInScope?: number;
    touchpoints: {
      qr: number;
      url: number;
      social: number;
    };
  };
  timeline: TimelinePeriod[];
  matches: MatchItem[];
  sports: SportBreakdown[];
  funnel: FunnelStep[];
  demographics: DemographicsData | null;
  vision?: VisionProgressData | null;
  matchdayAnalytics?: {
    /** Seats of the matches with a recorded attendance (an unrecorded gate is not empty seats). */
    totalVenueCapacity: number;
    totalGateAttendance: number;
    /** Null when unknown (n/a, never 0): no match with both capacity and attendance, no stored rate, no decided match. */
    avgCapacityUtilization: number | null;
    avgVisualCaptureRate: number | null;
    /** Attendance of the matches that also have a stored capacity: the number the utilisation is calculated from. */
    attendanceWithCapacity?: number;
    /** Over the events that have both numbers; null when none does. */
    fansPer100?: import('@/lib/attendanceRate').Per100 | null;
    sightingsPer100?: import('@/lib/attendanceRate').Per100 | null;
    homeWins: number;
    draws: number;
    awayWins: number;
    homeWinRate: number | null;
    drawRate: number | null;
    awayWinRate: number | null;
    avgTemperatureC: number | null;
    outdoorMatchesCount: number;
    indoorMatchesCount: number;
  };
}
