'use client';

import { consistentRate } from '@/lib/consistentRate';
import React, { useState } from 'react';
import { CommercialBrandStat, ClubPodiumStat } from './ExecutivePodiumGrid';
import styles from './interactive-report.module.css';

export interface ExecutiveBentoGridProps {
  scopeName: string;
  eventsCount: number;
  totalPhotos: number;
  analyzedImages: number | null;
  fanAppearances: number | null;
  registeredFans: number | null;
  resolvedOptIns: number;
  resolvedRegistered: number;
  resolvedCtaClicks: number;
  optInRate: number | null;
  vettingApprovalRate: number | null;
  avgPhotosPerUser?: number | null;
  genders: {
    male: number;
    female: number;
    malePct: number;
    femalePct: number;
  } | null;
  ageGroups: {
    children: number;
    teens: number;
    adults: number;
    seniors: number;
  } | null;
  referenceMarks?: Record<string, number>;
  countryMarks?: Record<string, number>;
  detectedMerchandise?: Record<string, number>;
  fansWithMerch?: number;
  brands: CommercialBrandStat[];
  clubs: ClubPodiumStat[];
  indoorMatchesCount?: number;
  outdoorMatchesCount?: number;
  totalVenueCapacity?: number;
  /** Attendance ÷ seats over matches that have both; null when unknown (owner answer 555-2). */
  capacityUtilization?: number | null;
  attendanceWithCapacity?: number;
  sightings?: import('@/lib/attendanceRate').Per100 | null;
  totalGateAttendance?: number;
  topEmotions?: Array<{ emotion: string; count: number }>;
  onSelectBrand: (brand: CommercialBrandStat) => void;
  onSelectClub: (club: ClubPodiumStat) => void;
  onViewAllBrands: () => void;
  onViewAllClubs: () => void;
  onViewFunnel?: () => void;
  onViewTerritoryMap?: () => void;
}

export default function ExecutiveBentoGrid({
  scopeName,
  eventsCount,
  totalPhotos,
  analyzedImages,
  fanAppearances,
  registeredFans,
  resolvedOptIns,
  resolvedRegistered,
  resolvedCtaClicks,
  optInRate,
  vettingApprovalRate,
  avgPhotosPerUser = null,
  genders,
  ageGroups,
  referenceMarks,
  countryMarks,
  detectedMerchandise,
  fansWithMerch = 0,
  brands,
  clubs,
  indoorMatchesCount = 0,
  outdoorMatchesCount = 0,
  totalVenueCapacity = 0,
  capacityUtilization = null,
  attendanceWithCapacity = 0,
  sightings = null,
  totalGateAttendance = 0,
  topEmotions = [],
  onSelectBrand,
  onSelectClub,
  onViewAllBrands,
  onViewAllClubs,
  onViewFunnel,
  onViewTerritoryMap,
}: ExecutiveBentoGridProps) {
  const [rankingTab, setRankingTab] = useState<'brands' | 'clubs'>(
    brands.length > 0 ? 'brands' : 'clubs'
  );

  // Audience calculations
  const genderTotal = genders ? genders.male + genders.female : 0;
  const malePct = genders ? genders.malePct : 0;
  const femalePct = genders ? genders.femalePct : 0;

  const ageRows = ageGroups
    ? [
        { label: 'Children', count: ageGroups.children },
        { label: 'Teenagers', count: ageGroups.teens },
        { label: 'Adults', count: ageGroups.adults },
        { label: 'Seniors', count: ageGroups.seniors },
      ]
    : [];
  const ageTotal = ageRows.reduce((sum, r) => sum + r.count, 0);

  const merch = detectedMerchandise ?? {};
  const itemRows = ([
    ['Jerseys and kits', (merch.jersey ?? 0) + (merch.kit ?? 0)],
    ['Scarves', merch.scarf ?? 0],
    ['Flags', merch.flag ?? 0],
    ['Caps', merch.cap ?? 0],
  ] as Array<[string, number]>).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);

  // Funnel calculations
  const stage1Val = analyzedImages ?? totalPhotos;
  const stage2Val = fanAppearances ?? 0;
  const stage3Val = resolvedOptIns;
  const computedOptInPct =
    optInRate !== null
      ? optInRate
      : resolvedRegistered > 0 && resolvedOptIns > 0 && resolvedOptIns <= resolvedRegistered
        ? Math.round((resolvedOptIns / resolvedRegistered) * 1000) / 10
        : null;

  const hasAttendance = totalVenueCapacity > 0 && totalGateAttendance > 0;
  const journeySteps = hasAttendance
    ? 2 + [stage2Val, resolvedRegistered, stage3Val].filter((n) => n > 0).length
    : [stage1Val, stage2Val, stage3Val].filter((n) => n > 0).length;

  // Brand Protection / Consent calculations
  const hasVetting = vettingApprovalRate !== null;
  const refusedPct = hasVetting ? Math.max(0, Math.round((100 - vettingApprovalRate) * 10) / 10) : 0;
  const consentShare = resolvedOptIns > 0 ? consistentRate(resolvedOptIns, resolvedRegistered) : null;
  const consentPct = consentShare === null ? null : Math.round(consentShare * 10) / 10;

  // Rankings (Brands / Clubs)
  const sortedBrands = [...brands].sort((a, b) => b.count - a.count);
  const sortedClubs = [...clubs].sort((a, b) => b.count - a.count);
  const activeItems =
    rankingTab === 'brands'
      ? sortedBrands.map((b) => ({ key: b.brand, name: b.brand, count: b.count, logoUrl: b.logoUrl, rawBrand: b, rawClub: null }))
      : sortedClubs.map((c) => ({ key: c.club, name: c.club, count: c.count, logoUrl: c.logoUrl, rawBrand: null, rawClub: c }));

  // Location / Atmosphere split
  const totalVenueCoded = indoorMatchesCount + outdoorMatchesCount;
  const indoorPct = totalVenueCoded > 0 ? Math.round((indoorMatchesCount / totalVenueCoded) * 1000) / 10 : 0;
  const outdoorPct = totalVenueCoded > 0 ? Math.round((outdoorMatchesCount / totalVenueCoded) * 1000) / 10 : 0;
  const topEmotion = topEmotions[0] ?? null;

  // Commercial & Merchandise
  const topCommercialBrands = sortedBrands.slice(0, 4);
  const maxCommercialCount = topCommercialBrands[0]?.count || 1;
  const topClubsList = sortedClubs.slice(0, 4);
  const maxClubCount = topClubsList[0]?.count || 1;

  return (
    <section className={styles.bentoGrid} aria-label={`${scopeName} executive bento overview`}>
      {/* 1. AUDIENCE COMPOSITION */}
      {(genderTotal > 0 || ageTotal > 0 || (fanAppearances ?? 0) > 0) && (
      <article className={`${styles.bentoPanel} ${styles.bentoAudience}`}>
        <header className={styles.bentoPanelHeader}>
          <div className={styles.bentoPanelTitle}>
            <span className={styles.bentoPanelIcon} aria-hidden="true">👥</span>
            <h2 className={styles.gdsCardTitle}>Audience Demographics</h2>
          </div>
          <span className={styles.bentoPanelStatus}>
            {fanAppearances !== null ? `${fanAppearances.toLocaleString()} person appearances` : 'Photo detections'}
          </span>
        </header>
        <div className={styles.bentoPanelBody}>
          <p className={styles.bentoBenefit}>
            Shares use the appearances with a recorded classification in each breakdown.
          </p>
          {genders && genderTotal > 0 ? (
            <div className={styles.bentoDonutMajor}>
              <div className={styles.bentoDonut}>
                <svg viewBox="0 0 42 42" className={styles.donutSvg} aria-hidden="true">
                  <circle cx="21" cy="21" r="15.9155" className={styles.donutTrack} />
                  <circle
                    cx="21"
                    cy="21"
                    r="15.9155"
                    className={styles.donutArcPrimary}
                    strokeDasharray={`${malePct} ${Math.max(0, 100 - malePct)}`}
                  />
                </svg>
                <div className={styles.bentoDonutCenter}>
                  <strong className={`${styles.gdsCardTitle} ${styles.gdsNum}`}>{malePct}%</strong>
                  <span className={styles.gdsCaption}>Male</span>
                </div>
              </div>
              <div className={styles.bentoLegend}>
                {genders.male > 0 && <div className={styles.bentoLegendRow}>
                  <span className={styles.bentoLegendDotPrimary} />
                  <div>
                    <div className={`${styles.gdsCardTitle} ${styles.gdsNum}`}>{malePct}%</div>
                    <div className={styles.gdsCaption}>Male ({genders.male.toLocaleString()})</div>
                  </div>
                </div>}
                {genders.female > 0 && <div className={styles.bentoLegendRow}>
                  <span className={styles.bentoLegendDotMuted} />
                  <div>
                    <div className={`${styles.gdsCardTitle} ${styles.gdsNum}`}>{femalePct}%</div>
                    <div className={styles.gdsCaption}>Female ({genders.female.toLocaleString()})</div>
                  </div>
                </div>}
              </div>
            </div>
          ) : null}

          {ageTotal > 0 && (
            <>
              <div className={styles.bentoSubhead}>
                <strong className={styles.gdsCaption}>Age groups</strong>
                <span className={styles.gdsCaption}>{ageTotal.toLocaleString()} samples</span>
              </div>
              <div className={styles.bentoBarList}>
                {ageRows.filter((row) => row.count > 0).map((row) => {
                  const pct = Math.round((row.count / ageTotal) * 1000) / 10;
                  return (
                    <div key={row.label} className={styles.bentoBarRow}>
                      <span className={styles.gdsCaption}>{row.label}</span>
                      <div className={styles.bentoBarTrackWrap}>
                        <svg viewBox="0 0 100 8" preserveAspectRatio="none" className={styles.bentoBarSvg} aria-hidden="true">
                          <rect x="0" y="0" width={Math.max(2, pct)} height="8" rx="0" className={styles.bentoBarFillRect} />
                        </svg>
                      </div>
                      <span className={`${styles.gdsCaption} ${styles.gdsNum}`}>{pct}%</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          <div className={styles.bentoFootnote}>
            {fanAppearances !== null &&
              [['Unknown gender', fanAppearances - genderTotal], ['Unknown age', fanAppearances - ageTotal]]
                .filter(([, n]) => (n as number) > 0)
                .map(([label, n]) => `${label}: ${(n as number).toLocaleString()}`)
                .join(' · ')}
          </div>
        </div>
      </article>
      )}

      {referenceMarks && Object.keys(referenceMarks).length > 0 && <article className={`${styles.bentoPanel} ${styles.bentoData}`}>
        <h2 className={styles.gdsCardTitle}>Logos matched to reference images</h2>
        <p className={styles.gdsCaption}>Photos where logo features match catalogue artwork or a verified photo crop. The same photo can also contain a readable name.</p>
        <dl>{Object.entries(referenceMarks).sort((a, b) => b[1] - a[1]).map(([name, count]) =>
          <div key={name}><dt>{name}</dt><dd>{count.toLocaleString()}</dd></div>)}</dl>
      </article>}
      {countryMarks && Object.keys(countryMarks).length > 0 && <article className={`${styles.bentoPanel} ${styles.bentoData}`}>
        <h2 className={styles.gdsCardTitle}>Country names visible in photos</h2>
        <p className={styles.gdsCaption}>Photos with readable country lettering on clothing, flags, banners or signs. Each country counts once per photo.</p>
        <dl>{Object.entries(countryMarks).sort((a, b) => b[1] - a[1]).map(([name, count]) =>
          <div key={name}><dt>{name}</dt><dd>{count.toLocaleString()}</dd></div>)}</dl>
      </article>}
      {fansWithMerch > 0 && <article className={`${styles.bentoPanel} ${styles.bentoData}`}>
        <h2 className={styles.gdsCardTitle}>Fans with merchandise</h2>
        <div className={`${styles.bentoDataFigure} ${styles.gdsNum}`}>{fansWithMerch.toLocaleString()}</div>
        <p className={styles.gdsCaption}>
          Estimate{fanAppearances ? `: ${((fansWithMerch / fanAppearances) * 100).toFixed(1)}% of the ${fanAppearances.toLocaleString()} people seen in photos` : ''}.
          Each item seen counts for one person, so the real number is likely higher.
        </p>
        <dl>{itemRows.map(([item, count]) => <div key={item}><dt>{item}</dt><dd>{count.toLocaleString()}</dd></div>)}</dl>
      </article>}
      {/* 2. ACTIVATION & FUNNEL */}
      {journeySteps >= 2 && (
      <article className={`${styles.bentoPanel} ${styles.bentoActivation}`}>
        <header className={styles.bentoPanelHeader}>
          <div className={styles.bentoPanelTitle}>
            <span className={styles.bentoPanelIcon} aria-hidden="true">📈</span>
            <h2 className={styles.gdsCardTitle}>{hasAttendance ? 'From Attendance to Opt-In' : 'Photos, People and Opt-ins'}</h2>
          </div>
          {eventsCount > 1 && <span className={styles.bentoPanelStatus}>{eventsCount.toLocaleString()} matches</span>}
        </header>
        <div className={styles.bentoPanelBody}>
          <p className={styles.bentoBenefit}>
            Each figure is its own count: they are not steps of the same people.
          </p>
          {hasAttendance ? (
            <div className={styles.bentoFunnelSteps}>
              <div className={styles.bentoFunnelStage}>
                <div className={styles.bentoFunnelInfo}>
                  <span className={styles.bentoFunnelTitle}>Stadium capacity</span>
                  <span className={styles.bentoFunnelSub}>Nominal seat inventory</span>
                </div>
                <strong className={styles.bentoFunnelVal}>{totalVenueCapacity.toLocaleString()}</strong>
              </div>
              <div className={`${styles.bentoFunnelStage} ${styles.bentoFunnelStage2}`}>
                <div className={styles.bentoFunnelInfo}>
                  <span className={styles.bentoFunnelTitle}>Gate attendance</span>
                  {capacityUtilization !== null && (
                    <span className={styles.bentoFunnelSub}>
                      {capacityUtilization}% of those seats
                      {totalGateAttendance > attendanceWithCapacity
                        ? ` • ${(totalGateAttendance - attendanceWithCapacity).toLocaleString()} more at events with no stored capacity`
                        : ''}
                    </span>
                  )}
                </div>
                <strong className={styles.bentoFunnelVal}>{(attendanceWithCapacity || totalGateAttendance).toLocaleString()}</strong>
              </div>
              {stage2Val > 0 && (
              <div className={`${styles.bentoFunnelStage} ${styles.bentoFunnelStage3}`}>
                <div className={styles.bentoFunnelInfo}>
                  <span className={styles.bentoFunnelTitle}>Photo audience</span>
                  <span className={styles.bentoFunnelSub}>
                    {sightings
                      ? `${sightings.per100} sightings per 100 attendees${sightings.events > 1 ? ` (${sightings.events.toLocaleString()} events with both)` : ''}`
                      : 'People seen in photos, counted once per photo'}
                  </span>
                </div>
                <strong className={styles.bentoFunnelVal}>
                  {stage2Val.toLocaleString()}
                </strong>
              </div>
              )}
              {resolvedRegistered > 0 && (
              <div className={`${styles.bentoFunnelStage} ${styles.bentoFunnelStage4}`}>
                <div className={styles.bentoFunnelInfo}>
                  <span className={styles.bentoFunnelTitle}>Registered fans</span>
                  <span className={styles.bentoFunnelSub}>
                    {avgPhotosPerUser !== null ? `${avgPhotosPerUser} photos / fan avg` : 'Account registrations'}
                  </span>
                </div>
                <strong className={styles.bentoFunnelVal}>
                  {resolvedRegistered.toLocaleString()}
                </strong>
              </div>
              )}
              {stage3Val > 0 && (
              <div className={`${styles.bentoFunnelStage} ${styles.bentoFunnelStage5}`}>
                <div className={styles.bentoFunnelInfo}>
                  <span className={styles.bentoFunnelTitle}>Marketing opt-ins</span>
                  <span className={styles.bentoFunnelSub}>
                    {computedOptInPct !== null ? `${computedOptInPct}% opt-in rate` : 'Consented leads'}
                  </span>
                </div>
                <strong className={styles.bentoFunnelVal}>
                  {stage3Val.toLocaleString()}
                </strong>
              </div>
              )}
            </div>
          ) : (
            <div className={`${styles.bentoFunnelSteps} ${styles.bentoFunnelPlain}`}>
              {stage1Val > 0 && (
              <div className={styles.bentoFunnelStage}>
                <div className={styles.bentoFunnelInfo}>
                  <span className={styles.bentoFunnelTitle}>Photos captured</span>
                  <span className={styles.bentoFunnelSub}>
                    {avgPhotosPerUser !== null ? `${avgPhotosPerUser} photos / fan avg` : 'Submitted & analyzed'}
                  </span>
                </div>
                <strong className={styles.bentoFunnelVal}>
                  {stage1Val.toLocaleString()}
                </strong>
              </div>
              )}
              {stage2Val > 0 && (
              <div className={`${styles.bentoFunnelStage} ${styles.bentoFunnelStage2}`}>
                <div className={styles.bentoFunnelInfo}>
                  <span className={styles.bentoFunnelTitle}>People engaged</span>
                  <span className={styles.bentoFunnelSub}>
                    {fanAppearances !== null ? 'Person appearances across photos' : 'Registered fans'}
                  </span>
                </div>
                <strong className={styles.bentoFunnelVal}>
                  {stage2Val.toLocaleString()}
                </strong>
              </div>
              )}
              {stage3Val > 0 && (
              <div className={`${styles.bentoFunnelStage} ${styles.bentoFunnelStage3}`}>
                <div className={styles.bentoFunnelInfo}>
                  <span className={styles.bentoFunnelTitle}>Marketing opt-ins</span>
                  <span className={styles.bentoFunnelSub}>Consented leads</span>
                </div>
                <strong className={styles.bentoFunnelVal}>
                  {stage3Val.toLocaleString()}
                </strong>
              </div>
              )}
            </div>
          )}

          {onViewFunnel && (
            <div className={styles.bentoFunnelSummary}>
              <span className={styles.gdsCaption}>
                {computedOptInPct !== null ? 'Opt-in conversion' : 'All counts'}
              </span>
              <button type="button" onClick={onViewFunnel} className={styles.actionLinkBtn}>
                {computedOptInPct !== null ? `${computedOptInPct}% · Details →` : 'Open Funnel →'}
              </button>
            </div>
          )}
        </div>
      </article>
      )}

      {/* 3. BRAND PROTECTION & CONSENT */}
      {(hasVetting || consentPct !== null || resolvedCtaClicks > 0) && (
      <article className={`${styles.bentoPanel} ${styles.bentoProtection}`}>
        <header className={styles.bentoPanelHeader}>
          <div className={styles.bentoPanelTitle}>
            <span className={styles.bentoPanelIcon} aria-hidden="true">🛡️</span>
            <h2 className={styles.gdsCardTitle}>{hasVetting ? 'Photo Moderation' : 'Opt-ins & Clicks'}</h2>
          </div>
          <span className={styles.bentoPanelStatus}>
            {hasVetting ? 'Checked photos' : 'As recorded'}
          </span>
        </header>
        <div className={styles.bentoPanelBody}>
          <p className={styles.bentoBenefit}>
            {hasVetting ? 'How many of the checked photos were approved or refused. It says nothing about consent.' : 'Marketing opt-ins and link clicks as they were recorded.'}
          </p>
          {hasVetting ? (
            <div className={styles.bentoDonutMajor}>
              <div className={styles.bentoDonut}>
                <svg viewBox="0 0 42 42" className={styles.donutSvg} aria-hidden="true">
                  <circle cx="21" cy="21" r="15.9155" className={styles.donutTrack} />
                  <circle
                    cx="21"
                    cy="21"
                    r="15.9155"
                    className={styles.donutArcSuccess}
                    strokeDasharray={`${vettingApprovalRate} ${Math.max(0, 100 - vettingApprovalRate)}`}
                  />
                </svg>
                <div className={styles.bentoDonutCenter}>
                  <strong className={`${styles.gdsCardTitle} ${styles.gdsNum}`}>{vettingApprovalRate}%</strong>
                  <span className={styles.gdsCaption}>Approved</span>
                </div>
              </div>
              <div className={styles.bentoLegend}>
                <div className={styles.bentoLegendRow}>
                  <span className={styles.bentoLegendDotSuccess} />
                  <div>
                    <div className={`${styles.gdsCardTitle} ${styles.gdsNum}`}>{vettingApprovalRate}%</div>
                    <div className={styles.gdsCaption}>Approved</div>
                  </div>
                </div>
                {refusedPct > 0 && <div className={styles.bentoLegendRow}>
                  <span className={styles.bentoLegendDotMuted} />
                  <div>
                    <div className={`${styles.gdsCardTitle} ${styles.gdsNum}`}>{refusedPct}%</div>
                    <div className={styles.gdsCaption}>Refused</div>
                  </div>
                </div>}
              </div>
            </div>
          ) : (
            <div className={styles.bentoConsentList}>
              {resolvedOptIns > 0 && (
              <div className={styles.bentoConsentRow}>
                <div className={styles.bentoConsentHead}>
                  <span className={styles.gdsCardTitle}>Marketing Opt-In</span>
                  {consentPct !== null && (
                  <strong className={`${styles.gdsCardTitle} ${styles.gdsNum}`}>
                    {consentPct}%
                  </strong>
                  )}
                </div>
                <div className={styles.gdsCaption}>
                  {resolvedRegistered > 0
                    ? `${resolvedOptIns.toLocaleString()} of ${resolvedRegistered.toLocaleString()} records`
                    : `${resolvedOptIns.toLocaleString()} opted in`}
                </div>
                {consentPct !== null && (
                  <div className={styles.bentoBarTrackWrap}>
                    <svg viewBox="0 0 100 8" preserveAspectRatio="none" className={styles.bentoBarSvg} aria-hidden="true">
                      <rect x="0" y="0" width={Math.max(2, consentPct)} height="8" rx="0" className={styles.bentoBarFillTeal} />
                    </svg>
                  </div>
                )}
              </div>
              )}

              {resolvedCtaClicks > 0 && (
                <div className={styles.bentoConsentRow}>
                  <div className={styles.bentoConsentHead}>
                    <span className={styles.gdsCardTitle}>Link Clicks</span>
                    <strong className={`${styles.gdsCardTitle} ${styles.gdsNum}`}>
                      {resolvedCtaClicks.toLocaleString()}
                    </strong>
                  </div>
                  <div className={styles.gdsCaption}>Sponsor portal interactions</div>
                </div>
              )}
            </div>
          )}
        </div>
      </article>
      )}

      {/* 4. TOP DETECTIONS / RANKINGS */}
      {(sortedBrands.length > 0 || sortedClubs.length > 0) && (
      <article className={`${styles.bentoPanel} ${styles.bentoRankings}`}>
        <header className={styles.bentoPanelHeader}>
          <div className={styles.bentoPanelTitle}>
            <span className={styles.bentoPanelIcon} aria-hidden="true">🏆</span>
            <h2 className={styles.gdsCardTitle}>Brands &amp; Clubs Seen</h2>
          </div>
          {sortedBrands.length > 0 && sortedClubs.length > 0 && (
            <div className={styles.bentoToggle} role="tablist" aria-label="Ranking type">
              <button
                type="button"
                role="tab"
                aria-selected={rankingTab === 'brands'}
                onClick={() => setRankingTab('brands')}
                className={`${styles.bentoToggleBtn} ${rankingTab === 'brands' ? styles.bentoToggleBtnActive : ''}`}
              >
                Brands
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rankingTab === 'clubs'}
                onClick={() => setRankingTab('clubs')}
                className={`${styles.bentoToggleBtn} ${rankingTab === 'clubs' ? styles.bentoToggleBtnActive : ''}`}
              >
                Clubs
              </button>
            </div>
          )}
        </header>
        <div className={styles.bentoPanelBody}>
          <p className={styles.bentoBenefit}>
            Ranks the brands and teams whose names were read most often in fan photos.
          </p>
          {activeItems.length >= 3 ? (
            <div className={styles.bentoPodiumArea}>
              {[activeItems[1], activeItems[0], activeItems[2]].map((item, idx) => {
                const place = idx === 1 ? 1 : idx === 0 ? 2 : 3;
                const plinthClass =
                  place === 1
                    ? styles.bentoPlinthGold
                    : place === 2
                      ? styles.bentoPlinthSilver
                      : styles.bentoPlinthBronze;
                const handleOpen = () => {
                  if (item.rawBrand) onSelectBrand(item.rawBrand);
                  else if (item.rawClub) onSelectClub(item.rawClub);
                };
                return (
                  <div
                    key={item.key}
                    role="button"
                    tabIndex={0}
                    onClick={handleOpen}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleOpen();
                      }
                    }}
                    className={styles.bentoPodiumUnit}
                  >
                    <div className={`${styles.bentoPlinth} ${plinthClass}`}>
                      <span className={styles.gdsEyebrow}>#{place}</span>
                      {item.logoUrl && (
                        <div className={styles.bentoPlinthLogoWrap}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={item.logoUrl} alt={item.name} className={styles.bentoPlinthLogoImg} />
                        </div>
                      )}
                      <strong className={`${styles.gdsSectionKpi} ${styles.gdsNum}`}>
                        {item.count.toLocaleString()}
                      </strong>
                      <span className={styles.gdsCaption}>{item.name}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : activeItems.length > 0 ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                const first = activeItems[0];
                if (first.rawBrand) onSelectBrand(first.rawBrand);
                else if (first.rawClub) onSelectClub(first.rawClub);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  const first = activeItems[0];
                  if (first.rawBrand) onSelectBrand(first.rawBrand);
                  else if (first.rawClub) onSelectClub(first.rawClub);
                }
              }}
              className={styles.bentoSummaryStat}
            >
              <span className={styles.gdsEyebrow}>
                {activeItems.length === 1 ? 'ONLY RECORDED' : 'TOP DETECTED'}
              </span>
              {activeItems[0].logoUrl && (
                <div className={styles.bentoPlinthLogoWrap}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={activeItems[0].logoUrl} alt={activeItems[0].name} className={styles.bentoPlinthLogoImg} />
                </div>
              )}
              <strong className={styles.gdsCardTitle}>{activeItems[0].name}</strong>
              <span className={`${styles.gdsSectionKpi} ${styles.gdsNum}`}>
                {activeItems[0].count.toLocaleString()}
              </span>
              <span className={styles.gdsCaption}>
                {activeItems[0].count === 1 ? 'detection' : 'detections'} · click to inspect
              </span>
            </div>
          ) : null}

          <div className={styles.bentoFootnote}>
            <button
              type="button"
              onClick={rankingTab === 'brands' ? onViewAllBrands : onViewAllClubs}
              className={styles.actionLinkBtn}
            >
              {rankingTab === 'brands'
                ? `View all ${sortedBrands.length} ${sortedBrands.length === 1 ? 'brand' : 'brands'} →`
                : `View all ${sortedClubs.length} ${sortedClubs.length === 1 ? 'club' : 'clubs'} →`}
            </button>
          </div>
        </div>
      </article>
      )}

      {/* 5. FAN LOCATION & ATMOSPHERE */}
      {(totalVenueCoded >= 2 || topEmotion !== null) && (
      <article className={`${styles.bentoPanel} ${styles.bentoLocation}`}>
        <header className={styles.bentoPanelHeader}>
          <div className={styles.bentoPanelTitle}>
            <span className={styles.bentoPanelIcon} aria-hidden="true">{totalVenueCoded >= 2 ? '📍' : '😊'}</span>
            <h2 className={styles.gdsCardTitle}>{totalVenueCoded >= 2 ? 'Venue Type' : 'Facial Expressions'}</h2>
          </div>
          {onViewTerritoryMap && (
            <button type="button" onClick={onViewTerritoryMap} className={styles.actionLinkBtn}>
              Map →
            </button>
          )}
        </header>
        <div className={styles.bentoPanelBody}>
          <p className={styles.bentoBenefit}>
            {totalVenueCoded >= 2 ? 'How many matches with a known venue were indoors or outdoors.' : 'The expression the AI read most often on faces in the photos.'}
          </p>
          {totalVenueCoded >= 2 ? (
            <div className={styles.bentoDonutMajor}>
              <div className={styles.bentoDonut}>
                <svg viewBox="0 0 42 42" className={styles.donutSvg} aria-hidden="true">
                  <circle cx="21" cy="21" r="15.9155" className={styles.donutTrack} />
                  <circle
                    cx="21"
                    cy="21"
                    r="15.9155"
                    className={styles.donutArcPrimary}
                    strokeDasharray={`${indoorPct} ${Math.max(0, 100 - indoorPct)}`}
                  />
                </svg>
                <div className={styles.bentoDonutCenter}>
                  <strong className={`${styles.gdsCardTitle} ${styles.gdsNum}`}>{indoorPct}%</strong>
                  <span className={styles.gdsCaption}>Indoor</span>
                </div>
              </div>
              <div className={styles.bentoLegend}>
                {indoorMatchesCount > 0 && <div className={styles.bentoLegendRow}>
                  <span className={styles.bentoLegendDotPrimary} />
                  <div>
                    <div className={`${styles.gdsCardTitle} ${styles.gdsNum}`}>{indoorPct}%</div>
                    <div className={styles.gdsCaption}>Indoor ({indoorMatchesCount})</div>
                  </div>
                </div>}
                {outdoorMatchesCount > 0 && <div className={styles.bentoLegendRow}>
                  <span className={styles.bentoLegendDotMuted} />
                  <div>
                    <div className={`${styles.gdsCardTitle} ${styles.gdsNum}`}>{outdoorPct}%</div>
                    <div className={styles.gdsCaption}>Outdoor ({outdoorMatchesCount})</div>
                  </div>
                </div>}
              </div>
            </div>
          ) : topEmotion ? (
            <div className={styles.bentoSummaryStat}>
              <span className={styles.gdsEyebrow}>MOST FREQUENT EXPRESSION</span>
              <strong className={styles.gdsSectionTitle}>{topEmotion.emotion}</strong>
              <span className={styles.gdsCaption}>
                {topEmotion.count.toLocaleString()} of {topEmotions.reduce((sum, e) => sum + e.count, 0).toLocaleString()} readable expressions
              </span>
            </div>
          ) : null}
        </div>
      </article>
      )}

      {/* 6. COMMERCIAL INTELLIGENCE */}
      {topCommercialBrands.length > 0 && (
      <article className={`${styles.bentoPanel} ${styles.bentoCommercial}`}>
        <header className={styles.bentoPanelHeader}>
          <div className={styles.bentoPanelTitle}>
            <span className={styles.bentoPanelIcon} aria-hidden="true">📊</span>
            <h2 className={styles.gdsCardTitle}>Brand Visibility</h2>
          </div>
          <span className={styles.bentoPanelStatus}>Brand exposures</span>
        </header>
        <div className={styles.bentoPanelBody}>
          <p className={styles.bentoBenefit}>
            Click any brand to see the real fan photos where its logo appeared—ready-made proof for sponsor renewals.
          </p>
          <div className={styles.bentoCommercialGrid}>
          <div className={styles.bentoBarList}>
              {topCommercialBrands.map((b) => {
                const pct = Math.round((b.count / maxCommercialCount) * 100);
                return (
                  <div
                    key={b.brand}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectBrand(b)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectBrand(b);
                      }
                    }}
                    className={`${styles.bentoBarRow} ${styles.bentoBarRowClickable}`}
                  >
                    <span className={styles.gdsBody}>{b.brand}</span>
                    <div className={styles.bentoBarTrackWrap}>
                      <svg viewBox="0 0 100 8" preserveAspectRatio="none" className={styles.bentoBarSvg} aria-hidden="true">
                        <rect x="0" y="0" width={Math.max(4, pct)} height="8" rx="0" className={styles.bentoBarFillRect} />
                      </svg>
                    </div>
                    <strong className={`${styles.gdsBody} ${styles.gdsNum}`}>{b.count.toLocaleString()}</strong>
                  </div>
                );
              })}
          </div>
          <div className={styles.bentoCommercialSide}>
            <div className={styles.bentoSummaryStat}>
              <strong className={`${styles.gdsSectionTitle} ${styles.gdsNum}`}>
                {sortedBrands.length.toLocaleString()}
              </strong>
              <span className={styles.gdsCaption}>Distinct brands detected</span>
            </div>
            {eventsCount > 1 && (
            <div className={styles.bentoSummaryStat}>
              <strong className={`${styles.gdsSectionTitle} ${styles.gdsNum}`}>
                {eventsCount.toLocaleString()}
              </strong>
              <span className={styles.gdsCaption}>Events in portfolio</span>
            </div>
            )}
          </div>
        </div>
        </div>
      </article>
      )}

      {/* 7. CLUB & APPAREL INTELLIGENCE */}
      {topClubsList.length > 0 && (
      <article className={`${styles.bentoPanel} ${styles.bentoMerchandise}`}>
        <header className={styles.bentoPanelHeader}>
          <div className={styles.bentoPanelTitle}>
            <span className={styles.bentoPanelIcon} aria-hidden="true">🛍️</span>
            <h2 className={styles.gdsCardTitle}>Clubs and federations</h2>
          </div>
        </header>
        <div className={styles.bentoPanelBody}>
          <p className={styles.bentoBenefit}>
            Shows how often each club or federation was identified in the photos.
          </p>
          <div className={styles.bentoMerchGrid}>
          <div className={styles.bentoMerchFeature}>
            <strong className={`${styles.gdsSectionKpi} ${styles.gdsNum}`}>
              {sortedClubs.length.toLocaleString()}
            </strong>
            <span className={styles.gdsCaption}>Distinct clubs and federations</span>
          </div>
          <div className={styles.bentoBarList}>
              {topClubsList.map((c) => {
                const pct = Math.round((c.count / maxClubCount) * 100);
                return (
                  <div
                    key={c.club}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectClub(c)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectClub(c);
                      }
                    }}
                    className={`${styles.bentoBarRow} ${styles.bentoBarRowClickable}`}
                  >
                    <span className={styles.gdsCaption}>{c.club}</span>
                    <div className={styles.bentoBarTrackWrap}>
                      <svg viewBox="0 0 100 8" preserveAspectRatio="none" className={styles.bentoBarSvg} aria-hidden="true">
                        <rect x="0" y="0" width={Math.max(4, pct)} height="8" rx="0" className={styles.bentoBarFillTeal} />
                      </svg>
                    </div>
                    <strong className={`${styles.gdsCaption} ${styles.gdsNum}`}>{c.count.toLocaleString()}</strong>
                  </div>
                );
              })}
          </div>
        </div>
        </div>
      </article>
      )}
    </section>
  );
}
