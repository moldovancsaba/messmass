'use client';

import React from 'react';
import Link from 'next/link';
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

  return (
    <div className={styles.activitiesSection}>
      {showTitle && (
        <h2 className={styles.title}>
          {organizationName} Events ({activities.length})
        </h2>
      )}
      
      <div className={styles.activitiesGrid}>
        {activities.map((activity) => (
          <ActivityCard key={activity._id} activity={activity} showDetails={showDetails} />
        ))}
      </div>
    </div>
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
        {showDetails && <span className={styles.activityType}>Event</span>}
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
      <Link href={`/report/${reportIdentifier}`} className={styles.activityCard}>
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
