'use client';

// WHAT: The deleted events, partners or organizations, each with a Restore button, and the notice right after a delete (messmass#583, register 877).
// WHY: A delete moves the record to an archive; without a screen only a developer could bring it back. Shown under the list it was deleted from.

import { useCallback, useEffect, useState } from 'react';
import ColoredCard from '@/components/ColoredCard';
import { apiGet, apiPost } from '@/lib/apiClient';

export type JustDeleted = { id: string; name: string; partial: boolean };
type Item = { archiveId: string; name: string; eventDate: string | null; archivedAt: string };

const day = (value: string) => new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export default function ArchivedItems({ kind, justDeleted, onRestored }: {
  kind: 'projects' | 'partners' | 'organizations';
  justDeleted: JustDeleted | null;
  onRestored: () => void;
}) {
  const noun = { projects: 'event', partners: 'partner', organizations: 'organization' }[kind];
  const api = kind === 'organizations' ? '/api/admin/organizations' : `/api/${kind}`;
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean; retryId?: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await apiGet<{ items: Item[] }>(`${api}/archived`)).items);
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'The deleted list could not be loaded.' });
    }
  }, [api]);

  useEffect(() => {
    if (open) void load();
  }, [open, load, justDeleted]);

  useEffect(() => {
    if (!justDeleted) return;
    setMessage(justDeleted.partial
      ? { ok: false, text: `"${justDeleted.name}" is deleted, but not everything that belongs to it was cleaned up.`, retryId: justDeleted.id }
      : { ok: true, text: `"${justDeleted.name}" is deleted. You can restore it below.` });
    setOpen(true);
  }, [justDeleted]);

  const run = async (id: string, path: string, done: string, unfinished: string) => {
    setBusy(id);
    try {
      const result = await apiPost<{ cascade?: { ok: boolean }[] }>(path, { archiveId: id });
      const partial = result.cascade?.some((step) => !step.ok);
      setMessage(partial ? { ok: false, text: unfinished, retryId: id } : { ok: true, text: done });
      onRestored();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'That did not work. Try again.' });
    } finally {
      setBusy(null);
      void load();
    }
  };

  return (
    <div className="mb-4">
      {message && (
        <div className={`alert ${message.ok ? 'alert-success' : 'alert-danger'} mb-4`} role="status">
          {message.text}{' '}
          {message.retryId && (
            <button
              type="button"
              className="btn btn-small btn-secondary"
              disabled={busy !== null}
              onClick={() => void run(message.retryId!, '/api/projects/archive-cascade', 'The cleanup is finished.', 'The cleanup is still not finished. Try again later.')}
            >
              {busy === message.retryId ? 'Working…' : 'Retry cleanup'}
            </button>
          )}
        </div>
      )}
      <button type="button" className="btn btn-small btn-secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? `Hide deleted ${noun}s` : `Deleted ${noun}s`}
      </button>
      {open && items && (
        <ColoredCard accentColor="var(--mm-gray-500)" hoverable={false} className="mt-4">
          {items.length === 0 && <p className="form-hint m-0">No deleted {noun}s.</p>}
          {items.map((item) => (
            <div key={item.archiveId} className="flex items-center justify-between gap-2 flex-wrap mb-2">
              <span>
                <strong>{item.name || `Unnamed ${noun}`}</strong>
                {item.eventDate ? `, ${item.eventDate}` : ''}
                <span className="form-hint"> Deleted {day(item.archivedAt)}</span>
              </span>
              <button
                type="button"
                className="btn btn-small btn-primary"
                aria-label={`Restore ${item.name}`}
                disabled={busy !== null}
                onClick={() => void run(item.archiveId, `${api}/restore`, `"${item.name}" is restored.`, `"${item.name}" is restored, but not everything that belongs to it came back yet.`)}
              >
                {busy === item.archiveId ? 'Restoring…' : 'Restore'}
              </button>
            </div>
          ))}
        </ColoredCard>
      )}
    </div>
  );
}
