'use client';

import React from 'react';
import Link from 'next/link';
import ShowAllList from '@/components/ShowAllList';
import { rememberReportList } from '@/components/reports/ReportBackLink';
import styles from './OrganizationActivitiesList.module.css';

interface Activity {
  _id: string;
  name: string;
  type: string;
  startDate?: string;
  metadata?: {
    viewSlug?: string;
  };
}

interface OrganizationActivitiesListProps {
  activities: Activity[];
  organizationName: string;
  showList?: boolean;
  showTitle?: boolean;
  showDetails?: boolean;
}

export default function OrganizationActivitiesList({
  activities,
  organizationName,
  showList = true,
  showTitle = true,
  showDetails = true,
}: OrganizationActivitiesListProps) {
  if (!showList || !activities || activities.length === 0) {
    return null;
  }

  // Owner decisions 802 & 807: separate period reports from real crowd events.
  const events = activities.filter((a) => a.type !== 'period_report');
  const periodReports = activities.filter((a) => a.type === 'period_report');

  return (
    <>
      {events.length > 0 && (
        <div className={styles.activitiesSection}>
          {showTitle && (
            <h2 className={styles.title}>
              {organizationName} Events ({events.length})
            </h2>
          )}
          
          <ShowAllList count={events.length} className={styles.activitiesGrid}>
            {events.map((activity) => (
              <ActivityCard key={activity._id} activity={activity} showDetails={showDetails} />
            ))}
          </ShowAllList>
        </div>
      )}

      {periodReports.length > 0 && (
        <div className={styles.activitiesSection}>
          {showTitle && (
            <h2 className={styles.title}>
              {organizationName} Period Reports ({periodReports.length})
            </h2>
          )}
          
          <ShowAllList count={periodReports.length} className={styles.activitiesGrid}>
            {periodReports.map((activity) => (
              <ActivityCard key={activity._id} activity={activity} showDetails={showDetails} />
            ))}
          </ShowAllList>
        </div>
      )}
    </>
  );
}

function ActivityCard({ activity, showDetails }: { activity: Activity; showDetails: boolean }) {
  const formattedDate = activity.startDate ? formatDate(activity.startDate) : 'TBD';
  const reportIdentifier = activity.metadata?.viewSlug || activity._id;

  // WHAT: Every listed event links to its report (using viewSlug when present, falling back to _id).
  // WHY: Owner decision 806 — every event listed on a sponsor/organization report page must have a working report link.
  const CardContent = (
    <>
      <div className={styles.activityHeader}>
        <h3 className={styles.activityName}>{activity.name}</h3>
        {showDetails && <p className={styles.activityDate}>{formattedDate}</p>}
      </div>
      
      {showDetails && reportIdentifier && (
        <div className={styles.activityAction}>
          <span className={styles.actionText}>View Report</span>
          <span className={styles.actionArrow}>→</span>
        </div>
      )}
    </>
  );

  if (reportIdentifier) {
    return (
      <Link href={`/report/${reportIdentifier}`} onClick={() => rememberReportList(`/report/${reportIdentifier}`)} className={styles.activityCard}>
        {CardContent}
      </Link>
    );
  }

  return (
    <div className={styles.activityCard}>
      {CardContent}
    </div>
  );
}

function formatDate(isoDate: string): string {
  try {
    const date = new Date(isoDate);
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'short', 
      day: 'numeric' 
    });
  } catch (error) {
    return isoDate;
  }
}
