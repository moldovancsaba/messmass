'use client';

// WHAT: The list of photos the content safety check flagged, behind a button; all of them, or one event's.
// WHY: The pages showed only how many (owner 754). A person decides about a flagged photo, so they need to know which.

import { useState } from 'react';
import type { FlaggedPhoto } from '@/lib/flaggedPhotos';
import styles from './AiAnalyticsView.module.css';

export default function FlaggedPhotos({ eventId }: { eventId?: string }) {
  const [photos, setPhotos] = useState<FlaggedPhoto[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function load() {
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/analytics/ai/flagged-photos${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ''}`, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      setPhotos((await response.json()).data.photos);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  if (!photos) {
    return (
      <p>
        <button type="button" className="btn btn-secondary" disabled={loading} onClick={() => void load()}>
          {loading ? 'Loading…' : 'Show flagged photos'}
        </button>
        {failed && ' The list could not be loaded.'}
      </p>
    );
  }
  if (!photos.length) return <p className={styles.note}>No flagged photos.</p>;
  return (
    <>
      <p className={styles.note}>
        {photos.length} flagged photos. A linked photo opens in Camera. For any other, search for its name: an uploaded
        photo is in the zip you uploaded, the rest are in the photo folders on the Fanmass computer.
      </p>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <thead><tr><th scope="col">Event</th><th scope="col">Source</th><th scope="col">Photo</th><th scope="col">Checked</th></tr></thead>
          <tbody>
            {photos.map((row) => (
              <tr key={`${row.source}/${row.eventId}/${row.photo}`}>
                <th scope="row">{row.eventName ?? 'No event'}</th>
                <td>{row.source}</td>
                <td>{row.viewUrl ? <a href={row.viewUrl} target="_blank" rel="noopener noreferrer">Open in Camera</a> : row.photo}</td>
                <td>{row.checkedAt ? row.checkedAt.slice(0, 10) : 'Not recorded'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
