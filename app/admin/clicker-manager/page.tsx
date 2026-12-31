'use client';

import React, { useEffect, useState } from 'react';
import ReportingWorkspaceNav from '@/components/ReportingWorkspaceNav';
import UnifiedAdminHeroWithSearch from '@/components/UnifiedAdminHeroWithSearch';
import ColoredCard from '@/components/ColoredCard';
import FormModal from '@/components/modals/FormModal';
import { useGdsConfirm } from '@sovereignsquad/gds-core/client';
import UnifiedTextInput from '@/components/UnifiedTextInput';
import { apiPost, apiPut, apiDelete } from '@/lib/apiClient';
import MaterialIcon from '@/components/MaterialIcon';
import styles from './page.module.css';

// WHAT: Clicker Manager - Configure variable groups for Editor clicker UI
// WHY: Admin control over which variables appear in clicker and their grouping/order
// HOW: Manage variablesGroups collection via /api/variables-groups

interface VariableGroup {
  _id?: string;
  groupOrder: number;
  chartId?: string;
  titleOverride?: string;
  icon?: string;
  emoji?: string;
  variables?: string[];
  specialType?: 'report-content';
  visibleInClicker?: boolean;
  visibleInManual?: boolean;
  createdAt?: string;
  updatedAt?: string;
  clickerSetId?: string;
}

interface Variable {
  name: string;
  label: string;
  type: string;
  category: string;
  icon?: string;
  emoji?: string;
  flags: { visibleInClicker: boolean; editableInManual: boolean };
}

interface ClickerSet {
  _id: string;
  name: string;
  icon?: string;
  emoji?: string;
  isDefault?: boolean;
  usage?: { partnerCount: number };
}

export default function ClickerManagerPage() {
  const [groups, setGroups] = useState<VariableGroup[]>([]);
  const [variables, setVariables] = useState<Variable[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingGroup, setEditingGroup] = useState<VariableGroup | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [clickerSets, setClickerSets] = useState<ClickerSet[]>([]);
  const [selectedSetId, setSelectedSetId] = useState<string | null>(null);
  const [loadingSets, setLoadingSets] = useState(true);
  const [newSetModalOpen, setNewSetModalOpen] = useState(false);
  const { confirm } = useGdsConfirm();
  const [renameSetModalOpen, setRenameSetModalOpen] = useState(false);
  const [setNameInput, setSetNameInput] = useState('');
  const [cloneCurrentSet, setCloneCurrentSet] = useState(false);

  const loadClickerSets = React.useCallback(async (): Promise<string | null> => {
    setLoadingSets(true);
    let chosenId: string | null = selectedSetId;
    try {
      const res = await fetch('/api/clicker-sets', { cache: 'no-store' });
      const data = await res.json();
      if (data?.success && Array.isArray(data.sets)) {
        setClickerSets(data.sets);
        const currentDefault = data.sets.find((s: ClickerSet) => s.isDefault);
        const stored = typeof window !== 'undefined' ? localStorage.getItem('clickerManager.selectedSetId') : null;
        const storedClean = stored && stored.trim().length > 0 ? stored : null;
        const preferred = selectedSetId || storedClean || undefined;
        if (preferred && data.sets.find((s: ClickerSet) => s._id === preferred)) {
          chosenId = preferred;
          setSelectedSetId(chosenId);
        } else if (!preferred) {
          chosenId = currentDefault?._id || data.sets[0]?._id || null;
          setSelectedSetId(chosenId);
        } else if (preferred && !data.sets.find((s: ClickerSet) => s._id === preferred)) {
          chosenId = currentDefault?._id || data.sets[0]?._id || null;
          setSelectedSetId(chosenId);
        }
      }
    } catch (e) {
      console.error('❌ Failed to load recorder layouts:', e);
    } finally {
      setLoadingSets(false);
    }
    return chosenId;
  }, [selectedSetId]);

  const loadData = React.useCallback(async (targetSetId?: string | null) => {
    setLoading(true);
    try {
      const activeSetId = targetSetId || selectedSetId;
      // Load variable groups scoped to recorder layout
      const groupsUrl = activeSetId ? `/api/variables-groups?clickerSetId=${activeSetId}` : '/api/variables-groups';
      const groupsRes = await fetch(groupsUrl, { cache: 'no-store' });
      const groupsData = await groupsRes.json();
      if (groupsData?.success) {
        setGroups(groupsData.groups || []);
      }

      // Load all variables (for selection)
      const varsRes = await fetch('/api/variables-config', { cache: 'no-store' });
      const varsData = await varsRes.json();
      if (varsData?.success) {
        setVariables(varsData.variables || []);
      }
    } catch (e) {
      console.error('❌ Failed to load clicker manager data:', e);
    } finally {
      setLoading(false);
    }
  }, [selectedSetId]);

  useEffect(() => {
    (async () => {
      const setId = await loadClickerSets();
      await loadData(setId);
    })();
  }, [loadClickerSets, loadData]);

  const seedDefaults = async () => {
    try {
      setSaving(true);
      const data = await apiPost('/api/variables-groups', { seedDefault: true, clickerSetId: selectedSetId });
      if (data?.success) {
        await loadData(selectedSetId);
      }
    } catch (e) {
      console.error('❌ Failed to seed defaults:', e);
    } finally {
      setSaving(false);
    }
  };

  const deleteGroup = async (groupOrder: number) => {
    try {
      setSaving(true);
      const qs = new URLSearchParams();
      qs.set('groupOrder', String(groupOrder));
      if (selectedSetId) qs.set('clickerSetId', selectedSetId);
      await apiDelete(`/api/variables-groups?${qs.toString()}`);
      await loadData(selectedSetId);
    } finally {
      setSaving(false);
    }
  };

  const deleteAllGroups = async () => {
    try {
      setSaving(true);
      // Never without a set: the route refuses it, and it once meant "every group of every set".
      if (!selectedSetId) return;
      await apiDelete(`/api/variables-groups?clickerSetId=${encodeURIComponent(selectedSetId)}`);
      await loadData(selectedSetId);
    } finally {
      setSaving(false);
    }
  };

  const refreshVariables = async () => {
    try {
      setSaving(true);
      // WHAT: Force invalidate cache and reload
      // WHY: User added variable in KYC but it's not showing due to cache
      await apiPut('/api/variables-config?action=invalidateCache', {});
      await loadData(selectedSetId);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-container">
      <UnifiedAdminHeroWithSearch
        title="↔️ Stats Recorder Layouts"
        subtitle="Configure reusable Clicker and Manual layouts, variable groups, and editor ordering"
        backLink="/admin"
        actionButtons={[
          { label: 'New Group', onClick: () => setCreateOpen(true), variant: 'primary', icon: '➕', disabled: !selectedSetId },
          { label: 'Add Report Content', onClick: async () => {
              setSaving(true);
              try {
                const maxOrder = Math.max(0, ...groups.map(g => g.groupOrder));
                await apiPost('/api/variables-groups', {
                  clickerSetId: selectedSetId,
                  group: {
                    groupOrder: maxOrder + 1,
                    titleOverride: '📦 Report Content',
                    specialType: 'report-content',
                    visibleInClicker: true,
                    visibleInManual: true,
                  }
                });
                await loadData(selectedSetId);
              } finally { setSaving(false); }
            }, variant: 'secondary', icon: '📦' },
          { label: 'Refresh Variables', onClick: refreshVariables, variant: 'info', disabled: saving, icon: '🔄' },
          { label: 'Seed Defaults', onClick: seedDefaults, variant: 'secondary', disabled: saving },
          { label: 'Delete All', onClick: async () => {
            if (!selectedSetId) return;
            const setName = clickerSets.find((s) => s._id === selectedSetId)?.name || 'this set';
            const ok = await confirm({
              title: 'Delete All Groups',
              message: `Delete all groups in the recorder layout ${setName}? The layout of this set is reset; other sets are not touched.`,
              danger: true,
            });
            if (ok) await deleteAllGroups();
          }, variant: 'danger', disabled: saving || !selectedSetId, title: selectedSetId ? undefined : 'Select a recorder layout first.' },
        ]}
      />

      <ReportingWorkspaceNav />

      {/* Stats Recorder Layout Selector (mirrors report template selector UX) */}
      <ColoredCard accentColor="var(--mm-color-primary-500)" hoverable={false}>
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="mt-0 mb-1">🎮 Stats Recorder Layout</h3>
              <p className="text-sm text-gray-600 mb-0">Choose a layout to edit. Make Default sets the global fallback. Assign overrides in partner or event settings.</p>
            </div>
            <div className="flex gap-2 flex-wrap">
              <button
                className="btn btn-small btn-primary"
                disabled={loadingSets}
                onClick={() => {
                  setSetNameInput('');
                  setNewSetModalOpen(true);
                }}
              >
                ➕ New Layout
              </button>
              <button
                className="btn btn-small btn-secondary"
                disabled={loadingSets || !selectedSetId}
                onClick={() => {
                  if (!selectedSetId) return;
                  const current = clickerSets.find(s => s._id === selectedSetId)?.name || '';
                  setSetNameInput(current);
                  setRenameSetModalOpen(true);
                }}
              >
                ✏️ Rename
              </button>
              <button
                className="btn btn-small btn-secondary"
                disabled={loadingSets || !selectedSetId}
                onClick={async () => {
                  if (!selectedSetId) return;
                  setSaving(true);
                  try {
                    await apiPut('/api/clicker-sets', { clickerSetId: selectedSetId, isDefault: true });
                    await loadClickerSets();
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                ⭐ Make Default
              </button>
              <button
                className="btn btn-small btn-danger"
                disabled={loadingSets || !selectedSetId || clickerSets.find(s => s._id === selectedSetId)?.isDefault}
              onClick={async () => {
                if (!selectedSetId) return;
                const name = clickerSets.find(s => s._id === selectedSetId)?.name || 'this set';
                const ok = await confirm({ title: 'Delete Stats Recorder Layout', message: `Delete ${name}? This cannot be undone.`, danger: true });
                if (!ok) return;
                setSaving(true);
                try {
                  await apiDelete(`/api/clicker-sets?clickerSetId=${selectedSetId}`);
                  const newId = await loadClickerSets();
                  setSelectedSetId(newId);
                  await loadData(newId);
                } finally {
                  setSaving(false);
                }
              }}
            >
                🗑️ Delete
              </button>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <select
            className="form-input"
            value={selectedSetId || ''}
            onChange={async (e) => {
              const id = e.target.value || null;
              setSelectedSetId(id);
              if (typeof window !== 'undefined') {
                if (id) localStorage.setItem('clickerManager.selectedSetId', id);
                else localStorage.removeItem('clickerManager.selectedSetId');
              }
              await loadData(id);
            }}
          >
              {clickerSets.map((set) => (
                <option key={set._id} value={set._id}>
                  {set.isDefault ? '⭐ ' : ''}{set.emoji ? `${set.emoji} ` : ''}{set.name} {set.usage?.partnerCount ? `(${set.usage.partnerCount} partners)` : ''}
                </option>
              ))}
            </select>
            {clickerSets.find((s) => s._id === selectedSetId)?.isDefault && (
              <span className="badge badge-success">Default</span>
            )}
          </div>
        </div>
      </ColoredCard>

      {loading && (
        <ColoredCard accentColor="var(--mm-chart-indigo)" hoverable={false} className="text-center">
          <div className="text-4xl mb-4">↔️</div>
          <div>Loading clicker groups...</div>
        </ColoredCard>
      )}

      {!loading && groups.length === 0 && (
        <ColoredCard accentColor="var(--mm-warning)" hoverable={false} className="text-center">
          <div className="text-4xl mb-4">📋</div>
          <h3 className="mt-0">No Variable Groups Configured</h3>
          <p className="text-gray-600 mb-4">
            The clicker layout is empty. Click &ldquo;Seed Defaults&rdquo; to create the standard layout.
          </p>
          <button className="btn btn-primary" onClick={seedDefaults} disabled={saving}>
            🌱 Seed Default Groups
          </button>
        </ColoredCard>
      )}

      {!loading && groups.length > 0 && (
        <div className="grid gap-3">
          {groups.map((group) => {
            const groupVars = (group.variables || [])
              .map((varName) => variables.find((v) => v.name === varName))
              .filter(Boolean) as Variable[];

            return (
              <ColoredCard key={group.groupOrder} accentColor="var(--mm-color-primary-500)" hoverable={false}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-3 mb-2">
                      <h3 className="mt-0 mb-0">
                        {group.emoji ? `${group.emoji} ` : ''}Group {group.groupOrder}
                        {group.titleOverride && ` - ${group.titleOverride}`}
                      </h3>
                      {group.specialType === 'report-content' ? (
                        <span className="badge badge-secondary">📦 Report Content</span>
                      ) : (
                        <span className="badge badge-info">{(group.variables?.length || 0)} variables</span>
                      )}
                      {group.chartId && (
                        <span className="badge badge-success">📊 {group.chartId}</span>
                      )}
                    </div>
                    
                    {/* WHAT: Mode visibility checkboxes */}
                    {/* WHY: Control which groups appear in clicker vs manual mode */}
                    <div className="flex items-center gap-4 mt-2 mb-3">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={group.visibleInClicker !== false}
                          onChange={async (e) => {
                            setSaving(true);
                            try {
                              await apiPost('/api/variables-groups', {
                                clickerSetId: selectedSetId,
                                group: {
                                  ...group,
                                  visibleInClicker: e.target.checked,
                                },
                              });
                              await loadData();
                            } finally {
                              setSaving(false);
                            }
                          }}
                          className="form-checkbox"
                        />
                        <span className="text-sm font-medium">↔️ Clicker</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={group.visibleInManual !== false}
                          onChange={async (e) => {
                            setSaving(true);
                            try {
                              await apiPost('/api/variables-groups', {
                                clickerSetId: selectedSetId,
                                group: {
                                  ...group,
                                  visibleInManual: e.target.checked,
                                },
                              });
                              await loadData();
                            } finally {
                              setSaving(false);
                            }
                          }}
                          className="form-checkbox"
                        />
                        <span className="text-sm font-medium">Manual</span>
                      </label>
                    </div>

                    {group.specialType !== 'report-content' && (
                      <div className="flex flex-wrap gap-2 mt-3">
                        {groupVars.map((v) => (
                          <div key={v.name} className="badge badge-secondary">
                            {v.label}
                          </div>
                        ))}
                        {(group.variables?.length || 0) > groupVars.length && (
                          <div className="badge badge-warning">
                            {(group.variables?.length || 0) - groupVars.length} missing
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2">
                  <button
                    className="btn btn-small btn-primary"
                    onClick={() => setEditingGroup(group)}
                  >
                    <MaterialIcon name="edit" variant="outlined" className={styles.iconInline} />
                    Edit
                  </button>
                  <button
                    className="btn btn-small btn-danger"
                    onClick={async () => {
                      const ok = await confirm({
                        title: 'Delete Group',
                        message: `Delete group ${group.groupOrder} from this recorder layout? This cannot be undone.`,
                        danger: true,
                      });
                      if (ok) await deleteGroup(group.groupOrder);
                    }}
                  >
                    <MaterialIcon name="delete" variant="outlined" className={styles.iconInline} />
                    Delete
                  </button>
                </div>
                </div>
              </ColoredCard>
            );
          })}
        </div>
      )}

      {/* WHAT: Edit Group Modal migrated to unified FormModal
       * WHY: Consistent modal behavior across all admin pages */}
      {editingGroup && (
        <FormModal
          isOpen={!!editingGroup}
          onClose={() => setEditingGroup(null)}
          onSubmit={async () => {
            // GroupForm handles its own submission
          }}
          title={`Edit Group ${editingGroup.groupOrder}`}
          submitText="Save Group"
          size="xl"
          customFooter={<div />} // GroupForm has its own submit button
        >
          <GroupForm
            group={editingGroup}
            variables={variables}
            clickerSetId={selectedSetId}
            onClose={() => setEditingGroup(null)}
            onSaved={async () => {
              setEditingGroup(null);
              await loadData(selectedSetId);
            }}
          />
        </FormModal>
      )}

      {/* WHAT: Create Group Modal migrated to unified FormModal
       * WHY: Consistent modal behavior across all admin pages */}
      {createOpen && (
        <FormModal
          isOpen={createOpen}
          onClose={() => setCreateOpen(false)}
          onSubmit={async () => {
            // GroupForm handles its own submission
          }}
          title="➕ New Group"
          submitText="Save Group"
          size="xl"
          customFooter={<div />} // GroupForm has its own submit button
        >
          <GroupForm
            group={{
              groupOrder: Math.max(0, ...groups.map((g) => g.groupOrder)) + 1,
              variables: [],
              clickerSetId: selectedSetId || undefined,
            }}
            variables={variables}
            clickerSetId={selectedSetId}
            onClose={() => setCreateOpen(false)}
            onSaved={async () => {
              setCreateOpen(false);
              await loadData(selectedSetId);
            }}
          />
        </FormModal>
      )}

      {/* New Stats Recorder Layout Modal */}
      <FormModal
        isOpen={newSetModalOpen}
        onClose={() => {
          setNewSetModalOpen(false);
          setCloneCurrentSet(false);
        }}
        onSubmit={async () => {
          if (!setNameInput.trim()) return;
          setSaving(true);
          try {
            const res = await apiPost('/api/clicker-sets', { name: setNameInput.trim(), cloneFromId: cloneCurrentSet ? selectedSetId : undefined });
            if (res?.success && res.set?._id) {
              await loadClickerSets();
              setSelectedSetId(res.set._id);
              if (typeof window !== 'undefined') {
                localStorage.setItem('clickerManager.selectedSetId', res.set._id);
              }
              await loadData(res.set._id);
              setNewSetModalOpen(false);
              setCloneCurrentSet(false);
            }
          } finally {
            setSaving(false);
          }
        }}
        title="New Stats Recorder Layout"
        submitText="Create Layout"
        cancelText="Cancel"
        size="md"
      >
        <div className="form-group">
          <label htmlFor="new-clicker-set-name" className="form-label-block">
            Layout Name
          </label>
          <input
            id="new-clicker-set-name"
            type="text"
            className="form-input"
            value={setNameInput}
            onChange={(e) => setSetNameInput(e.target.value)}
            placeholder="e.g., Partner A Matchday Counter"
            required
          />
        </div>
        <div className="mt-3 flex items-center gap-2">
          <input
            id="clone-current-set"
            type="checkbox"
            className="form-checkbox"
            checked={cloneCurrentSet}
            onChange={(e) => setCloneCurrentSet(e.target.checked)}
          />
          <label htmlFor="clone-current-set" className="text-sm">
            Clone groups from currently selected layout
          </label>
        </div>
        <p className="form-hint mt-2">New layouts start empty by default. Check to copy groups from the currently selected layout.</p>
      </FormModal>

      {/* Rename Stats Recorder Layout Modal */}
      <FormModal
        isOpen={renameSetModalOpen}
        onClose={() => setRenameSetModalOpen(false)}
        onSubmit={async () => {
          if (!selectedSetId || !setNameInput.trim()) return;
          setSaving(true);
          try {
            await apiPut('/api/clicker-sets', { clickerSetId: selectedSetId, name: setNameInput.trim() });
            await loadClickerSets();
            if (typeof window !== 'undefined') {
              localStorage.setItem('clickerManager.selectedSetId', selectedSetId);
            }
            setRenameSetModalOpen(false);
          } finally {
            setSaving(false);
          }
        }}
        title="Rename Stats Recorder Layout"
        submitText="Rename"
        cancelText="Cancel"
        size="md"
      >
        <div className="form-group">
          <label htmlFor="rename-clicker-set-name" className="form-label-block">
            New Name
          </label>
          <input
            id="rename-clicker-set-name"
            type="text"
            className="form-input"
            value={setNameInput}
            onChange={(e) => setSetNameInput(e.target.value)}
            placeholder="Enter new name"
            required
          />
        </div>
      </FormModal>
    </div>
  );
}

interface AvailableChart {
  chartId: string;
  title: string;
  type: string;
  emoji?: string;
  isActive: boolean;
}

function GroupForm({
  group,
  variables,
  clickerSetId,
  onClose,
  onSaved,
}: {
  group: VariableGroup;
  variables: Variable[];
  clickerSetId: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    groupOrder: group.groupOrder,
    chartId: group.chartId || '',
    titleOverride: group.titleOverride || '',
    specialType: group.specialType as 'report-content' | undefined,
    variables: group.variables || [],
    visibleInClicker: group.visibleInClicker !== false,
    visibleInManual: group.visibleInManual !== false,
    saving: false,
    error: null as string | null,
  });

  const [search, setSearch] = useState('');
  const [availableCharts, setAvailableCharts] = useState<AvailableChart[]>([]);
  const [loadingCharts, setLoadingCharts] = useState(true);
  const [chartSearchTerm, setChartSearchTerm] = useState('');

  // WHAT: Load all available chart algorithms on mount
  // WHY: User needs to select from existing charts, not type manually
  // HOW: Fetch ALL charts from /api/chart-config by paginating through all pages
  // NOTE: API has max limit of 100, so we need to fetch multiple pages
  useEffect(() => {
    const loadCharts = async () => {
      try {
        setLoadingCharts(true);
        const allCharts: AvailableChart[] = [];
        let offset = 0;
        const limit = 100; // API max limit
        let hasMore = true;

        // WHAT: Fetch all charts by paginating through all pages
        // WHY: API limit is 100, but we need ALL charts for dropdown
        // HOW: Keep fetching until nextOffset is null
        while (hasMore) {
          const response = await fetch(`/api/chart-config?limit=${limit}&offset=${offset}`, { cache: 'no-store' });
          const data = await response.json();
          
          if (data?.success && Array.isArray(data.configurations)) {
            // WHAT: Map to simplified format with chartId, title, type
            // WHY: Only need these fields for dropdown selection
            const charts: AvailableChart[] = data.configurations.map((config: any) => ({
              chartId: config.chartId,
              title: config.title,
              type: config.type,
              emoji: config.emoji,
              isActive: config.isActive,
            }));
            allCharts.push(...charts);
            
            // WHAT: Check if there are more pages
            // WHY: Continue fetching until all charts are loaded
            const nextOffset = data.pagination?.nextOffset;
            if (nextOffset === null || nextOffset === undefined) {
              hasMore = false;
            } else {
              offset = nextOffset;
            }
          } else {
            hasMore = false;
          }
        }

        console.log(`✅ Loaded ${allCharts.length} chart algorithms for dropdown`);
        setAvailableCharts(allCharts);
      } catch (error) {
        console.error('❌ Failed to load charts:', error);
      } finally {
        setLoadingCharts(false);
      }
    };
    loadCharts();
  }, []);

  const availableVars = variables.filter(
    (v) =>
      (v.flags?.visibleInClicker || v.flags?.editableInManual) &&
      !form.variables.includes(v.name) &&
      (v.name.toLowerCase().includes(search.toLowerCase()) ||
        v.label.toLowerCase().includes(search.toLowerCase()))
  );

  const addVariable = (varName: string) => {
    setForm((prev) => ({
      ...prev,
      variables: [...prev.variables, varName],
    }));
  };

  const removeVariable = (varName: string) => {
    setForm((prev) => ({
      ...prev,
      variables: prev.variables.filter((v) => v !== varName),
    }));
  };

  const moveUp = (index: number) => {
    if (index === 0) return;
    const newVars = [...form.variables];
    [newVars[index - 1], newVars[index]] = [newVars[index], newVars[index - 1]];
    setForm((prev) => ({ ...prev, variables: newVars }));
  };

  const moveDown = (index: number) => {
    if (index === form.variables.length - 1) return;
    const newVars = [...form.variables];
    [newVars[index], newVars[index + 1]] = [newVars[index + 1], newVars[index]];
    setForm((prev) => ({ ...prev, variables: newVars }));
  };

  const handleSave = async () => {
    if (!clickerSetId) {
      setForm((prev) => ({ ...prev, error: 'Select a recorder layout before saving.' }));
      return;
    }
    if (!form.specialType && form.variables.length === 0) {
      setForm((prev) => ({ ...prev, error: 'Group must have at least one variable' }));
      return;
    }

    try {
      setForm((prev) => ({ ...prev, saving: true, error: null }));
      const data = await apiPost('/api/variables-groups', {
        clickerSetId,
        group: {
          groupOrder: form.groupOrder,
          chartId: form.chartId || undefined,
          titleOverride: form.titleOverride || undefined,
          specialType: form.specialType,
          variables: form.specialType ? undefined : form.variables,
          visibleInClicker: form.visibleInClicker,
          visibleInManual: form.visibleInManual,
        },
      });

      if (!data?.success) throw new Error(data?.error || 'Failed to save group');
      onSaved();
    } catch (e: any) {
      setForm((prev) => ({
        ...prev,
        saving: false,
        error: e?.message || 'Failed to save group',
      }));
    }
  };

  return (
    <div>
      <div className="grid gap-3 grid-1fr-1fr-1fr">
        <div>
          <label className="form-label-block">Group Order</label>
          <input
            type="number"
            className="form-input"
            value={form.groupOrder}
            onChange={(e) =>
              setForm({ ...form, groupOrder: parseInt(e.target.value) || 1 })
            }
            min="1"
          />
        </div>
        {(!form.specialType) && (
          <div>
            <label className="form-label-block">Chart Algorithm (optional)</label>
            {loadingCharts ? (
              <div className="form-input text-gray-500">Loading charts...</div>
            ) : (
              <>
            <input
                  type="text"
                  className="form-input mb-2"
                  placeholder="Search charts by name or ID..."
                  value={chartSearchTerm}
                  onChange={(e) => setChartSearchTerm(e.target.value)}
                />
                <select
              className="form-input"
              value={form.chartId}
              onChange={(e) => setForm({ ...form, chartId: e.target.value })}
                >
                  <option value="">-- No Chart Algorithm --</option>
                  {availableCharts
                    .filter((chart) => {
                      if (!chartSearchTerm) return true;
                      const term = chartSearchTerm.toLowerCase();
                      return (
                        chart.chartId.toLowerCase().includes(term) ||
                        chart.title.toLowerCase().includes(term) ||
                        chart.type.toLowerCase().includes(term)
                      );
                    })
                    .sort((a, b) => {
                      // Sort: active first, then by title
                      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
                      return a.title.localeCompare(b.title);
                    })
                    .map((chart) => (
                      <option key={chart.chartId} value={chart.chartId}>
                        {chart.isActive ? '✅' : '❌'} {chart.title} ({chart.chartId}) [{chart.type}]
                      </option>
                    ))}
                </select>
                {chartSearchTerm && (
                  <p className="text-xs text-gray-500 mt-1">
                    {availableCharts.filter((chart) => {
                      const term = chartSearchTerm.toLowerCase();
                      return (
                        chart.chartId.toLowerCase().includes(term) ||
                        chart.title.toLowerCase().includes(term) ||
                        chart.type.toLowerCase().includes(term)
                      );
                    }).length}{' '}
                    chart(s) found
                  </p>
                )}
              </>
            )}
          </div>
        )}
        <div>
          <label className="form-label-block">Title Override (optional)</label>
          <input
            className="form-input"
            value={form.titleOverride}
            onChange={(e) => setForm({ ...form, titleOverride: e.target.value })}
            placeholder="e.g. Images"
          />
        </div>
      </div>
      
      {/* WHAT: Mode visibility controls */}
      {/* WHY: Determine which edit modes show this group */}
      <div className="mt-4">
        <label className={`form-label-block ${styles.sectionLabel}`}>Visibility in Edit Modes</label>
        <div className="flex gap-6">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.visibleInClicker}
              onChange={(e) => setForm({ ...form, visibleInClicker: e.target.checked })}
              className="form-checkbox"
            />
            <span className="text-sm font-medium">↔️ Show in Clicker Mode</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.visibleInManual}
              onChange={(e) => setForm({ ...form, visibleInManual: e.target.checked })}
              className="form-checkbox"
            />
            <span className="text-sm font-medium">✏️ Show in Manual Mode</span>
          </label>
        </div>
      </div>

      {!form.specialType && (
      <div className="mt-4">
        <label className={`form-label-block ${styles.sectionLabel}`}>Variables in Group ({form.variables.length})</label>
        <div className={`grid gap-2 mt-2 ${styles.variableListContainer}`}>
          {form.variables.length === 0 && (
            <div className="text-center text-gray-500 py-4 text-sm">
              No variables added yet. Add variables from the list below.
            </div>
          )}
          {form.variables.map((varName, index) => {
            const varDef = variables.find((v) => v.name === varName);
            return (
              <div
                key={varName}
                className={`flex items-center justify-between gap-3 p-3 bg-white rounded border ${styles.variableItem}`}
              >
                <div className="flex items-center gap-3 flex-1">
                  <span className={`text-sm font-mono text-gray-500 ${styles.orderNum}`}>#{index + 1}</span>
                  <div className="flex-1">
                    <span className="font-medium text-gray-900 block">{varDef?.label || varName}</span>
                    <code className={`variable-ref text-xs text-gray-600 ${styles.varCode}`}>{varName}</code>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    className={`btn btn-small btn-secondary ${styles.reorderBtn}`}
                    onClick={() => moveUp(index)}
                    disabled={index === 0}
                  >
                    ↑
                  </button>
                  <button
                    className={`btn btn-small btn-secondary ${styles.reorderBtn}`}
                    onClick={() => moveDown(index)}
                    disabled={index === form.variables.length - 1}
                  >
                    ↓
                  </button>
                  <button
                    className={`btn btn-small btn-danger ${styles.removeBtn}`}
                    onClick={() => removeVariable(varName)}
                  >
                    ✕
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {!form.specialType && (
      <div className="mt-4">
        <label className={`form-label-block ${styles.sectionLabel}`}>Add Variables</label>
        <input
          type="text"
          className={`form-input mb-3 ${styles.searchInput}`}
          placeholder="Search variables..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className={`grid gap-2 overflow-y-auto ${styles.variableListContainer}`}>
          {availableVars.map((v) => (
            <button
              key={v.name}
              className={`flex items-center justify-between gap-3 p-3 bg-white border rounded text-left transition-colors ${styles.variableItem}`}
              onClick={() => addVariable(v.name)}
            >
              <div className="flex-1">
                <span className="font-medium text-gray-900 block">{v.label}</span>
                <code className={`variable-ref text-xs text-gray-600 ${styles.varCode}`}>{v.name}</code>
              </div>
              <span className="text-success font-semibold whitespace-nowrap">+ Add</span>
            </button>
          ))}
          {availableVars.length === 0 && (
            <div className="text-center text-gray-500 py-4">
              {search ? 'No matching variables' : 'All clicker variables added'}
            </div>
          )}
        </div>
      </div>
      )}

      {form.error && <div className="text-error mt-3">{form.error}</div>}

      <div className="flex justify-end gap-2 mt-4">
        <button className="btn btn-small btn-secondary" onClick={onClose} disabled={form.saving}>
          Cancel
        </button>
        <button
          className="btn btn-small btn-primary"
          onClick={handleSave}
          disabled={form.saving}
        >
          {form.saving ? 'Saving...' : 'Save Group'}
        </button>
      </div>
    </div>
  );
}
