'use client';

import { useEffect, useState } from 'react';
import { recorderFields, type RecorderField } from '@/lib/recorderLayout';

interface Group {
  groupOrder: number;
  variables?: string[];
  titleOverride?: string;
  specialType?: string;
  visibleInClicker?: boolean;
  visibleInManual?: boolean;
}

// Preview uses configuration only. No event statistics or recorder write handlers are mounted.
export default function RecorderLayoutPreview({ id, defaultId }: { id: string; defaultId?: string }) {
  const [data, setData] = useState<{ groups: Group[]; fields: RecorderField[]; fallback: boolean }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const read = async (url: string, key: string) => {
      const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      const json = await response.json();
      if (!response.ok || !json.success || !Array.isArray(json[key])) throw new Error('Unavailable');
      return json[key];
    };
    const groupsFor = (key: string) => read('/api/variables-groups?clickerSetId=' + encodeURIComponent(key), 'groups');
    async function load() {
      let [groups, fields] = await Promise.all([groupsFor(id), read('/api/variables-config', 'variables')]);
      const fallback = !groups.length && !!defaultId && defaultId !== id;
      if (fallback && defaultId) groups = await groupsFor(defaultId);
      setData({ groups, fields, fallback });
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id, defaultId]);

  if (failed) return <p role="alert">Preview unavailable. Close and reopen to retry.</p>;
  if (!data) return <p role="status">Loading layout…</p>;
  return <section aria-label="Configured recorder groups">
    {data.fallback && <p role="alert">No groups assigned. Showing the global default.</p>}
    {['Clicker', 'Manual'].map(mode => {
      const clicker = mode === 'Clicker';
      const rows = data.groups.flatMap(group => {
        if ((clicker ? group.visibleInClicker : group.visibleInManual) === false) return [];
        const content = group.specialType === 'report-content';
        const labels = recorderFields(group.variables || [], data.fields, clicker).map(v => v.label || v.name);
        if (!content && !labels.length) return [];
        return [<li key={group.groupOrder}><strong>{group.titleOverride || (content ? 'Report Content' : 'Group ' + group.groupOrder)}</strong>
          {content ? '' : ' — ' + labels.join(', ')}</li>];
      });
      return <div key={mode}><strong>{mode}</strong>{rows.length ? <ul>{rows}</ul> : <p>No visible layout groups.</p>}</div>;
    })}
  </section>;
}
