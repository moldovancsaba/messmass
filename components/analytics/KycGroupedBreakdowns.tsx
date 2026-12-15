'use client';

import React, { useEffect, useMemo, useState } from 'react';
import AnalyticsSectionCard from './AnalyticsSectionCard';
import {
  DEFAULT_KYC_GROUPING_PRESETS,
  evaluateKycGroupingPreset,
  type KycGroupingDimension,
  type KycGroupingPreset,
} from '@/lib/kycGroupings';
import styles from './BrandSafetyReportSection.module.css';

interface KycGroupedBreakdownsProps {
  summary: Record<string, unknown>;
}

const DIMENSION_TITLES: Record<KycGroupingDimension, string> = {
  age: 'Sponsor & Custom Age Brackets',
  emotion: 'Fan Sentiment (Valence)',
  merchandise: 'Merchandise Commercial Tiers',
  group_size: 'Social Group Context',
  brand_placement: 'Brand Placement Categories',
  brand_safety: 'Brand Safety Risk Policy',
};

export default function KycGroupedBreakdowns({ summary }: KycGroupedBreakdownsProps) {
  const [presets, setPresets] = useState<KycGroupingPreset[]>([...DEFAULT_KYC_GROUPING_PRESETS]);
  const [selectedAgePresetId, setSelectedAgePresetId] = useState<string>('age_sponsor_iab');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/kyc-groupings', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.success && Array.isArray(data.presets)) {
          const active = (data.presets as KycGroupingPreset[]).filter((p) => p.enabled);
          if (active.length > 0) setPresets(active);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const agePresets = useMemo(() => presets.filter((p) => p.dimension === 'age' && p.enabled), [presets]);
  const activeAgePreset = useMemo(
    () => agePresets.find((p) => p.id === selectedAgePresetId) || agePresets[0] || null,
    [agePresets, selectedAgePresetId],
  );

  const ageEval = useMemo(
    () => (activeAgePreset ? evaluateKycGroupingPreset(activeAgePreset, summary) : null),
    [activeAgePreset, summary],
  );

  const otherEvals = useMemo(() => {
    const dims: KycGroupingDimension[] = ['emotion', 'merchandise', 'group_size', 'brand_placement'];
    return dims
      .map((dim) => {
        const preset = presets.find((p) => p.dimension === dim && p.enabled && p.isDefault)
          || presets.find((p) => p.dimension === dim && p.enabled);
        if (!preset) return null;
        const result = evaluateKycGroupingPreset(preset, summary);
        return result.total > 0 ? result : null;
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
  }, [presets, summary]);

  if (!ageEval && otherEvals.length === 0) return null;

  return (
    <AnalyticsSectionCard
      title="Configured KYC Report Groupings"
      subtitle="Dynamic sponsor-ready groupings configured in /admin/kyc (computed live from atomic detections)."
    >
      {activeAgePreset && ageEval && (
        <div>
          <h3 className={styles.subHeading}>{DIMENSION_TITLES.age}</h3>
          <div className={styles.kpiGrid}>
            {agePresets.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`btn btn-small ${p.id === activeAgePreset.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSelectedAgePresetId(p.id)}
              >
                {p.name}
              </button>
            ))}
          </div>
          {ageEval.total > 0 ? (
            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Age Bracket</th>
                    <th className={styles.numeric}>Detections</th>
                    <th className={styles.numeric}>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {ageEval.rows.map((row) => (
                    <tr key={row.key}>
                      <td>{row.label}</td>
                      <td className={styles.numeric}>{row.count.toLocaleString()}</td>
                      <td className={styles.numeric}>{row.sharePct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.note}>
              {ageEval.approximate
                ? 'This preset needs exact integer ages (ageHistogram). Switch to Generational or Classic 4-Bucket for legacy summaries.'
                : 'No age detections in this cohort yet.'}
            </p>
          )}
        </div>
      )}

      {otherEvals.map((ev) => (
        <div key={ev.presetId}>
          <h3 className={styles.subHeading}>
            {DIMENSION_TITLES[ev.dimension]} &mdash; {ev.name}
          </h3>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Group</th>
                  <th className={styles.numeric}>Count</th>
                  <th className={styles.numeric}>Share</th>
                </tr>
              </thead>
              <tbody>
                {ev.rows.map((row) => (
                  <tr key={row.key}>
                    <td>{row.label}</td>
                    <td className={styles.numeric}>{row.count.toLocaleString()}</td>
                    <td className={styles.numeric}>{row.sharePct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </AnalyticsSectionCard>
  );
}
