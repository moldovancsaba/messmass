'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import AnalyticsSectionCard from '@/components/analytics/AnalyticsSectionCard';
import AnalyticsStatePanel from '@/components/analytics/AnalyticsStatePanel';
import BrandSafetyReportSection from '@/components/analytics/BrandSafetyReportSection';
import KycGroupedBreakdowns from '@/components/analytics/KycGroupedBreakdowns';
import EntityWorkspaceTabs from '@/components/admin/EntityWorkspaceTabs';
import type { BrandSafetySummary } from '@/lib/brandSafetyAnalytics';
import type { PhotoUpload } from '@/lib/photoUploads';
import styles from './AiEventReport.module.css';
import FlaggedPhotos from '../FlaggedPhotos';

type Counts = Record<string, number>;
interface Mention { name: string; count: number }
interface SummaryDoc {
  eventId: string;
  receivedAt: string;
  cameraEvent?: {
    eventId: string | null;
    mongoId: string | null;
    analysisUrl: string | null;
  };
  summary: {
    photoResultsReceived?: number;
    lastAnalyzedAt?: string | null;
    peopleCounts?: { measured?: number };
    personBoxes?: number;
    faceBoxes?: number;
    genderProjection?: Counts;
    ageProjection?: Counts;
    smileProjection?: Counts;
    emotionProjection?: Counts;
    accessoryProjection?: Counts;
    merchandiseCounts?: Counts;
    smilingPct?: number | null;
    brandMentions?: Mention[];
    uploadReferenceMarks?: Mention[];
    uploadCountryMarks?: Mention[];
    uploadSportsCandidates?: Mention[];
    uploadFashionCandidates?: Mention[];
    uploadGroupSizes?: Counts;
    clubMentions?: Mention[];
    brandAppearanceTypes?: Counts;
    moderationPhotosReviewed?: number;
    moderationFlaggedPhotos?: number;
    moderationPhotosUnchecked?: number;
    moderationSeverityCounts?: Counts;
    prohibitedContentCounts?: Counts;
    cohorts?: {
      approved?: SummaryDoc['summary'];
      rejected?: SummaryDoc['summary'];
      all?: SummaryDoc['summary'];
    };
    brandSafety?: BrandSafetySummary;
  };
}

const LABELS: Record<string, string> = {
  nudity: 'Nudity', sexualContent: 'Sexual content', middleFinger: 'Obscene gesture',
  hateSymbols: 'Hate symbols', hateWords: 'Hate words or text', alcohol: 'Alcohol',
  drugs: 'Drugs', violence: 'Violence', weapons: 'Weapons', other: 'Other',
  clothing: 'Clothing', shoes: 'Shoes', bag: 'Bags', accessory: 'Accessories', logo: 'Logos',
  children: 'Children', teens: 'Teens', adults: 'Adults', seniors: 'Seniors',
  male: 'Male', female: 'Female', unknown: 'Unknown',
  silent: 'Silent Generation', boomer: 'Baby boomers', genX: 'Generation X',
  millennial: 'Millennials', genZ: 'Generation Z', genAlpha: 'Generation Alpha', genBeta: 'Generation Beta',
  happy: 'Happy', sad: 'Sad', angry: 'Angry', surprised: 'Surprised', neutral: 'Neutral',
  fearful: 'Fearful', disgusted: 'Disgusted', withCap: 'With cap', withoutCap: 'Without cap',
  withGlasses: 'With glasses', withoutGlasses: 'Without glasses', jersey: 'Jerseys', kit: 'Kits',
  scarf: 'Scarves', cap: 'Caps and hats', flag: 'Flags', banner: 'Banners',
  none: 'None', low: 'Low', medium: 'Medium', high: 'High',
};

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not recorded' : new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function CountsTable({ title, counts, groupSizes = false }: { title: string; counts: Counts | undefined; groupSizes?: boolean }) {
  const entries = Object.entries(counts || {}).filter(([, count]) => Number.isFinite(count) && count > 0)
    .sort((a, b) => groupSizes ? Number(a[0]) - Number(b[0]) : b[1] - a[1] || a[0].localeCompare(b[0]));
  return (
    <AnalyticsSectionCard title={title}>
      {entries.length === 0 ? <p className={styles.shareNote}>No detections in the received photo results.</p> : (
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead><tr><th scope="col">{groupSizes ? "Counted people per photo" : "Label"}</th><th scope="col" className={styles.numeric}>{groupSizes ? "Photos" : "Detections"}</th></tr></thead>
            <tbody>{entries.map(([name, count]) => <tr key={name}><th scope="row">{LABELS[name] || name}</th><td className={styles.numeric}>{count}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </AnalyticsSectionCard>
  );
}

function MentionTable({ title, mentions }: { title: string; mentions: Mention[] | undefined }) {
  const entries = (mentions || []).filter((item) => item.name && item.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return (
    <AnalyticsSectionCard title={title}>
      {entries.length === 0 ? <p className={styles.shareNote}>No detections in the received photo results.</p> : (
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead><tr><th scope="col">Label</th><th scope="col" className={styles.numeric}>Appearances</th></tr></thead>
            <tbody>{entries.map((item) => <tr key={item.name}><th scope="row">{item.name}</th><td className={styles.numeric}>{item.count}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </AnalyticsSectionCard>
  );
}

function UploadCoverage({ uploads }: { uploads: PhotoUpload[] }) {
  const transferred = uploads.filter((row) => row.status === 'transferred');
  if (!transferred.length) return null;
  const total = (key: 'photoCount' | 'analysedCount' | 'merchandiseFailed' | 'moderationUnassessed' | 'countedPeople' | 'ageKnown' | 'logoScansCurrent' | 'ageReviewPending' | 'recoveredAgeBands' | 'resultDeliveryPending') => {
    const counts = transferred.map((row) => row.fanmass?.[key]);
    return counts.every((n): n is number => typeof n === 'number') ? counts.reduce((a, b) => a + b, 0) : 'Pending';
  };
  return <AnalyticsSectionCard title="Uploaded photo analysis">
    <p>{total('analysedCount')} of {total('photoCount')} photos processed</p>
    <p>Current catalogue logo scans completed on {total('logoScansCurrent')} of {total('photoCount')} photos</p>
    <p>Photos awaiting age review: {total('ageReviewPending')}</p>
    <p>Missing age bands recovered by face matching: {total('recoveredAgeBands')}</p>
    <p>Changed photo results awaiting delivery: {total('resultDeliveryPending')}</p>
    <p>Merchandise failures: {total('merchandiseFailed')}</p>
    <p>Safety not checked yet: {total('moderationUnassessed')} photos</p>
    <p>Age available for {total('ageKnown')} of {total('countedPeople')} person appearances</p>
    <ul>{transferred.map((row) => <li key={row.uploadId}>{row.fileName} · Uploader vetting: {row.approval ?? 'unrecorded'}</li>)}</ul>
  </AnalyticsSectionCard>;
}

interface UploadPhotoDetail {
  _id: string;
  uploadDetails?: { imageId: string; result: Record<string, unknown>; evidenceJpegs: Record<string, string> };
}

function UploadPhotoInspector({ eventId }: { eventId: string }) {
  const [offset, setOffset] = useState<number | null>(null);
  const [page, setPage] = useState<{ total: number; photo?: UploadPhotoDetail } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (offset === null) return;
    const controller = new AbortController();
    setError(false);
    setPage(null);
    void fetch(`/api/analytics/ai/events/${eventId}/photos?source=upload&offset=${offset}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { data } = await response.json();
        if (!controller.signal.aborted) setPage({ total: data.total, photo: data.photos[0] });
      }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [eventId, offset]);
  const details = page?.photo?.uploadDetails;
  return <AnalyticsSectionCard title="Uploaded photo findings">
    {offset === null ? <button className="btn btn-secondary" onClick={() => setOffset(0)}>Inspect photos</button> : <>
      {error ? <p>Photo findings could not be loaded.</p> : !page ? <p>Loading photo…</p> : <>
        <p>{page.total ? `Photo ${offset + 1} of ${page.total} · ${page.photo?._id ?? ''}` : 'No uploaded photos.'}</p>
        <div className={styles.actionRow}>
          <button className="btn btn-secondary" disabled={!offset} onClick={() => setOffset(offset - 1)}>Previous</button>
          <button className="btn btn-secondary" disabled={offset + 1 >= page.total} onClick={() => setOffset(offset + 1)}>Next</button>
        </div>
        {details ? <>
          {Object.entries(details.result).map(([field, value]) => <details key={field}>
            <summary>{field}</summary><pre className={styles.tableScroll}>{JSON.stringify(value, null, 2)}</pre>
          </details>)}
          {Object.entries(details.evidenceJpegs).map(([ref, data]) =>
            <a key={ref} download={ref.split('/').pop()} href={`data:image/jpeg;base64,${data}`}>Download evidence crop {ref.split('/').pop()}</a>)}
        </> : page.photo && <p>Detailed findings pending delivery.</p>}
      </>}
      <button className="btn btn-secondary" onClick={() => setOffset(null)}>Close inspector</button>
    </>}
  </AnalyticsSectionCard>;
}

export default function AiEventReportView() {
  const params = useParams();
  const eventId = String(params?.eventId || '');
  const [summaryDoc, setSummaryDoc] = useState<SummaryDoc | null>(null);
  const [uploads, setUploads] = useState<PhotoUpload[]>([]);
  const [loading, setLoading] = useState(true);
  const [cohort, setCohort] = useState<'approved' | 'all' | 'rejected'>('approved');
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setUnauthenticated(false);
    setNotFound(false);
    try {
      const response = await fetch(`/api/analytics/ai/events/${eventId}/summary`, { cache: 'no-store' });
      if (response.status === 401) {
        setUnauthenticated(true);
        return;
      }
      if (response.ok || response.status === 404) {
        const archiveResponse = await fetch(`/api/photo-uploads?projectId=${encodeURIComponent(eventId)}`, { cache: 'no-store' });
        if (!archiveResponse.ok) throw new Error('Could not load upload coverage.');
        setUploads((await archiveResponse.json()).uploads || []);
      }
      if (response.status === 404) {
        setNotFound(true);
        return;
      }
      if (!response.ok) throw new Error('Could not load this event’s photo results.');
      const body = await response.json();
      setSummaryDoc(body.data || null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load this event’s photo results.');
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <AnalyticsStatePanel variant="loading" title="Loading photo results" description="Reading this event’s saved photo analysis rollups." />;
  if (unauthenticated) return <AnalyticsStatePanel variant="empty" title="Sign in to view these results" description="Photo analysis is available to administrators." />;
  if (error) return <AnalyticsStatePanel variant="error" title="Could not load the photo results" description={error} action={<button type="button" className="btn btn-secondary" onClick={() => void load()}>Retry</button>} />;
  const eventTabs = (
    <EntityWorkspaceTabs
      ariaLabel="Event workspace navigation"
      backHref="/admin/events"
      backLabel="Events"
      tabs={[
        { label: 'Overview', href: `/admin/events/${eventId}`, icon: 'event' },
        { label: 'Setup & Edit', href: `/admin/events/${eventId}/edit`, icon: 'settings' },
        { label: 'Camera', href: `/admin/events/${eventId}/camera`, icon: 'photo_camera' },
        { label: 'Metrics Table', href: `/admin/events/${eventId}/kyc-data`, icon: 'table_chart' },
        { label: 'AI Photo Proof', href: `/admin/analytics/ai/${eventId}`, icon: 'smart_toy' },
      ]}
    />
  );

  if (notFound || !summaryDoc) {
    return (
      <div className={styles.wrapper}>
        {eventTabs}
        <Link className={styles.backLink} href="/admin/analytics/ai">← AI analytics</Link>
        <UploadCoverage uploads={uploads} />
        {!uploads.some((u) => u.status === 'transferred') && (
          <AnalyticsStatePanel
            variant="empty"
            title="No photo results stored"
            description="Messmass has not received a completed Fanmass photo analysis for this event."
          />
        )}
      </div>
    );
  }

  const rootSummary = summaryDoc.summary;
  const cohorts = rootSummary.cohorts;
  const summary =
    cohort === 'rejected'
      ? (cohorts?.rejected ?? rootSummary)
      : cohort === 'all'
        ? (cohorts?.all ?? rootSummary)
        : (cohorts?.approved ?? rootSummary);
  const approvedCount = cohorts?.approved?.photoResultsReceived ?? rootSummary.photoResultsReceived ?? 0;
  const rejectedCount = cohorts?.rejected?.photoResultsReceived ?? 0;
  const allCount = cohorts?.all?.photoResultsReceived ?? approvedCount + rejectedCount;
  const resultCount = summary.photoResultsReceived ?? 0;
  const proofOrigin = summaryDoc.cameraEvent?.eventId || eventId;

  return (
    <div className={styles.wrapper}>
      {eventTabs}
      <Link className={styles.backLink} href="/admin/analytics/ai">← AI analytics</Link>
      <UploadCoverage uploads={uploads} />

      <AnalyticsSectionCard
        title="Photo cohort view"
        subtitle="Switch between Approved (published), All (total event footprint), and Rejected (consented declined photos) to inspect every demographic, emotion, merchandise, brand, and club breakdown."
      >
        <div className={styles.actionRow} role="group" aria-label="Photo analysis cohort">
          {([
            { key: 'approved', label: `Approved (${approvedCount.toLocaleString()})` },
            { key: 'all', label: `All (${allCount.toLocaleString()})` },
            { key: 'rejected', label: `Rejected (${rejectedCount.toLocaleString()})` },
          ] as const).map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={cohort === tab.key}
              onClick={() => setCohort(tab.key)}
              className={`btn btn-small ${cohort === tab.key ? 'btn-primary' : 'btn-secondary'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </AnalyticsSectionCard>

      {rootSummary.brandSafety && (
        <BrandSafetyReportSection
          brandSafety={rootSummary.brandSafety}
          approvedCohort={cohorts?.approved}
          rejectedCohort={cohorts?.rejected}
        />
      )}

      <KycGroupedBreakdowns summary={summary as Record<string, unknown>} />

      <AnalyticsSectionCard title={`Photo analysis results (${cohort === 'approved' ? 'Approved' : cohort === 'rejected' ? 'Rejected' : 'All'})`} subtitle="Messmass combines the stored results from individual Camera, Drive, and uploaded photos. No event-wide completion or audience projection is inferred.">
        <dl className={styles.metricsGrid}>
          <div className={styles.metricItem}><dt className={styles.metricLabel}>Photo results received</dt><dd className={styles.metricValue}>{resultCount}</dd></div>
          <div className={styles.metricItem}><dt className={styles.metricLabel}>Person appearances</dt><dd className={styles.metricValue}>{summary.peopleCounts?.measured ?? 0}</dd></div>
          <div className={styles.metricItem}><dt className={styles.metricLabel}>Person boxes</dt><dd className={styles.metricValue}>{summary.personBoxes ?? 0}</dd></div>
          <div className={styles.metricItem}><dt className={styles.metricLabel}>Face boxes</dt><dd className={styles.metricValue}>{summary.faceBoxes ?? 0}</dd></div>
        </dl>
        <p className={styles.shareNote}>Latest individual photo analysis received: {formatDate(summary.lastAnalyzedAt || summaryDoc.receivedAt)}. People count is a summed model estimate across photos, distinct from bounding boxes and attendee counts.</p>
      </AnalyticsSectionCard>

      {uploads.some((u) => u.status === 'transferred') && <UploadPhotoInspector eventId={eventId} />}
      {Object.keys(summary.uploadGroupSizes ?? {}).length > 0 && <CountsTable title="People together in uploaded photos" counts={summary.uploadGroupSizes} groupSizes />}
      {(summary.uploadReferenceMarks?.length ?? 0) > 0 && <MentionTable title="Logos matched to reference images in uploaded photos" mentions={summary.uploadReferenceMarks} />}
      {(summary.uploadCountryMarks?.length ?? 0) > 0 && <MentionTable title="Country names visible in uploaded photos" mentions={summary.uploadCountryMarks} />}
      {(summary.uploadSportsCandidates?.length ?? 0) > 0 && <MentionTable title="Unverified club, federation and team labels in uploaded photos" mentions={summary.uploadSportsCandidates} />}
      {(summary.uploadFashionCandidates?.length ?? 0) > 0 && <MentionTable title="Unverified fashion model labels in uploaded photos" mentions={summary.uploadFashionCandidates} />}
      <MentionTable title="Brand guesses (not confirmed, not on reports)" mentions={summary.brandMentions} />
      <MentionTable title="Club and federation guesses (not confirmed, not on reports)" mentions={summary.clubMentions} />
      <CountsTable title="Fashion item detections" counts={summary.brandAppearanceTypes} />
      <CountsTable title="Merchandise" counts={summary.merchandiseCounts} />
      <CountsTable title="Gender detections" counts={summary.genderProjection} />
      <CountsTable title="Age detections" counts={summary.ageProjection} />
      <CountsTable title="Emotion detections" counts={summary.emotionProjection} />
      <CountsTable title="Smile detections" counts={summary.smileProjection} />
      <CountsTable title="Accessory detections" counts={summary.accessoryProjection} />
      <AnalyticsSectionCard title="Content safety check" subtitle="Checked for nudity and sexual pictures only. Gestures, hate symbols or words, drink, drugs, violence and weapons are not checked. A person decides about a flagged photo.">
        <dl className={styles.metricsGrid}>
          <div className={styles.metricItem}><dt className={styles.metricLabel}>Photos checked</dt><dd className={styles.metricValue}>{summary.moderationPhotosReviewed ?? 0}</dd></div>
          <div className={styles.metricItem}><dt className={styles.metricLabel}>Photos flagged</dt><dd className={styles.metricValue}>{summary.moderationFlaggedPhotos ?? 0}</dd></div>
          <div className={styles.metricItem}><dt className={styles.metricLabel}>Photos not checked</dt><dd className={styles.metricValue}>{summary.moderationPhotosUnchecked ?? 0}</dd></div>
          <div className={styles.metricItem}><dt className={styles.metricLabel}>Flagged share of checked photos</dt><dd className={styles.metricValue}>{summary.moderationPhotosReviewed ? `${Math.round(((summary.moderationFlaggedPhotos || 0) / summary.moderationPhotosReviewed) * 1000) / 10}%` : 'Not available'}</dd></div>
        </dl>
        {!!summary.moderationFlaggedPhotos && <FlaggedPhotos eventId={eventId} />}
      </AnalyticsSectionCard>
      <CountsTable title="Flagged categories" counts={summary.prohibitedContentCounts} />
      <CountsTable title="Check severity" counts={summary.moderationSeverityCounts} />

      <AnalyticsSectionCard
        title="Per-photo results and human review"
        subtitle="Confirm, correct, or reject brand and club proof directly in Messmass, or inspect individual bounding boxes in Camera."
      >
        <div className={styles.cameraLinkSection}>
          <p className={styles.shareNote}>
            Every brand or club confirmation you save in Brand &amp; Club Proof Review immediately trains Fanmass for future events.
          </p>
          <div className={styles.actionRow}>
            <Link
              href={`/admin/fanmass-evidence?origin=${encodeURIComponent(proofOrigin)}`}
              className="btn btn-primary"
            >
              Review Brand &amp; Club Proof →
            </Link>
            {summaryDoc.cameraEvent?.analysisUrl ? (
              <a
                href={summaryDoc.cameraEvent.analysisUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary"
              >
                Open Camera Fanmass workspace ↗
              </a>
            ) : (
              <Link href={`/admin/events/${eventId}/camera`} className="btn btn-secondary">
                Configure Camera Link
              </Link>
            )}
          </div>
        </div>
      </AnalyticsSectionCard>

      <div><button type="button" className="btn btn-secondary" onClick={() => void load()}>Refresh results</button></div>
    </div>
  );
}
