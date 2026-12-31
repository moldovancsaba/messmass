'use client';
/* eslint-disable react/forbid-dom-props */

import React, { useState } from 'react';
import { InteractiveReportData } from './types';
import type { DashboardTab } from './InteractiveReportDashboard';
import type { HashtagReport } from '@/lib/hashtagReport/types';
import { proofNameKey } from '@/lib/hashtagReport/cameraProof';
import { isSportFranchise, isVenue, mergeBrandVariants } from '@/lib/brandEntityClustering';
import { resolveSportIcon } from '@/lib/sportIcons';
import styles from './interactive-report.module.css';
import { mappedVenues } from './TerritoryMapCanvas';
import LogoImage from '@/components/LogoImage';
import { copyTextToClipboard } from '@/lib/clipboard';

interface InteractiveReportHeaderProps {
  data: InteractiveReportData;
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  /** The Fanmass report: Fanmass header figures and tabs only (InteractiveReportDashboard). */
  fanmass?: HashtagReport;
  onExportPDF?: () => void;
  onExportCSV?: () => void;
  isExportingPDF?: boolean;
}

export default function InteractiveReportHeader({
  data,
  activeTab,
  onTabChange,
  fanmass,
  onExportPDF,
  onExportCSV,
  isExportingPDF = false,
}: InteractiveReportHeaderProps) {
  const [copied, setCopied] = useState(false);
  // On a phone the row of tabs is wider than the screen: the open one is brought into view
  const tabNavRef = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const nav = tabNavRef.current;
    const tab = nav?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (nav && tab) nav.scrollLeft = tab.offsetLeft - nav.offsetLeft - 16;
  }, [activeTab]);
  const { summary, partner, scope } = data;

  const isHashtag = scope?.type === 'hashtag';
  const isEvent = scope?.type === 'event';
  const isFilter = scope?.type === 'filter';
  const isOrganization = scope?.type === 'organization';

  const badgeText = isOrganization
    ? 'Organization Report'
    : isHashtag
      ? 'Campaign Analytics Report'
      : isFilter
        ? (fanmass && fanmass.scope.tags.length === 0 ? 'Competition Report' : 'Campaign Filter Report')
        : isEvent
          ? 'Event Activation Report'
          : 'Interactive Analytics Report';

  const subBadgeText = isFilter && scope?.hashtags && scope.hashtags.length > 0
    ? scope.hashtags.map((h) => `#${h.replace(/^#/, '')}`).join(' ')
    : null;

  const titleText = scope?.name || partner.name;
  const descriptionText =
    scope?.subtitle ||
    (summary.totalMatches > 0
      ? `Fan engagement, photo volume and marketing opt-in metrics across ${summary.totalMatches.toLocaleString()} ${summary.totalMatches === 1 ? 'event' : 'events'}.`
      : null);

  // The catch-all map page now redirects to the typed report (messmass issue 582), so the header has no map link;
  // the map is reached through the typed report's Territory tab.
  const emoji = scope?.emoji || partner.emoji;

  const handleCopyLink = async () => {
    if (typeof window !== 'undefined') {
      const ok = await copyTextToClipboard(window.location.href);
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    }
  };

  // Names read in the drive photos and in the Camera photos, each name once
  const brandsRead = fanmass
    ? [...fanmass.measured.drive.brands, ...fanmass.measured.photos.brands]
        .reduce<Array<{ name: string; count: number }>>((list, row) => {
          const found = list.find((item) => proofNameKey(item.name) === proofNameKey(row.name));
          if (found) found.count += row.count;
          else list.push({ ...row });
          return list;
        }, [])
        .sort((a, b) => b.count - a.count)
    : [];
  const optIn = fanmass ? fanmass.calculated.photoOptInShare : null;

  const vision = data.vision;
  const rawTopBrands = vision?.aggregates?.topBrands;
  const commercialBrands = React.useMemo(() => {
    const raw = rawTopBrands || [];
    if (raw.length === 0) {
      return brandsRead.map((b) => ({ brand: b.name, count: b.count }));
    }
    return mergeBrandVariants(
      raw.filter((b) => b.brand && b.count > 0 && !isSportFranchise(b.brand) && !isVenue(b.brand))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawTopBrands, fanmass]);

  const isSingleEvent = scope?.type === 'event';
  const hasTerritoryData = !isSingleEvent && mappedVenues(data.matches || [], vision).length > 0;
  const hasFunnel = (data.funnel || []).some((step) => step.value > 0);
  const hasDemographics =
    (data.demographics?.male ?? 0) + (data.demographics?.female ?? 0) > 0 || (data.demographics?.generations || []).some((g) => g.count > 0);
  const visionLabel =
    vision && vision.totalImages > 0
      ? `Fan Photo & Brand Proof (${vision.processedCount.toLocaleString()}/${vision.totalImages.toLocaleString()})`
      : 'Fan Photo & Brand Proof';

  const activeSports = (data.sports || []).filter((s) => s.matchesCount > 0 || s.photos > 0);
  const matchesTabIcon =
    activeSports.length === 1
      ? resolveSportIcon(activeSports[0].sport, '🏟️')
      : emoji && emoji !== '🏆' && emoji !== '📊'
        ? emoji
        : '🏟️';

  const tabs: Array<{ id: typeof activeTab; label: string; icon: string }> = fanmass ? [
    ...(vision ? [{ id: 'overview' as const, label: 'Executive Overview', icon: '🏆' }] : []),
    ...(vision ? [{ id: 'vision' as const, label: visionLabel, icon: '📸' }] : []),
    ...(hasFunnel ? [{ id: 'funnel' as const, label: 'Marketing Funnel', icon: '📈' }] : []),
    ...(!isSingleEvent && (data.matches?.length ?? 0) > 1 ? [{ id: 'table' as const, label: `Matches & Event Reports (${data.matches.length})`, icon: matchesTabIcon }] : []),
    ...(hasTerritoryData ? [{ id: 'territory' as const, label: 'Territory Map', icon: '🗺️' }] : []),
    { id: 'figures', label: 'Data Audit & Figures', icon: '📋' },
  ] : [
    { id: 'overview', label: 'Executive Overview', icon: '📈' },
    // The vision tab only exists for scopes that have vision data.
    ...(vision ? [{ id: 'vision' as const, label: visionLabel, icon: '📸' }] : []),
    ...(hasTerritoryData ? [{ id: 'territory' as const, label: 'Territory Map', icon: '🗺️' }] : []),
    ...(!isSingleEvent && (data.matches?.length ?? 0) > 1 ? [{ id: 'bubble' as const, label: 'Match Explorer', icon: '🫧' }] : []),
    ...(hasFunnel ? [{ id: 'funnel' as const, label: 'Marketing Funnel', icon: '🎯' }] : []),
    ...(hasDemographics ? [{ id: 'demographics' as const, label: 'Audience Demographics', icon: '👥' }] : []),
    ...(!isSingleEvent && (data.matches?.length ?? 0) > 1 ? [{ id: 'table' as const, label: 'All Match Data', icon: matchesTabIcon }] : []),
  ];

  return (
    <header className={styles.headerContainer}>
      {/* Brand Hero Banner */}
      <div className={styles.brandHero}>
        <div className={styles.brandTop}>
          <div>
            <div className={styles.brandTitleGroup}>
              <LogoImage src={partner.logoUrl} name={titleText} alt={titleText} className={styles.heroPartnerLogo} />
              <span className={styles.badgePill}>
                {badgeText}
              </span>
              {subBadgeText && (
                <span className={styles.scopeTagPill}>
                  {subBadgeText}
                </span>
              )}
            </div>
            <h1 className={styles.partnerTitle}>
              {titleText}
            </h1>
            {descriptionText && (
              <p className={styles.partnerDescription}>
                {descriptionText}
              </p>
            )}
          </div>

          {/* Quick Action Buttons — unified with Classic Report exports (server PDF + CSV + safe clipboard share) */}
          <div className={styles.actionsGroup} data-print-hide="true">
            <button type="button" onClick={() => void handleCopyLink()} className={styles.shareActionBtn}>
              🔗 {copied ? 'Copied Link!' : 'Share Report'}
            </button>
            {onExportCSV && (
              <button type="button" onClick={onExportCSV} className={styles.printActionBtn}>
                📊 Export CSV
              </button>
            )}
            {onExportPDF && (
              <button
                type="button"
                onClick={onExportPDF}
                disabled={isExportingPDF}
                className={styles.printActionBtn}
              >
                {isExportingPDF ? '⏳ Exporting...' : '📄 Export PDF'}
              </button>
            )}
          </div>
        </div>

        {/* High-level KPI Cards Strip: every value comes from the report data, n/a when nothing is stored */}
        {fanmass ? (
          /* Fanmass figures only: what the local AI measured (lib/hashtagReport), n/a when nothing is measured */
          <div className={styles.kpiGrid}>
            {(() => {
              const photosVal = vision?.processedCount ?? (fanmass.measured.drive.analysed + fanmass.measured.photos.analysed);
              const totalAll = Math.max(vision?.totalImages ?? 0, summary.totalPhotos ?? 0);
              const peopleVal = vision?.aggregates?.totalPeople ?? (fanmass.measured.drive.people + fanmass.measured.photos.people.measured);
              const peoplePerPhoto = photosVal > 0 && peopleVal > 0 ? (peopleVal / photosVal).toFixed(2) : null;
              const tileClasses = [styles.kpiTile1, styles.kpiTile2, styles.kpiTile3, styles.kpiTile4, styles.kpiTile5, styles.kpiTile6];
              const cards: Array<{ label: string; valueText: string; subtext: string | null }> = [];
              if (photosVal > 0) {
                cards.push({
                  label: 'Fan Photos',
                  valueText: totalAll > 0 ? `${photosVal.toLocaleString()} / ${totalAll.toLocaleString()}` : photosVal.toLocaleString(),
                  subtext: totalAll > 0 ? 'analyzed / all' : null,
                });
              }
              if (peopleVal > 0) {
                cards.push({
                  label: 'People in Photos',
                  valueText: peopleVal.toLocaleString(),
                  subtext: peoplePerPhoto ? `${peoplePerPhoto} people / photo` : null,
                });
              }
              if (commercialBrands.length > 0) {
                cards.push({
                  label: 'Brands Seen',
                  valueText: commercialBrands.length.toLocaleString(),
                  subtext: commercialBrands[0] ? `Top: ${commercialBrands[0].brand} (${commercialBrands[0].count.toLocaleString()})` : null,
                });
              }
              if (data.scope?.type !== 'event' && fanmass.coverage.events > 1) {
                const inScope = summary.eventsInScope ?? 0;
                cards.push({
                  label: inScope > fanmass.coverage.events ? 'Events with photo data' : 'Events',
                  valueText: fanmass.coverage.events.toLocaleString(),
                  subtext: inScope > fanmass.coverage.events ? `of ${inScope.toLocaleString()} events` : null,
                });
              }
              if (summary.totalRegistered > 0) {
                cards.push({
                  label: 'Fan Registrations',
                  valueText: summary.totalRegistered.toLocaleString(),
                  subtext: summary.avgPhotosPerUser !== null && summary.avgPhotosPerUser !== undefined
                    ? `${summary.avgPhotosPerUser} photos / registered fan`
                    : null,
                });
              }
              if (optIn && optIn.value !== null) {
                cards.push({
                  label: 'Image Rights Consent',
                  valueText: `${optIn.value}%`,
                  subtext: optIn.numerator !== null && optIn.denominator !== null
                    ? `${optIn.numerator.toLocaleString()} of ${optIn.denominator.toLocaleString()} ${optIn.basis}`
                    : null,
                });
              }
              const marketingBase = vision?.marketingOptInBase ?? vision?.optInImages ?? 0;
              // the share of Camera photos stands for the report only when it holds every opt-in the report has
              if (vision?.marketingOptInImages !== undefined && marketingBase >= vision.marketingOptInImages && marketingBase > 0 && vision.marketingOptInImages >= summary.totalOptIns) {
                cards.push({
                  label: 'Marketing Opt-In',
                  valueText: `${Math.round((vision.marketingOptInImages / marketingBase) * 1000) / 10}%`,
                  subtext: `${vision.marketingOptInImages.toLocaleString()} of ${marketingBase.toLocaleString()} consented`,
                });
              } else if (summary.totalOptIns > 0) {
                cards.push({
                  label: 'Marketing Opt-In',
                  valueText: summary.optInRate !== null ? `${summary.optInRate}%` : summary.totalOptIns.toLocaleString(),
                  subtext: summary.optInRate !== null
                    ? `${(summary.optInMatched ?? 0).toLocaleString()} of ${(summary.optInBase ?? 0).toLocaleString()} users`
                    : null,
                });
              }
              return cards.map((card, i) => (
                <div key={card.label} className={`${styles.kpiCard} ${tileClasses[i % tileClasses.length]}`}>
                  <span className={styles.kpiLabel}>{card.label}</span>
                  <span className={card.valueText === 'Not measured' ? styles.kpiValueStatus : card.valueText.length > 9 ? `${styles.kpiValue} ${styles.kpiValueLong}` : styles.kpiValue}>
                    {card.valueText}
                  </span>
                  {card.subtext && <span className={styles.kpiSubtext}>{card.subtext}</span>}
                </div>
              ));
            })()}
          </div>
        ) : (
        <div className={styles.kpiGrid}>
          {summary.totalPhotos > 0 && (
          <div className={`${styles.kpiCard} ${styles.kpiTile1}`}>
            <span className={styles.kpiLabel}>Total Photos Taken</span>
            <span className={styles.kpiValue}>
              {summary.totalPhotos.toLocaleString()}
            </span>
            {summary.hostessPhotos > 0 && summary.selfies > 0 && (
              <span className={styles.kpiSubtext}>
                {summary.hostessShare}% Hostess • {summary.selfieShare}% other (selfies, remote or no recorded source)
              </span>
            )}
          </div>
          )}

          {summary.totalRegistered > 0 && (
          <div className={`${styles.kpiCard} ${styles.kpiTile2}`}>
            <span className={styles.kpiLabel}>Fan Registrations</span>
            <span className={styles.kpiValue}>
              {summary.totalRegistered.toLocaleString()}
            </span>
            {summary.avgPhotosPerUser !== null && summary.avgPhotosPerUser !== undefined && (
              <span className={styles.kpiSubtext}>
                {summary.avgPhotosPerUser} photos / registered fan
              </span>
            )}
          </div>
          )}

          {summary.totalOptIns > 0 && (
          <div className={`${styles.kpiCard} ${styles.kpiTile3}`}>
            <span className={styles.kpiLabel}>Marketing Opt-In</span>
            <span className={styles.kpiValue}>
              {summary.totalOptIns.toLocaleString()}
            </span>
            {summary.optInRate !== null ? (
              <span className={styles.kpiSubtext}>{summary.optInRate}% of users</span>
            ) : summary.totalOptIns > summary.totalRegistered && summary.totalRegistered > 0 ? (
              <span className={styles.kpiSubtext}>
                Rate not shown: more opt-ins than registrations ({summary.totalRegistered.toLocaleString()}) are stored
              </span>
            ) : null}
          </div>
          )}

          {summary.vettingApprovalRate !== null && (
          <div className={`${styles.kpiCard} ${styles.kpiTile4}`}>
            <span className={styles.kpiLabel}>Vetting Approval</span>
            <span className={styles.kpiValue}>
              {`${summary.vettingApprovalRate}%`}
            </span>
            <span className={styles.kpiSubtext}>Approved of checked photos</span>
          </div>
          )}

          {vision && vision.processedCount > 0 && (vision.aggregates?.totalPeople ?? 0) > 0 && (
          <div className={`${styles.kpiCard} ${styles.kpiTile5}`}>
            <span className={styles.kpiLabel}>People / Photo</span>
            <span className={styles.kpiValue}>
              {((vision.aggregates?.totalPeople ?? 0) / vision.processedCount).toFixed(2)}
            </span>
            <span className={styles.kpiSubtext}>
              {(vision.aggregates?.totalPeople ?? 0).toLocaleString()} detected appearances
            </span>
          </div>
          )}

          {!isSingleEvent && summary.totalMatches > 1 && (
          <div className={`${styles.kpiCard} ${styles.kpiTile6}`}>
            <span className={styles.kpiLabel}>Events</span>
            <span className={styles.kpiValue}>
              {summary.totalMatches.toLocaleString()}
            </span>
          </div>
          )}
        </div>
        )}
      </div>

      {/* Navigation Tab Pills */}
      <nav ref={tabNavRef} className={styles.tabNav} role="tablist" aria-label="Report sections" data-print-hide="true">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.id)}
              className={`${styles.tabBtn} ${isActive ? styles.tabBtnActive : ''}`}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
}
