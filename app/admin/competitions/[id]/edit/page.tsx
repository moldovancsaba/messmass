'use client';

import React, { useCallback, useEffect, useId, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { apiPut } from '@/lib/apiClient';
import type { CompetitionEdition } from '@/lib/competitionEditions';
import AdminEditorScaffold from '@/components/admin/AdminEditorScaffold';
import EntityWorkspaceTabs from '@/components/admin/EntityWorkspaceTabs';
import WorkspaceHeader from '@/components/admin/WorkspaceHeader';
import FormSection from '@/components/admin/FormSection';
import formStyles from '@/components/admin/WorkspaceFormFields.module.css';

interface OrgOption {
  _id: string;
  name: string;
  slug: string;
  orgType?: string;
}

type EditionRow = CompetitionEdition & { eventCount: number; isNew?: boolean };

interface CompOption {
  _id: string;
  name: string;
  slug: string;
}

export default function CompetitionEditPage() {
  const params = useParams();
  const id = typeof params?.id === 'string' ? params.id : '';
  const router = useRouter();
  const { user, loading: authLoading } = useAdminAuth();
  const baseId = useId();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [sport, setSport] = useState('handball');
  const [division, setDivision] = useState('men');
  const [format, setFormat] = useState('league');
  const [tierLabel, setTierLabel] = useState('');
  const [sponsorTitle, setSponsorTitle] = useState('');
  const [governingOrgId, setGoverningOrgId] = useState('');
  const [parentCompetitionId, setParentCompetitionId] = useState('');
  const [defaultSponsorIds, setDefaultSponsorIds] = useState<string[]>([]);
  const [aliasesText, setAliasesText] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [shareAiReport, setShareAiReport] = useState(false);

  const [editions, setEditions] = useState<EditionRow[]>([]);

  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [allComps, setAllComps] = useState<CompOption[]>([]);

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [compRes, orgsRes, listRes] = await Promise.all([
        fetch(`/api/admin/competitions/${encodeURIComponent(id)}`, { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/organizations', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
        fetch('/api/admin/competitions?includeCounts=0', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
      ]);

      if (!compRes?.success || !compRes?.competition) {
        throw new Error(compRes?.error || 'Competition not found');
      }
      const c = compRes.competition;
      setSlug(c.slug || '');
      setName(c.name || '');
      setSport(c.sport || 'other');
      setDivision(c.division || 'men');
      setFormat(c.format || 'league');
      setTierLabel(c.tierLabel || '');
      setSponsorTitle(c.sponsorTitle || '');
      setGoverningOrgId(c.governingOrgId || '');
      setParentCompetitionId(c.parentCompetitionId || '');
      setDefaultSponsorIds(Array.isArray(c.defaultSponsorIds) ? c.defaultSponsorIds : []);
      setAliasesText(Array.isArray(c.aliases) ? c.aliases.join(', ') : '');
      setLogoUrl(c.logoUrl || '');
      setShareAiReport(Boolean(c.shareAiReport));
      setEditions(compRes.editions);

      if (orgsRes?.success && Array.isArray(orgsRes.organizations)) {
        setOrgs(orgsRes.organizations);
      }
      if (listRes?.success && Array.isArray(listRes.competitions)) {
        setAllComps(listRes.competitions.filter((item: CompOption) => item._id !== c._id));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load competition');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/admin/login');
      return;
    }
    if (user && id) {
      void loadData();
    }
  }, [authLoading, id, loadData, router, user]);

  const toggleSponsor = (sponsorId: string) => {
    setDefaultSponsorIds((prev) =>
      prev.includes(sponsorId) ? prev.filter((x) => x !== sponsorId) : [...prev, sponsorId]
    );
  };

  const changeEdition = (index: number, patch: Partial<EditionRow>) =>
    setEditions((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const aliases = aliasesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiPut(`/api/admin/competitions/${encodeURIComponent(id)}`, {
        name: name.trim(),
        sport,
        division,
        format,
        tierLabel: tierLabel.trim() || null,
        sponsorTitle: sponsorTitle.trim() || null,
        governingOrgId: governingOrgId || null,
        parentCompetitionId: parentCompetitionId || null,
        defaultSponsorIds,
        aliases,
        logoUrl: logoUrl.trim() || null,
        shareAiReport,
        // a season that only events carry needs no record until a person adds something to it
        editions: editions.filter(
          (row) => row.eventCount === 0 || row.name || row.startDate || row.endDate || row.coOrganizerIds.length > 0
        ),
      });
      if (!res.success) {
        throw new Error(res.error || 'Failed to save competition');
      }
      setEditions((prev) => prev.map((row) => ({ ...row, season: row.season.trim(), isNew: false })));
      setSuccessMessage('Competition settings saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save competition');
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || loading) {
    return <div className={formStyles.loadingState}>Loading competition settings…</div>;
  }

  const federations = orgs.filter((o) => o.orgType !== 'sponsor');
  const sponsors = orgs.filter((o) => o.orgType === 'sponsor');

  return (
    <AdminEditorScaffold
      tabs={
        <EntityWorkspaceTabs
          ariaLabel="Competition workspace navigation"
          backHref="/admin/competitions"
          backLabel="Competitions"
          tabs={[
            { label: 'Overview', href: `/admin/competitions/${id}`, icon: 'emoji_events' },
            { label: 'Setup & Edit', href: `/admin/competitions/${id}/edit`, icon: 'settings' },
            { label: 'Reports & Variants', href: `/admin/competitions/${id}/reports`, icon: 'view_list' },
            { label: 'Classic Report', href: `/competition-report/${encodeURIComponent(slug || id)}`, icon: 'bar_chart' },
            { label: 'AI Report', href: `/interactive-report/competition/${encodeURIComponent(slug || id)}`, icon: 'insights' },
          ]}
        />
      }
      header={
        <WorkspaceHeader
          eyebrow="Competition Configuration"
          title={name || 'Edit Competition'}
          subtitle="Define governing federation, parent competition series, gender/division, and default commercial sponsors."
          emoji="🏆"
        />
      }
      onSave={handleSave}
      onCancel={() => router.push(`/admin/competitions/${id}`)}
      isSaving={saving}
      error={error}
      successMessage={successMessage}
    >
      <FormSection
        title="Competition Identity &amp; Series"
        description="Use lasting names without season years (seasons belong to the editions below)."
      >
        <div className={formStyles.gridTwo}>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-name`} className={formStyles.label}>
              Competition Name
            </label>
            <input
              id={`${baseId}-name`}
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. EHF Champions League Men"
              className={formStyles.input}
            />
          </div>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-tier`} className={formStyles.label}>
              Canonical Tier / Series Label
            </label>
            <input
              id={`${baseId}-tier`}
              type="text"
              value={tierLabel}
              onChange={(e) => setTierLabel(e.target.value)}
              placeholder="e.g. EHF Champions League, NB I"
              className={formStyles.input}
            />
          </div>
        </div>

        <div className={formStyles.gridThree}>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-sport`} className={formStyles.label}>
              Sport
            </label>
            <select
              id={`${baseId}-sport`}
              value={sport}
              onChange={(e) => setSport(e.target.value)}
              className={formStyles.select}
            >
              <option value="football">Football</option>
              <option value="handball">Handball</option>
              <option value="basketball">Basketball</option>
              <option value="ice_hockey">Ice Hockey</option>
              <option value="volleyball">Volleyball</option>
              <option value="aquatics">Aquatics / Water Polo</option>
              <option value="motorsport">Motorsport</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-div`} className={formStyles.label}>
              Gender / Division
            </label>
            <select
              id={`${baseId}-div`}
              value={division}
              onChange={(e) => setDivision(e.target.value)}
              className={formStyles.select}
            >
              <option value="men">Men</option>
              <option value="women">Women</option>
              <option value="mixed">Mixed / Open</option>
              <option value="youth_u21">Youth U21</option>
              <option value="youth_u20">Youth U20</option>
            </select>
          </div>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-fmt`} className={formStyles.label}>
              Format
            </label>
            <select
              id={`${baseId}-fmt`}
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              className={formStyles.select}
            >
              <option value="league">League</option>
              <option value="cup">Cup</option>
              <option value="super_cup">Super Cup</option>
              <option value="qualifier">Qualifier</option>
              <option value="tournament">Tournament</option>
              <option value="friendly">Friendly</option>
            </select>
          </div>
        </div>
      </FormSection>

      <FormSection
        title="Editions"
        description="One edition per season or year. Seasons found on events are listed by themselves. To move an event to another edition, use the event list on the Overview tab."
      >
        {editions.map((row, index) => (
          <fieldset key={row.isNew ? `new-${index}` : row.season} className={formStyles.card}>
            <legend className={formStyles.label}>
              {row.isNew ? 'New edition' : row.season} ({row.eventCount} {row.eventCount === 1 ? 'event' : 'events'})
            </legend>
            <div className={formStyles.gridTwo}>
              {row.isNew && (
                <div className={formStyles.fieldGroup}>
                  <label htmlFor={`${baseId}-ed-season-${index}`} className={formStyles.label}>
                    Season or year
                  </label>
                  <input
                    id={`${baseId}-ed-season-${index}`}
                    type="text"
                    required
                    value={row.season}
                    onChange={(e) => changeEdition(index, { season: e.target.value })}
                    placeholder="e.g. 2026 or 2026/2027"
                    className={formStyles.input}
                  />
                </div>
              )}
              <div className={formStyles.fieldGroup}>
                <label htmlFor={`${baseId}-ed-name-${index}`} className={formStyles.label}>
                  Official name (Optional)
                </label>
                <input
                  id={`${baseId}-ed-name-${index}`}
                  type="text"
                  value={row.name || ''}
                  onChange={(e) => changeEdition(index, { name: e.target.value })}
                  placeholder={`e.g. ${name} ${row.season}`.trim()}
                  className={formStyles.input}
                />
              </div>
            </div>
            <div className={formStyles.gridTwo}>
              <div className={formStyles.fieldGroup}>
                <label htmlFor={`${baseId}-ed-start-${index}`} className={formStyles.label}>
                  First day (Optional)
                </label>
                <input
                  id={`${baseId}-ed-start-${index}`}
                  type="date"
                  value={row.startDate || ''}
                  onChange={(e) => changeEdition(index, { startDate: e.target.value })}
                  className={formStyles.input}
                />
              </div>
              <div className={formStyles.fieldGroup}>
                <label htmlFor={`${baseId}-ed-end-${index}`} className={formStyles.label}>
                  Last day (Optional)
                </label>
                <input
                  id={`${baseId}-ed-end-${index}`}
                  type="date"
                  value={row.endDate || ''}
                  onChange={(e) => changeEdition(index, { endDate: e.target.value })}
                  className={formStyles.input}
                />
              </div>
            </div>
            <details>
              <summary className={formStyles.label}>Co-organisers ({row.coOrganizerIds.length})</summary>
              <div className={formStyles.checkboxGrid}>
                {federations
                  .filter((org) => org._id !== governingOrgId || row.coOrganizerIds.includes(org._id))
                  .map((org) => (
                    <label key={org._id} className={formStyles.checkboxRow}>
                      <input
                        type="checkbox"
                        checked={row.coOrganizerIds.includes(org._id)}
                        onChange={(e) =>
                          changeEdition(index, {
                            coOrganizerIds: e.target.checked
                              ? [...row.coOrganizerIds, org._id]
                              : row.coOrganizerIds.filter((oid) => oid !== org._id),
                          })
                        }
                      />
                      <span>{org.name}</span>
                    </label>
                  ))}
              </div>
            </details>
            {row.eventCount === 0 && (
              <button
                type="button"
                className={formStyles.actionLinkSecondary}
                onClick={() => setEditions((prev) => prev.filter((_, i) => i !== index))}
              >
                Remove this edition
              </button>
            )}
          </fieldset>
        ))}
        <button
          type="button"
          className={formStyles.actionLinkSecondary}
          onClick={() =>
            setEditions((prev) => [
              ...prev,
              { season: '', name: null, startDate: null, endDate: null, coOrganizerIds: [], eventCount: 0, isNew: true },
            ])
          }
        >
          Add edition
        </button>
      </FormSection>

      <FormSection
        title="Governing Federation, Parent Series &amp; Default Sponsors"
        description="Assigning a Competition on an Event automatically inherits its Governing Federation and pre-selects its Default Sponsors."
      >
        <div className={formStyles.gridTwo}>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-fed`} className={formStyles.label}>
              Governing Federation / Body
            </label>
            <select
              id={`${baseId}-fed`}
              value={governingOrgId}
              onChange={(e) => setGoverningOrgId(e.target.value)}
              className={formStyles.select}
            >
              <option value="">None / Independent</option>
              {federations.map((org) => (
                <option key={org._id} value={org._id}>
                  {org.name}
                </option>
              ))}
            </select>
          </div>

          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-parent`} className={formStyles.label}>
              Parent Competition Series (Optional)
            </label>
            <select
              id={`${baseId}-parent`}
              value={parentCompetitionId}
              onChange={(e) => setParentCompetitionId(e.target.value)}
              className={formStyles.select}
            >
              <option value="">None (Top-Level Competition)</option>
              {allComps.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={formStyles.gridTwo}>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-sponsor-title`} className={formStyles.label}>
              Commercial Title Sponsor Label (Optional)
            </label>
            <input
              id={`${baseId}-sponsor-title`}
              type="text"
              value={sponsorTitle}
              onChange={(e) => setSponsorTitle(e.target.value)}
              placeholder="e.g. Machineseeker, OTP Bank, Tippmix, MOL"
              className={formStyles.input}
            />
          </div>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-aliases`} className={formStyles.label}>
              Legacy Slug Aliases (comma-separated)
            </label>
            <input
              id={`${baseId}-aliases`}
              type="text"
              value={aliasesText}
              onChange={(e) => setAliasesText(e.target.value)}
              placeholder="e.g. mol-ehf-2025-2026"
              className={formStyles.input}
            />
          </div>
        </div>

        {sponsors.length > 0 && (
          <div className={formStyles.fieldGroup}>
            <span className={formStyles.label}>Default Commercial Sponsors (Auto-Inherited by Events)</span>
            <p className={formStyles.hint}>
              Any event assigned to this competition will pre-select these sponsors so they always appear in sponsor reports.
            </p>
            <div className={formStyles.checkboxGrid}>
              {sponsors.map((sp) => (
                <label key={sp._id} className={formStyles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={defaultSponsorIds.includes(sp._id)}
                    onChange={() => toggleSponsor(sp._id)}
                  />
                  <span>{sp.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className={formStyles.fieldGroup}>
          <label htmlFor={`${baseId}-logo`} className={formStyles.label}>
            Competition Logo URL (Optional)
          </label>
          <input
            id={`${baseId}-logo`}
            type="text"
            value={logoUrl}
            onChange={(e) => setLogoUrl(e.target.value)}
            placeholder="https://..."
            className={formStyles.input}
          />
        </div>

        <label className={formStyles.checkboxRow}>
          <input
            type="checkbox"
            checked={shareAiReport}
            onChange={(e) => setShareAiReport(e.target.checked)}
          />
          <span>Show Classic / AI Report switcher on public report (share AI results)</span>
        </label>
      </FormSection>
    </AdminEditorScaffold>
  );
}
