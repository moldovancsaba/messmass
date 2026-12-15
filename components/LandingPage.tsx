'use client';

/**
 * WHAT: Main page (messmass.com) — static snapshot (from admin "Update") or live report
 * WHY: Admin can choose report and generate static content so the site does not hit DB on each visit
 * HOW: Snapshot is loaded on server (initialStaticPayload); client uses it for first paint. No client fetch required for static path.
 */

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ReportCalculator } from '@/lib/report-calculator';
import type { Chart } from '@/lib/report-calculator';
import { ensureDerivedMetrics } from '@/lib/dataValidator';
import { useReportData } from '@/hooks/useReportData';
import { useReportLayoutForProject } from '@/hooks/useReportLayout';
import { useReportStyle } from '@/hooks/useReportStyle';
import ReportContent from '@/app/report/[slug]/ReportContent';
import ContactForm from '@/components/ContactForm';
import { LANDING_REPORT_SLUG } from '@/lib/landingReportSlug';
import type { StaticLandingSnapshot } from '@/lib/landingSettings';
import { replaceEmDashes } from '@/lib/contentFormat';
import styles from '@/app/page.module.css';
import reportPageStyles from '@/app/styles/report-page.module.css';

const LOAD_TIMEOUT_MS = 12000;

interface LandingStaticPayload {
  staticSnapshot: StaticLandingSnapshot;
  landingReportSlug: string;
  generatedAt: string | null;
}

interface LandingPageProps {
  /** When set, server already loaded snapshot; use for first paint so no client fetch needed */
  initialStaticPayload?: LandingStaticPayload | null;
  /** App version shown in footer (e.g. from package.json) */
  version?: string | null;
}

export default function LandingPage({ initialStaticPayload = null, version = null }: LandingPageProps) {
  const [staticPayload, setStaticPayload] = useState<LandingStaticPayload | null>(initialStaticPayload ?? null);
  const [landingSlugFromApi, setLandingSlugFromApi] = useState<string | null>(initialStaticPayload?.landingReportSlug ?? null);
  const [staticChecked, setStaticChecked] = useState(!!initialStaticPayload);

  useEffect(() => {
    if (initialStaticPayload) return;
    let cancelled = false;
    fetch('/api/landing-static', { cache: 'no-store' })
      .then(async (r) => {
        const ct = r.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return { success: false };
        try {
          return await r.json();
        } catch {
          return { success: false };
        }
      })
      .then((d) => {
        if (cancelled || !d?.success) return;
        setLandingSlugFromApi(d.landingReportSlug || null);
        if (d.staticSnapshot)
          setStaticPayload({
            staticSnapshot: d.staticSnapshot,
            landingReportSlug: d.landingReportSlug || LANDING_REPORT_SLUG,
            generatedAt: d.generatedAt ?? null,
          });
      })
      .finally(() => { if (!cancelled) setStaticChecked(true); });
    return () => { cancelled = true; };
  }, [initialStaticPayload]);

  if (!staticChecked) {
    return (
      <div className={styles.landing}>
        <div className={`${reportPageStyles.loading} ${styles.landingLoadingRoot}`}>
          <div className={reportPageStyles.loadingSpinner} />
          <p className={reportPageStyles.loadingText}>Loading…</p>
        </div>
      </div>
    );
  }

  if (staticPayload?.staticSnapshot) {
    return (
      <LandingPageStatic
        snapshot={staticPayload.staticSnapshot}
        generatedAt={staticPayload.generatedAt}
        version={version}
      />
    );
  }

  return (
    <LandingPageLive slug={landingSlugFromApi ?? LANDING_REPORT_SLUG} version={version} />
  );
}

function LandingPageStatic({
  snapshot,
  generatedAt,
  version,
}: {
  snapshot: StaticLandingSnapshot;
  generatedAt: string | null;
  version?: string | null;
}) {
  // Phase 2: apply same report style as report page so admin style (e.g. /admin/styles/6999bbd2680bbfd7dec08b1e) drives landing
  useReportStyle({ styleId: snapshot.styleId ?? null, enabled: !!snapshot.styleId });

  const stats = snapshot.projectStats as Record<string, unknown> | undefined;
  const rawFooter = stats?.reportTextFooterTitle;
  const footerTitle = replaceEmDashes(typeof rawFooter === 'string' ? rawFooter : 'Turn every matchday, fan photo, and sponsor activation into verified impact.');

  const blocks = useMemo(() => {
    const list = Array.isArray(snapshot.blocks) ? snapshot.blocks : [];
    return list.map((b) => ({
      ...b,
      id: typeof b.id === 'string' ? b.id : String(b.id ?? b.order ?? ''),
      charts: (b.charts || []).map((c) => ({
        ...c,
        chartId: typeof c.chartId === 'string' ? c.chartId : String(c.chartId),
      })),
    }));
  }, [snapshot.blocks]);
  const chartResults = useMemo(() => {
    const m = new Map<string, Record<string, unknown>>();
    const list = Array.isArray(snapshot.chartResults) ? snapshot.chartResults : [];
    for (const entry of list) {
      if (entry?.chartId != null && entry.result != null) m.set(String(entry.chartId), entry.result as Record<string, unknown>);
    }
    return m;
  }, [snapshot.chartResults]);
  const gridSettings = useMemo(
    () => ({
      desktop: Number(snapshot.gridSettings?.desktop) || 3,
      tablet: Number(snapshot.gridSettings?.tablet) || 2,
      mobile: Number(snapshot.gridSettings?.mobile) || 1,
    }),
    [snapshot.gridSettings]
  );

  return (
    <div className={styles.landing}>
      {/* Hero — conversion copy */}
      <header className={styles.hero}>
        <div className={styles.heroInner}>
          <div className={styles.heroBrand}>
            <Image src="/messmass-logo-white.png" alt="" width={160} height={48} priority />
            <span className={styles.heroSiteName}>messmass</span>
          </div>
          <h1 className={styles.heroTitle}>Sports Sponsorship &amp; Live Fan Engagement Intelligence</h1>
          <p className={styles.heroSub}>
            Unify live event telemetry, opted-in fan photography, AI brand &amp; club logo detection, and shareable sponsor reports across every match, partner, and league.
          </p>
          <div className={styles.heroCtas}>
            <Link href="/admin" prefetch={false} className="btn btn-primary">Go to Dashboard</Link>
            <a href="#how-it-works" className={`btn ${styles['btn-outline-light']}`}>See live report</a>
          </div>
          <p className={styles.heroMicrocopy}>
            Built for sports federations, leagues, clubs, venues, and commercial sponsorship partners.
          </p>
        </div>
      </header>

      {/* Report content — single source from report at messmass.com/report/[slug]; manage content there */}
      {blocks.length > 0 && chartResults.size > 0 && (
        <section id="how-it-works" className={reportPageStyles.page} aria-label="Report content">
          <div className={styles.mmContainer}>
            <div className={reportPageStyles.landingReportWrap}>
              <ReportContent
                blocks={blocks}
                chartResults={chartResults as unknown as Map<string, import('@/lib/report-calculator').ChartResult>}
                charts={null}
                gridSettings={gridSettings}
                allowNA={true}
              />
            </div>
          </div>
        </section>
      )}

      <PricingAndFooter footerTitle={footerTitle} version={version} />
    </div>
  );
}

function PricingAndFooter({ footerTitle, version }: { footerTitle: string; version?: string | null }) {
  return (
    <>
      <section id="pricing" className={styles.section}>
        <div className={styles.sectionInner}>
          <h2 className={styles.sectionTitle}>Pricing</h2>
          <div className={styles.pricingGrid}>
            <div className={styles.pricingCard}>
              <h3 className={styles.pricingCardTitle}>Club &amp; Venue</h3>
              <p className={styles.pricingCardPrice}>Starter <span className={styles.pricingCardPriceSub}>matchday</span></p>
              <p className={styles.pricingCardSubhead}>For single clubs, arenas, and recurring matchday activations</p>
              <ul className={styles.pricingCardFeatures}>
                <li>Live matchday counter &amp; manual metrics</li>
                <li>Branded event &amp; partner recap reports</li>
                <li>Official club &amp; sponsor crest library</li>
                <li>Password-protected client report sharing &amp; PDF export</li>
              </ul>
              <div className={styles.pricingCardCta}>
                <Link href="/#contact" className="btn btn-secondary">Get started</Link>
              </div>
            </div>
            <div className={`${styles.pricingCard} ${styles.pricingCardFeatured}`}>
              <h3 className={styles.pricingCardTitle}>Sponsor &amp; Partner</h3>
              <p className={styles.pricingCardPrice}>Pro <span className={styles.pricingCardPriceSub}>portfolio</span></p>
              <p className={styles.pricingCardSubhead}>For brands and rights-holders measuring multi-venue ROI</p>
              <ul className={styles.pricingCardFeatures}>
                <li>Everything in Club &amp; Venue, plus:</li>
                <li>AI photo brand, jersey &amp; crest exposure analytics</li>
                <li>Earned Media Value (EMV) &amp; opt-in funnel tracking</li>
                <li>Custom time-window &amp; campaign hashtag report variants</li>
                <li>Interactive territory map &amp; multi-sport benchmarks</li>
              </ul>
              <div className={styles.pricingCardCta}>
                <Link href="/#contact" className="btn btn-primary">Contact us</Link>
              </div>
            </div>
            <div className={styles.pricingCard}>
              <h3 className={styles.pricingCardTitle}>Federation &amp; League</h3>
              <p className={styles.pricingCardPrice}>Enterprise</p>
              <p className={styles.pricingCardSubhead}>For national federations, international leagues, and multi-org hierarchies</p>
              <ul className={styles.pricingCardFeatures}>
                <li>Everything in Sponsor &amp; Partner, plus:</li>
                <li>National, league, and domestic club rollup reports</li>
                <li>Human-verified AI proof review &amp; canonical clustering</li>
                <li>Google Sheets sync, Camera integration &amp; SSO access</li>
              </ul>
              <div className={styles.pricingCardCta}>
                <Link href="/#contact" className="btn btn-secondary">Contact us</Link>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section id="faq" className={styles.sectionAlt} aria-label="Frequently asked questions">
        <div className={styles.sectionInner}>
          <h2 className={styles.sectionTitle}>FAQ</h2>
          <dl className={styles.faqList}>
            <div className={styles.faqItem}>
              <dt className={styles.faqQuestion}>What types of reports does Messmass generate?</dt>
              <dd className={styles.faqAnswer}>
                Messmass delivers both Classic Custom Reports (tailored KPI, bar, pie, image, and editorial blocks with PDF export) and Interactive AI Photo Dashboards aggregating brand exposure, EMV, opt-in funnels, and territory maps.
              </dd>
            </div>
            <div className={styles.faqItem}>
              <dt className={styles.faqQuestion}>How are fan privacy and photo opt-ins handled?</dt>
              <dd className={styles.faqAnswer}>
                Analytics run on identity-free visual detections and per-photo consent records, with full GDPR right-to-erasure propagation across connected Camera and Fanmass pipelines.
              </dd>
            </div>
            <div className={styles.faqItem}>
              <dt className={styles.faqQuestion}>How are sponsor and club figures verified?</dt>
              <dd className={styles.faqAnswer}>
                Every detected brand mark and club crest is linked to auditable visual proof, confidence scores, and human review workflows so sponsors receive transparent, defensible numbers.
              </dd>
            </div>
            <div className={styles.faqItem}>
              <dt className={styles.faqQuestion}>Who uses Messmass?</dt>
              <dd className={styles.faqAnswer}>
                Sports federations, leagues, clubs, event operators, and commercial sponsors tracking fan engagement, activation delivery, and brand visibility across live events.
              </dd>
            </div>
          </dl>
        </div>
      </section>
      <ContactForm />
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <Image src="/messmass-logo-white.png" alt="" width={120} height={36} />
            <span className={styles.footerSiteName}>messmass</span>
          </div>
          <h2 className={styles.footerTitle}>{footerTitle}</h2>
          <Link href="/admin/login" className="btn btn-primary">Start using the system</Link>
          <p className={styles.footerSite}>messmass.com</p>
          <nav className={styles.footerLegal} aria-label="Legal and resources">
            <Link href="/resources">Brand &amp; Icon Resources</Link>
            <Link href="/whats-new">What&apos;s New</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms &amp; Conditions</Link>
            {version ? <span className={styles.footerVersion} aria-label="App version">v{version}</span> : null}
          </nav>
        </div>
      </footer>
    </>
  );
}

function LandingPageLive({ slug, version }: { slug: string; version?: string | null }) {

  const { data: reportData, loading: dataLoading, error: dataError } = useReportData(slug);
  const project = reportData?.project;
  const stats = project?.stats;

  const {
    report,
    blocks,
    gridSettings,
    loading: layoutLoading,
    error: layoutError,
  } = useReportLayoutForProject(slug);

  const { loading: styleLoading } = useReportStyle({
    styleId: report?.styleId ? String(report.styleId) : null,
    enabled: !!report,
  });

  const [charts, setCharts] = useState<Chart[]>([]);
  const [chartsLoading, setChartsLoading] = useState(false);
  const [chartsError, setChartsError] = useState<string | null>(null);
  const [loadTimedOut, setLoadTimedOut] = useState(false);

  useEffect(() => {
    const loading = dataLoading || layoutLoading || chartsLoading || styleLoading;
    if (!loading) {
      setLoadTimedOut(false);
      return;
    }
    const t = setTimeout(() => setLoadTimedOut(true), LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [dataLoading, layoutLoading, chartsLoading, styleLoading]);

  useEffect(() => {
    if (!blocks || blocks.length === 0) return;
    const chartIds = Array.from(
      new Set(blocks.flatMap((block) => block.charts.map((c) => c.chartId)))
    );
    if (chartIds.length === 0) {
      setCharts([]);
      return;
    }
    let cancelled = false;
    (async () => {
      setChartsLoading(true);
      setChartsError(null);
      try {
        const response = await fetch('/api/chart-config/public', { cache: 'no-store' });
        const data = await response.json();
        if (cancelled) return;
        if (!response.ok || !data.success) {
          throw new Error(data.error || 'Failed to fetch charts');
        }
        const byId: Record<string, unknown> = {};
        for (const cfg of (data.configurations as any[]) || []) {
          byId[(cfg as { chartId: string }).chartId] = cfg;
        }
        const ordered = chartIds.map((id) => byId[id]).filter(Boolean) as Chart[];
        setCharts(ordered);
      } catch (err) {
        if (!cancelled) {
          setChartsError(err instanceof Error ? err.message : 'Failed to load charts');
        }
      } finally {
        if (!cancelled) setChartsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [blocks]);

  const chartResults = useMemo(() => {
    if (!stats || !charts || charts.length === 0) return new Map();
    const enrichedStats = ensureDerivedMetrics(stats);
    const calculator = new ReportCalculator(charts, enrichedStats as any);
    const results = new Map();
    for (const chart of charts) {
      const result = calculator.calculateChart(chart.chartId);
      if (result) results.set(chart.chartId, result);
    }
    return results;
  }, [stats, charts]);

  const loading = dataLoading || layoutLoading || chartsLoading || styleLoading;
  const error = dataError || layoutError || chartsError;

  const rawFooter = stats && (stats as Record<string, unknown>).reportTextFooterTitle;
  const footerTitle = replaceEmDashes(
    typeof rawFooter === 'string' ? rawFooter : 'Turn every matchday, fan photo, and sponsor activation into verified impact.'
  );

  const heroLabel = replaceEmDashes((stats as Record<string, unknown>)?.['reportTextHeroLabel'] as string || 'Sports Sponsorship & Fan Engagement');
  const heroTitle = replaceEmDashes((stats as Record<string, unknown>)?.['reportTextHeroTitle'] as string || 'Live event telemetry, AI photo brand detection, and sponsor-ready impact reports in one platform.');
  const heroSub = replaceEmDashes((stats as Record<string, unknown>)?.['reportTextHeroSub'] as string ||
    'Measure attendance, opt-in fan engagement, club crests, and sponsor exposure across every game, venue, and campaign.');

  function renderReportSection() {
    if (loadTimedOut) {
      return (
        <div className={`${reportPageStyles.error} ${styles.landingErrorRoot}`}>
          <span className={reportPageStyles.errorIcon}>⏱️</span>
          <h2 className={reportPageStyles.errorTitle}>Report load timed out</h2>
          <p className={reportPageStyles.errorText}>
            Check that <strong>MONGODB_URI</strong> is set in <code>.env.local</code> and MongoDB is reachable.
            The landing project must exist with viewSlug: <code>{slug}</code>.
          </p>
          <Link href="/" className="btn btn-primary">Reload</Link>
        </div>
      );
    }
    if (loading) {
      return (
        <div className={`${reportPageStyles.loading} ${styles.landingLoadingRoot}`}>
          <div className={reportPageStyles.loadingSpinner} />
          <p className={reportPageStyles.loadingText}>Loading report content…</p>
        </div>
      );
    }
    if (error) {
      return (
        <div className={`${reportPageStyles.error} ${styles.landingErrorRoot}`}>
          <span className={reportPageStyles.errorIcon}>⚠️</span>
          <h2 className={reportPageStyles.errorTitle}>Failed to load report</h2>
          <p className={reportPageStyles.errorText}>{error}</p>
          <Link href="/" className="btn btn-primary">Reload</Link>
        </div>
      );
    }
    if (!report || !project) {
      return (
        <div className={`${reportPageStyles.error} ${styles.landingErrorRoot}`}>
          <span className={reportPageStyles.errorIcon}>📊</span>
          <h2 className={reportPageStyles.errorTitle}>Report not configured</h2>
          <p className={reportPageStyles.errorText}>
            Set NEXT_PUBLIC_LANDING_REPORT_SLUG to a project viewSlug. Current: <code>{slug}</code>
          </p>
          <Link href="/admin" prefetch={false} className="btn btn-primary">Go to Dashboard</Link>
        </div>
      );
    }
    return (
      <ReportContent
        blocks={blocks}
        chartResults={chartResults}
        charts={charts?.length ? new Map(charts.map((c) => [c.chartId, c])) : null}
        gridSettings={gridSettings}
      />
    );
  }

  return (
    <div className={styles.landing}>
      <header className={styles.hero}>
        <div className={styles.heroInner}>
          <div className={styles.heroBrand}>
            <Image src="/messmass-logo-white.png" alt="" width={160} height={48} priority />
            <span className={styles.heroSiteName}>messmass</span>
          </div>
          <p className={styles.heroLabel}>{heroLabel}</p>
          <h1 className={styles.heroTitle}>{heroTitle}</h1>
          <p className={styles.heroSub}>{heroSub}</p>
          <div className={styles.heroCtas}>
            <Link href="/admin" prefetch={false} className="btn btn-primary">Go to Dashboard</Link>
            <a href="#report-content" className={`btn ${styles['btn-outline-light']}`}>See how it works</a>
          </div>
        </div>
      </header>

      <section id="report-content" className={reportPageStyles.page} aria-label="Report content">
        <div className={reportPageStyles.container}>
          {renderReportSection()}
        </div>
      </section>

      <PricingAndFooter footerTitle={footerTitle} version={version} />
    </div>
  );
}
