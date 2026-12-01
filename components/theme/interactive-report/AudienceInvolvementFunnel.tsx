'use client';
/* eslint-disable react/forbid-dom-props */

import React, { useState } from 'react';
import styles from './interactive-report.module.css';

interface AudienceInvolvementFunnelProps {
  totalVenueCapacity: number;
  totalGateAttendance: number;
  totalPeopleDetected: number;
  totalOptIns: number;
  totalRegistered?: number;
  totalPhotosProcessed?: number;
  eventCount?: number;
  className?: string;
}

export default function AudienceInvolvementFunnel({
  totalVenueCapacity,
  totalGateAttendance,
  totalPeopleDetected,
  totalOptIns,
  totalRegistered = 0,
  totalPhotosProcessed = 0,
  eventCount = 1,
  className = '',
}: AudienceInvolvementFunnelProps) {
  const [showAveragePerMatch, setShowAveragePerMatch] = useState(false);

  const divisor = showAveragePerMatch && eventCount > 0 ? eventCount : 1;

  const cap = Math.round(totalVenueCapacity / divisor);
  const att = Math.round(totalGateAttendance / divisor);
  const photo = Math.round(totalPeopleDetected / divisor);
  // WHAT: Consent records come from registrations only; marketing opt-ins never stand in for them (owner answer 555-2).
  const rawRightsConsents = totalRegistered > 0 ? totalRegistered : 0;
  const rightsConsents = Math.round(rawRightsConsents / divisor);
  const rawLeads = totalOptIns;
  const leads = Math.round(rawLeads / divisor);

  // Conversion calculations
  const fillRate = totalVenueCapacity > 0 ? Math.round((totalGateAttendance / totalVenueCapacity) * 1000) / 10 : 0;
  const captureRate = totalGateAttendance > 0 ? Math.round((totalPeopleDetected / totalGateAttendance) * 1000) / 10 : 0;
  const rightsPhotoDenominator = totalPhotosProcessed > 0 ? totalPhotosProcessed : rawRightsConsents;
  const rightsRate = rightsPhotoDenominator > 0 && rightsConsents > 0
    ? Math.min(100, Math.round((rawRightsConsents / rightsPhotoDenominator) * 1000) / 10)
    : 0;
  const optInConsentPct = rawRightsConsents > 0 && rawLeads > 0
    ? Math.min(100, Math.round((rawLeads / rawRightsConsents) * 1000) / 10)
    : null;

  const stages = [
    {
      id: 'capacity',
      title: 'Nominal Stadium Capacity',
      icon: '🏟️',
      value: cap,
      badgeText: 'Base Footprint',
      description: 'Cumulative nominal seat inventory across all matchday venues',
    },
    {
      id: 'attendance',
      title: 'Actual Gate Attendance',
      icon: '🎟️',
      value: att,
      conversionFromPrev: `${fillRate}% Seat Occupancy`,
      conversionDetail: `${Math.round(100 - fillRate)}% Unoccupied Seats`,
      badgeText: `${fillRate}% Utilization`,
      description: 'Official ticketed attendance recorded by venues & leagues',
    },
    {
      id: 'photos',
      title: 'Detected Photo Audience',
      icon: '📸',
      value: photo,
      conversionFromPrev: `${captureRate}% Photo Participation`,
      conversionDetail: `from ${totalPhotosProcessed.toLocaleString()} analyzed photos`,
      badgeText: `${captureRate}% Exposure`,
      description: 'Total fan appearances detected across analyzed matchday photos',
    },
    {
      id: 'rights',
      title: 'Privacy, Terms & Image Usage Rights',
      icon: '🛡️',
      value: rightsConsents,
      conversionFromPrev: `${rightsRate}% Image Consent`,
      conversionDetail: rawRightsConsents > 0
        ? `${rightsRate}% of ${rightsPhotoDenominator.toLocaleString()} analyzed photos accepted Privacy Policy, Terms & image usage rights`
        : 'No consent records stored for this scope',
      badgeText: rawRightsConsents > 0 ? `${rightsRate}% Terms Accepted` : 'Not Measured',
      description: 'Photos where fans accepted Privacy Policy & Terms and granted commercial image usage rights',
    },
    {
      id: 'leads',
      title: 'Active Marketing Opt-ins',
      icon: '🎯',
      value: leads,
      conversionFromPrev: optInConsentPct !== null ? `${optInConsentPct}% Marketing Opt-in Rate` : undefined,
      conversionDetail: rawLeads > 0
        ? optInConsentPct !== null
          ? `${rawLeads.toLocaleString()} of ${rawRightsConsents.toLocaleString()} consented submissions opted into marketing communications`
          : `${rawLeads.toLocaleString()} marketing opt-ins (no consent records to compare with)`
        : 'No marketing opt-in records stored for this scope',
      badgeText: optInConsentPct !== null ? `${optInConsentPct}% Marketing Opt-in` : rawLeads > 0 ? 'Opt-ins recorded' : 'Not Measured',
      description: 'Fans who explicitly opted into commercial & club marketing communications',
    },
  ];

  const visibleStages = stages.filter((s) => s.value > 0);
  if (visibleStages.length === 0) return null;

  return (
    <article className={`${styles.bentoPanel} ${className}`}>
      <header className={styles.bentoPanelHeader}>
        <div className={styles.bentoPanelTitle}>
          <span className={styles.bentoPanelIcon} aria-hidden="true">📈</span>
          <h2 className={styles.gdsCardTitle}>Multi-tier audience involvement funnel</h2>
        </div>

        {eventCount > 1 && (
          <div className={styles.bentoToggle}>
            <button
              type="button"
              onClick={() => setShowAveragePerMatch(false)}
              className={`${styles.bentoToggleBtn} ${!showAveragePerMatch ? styles.bentoToggleBtnActive : ''}`}
            >
              Campaign Total
            </button>
            <button
              type="button"
              onClick={() => setShowAveragePerMatch(true)}
              className={`${styles.bentoToggleBtn} ${showAveragePerMatch ? styles.bentoToggleBtnActive : ''}`}
            >
              Avg / Match ({eventCount})
            </button>
          </div>
        )}
      </header>
      <div className={`${styles.bentoPanelBody} ${styles.gdsStack}`}>

      {/* Tapered Trapezoid Funnel Steps */}
      <div className={styles.funnelTrapezoidList}>
        {visibleStages.map((stage, idx) => {
          const stageClass =
            idx === 1
              ? styles.funnelTrapezoidStage2
              : idx === 2
                ? styles.funnelTrapezoidStage3
                : idx === 3
                  ? styles.funnelTrapezoidStage4
                  : idx === 4
                    ? styles.funnelTrapezoidStage5
                    : '';
          const visibleStages = stages.filter((s) => s.value > 0);
  if (visibleStages.length === 0) return null;

  return (
            <div key={stage.id} className={`${styles.funnelTrapezoidStage} ${stageClass}`}>
              <div className={styles.funnelTrapezoidMeta}>
                <span className={styles.funnelTrapezoidIcon} aria-hidden="true">{stage.icon}</span>
                <div>
                  <div className={styles.funnelTrapezoidTitle}>{stage.title}</div>
                  <div className={styles.funnelTrapezoidSub}>
                    {idx > 0 && stage.conversionFromPrev
                      ? `${stage.conversionFromPrev} · ${stage.conversionDetail}`
                      : stage.description}
                  </div>
                </div>
              </div>
              <div className={styles.funnelTrapezoidRight}>
                <div className={styles.funnelTrapezoidVal}>{stage.value.toLocaleString()}</div>
                <div className={styles.funnelTrapezoidBadge}>{stage.badgeText}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Summary Narrative Callout */}
      <div className={`${styles.gdsFooterNote} ${styles.gdsCaption}`}>
        💡 <strong>Executive Summary:</strong> Across {eventCount} matches, the total venue capacity of{' '}
        <strong className={styles.gdsNum}>{totalVenueCapacity.toLocaleString()} seats</strong> yielded{' '}
        <strong className={styles.gdsNum}>{totalGateAttendance.toLocaleString()} attendees</strong> ({fillRate}% utilization). Photographic sampling
        captured <strong className={styles.gdsNum}>{totalPeopleDetected.toLocaleString()} fan exposures</strong> ({captureRate}% visual reach),
        culminating in <strong className={styles.gdsNum}>{leads.toLocaleString()} direct sponsor leads</strong>.
      </div>
      </div>
    </article>
  );
}
