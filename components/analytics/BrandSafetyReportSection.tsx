'use client';

import React from 'react';
import AnalyticsSectionCard from './AnalyticsSectionCard';
import type { BrandSafetySummary } from '@/lib/brandSafetyAnalytics';
import styles from './BrandSafetyReportSection.module.css';

type Counts = Record<string, number>;

interface CohortSnapshot {
  photoResultsReceived?: number;
  peopleCounts?: { measured?: number };
  genderProjection?: Counts;
  emotionProjection?: Counts;
  merchandiseCounts?: Counts;
}

interface BrandSafetyReportSectionProps {
  brandSafety: BrandSafetySummary;
  approvedCohort?: CohortSnapshot;
  rejectedCohort?: CohortSnapshot;
}

const REASON_LABELS: Record<string, string> = {
  offensive_gesture: 'Offensive hand gesture',
  nudity: 'Nudity or sexual content',
  alcohol: 'Alcohol',
  drugs: 'Drugs or smoking',
  violence: 'Violence or weapons',
  hate: 'Hate symbol or offensive text',
  competitor_brand: 'Competitor or unwanted brand',
  political: 'Political message',
  forbidden: 'Other forbidden content',
  poor_quality: 'Unusable: blurry, dark or no face',
  spam_test: 'Test, spam or not a selfie',
  other: 'Other reason',
  unspecified: 'Unspecified rejection reason',
};

function sharePct(counts: Counts | undefined, key: string): string {
  if (!counts) return '—';
  const total = Object.values(counts).reduce((sum, n) => sum + (Number.isFinite(n) && n > 0 ? n : 0), 0);
  if (total <= 0) return '—';
  const value = counts[key] || 0;
  return `${Math.round((value / total) * 1000) / 10}%`;
}

export default function BrandSafetyReportSection({
  brandSafety,
  approvedCohort,
  rejectedCohort,
}: BrandSafetyReportSectionProps) {
  const totalRejected = Math.max(0, brandSafety.rejectedPhotos);
  const tierPct = (n: number) => (totalRejected > 0 ? Math.min(100, Math.round((n / totalRejected) * 100)) : 0);
  const brandIncidents = brandSafety.brandProtection.reduce((sum, b) => sum + b.interceptedUnsafe, 0);
  const clubIncidents = brandSafety.clubProtection.reduce((sum, c) => sum + c.interceptedUnsafe, 0);
  const reasonEntries = Object.entries(brandSafety.reasonCounts || {})
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const brandsWithUnsafe = brandSafety.brandProtection.filter((b) => b.interceptedUnsafe > 0);
  const clubsWithUnsafe = brandSafety.clubProtection.filter((c) => c.interceptedUnsafe > 0);

  return (
    <AnalyticsSectionCard
      title="Brand & Club Reputation Protection"
      subtitle="Observed safety and reputation protection metrics from approved and consented declined photos. Quality/blur rejections are separated from genuine reputation threats."
    >
      <dl className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <dt className={styles.kpiLabel}>Published Gallery Safety</dt>
          <dd className={styles.kpiValue}>{brandSafety.publishedSafetyPct}%</dd>
          <p className={styles.kpiSub}>
            {brandSafety.publishedSafePhotos.toLocaleString()} of {brandSafety.approvedPhotos.toLocaleString()} approved clean
          </p>
        </div>
        <div className={styles.kpiCard}>
          <dt className={styles.kpiLabel}>Reputation Threats Intercepted</dt>
          <dd className={styles.kpiValue}>
            {brandSafety.reputationThreatsIntercepted.toLocaleString()}
          </dd>
          <p className={styles.kpiSub}>
            {brandSafety.threatInterceptionPct !== null
              ? `${brandSafety.threatInterceptionPct}% interception rate`
              : 'No safety threats detected'}
          </p>
        </div>
        <div className={styles.kpiCard}>
          <dt className={styles.kpiLabel}>Brand Appearances Protected</dt>
          <dd className={styles.kpiValue}>{brandIncidents.toLocaleString()}</dd>
          <p className={styles.kpiSub}>
            Unsafe logo appearances blocked before publication
          </p>
        </div>
        <div className={styles.kpiCard}>
          <dt className={styles.kpiLabel}>Club Appearances Protected</dt>
          <dd className={styles.kpiValue}>{clubIncidents.toLocaleString()}</dd>
          <p className={styles.kpiSub}>
            Unsafe crest/kit appearances blocked before publication
          </p>
        </div>
      </dl>

      {totalRejected > 0 && (
        <>
          <h3 className={styles.subHeading}>Rejection Risk Tiers ({totalRejected.toLocaleString()} declined photos analysed)</h3>
          <div className={styles.tierBars}>
            <div className={styles.tierRow}>
              <span>Critical Reputation Risk</span>
              <progress
                className={styles.tierProgressCritical}
                value={tierPct(brandSafety.riskTiers.critical)}
                max={100}
                aria-label="Critical reputation risk share"
              />
              <span className={styles.numeric}>{brandSafety.riskTiers.critical.toLocaleString()}</span>
            </div>
            <div className={styles.tierRow}>
              <span>Commercial / Sponsor Risk</span>
              <progress
                className={styles.tierProgressCommercial}
                value={tierPct(brandSafety.riskTiers.commercial)}
                max={100}
                aria-label="Commercial and sponsor risk share"
              />
              <span className={styles.numeric}>{brandSafety.riskTiers.commercial.toLocaleString()}</span>
            </div>
            <div className={styles.tierRow}>
              <span>Quality / Operational</span>
              <progress
                className={styles.tierProgressQuality}
                value={tierPct(brandSafety.riskTiers.quality)}
                max={100}
                aria-label="Quality and operational rejection share"
              />
              <span className={styles.numeric}>{brandSafety.riskTiers.quality.toLocaleString()}</span>
            </div>
          </div>
        </>
      )}

      {reasonEntries.length > 0 && (
        <>
          <h3 className={styles.subHeading}>Rejection Reasons Breakdown</h3>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Reason</th>
                  <th className={styles.numeric}>Declined Photos</th>
                </tr>
              </thead>
              <tbody>
                {reasonEntries.map(([key, count]) => (
                  <tr key={key}>
                    <td>{REASON_LABELS[key] || key}</td>
                    <td className={styles.numeric}>{count.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {brandsWithUnsafe.length > 0 && (
        <>
          <h3 className={styles.subHeading}>Sponsor Brand Reputation Shield</h3>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Brand</th>
                  <th className={styles.numeric}>Approved</th>
                  <th className={styles.numeric}>Unsafe Intercepted</th>
                  <th className={styles.numeric}>Protected Share</th>
                </tr>
              </thead>
              <tbody>
                {brandsWithUnsafe.map((row) => (
                  <tr key={row.name}>
                    <td>{row.name}</td>
                    <td className={styles.numeric}>{row.approved.toLocaleString()}</td>
                    <td className={styles.numeric}>{row.interceptedUnsafe.toLocaleString()}</td>
                    <td className={styles.numeric}>{row.protectedPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {clubsWithUnsafe.length > 0 && (
        <>
          <h3 className={styles.subHeading}>Club &amp; Federation Reputation Shield</h3>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Club / Federation</th>
                  <th className={styles.numeric}>Approved</th>
                  <th className={styles.numeric}>Unsafe Intercepted</th>
                  <th className={styles.numeric}>Protected Share</th>
                </tr>
              </thead>
              <tbody>
                {clubsWithUnsafe.map((row) => (
                  <tr key={row.name}>
                    <td>{row.name}</td>
                    <td className={styles.numeric}>{row.approved.toLocaleString()}</td>
                    <td className={styles.numeric}>{row.interceptedUnsafe.toLocaleString()}</td>
                    <td className={styles.numeric}>{row.protectedPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {totalRejected > 0 && approvedCohort && rejectedCohort && (
        <>
          <h3 className={styles.subHeading}>Approved vs. Rejected Cohort Comparison</h3>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Metric</th>
                  <th className={styles.numeric}>Approved</th>
                  <th className={styles.numeric}>Rejected</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Photos analysed</td>
                  <td className={styles.numeric}>{(approvedCohort.photoResultsReceived ?? 0).toLocaleString()}</td>
                  <td className={styles.numeric}>{(rejectedCohort.photoResultsReceived ?? 0).toLocaleString()}</td>
                </tr>
                <tr>
                  <td>People detected</td>
                  <td className={styles.numeric}>{(approvedCohort.peopleCounts?.measured ?? 0).toLocaleString()}</td>
                  <td className={styles.numeric}>{(rejectedCohort.peopleCounts?.measured ?? 0).toLocaleString()}</td>
                </tr>
                <tr>
                  <td>Female share</td>
                  <td className={styles.numeric}>{sharePct(approvedCohort.genderProjection, 'female')}</td>
                  <td className={styles.numeric}>{sharePct(rejectedCohort.genderProjection, 'female')}</td>
                </tr>
                <tr>
                  <td>Male share</td>
                  <td className={styles.numeric}>{sharePct(approvedCohort.genderProjection, 'male')}</td>
                  <td className={styles.numeric}>{sharePct(rejectedCohort.genderProjection, 'male')}</td>
                </tr>
                <tr>
                  <td>Happy emotion share</td>
                  <td className={styles.numeric}>{sharePct(approvedCohort.emotionProjection, 'happy')}</td>
                  <td className={styles.numeric}>{sharePct(rejectedCohort.emotionProjection, 'happy')}</td>
                </tr>
                <tr>
                  <td>Angry / Disgusted share</td>
                  <td className={styles.numeric}>
                    {(() => {
                      const c = approvedCohort.emotionProjection;
                      if (!c) return '—';
                      const total = Object.values(c).reduce((s, n) => s + (n > 0 ? n : 0), 0);
                      return total > 0 ? `${Math.round((((c.angry || 0) + (c.disgusted || 0)) / total) * 1000) / 10}%` : '—';
                    })()}
                  </td>
                  <td className={styles.numeric}>
                    {(() => {
                      const c = rejectedCohort.emotionProjection;
                      if (!c) return '—';
                      const total = Object.values(c).reduce((s, n) => s + (n > 0 ? n : 0), 0);
                      return total > 0 ? `${Math.round((((c.angry || 0) + (c.disgusted || 0)) / total) * 1000) / 10}%` : '—';
                    })()}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}

      <p className={styles.note}>
        Privacy guarantee: only declined photos with verified participant opt-in consent are analysed, and rejected photo images are never shown in public or partner galleries.
      </p>
    </AnalyticsSectionCard>
  );
}
