import Image from 'next/image';
import type { ReactNode } from 'react';
import DartsPrintButton from './DartsPrintButton';
import type { seyuReportData } from './seyuRevision';
import ReportModeSwitcher from '@/components/reports/ReportModeSwitcher';
import ReportBackLink from '@/components/reports/ReportBackLink';
import styles from './DartsReport.module.css';

type ReportData = NonNullable<ReturnType<typeof seyuReportData>>;
const numbers = new Intl.NumberFormat('en-GB');
const percent = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });

function BrandProtection({ decisions }: { decisions: NonNullable<ReportData['decisions']> }) {
  const { approved, refused, total, approvedShare, refusedShare } = decisions;
  const angle = 2 * Math.PI * approved / total;
  const endX = 60 + 57 * Math.sin(angle);
  const endY = 60 - 57 * Math.cos(angle);

  return (
    <article className={styles.card}>
      <h3>Brand protection</h3>
      <svg className={styles.pie} viewBox="0 0 120 120" role="img"
        aria-label={`Approved ${percent.format(approvedShare)}%, refused ${percent.format(refusedShare)}%`}>
        <circle cx="60" cy="60" r="57" className={refused ? styles.refused : styles.approved} />
        {approved > 0 && refused > 0 && (
          <path className={styles.approved} d={`M60 60 L60 3 A57 57 0 ${angle > Math.PI ? 1 : 0} 1 ${endX} ${endY} Z`} />
        )}
      </svg>
      <div className={styles.legend}>
        <span><i className={styles.approved} />Approved {percent.format(approvedShare)}%</span>
        <span><i className={styles.refused} />Refused {percent.format(refusedShare)}%</span>
      </div>
      <small>{numbers.format(approved)} approved · {numbers.format(refused)} refused</small>
      <small>{numbers.format(total)} recorded moderation decisions</small>
    </article>
  );
}

function Card({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <article className={`${styles.card} ${styles.stat}`}>
      <h3>{title}</h3>
      <div className={styles.number}>{children}</div>
      {note && <small>{note}</small>}
    </article>
  );
}

function Section({ title, number, children }: { title: string; number: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2><span aria-hidden="true">{number}</span>{title}</h2>
      <div className={styles.grid}>{children}</div>
    </section>
  );
}

export default function SeyuEventReport({ data, revision, aiHref }: { data: ReportData; revision: string; aiHref?: string }) {
  const { displaySeconds, decisions, venueScans, countriesReached } = data;
  const performance = Boolean(decisions || displaySeconds);
  const promotion = Boolean(venueScans || countriesReached);
  const printHeading = [data.name, data.date].filter(Boolean).join(' · ')
    .replace(/["\\<>\n\r\f]/g, character => `\\${character.charCodeAt(0).toString(16)} `);

  return (
    <main className={styles.report} data-report-revision={revision} data-report-ready="true">
      <style>{`@page {
        size: A4;
        margin: 18mm 15mm;
        @top-center { content: "${printHeading}"; font: 600 9pt Montserrat, Arial, sans-serif; color: var(--mm-seyu-darts-ink); }
        @bottom-left { content: 'Seyu · Together for victory!'; font: 600 9pt Montserrat, Arial, sans-serif; color: var(--mm-seyu-darts-ink); }
        @bottom-right { content: counter(page) ' / ' counter(pages); font: 9pt Montserrat, Arial, sans-serif; color: var(--mm-seyu-darts-ink); }
      }`}</style>
      <ReportBackLink />
      {aiHref && <ReportModeSwitcher activeMode="classic" aiHref={aiHref} showModeSwitcher />}
      <header className={styles.header}>
        <Image src="/reports/seyu/seyu-logo.jpg" width={58} height={58} alt="Seyu" unoptimized priority />
        <DartsPrintButton className={styles.printButton} />
      </header>
      <div className={styles.hero}>
        <h1>{data.name}</h1>
        {data.date && <p>{data.date}</p>}
      </div>
      {performance && (
        <Section title="Promotion performance" number="01">
          {decisions && <BrandProtection decisions={decisions} />}
          {displaySeconds && (
            <Card title="Total display time" note={`${numbers.format(displaySeconds)} seconds`}>
              {Math.floor(displaySeconds / 60)}m {String(displaySeconds % 60).padStart(2, '0')}s
            </Card>
          )}
        </Section>
      )}
      {promotion && (
        <Section title="Promotion data" number={performance ? '02' : '01'}>
          {venueScans && <Card title="Venue QR scans">{numbers.format(venueScans)}</Card>}
          {countriesReached && <Card title="Countries reached">{numbers.format(countriesReached)}</Card>}
        </Section>
      )}
      <footer className={styles.footer}><strong>Seyu · Together for victory!</strong></footer>
    </main>
  );
}
