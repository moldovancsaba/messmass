'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ensureCsrfToken } from '@/lib/apiClient';
import type { KycGroupingPreset } from '@/lib/kycGroupings';
import type {
  EditorLayoutConfig,
  ReportLayoutConfig,
  UnifiedReportChartType,
  VariableUsageStat,
} from '@/lib/layoutStudio';
import styles from './LayoutStudio.module.css';

interface VariableMeta {
  name: string;
  label?: string;
  type?: string;
  category?: string;
}

async function fetchWithCsrf(url: string, method: 'PUT' | 'POST', body: unknown): Promise<Response> {
  const payload = JSON.stringify(body);
  const run = async () => {
    const token = await ensureCsrfToken();
    return fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'X-CSRF-Token': token } : {}),
      },
      body: payload,
    });
  };
  let res = await run();
  if (res.status === 403) {
    const cloned = await res.clone().json().catch(() => null);
    if (cloned?.code === 'CSRF_TOKEN_INVALID') {
      document.cookie = 'csrf-token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
      res = await run();
    }
  }
  return res;
}

export default function LayoutStudioClient() {
  const [tab, setTab] = useState<'editor' | 'report'>('editor');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [editorLayout, setEditorLayout] = useState<EditorLayoutConfig | null>(null);
  const [reportLayout, setReportLayout] = useState<ReportLayoutConfig | null>(null);
  const [usageByVar, setUsageByVar] = useState<Record<string, VariableUsageStat>>({});
  const [variables, setVariables] = useState<VariableMeta[]>([]);
  const [kycPresets, setKycPresets] = useState<KycGroupingPreset[]>([]);

  // Drag state
  const [dragVar, setDragVar] = useState<{ sectionId: string; varName: string } | null>(null);
  const [dragBlockId, setDragBlockId] = useState<string | null>(null);

  // 1-Click "+ Add Metric" drawer state
  const [showAddMetric, setShowAddMetric] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<'count' | 'numeric' | 'percentage' | 'currency' | 'text'>('count');
  const [newSectionId, setNewSectionId] = useState('core_demographics');
  const [newReportMode, setNewReportMode] = useState<'kpi' | 'add_to_block' | 'none'>('kpi');
  const [newBlockId, setNewBlockId] = useState('');
  const [creatingMetric, setCreatingMetric] = useState(false);

  const labelByVar = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of variables) {
      if (v.name) map.set(v.name, v.label || v.name);
    }
    return map;
  }, [variables]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/layout-studio', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Could not load Layout Studio.');
        return;
      }
      setEditorLayout(data.editorLayout);
      setReportLayout(data.reportLayout);
      setUsageByVar(data.usageByVar || {});
      setVariables(data.variables || []);
      setKycPresets(data.kycPresets || []);
      if (data.editorLayout?.sections?.[0]?.id) {
        setNewSectionId(data.editorLayout.sections[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Layout Studio.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveAll = async () => {
    if (!editorLayout || !reportLayout || saving) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetchWithCsrf('/api/admin/layout-studio', 'PUT', {
        editorLayout,
        reportLayout,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Could not save Layout Studio.');
        return;
      }
      setMessage('Saved unified Editor & Report layouts.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Layout Studio.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateMetric = async () => {
    if (!newLabel.trim() || creatingMetric) return;
    setCreatingMetric(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetchWithCsrf('/api/admin/metrics/quick-create', 'POST', {
        label: newLabel.trim(),
        type: newType,
        sectionId: newSectionId,
        reportMode: newReportMode,
        existingBlockId: newReportMode === 'add_to_block' ? newBlockId : undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Could not create metric.');
        return;
      }
      setNewLabel('');
      setShowAddMetric(false);
      setMessage(`Created "${data.variable?.label}" (${data.variable?.name}) and wired it automatically.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create metric.');
    } finally {
      setCreatingMetric(false);
    }
  };

  // Editor Layout helpers
  const moveSection = (index: number, delta: -1 | 1) => {
    if (!editorLayout) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= editorLayout.sections.length) return;
    const sections = [...editorLayout.sections];
    const [moved] = sections.splice(index, 1);
    sections.splice(nextIdx, 0, moved);
    setEditorLayout({ ...editorLayout, sections });
  };

  const toggleSectionCollapsed = (sectionId: string) => {
    if (!editorLayout) return;
    setEditorLayout({
      ...editorLayout,
      sections: editorLayout.sections.map((s) =>
        s.id === sectionId ? { ...s, collapsedByDefault: !s.collapsedByDefault } : s,
      ),
    });
  };

  const sortFieldsByUsage = () => {
    if (!editorLayout) return;
    setEditorLayout({
      ...editorLayout,
      sections: editorLayout.sections.map((s) => ({
        ...s,
        variables: [...s.variables].sort((a, b) => {
          const fa = usageByVar[a]?.fillRatePct ?? 0;
          const fb = usageByVar[b]?.fillRatePct ?? 0;
          return fb - fa || a.localeCompare(b);
        }),
      })),
    });
    setMessage('Sorted fields inside each section by real cross-event fill rate (click Save Layout to persist).');
  };

  const moveVarToSection = (fromSectionId: string, varName: string, toSectionId: string, beforeVar?: string) => {
    if (!editorLayout) return;
    const sections = editorLayout.sections.map((s) => {
      let vars = s.variables.filter((v) => !(s.id === fromSectionId && v === varName));
      if (s.id === toSectionId) {
        vars = vars.filter((v) => v !== varName);
        if (beforeVar && vars.includes(beforeVar)) {
          const idx = vars.indexOf(beforeVar);
          vars.splice(idx, 0, varName);
        } else {
          vars.push(varName);
        }
      }
      return { ...s, variables: vars };
    });
    setEditorLayout({ ...editorLayout, sections });
  };

  // Report Layout helpers
  const moveBlock = (index: number, delta: -1 | 1) => {
    if (!reportLayout) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= reportLayout.blocks.length) return;
    const blocks = [...reportLayout.blocks];
    const [moved] = blocks.splice(index, 1);
    blocks.splice(nextIdx, 0, moved);
    setReportLayout({ ...reportLayout, blocks });
  };

  const dropBlockBefore = (sourceId: string, targetId: string) => {
    if (!reportLayout || sourceId === targetId) return;
    const blocks = [...reportLayout.blocks];
    const srcIdx = blocks.findIndex((b) => b.id === sourceId);
    const tgtIdx = blocks.findIndex((b) => b.id === targetId);
    if (srcIdx < 0 || tgtIdx < 0) return;
    const [moved] = blocks.splice(srcIdx, 1);
    blocks.splice(tgtIdx, 0, moved);
    setReportLayout({ ...reportLayout, blocks });
  };

  if (loading) {
    return (
      <div className={styles.wrapper}>
        <p>Loading Layout Studio&hellip;</p>
      </div>
    );
  }

  const classicBlocks = (reportLayout?.blocks || []).filter((b) => b.kind === 'classic');

  return (
    <div className={styles.wrapper}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Unified Metric &amp; Layout Studio</h1>
          <p className={styles.subtitle}>
            One place to add metrics, arrange the single universal Clicker/Manual editor, and order Classic + AI Report
            blocks with drag-and-drop.
          </p>
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowAddMetric((v) => !v)}
          >
            {showAddMetric ? 'Close + Add Metric' : '+ Add Metric'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => void saveAll()}
          >
            {saving ? 'Saving…' : 'Save Layout'}
          </button>
        </div>
      </div>

      {error && <div className="alert alert-danger mb-3" role="alert">{error}</div>}
      {message && <div className="alert alert-success mb-3" role="status">{message}</div>}

      {showAddMetric && (
        <section className={styles.drawerCard} aria-label="Quick create metric">
          <h2 className={styles.sectionTitle}>1-Click Add Metric (Auto-Wires Variable + Editor + Report)</h2>
          <p className={styles.sectionDesc}>
            Enter a name and choose where it appears — Messmass creates the variable, adds it to the Editor, and wires
            its Report block automatically.
          </p>
          <div className={styles.formGrid}>
            <div>
              <label className={styles.fieldLabel} htmlFor="qm-label">Metric Label</label>
              <input
                id="qm-label"
                className={styles.input}
                placeholder="e.g. VIP Lounge Guests"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
              />
            </div>
            <div>
              <label className={styles.fieldLabel} htmlFor="qm-type">Type</label>
              <select
                id="qm-type"
                className={styles.input}
                value={newType}
                onChange={(e) => setNewType(e.target.value as typeof newType)}
              >
                <option value="count">Count (Clicker + Manual)</option>
                <option value="numeric">Numeric</option>
                <option value="percentage">Percentage (%)</option>
                <option value="currency">Currency</option>
                <option value="text">Text</option>
              </select>
            </div>
            <div>
              <label className={styles.fieldLabel} htmlFor="qm-section">Editor Section</label>
              <select
                id="qm-section"
                className={styles.input}
                value={newSectionId}
                onChange={(e) => setNewSectionId(e.target.value)}
              >
                {(editorLayout?.sections || []).map((s) => (
                  <option key={s.id} value={s.id}>{s.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={styles.fieldLabel} htmlFor="qm-report">Show on Report</label>
              <select
                id="qm-report"
                className={styles.input}
                value={newReportMode}
                onChange={(e) => setNewReportMode(e.target.value as typeof newReportMode)}
              >
                <option value="kpi">New KPI Card on Report</option>
                <option value="add_to_block">Add to Existing Report Block</option>
                <option value="none">Input Only (Hidden on Report)</option>
              </select>
            </div>
            {newReportMode === 'add_to_block' && (
              <div>
                <label className={styles.fieldLabel} htmlFor="qm-block">Target Report Block</label>
                <select
                  id="qm-block"
                  className={styles.input}
                  value={newBlockId}
                  onChange={(e) => setNewBlockId(e.target.value)}
                >
                  <option value="">— Choose a Classic Block —</option>
                  {classicBlocks.map((b) => (
                    <option key={b.id} value={b.id}>{b.title}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={creatingMetric || !newLabel.trim()}
            onClick={() => void handleCreateMetric()}
          >
            {creatingMetric ? 'Creating…' : 'Create & Auto-Wire Metric'}
          </button>
        </section>
      )}

      <div className={styles.tabBar} role="tablist" aria-label="Layout Studio mode">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'editor'}
          className={`btn btn-small ${tab === 'editor' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('editor')}
        >
          1. Editor Input Layout (Clicker &amp; Manual)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'report'}
          className={`btn btn-small ${tab === 'report' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('report')}
        >
          2. Unified Report Layout (Classic + AI Blocks)
        </button>
        {tab === 'editor' && (
          <button type="button" className="btn btn-small btn-secondary" onClick={sortFieldsByUsage}>
            Sort Fields by Real Usage %
          </button>
        )}
      </div>

      {tab === 'editor' && editorLayout && (
        <div className={styles.sectionList}>
          {editorLayout.sections.map((section, sIdx) => (
            <section
              key={section.id}
              className={styles.sectionCard}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragVar) {
                  moveVarToSection(dragVar.sectionId, dragVar.varName, section.id);
                  setDragVar(null);
                }
              }}
            >
              <div className={styles.sectionHead}>
                <div>
                  <h2 className={styles.sectionTitle}>
                    {section.title} ({section.variables.length})
                  </h2>
                  {section.description && <p className={styles.sectionDesc}>{section.description}</p>}
                </div>
                <div className={styles.sectionControls}>
                  <button
                    type="button"
                    className={`btn btn-small ${section.collapsedByDefault ? 'btn-secondary' : 'btn-primary'}`}
                    onClick={() => toggleSectionCollapsed(section.id)}
                  >
                    {section.collapsedByDefault ? 'Collapsed (Less Used)' : 'Open by Default'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    disabled={sIdx === 0}
                    onClick={() => moveSection(sIdx, -1)}
                    aria-label={`Move ${section.title} up`}
                  >
                    &uarr;
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    disabled={sIdx === editorLayout.sections.length - 1}
                    onClick={() => moveSection(sIdx, 1)}
                    aria-label={`Move ${section.title} down`}
                  >
                    &darr;
                  </button>
                </div>
              </div>

              <div className={styles.varList}>
                {section.variables.map((varName) => {
                  const usage = usageByVar[varName];
                  return (
                    <div
                      key={varName}
                      className={styles.varRow}
                      draggable
                      onDragStart={() => setDragVar({ sectionId: section.id, varName })}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.stopPropagation();
                        if (dragVar && dragVar.varName !== varName) {
                          moveVarToSection(dragVar.sectionId, dragVar.varName, section.id, varName);
                          setDragVar(null);
                        }
                      }}
                    >
                      <div className={styles.varRowMain}>
                        <span className={styles.dragHandle} aria-hidden="true">⋮⋮</span>
                        <span className={styles.varLabel}>{labelByVar.get(varName) || varName}</span>
                        <span className={styles.varKey}>{varName}</span>
                      </div>
                      <div className={styles.varRowActions}>
                        <span className="badge badge-secondary">
                          {usage ? `${usage.fillRatePct}% of events` : '0% used'}
                        </span>
                        <select
                          aria-label={`Move ${varName} to section`}
                          className={styles.select}
                          value={section.id}
                          onChange={(e) => moveVarToSection(section.id, varName, e.target.value)}
                        >
                          {editorLayout.sections.map((opt) => (
                            <option key={opt.id} value={opt.id}>{opt.title}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {tab === 'report' && reportLayout && (
        <div className={styles.sectionList}>
          {reportLayout.blocks.map((block, bIdx) => (
            <div
              key={block.id}
              className={styles.blockCard}
              draggable
              onDragStart={() => setDragBlockId(block.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragBlockId) {
                  dropBlockBefore(dragBlockId, block.id);
                  setDragBlockId(null);
                }
              }}
            >
              <div className={styles.blockHeader}>
                <div className={styles.varRowMain}>
                  <span className={styles.dragHandle} aria-hidden="true">⋮⋮</span>
                  <span className={`badge ${block.kind === 'ai' ? 'badge-info' : 'badge-secondary'}`}>
                    {block.kind === 'ai' ? 'AI Block' : 'Classic Block'}
                  </span>
                  <input
                    aria-label={`Title for ${block.id}`}
                    className={styles.select}
                    value={block.title}
                    onChange={(e) =>
                      setReportLayout({
                        ...reportLayout,
                        blocks: reportLayout.blocks.map((b) =>
                          b.id === block.id ? { ...b, title: e.target.value } : b,
                        ),
                      })
                    }
                  />
                </div>
                <div className={styles.sectionControls}>
                  <select
                    aria-label={`Width for ${block.title}`}
                    className={styles.select}
                    value={block.width}
                    onChange={(e) =>
                      setReportLayout({
                        ...reportLayout,
                        blocks: reportLayout.blocks.map((b) =>
                          b.id === block.id ? { ...b, width: e.target.value === 'full' ? 'full' : 'half' } : b,
                        ),
                      })
                    }
                  >
                    <option value="half">Half Width</option>
                    <option value="full">Full Width</option>
                  </select>
                  {block.kind === 'classic' && (
                    <select
                      aria-label={`Chart type for ${block.title}`}
                      className={styles.select}
                      value={block.chartType}
                      onChange={(e) =>
                        setReportLayout({
                          ...reportLayout,
                          blocks: reportLayout.blocks.map((b) =>
                            b.id === block.id ? { ...b, chartType: e.target.value as UnifiedReportChartType } : b,
                          ),
                        })
                      }
                    >
                      <option value="kpi">KPI Card</option>
                      <option value="bar">Bar Chart</option>
                      <option value="pie">Pie Chart</option>
                      <option value="table">Table</option>
                    </select>
                  )}
                  {block.chartType === 'kyc_group' && (
                    <select
                      aria-label={`KYC grouping preset for ${block.title}`}
                      className={styles.select}
                      value={block.kycGroupingPresetId || ''}
                      onChange={(e) =>
                        setReportLayout({
                          ...reportLayout,
                          blocks: reportLayout.blocks.map((b) =>
                            b.id === block.id ? { ...b, kycGroupingPresetId: e.target.value } : b,
                          ),
                        })
                      }
                    >
                      {kycPresets.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className={`btn btn-small ${block.enabled ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() =>
                      setReportLayout({
                        ...reportLayout,
                        blocks: reportLayout.blocks.map((b) =>
                          b.id === block.id ? { ...b, enabled: !b.enabled } : b,
                        ),
                      })
                    }
                  >
                    {block.enabled ? 'Visible (Auto-hide if empty)' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    disabled={bIdx === 0}
                    onClick={() => moveBlock(bIdx, -1)}
                    aria-label={`Move ${block.title} up`}
                  >
                    &uarr;
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    disabled={bIdx === reportLayout.blocks.length - 1}
                    onClick={() => moveBlock(bIdx, 1)}
                    aria-label={`Move ${block.title} down`}
                  >
                    &darr;
                  </button>
                </div>
              </div>
              <div className={styles.blockMetaRow}>
                {block.variables.length > 0 && <span>Variables: {block.variables.join(', ')}</span>}
                {block.description && <span>{block.description}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
