'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ensureCsrfToken } from '@/lib/apiClient';
import type { KycGroupingBucket, KycGroupingDimension, KycGroupingPreset } from '@/lib/kycGroupings';
import styles from './KycGroupingsManager.module.css';

const DIMENSIONS: Array<{ key: KycGroupingDimension; label: string }> = [
  { key: 'age', label: 'Age Brackets' },
  { key: 'emotion', label: 'Emotion & Valence' },
  { key: 'merchandise', label: 'Merchandise Tiers' },
  { key: 'group_size', label: 'Social Group Size' },
  { key: 'brand_placement', label: 'Brand Placement' },
  { key: 'brand_safety', label: 'Brand Safety Policy' },
];

function formatBucketChip(b: KycGroupingBucket): string {
  if (b.min !== undefined && b.max !== undefined) {
    return `${b.label} (${b.min}–${b.max})`;
  }
  if (b.sourceKeys && b.sourceKeys.length > 0) {
    return `${b.label}`;
  }
  return b.label;
}

export default function KycGroupingsManager() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [presets, setPresets] = useState<KycGroupingPreset[]>([]);
  const [dimension, setDimension] = useState<KycGroupingDimension>('age');
  const [editing, setEditing] = useState<KycGroupingPreset | null>(null);
  const [bucketsJson, setBucketsJson] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/kyc-groupings', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Could not load KYC grouping presets.');
        return;
      }
      setPresets(data.presets || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load KYC grouping presets.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && presets.length === 0) {
      void load();
    }
  }, [open, presets.length, load]);

  const visiblePresets = useMemo(
    () => presets.filter((p) => p.dimension === dimension),
    [presets, dimension],
  );

  const startEdit = (preset: KycGroupingPreset) => {
    setEditing({ ...preset });
    setBucketsJson(JSON.stringify(preset.buckets, null, 2));
    setMessage(null);
    setError(null);
  };

  const startNew = () => {
    const sampleBuckets: KycGroupingBucket[] =
      dimension === 'age'
        ? [
            { key: 'under_25', label: 'Under 25', min: 0, max: 24 },
            { key: '25_44', label: '25–44', min: 25, max: 44 },
            { key: '45_plus', label: '45+', min: 45, max: 120 },
          ]
        : [{ key: 'group_1', label: 'Custom Group 1', sourceKeys: [] }];
    const blank: KycGroupingPreset = {
      id: `${dimension}_custom_${Date.now().toString(36)}`,
      dimension,
      name: 'New Custom Grouping',
      description: '',
      scope: 'global',
      partnerId: null,
      enabled: true,
      buckets: sampleBuckets,
    };
    startEdit(blank);
  };

  const savePreset = async () => {
    if (!editing) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const parsedBuckets = JSON.parse(bucketsJson);
      const csrfToken = await ensureCsrfToken();
      const res = await fetch('/api/admin/kyc-groupings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        },
        body: JSON.stringify({ ...editing, buckets: parsedBuckets }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Could not save preset.');
        return;
      }
      setMessage(`Saved grouping preset "${editing.name}".`);
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid bucket JSON or save failed.');
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (preset: KycGroupingPreset) => {
    setError(null);
    setMessage(null);
    try {
      const csrfToken = await ensureCsrfToken();
      const res = await fetch('/api/admin/kyc-groupings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        },
        body: JSON.stringify({ ...preset, enabled: !preset.enabled }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Could not update preset.');
        return;
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update preset.');
    }
  };

  return (
    <section className={styles.card} aria-label="Configurable KYC Report Groupings">
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>Report Groupings &amp; Sponsor Brackets</h2>
          <p className={styles.subtitle}>
            Configure Age brackets (&lt;18, 18–24, …, 55+; Legal 18+/21+; Generational), Emotion Valence, Merchandise
            Value Tiers, Social Group Sizes, Brand Placement, and Brand Safety Risk Policies — computed dynamically
            without re-running AI.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-small btn-secondary"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Hide Groupings' : 'Manage Report Groupings'}
        </button>
      </div>

      {open && (
        <>
          {error && <div className="alert alert-danger mb-3" role="alert">{error}</div>}
          {message && <div className="alert alert-success mb-3" role="status">{message}</div>}

          <div className={styles.dimensionBar} role="tablist" aria-label="KYC grouping dimension">
            {DIMENSIONS.map((d) => (
              <button
                key={d.key}
                type="button"
                role="tab"
                aria-selected={dimension === d.key}
                className={`btn btn-small ${dimension === d.key ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setDimension(d.key);
                  setEditing(null);
                }}
              >
                {d.label}
              </button>
            ))}
            <button type="button" className="btn btn-small btn-secondary" onClick={startNew}>
              + Add Custom Preset
            </button>
          </div>

          {loading ? (
            <p>Loading grouping presets&hellip;</p>
          ) : (
            <div className={styles.presetGrid}>
              {visiblePresets.map((preset) => (
                <div key={`${preset.scope}:${preset.partnerId || ''}:${preset.id}`} className={styles.presetCard}>
                  <div className={styles.presetHead}>
                    <h3 className={styles.presetName}>{preset.name}</h3>
                    <span className={`badge ${preset.enabled ? 'badge-success' : 'badge-secondary'}`}>
                      {preset.enabled ? 'Active' : 'Disabled'}
                    </span>
                  </div>
                  <p className={styles.presetDesc}>{preset.description}</p>
                  <ul className={styles.bucketList}>
                    {preset.buckets.map((b) => (
                      <li key={b.key} className={styles.bucketChip}>
                        {formatBucketChip(b)}
                      </li>
                    ))}
                  </ul>
                  <div className={styles.actions}>
                    <button type="button" className="btn btn-small btn-secondary" onClick={() => startEdit(preset)}>
                      Edit
                    </button>
                    <button type="button" className="btn btn-small btn-secondary" onClick={() => void toggleEnabled(preset)}>
                      {preset.enabled ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {editing && (
            <div className={styles.editorBox}>
              <h3 className={styles.presetName}>Edit Grouping Preset ({editing.id})</h3>
              <div className={styles.formRow}>
                <div>
                  <label className={styles.fieldLabel} htmlFor="kyc-grp-name">Preset Name</label>
                  <input
                    id="kyc-grp-name"
                    className={styles.input}
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className={styles.fieldLabel} htmlFor="kyc-grp-scope">Scope</label>
                  <select
                    id="kyc-grp-scope"
                    className={styles.input}
                    value={editing.scope}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        scope: e.target.value === 'partner' ? 'partner' : 'global',
                        partnerId: e.target.value === 'partner' ? editing.partnerId || '' : null,
                      })
                    }
                  >
                    <option value="global">Global (All Partners)</option>
                    <option value="partner">Partner Override</option>
                  </select>
                </div>
                {editing.scope === 'partner' && (
                  <div>
                    <label className={styles.fieldLabel} htmlFor="kyc-grp-partner">Partner ID</label>
                    <input
                      id="kyc-grp-partner"
                      className={styles.input}
                      placeholder="Mongo ObjectId"
                      value={editing.partnerId || ''}
                      onChange={(e) => setEditing({ ...editing, partnerId: e.target.value })}
                    />
                  </div>
                )}
              </div>
              <div className={styles.formRow}>
                <div>
                  <label className={styles.fieldLabel} htmlFor="kyc-grp-desc">Description</label>
                  <input
                    id="kyc-grp-desc"
                    className={styles.input}
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className={styles.fieldLabel} htmlFor="kyc-grp-buckets">
                  Buckets JSON (`key`, `label`, `min`/`max` or `birthYearMin`/`birthYearMax` or `sourceKeys`)
                </label>
                <textarea
                  id="kyc-grp-buckets"
                  className={styles.textarea}
                  value={bucketsJson}
                  onChange={(e) => setBucketsJson(e.target.value)}
                />
              </div>
              <div className={styles.actions}>
                <button type="button" className="btn btn-small btn-primary" disabled={saving} onClick={() => void savePreset()}>
                  {saving ? 'Saving…' : 'Save Preset'}
                </button>
                <button type="button" className="btn btn-small btn-secondary" disabled={saving} onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
