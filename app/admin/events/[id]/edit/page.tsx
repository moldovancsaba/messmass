'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { apiPut } from '@/lib/apiClient';
import EntityWorkspaceTabs from '@/components/admin/EntityWorkspaceTabs';
import WorkspaceHeader from '@/components/admin/WorkspaceHeader';
import FormSection from '@/components/admin/FormSection';
import AdminEditorScaffold from '@/components/admin/AdminEditorScaffold';
import PartnerSelector from '@/components/PartnerSelector';
import UnifiedHashtagInput from '@/components/UnifiedHashtagInput';
import DriveFoldersEditor from '@/components/DriveFoldersEditor';
import PhotoUploadsEditor from '@/components/PhotoUploadsEditor';
import BitlyLinksEditor from '@/components/BitlyLinksEditor';
import formStyles from '@/components/admin/WorkspaceFormFields.module.css';

import RecorderLayoutPreview from '@/components/admin/RecorderLayoutPreview';
import { recorderLayout } from '@/lib/recorderLayout';

interface PartnerOption {
  clickerSetId?: string;
  _id: string;
  name: string;
  emoji?: string;
  showEmoji?: boolean;
  logoUrl?: string | null;
}

interface OrgOption {
  _id: string;
  name: string;
  slug: string;
  status?: string;
  orgType?: string;
  metadata?: { orgType?: string };
}

interface CompetitionOption {
  _id: string;
  name: string;
  slug: string;
  sport?: string | null;
  division?: string | null;
  format?: string | null;
  tierLabel?: string | null;
  sponsorTitle?: string | null;
  governingOrgId?: string | null;
  defaultSponsorIds?: string[];
}

interface NamedOption {
  _id: string;
  name: string;
}

export default function EventEditPage() {
  const params = useParams();
  const id = typeof params?.id === 'string' ? params.id : '';
  const router = useRouter();
  const { user, loading: authLoading } = useAdminAuth();
  const baseId = useId();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [partners, setPartners] = useState<PartnerOption[]>([]);
  const [organizations, setOrganizations] = useState<OrgOption[]>([]);
  const [competitionsList, setCompetitionsList] = useState<CompetitionOption[]>([]);
  const [stylesList, setStylesList] = useState<NamedOption[]>([]);
  const [templatesList, setTemplatesList] = useState<NamedOption[]>([]);

  const [eventName, setEventName] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [viewSlug, setViewSlug] = useState('');
  const [editSlug, setEditSlug] = useState('');
  const [partner1Id, setPartner1Id] = useState<string | null>(null);
  const [partner2Id, setPartner2Id] = useState<string | null>(null);
  const [organizationId, setOrganizationId] = useState<string>('');
  const [organizationIds, setOrganizationIds] = useState<string[]>([]);
  const [competitionId, setCompetitionId] = useState<string>('');
  const [competitionType, setCompetitionType] = useState<string>('');
  const [sport, setSport] = useState('football');
  const [format, setFormat] = useState('league');
  const [division, setDivision] = useState('men');
  const [tierLabel, setTierLabel] = useState('');
  const [sponsorTitle, setSponsorTitle] = useState('');
  const [season, setSeason] = useState('2025/2026');
  const [styleId, setStyleId] = useState('');
  const [layouts, setLayouts] = useState<(NamedOption & { isDefault?: boolean })[]>([]);
  const [layoutId, setLayoutId] = useState('');
  const [preview, setPreview] = useState(false);
  const inherited = recorderLayout('', partners.find(p => p._id === partner1Id)?.clickerSetId,
    partners.find(p => p._id === partner2Id)?.clickerSetId);
  const globalLayout = layouts.find(l => l.isDefault);
  const inheritedLayout = layouts.find(l => l._id === inherited.id) || globalLayout;
  const previewId = layoutId || inheritedLayout?._id;
  const [reportTemplateId, setReportTemplateId] = useState('');
  const [shareAiReport, setShareAiReport] = useState(false);
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [categorizedHashtags, setCategorizedHashtags] = useState<Record<string, string[]>>({});
  const [cameraEventId, setCameraEventId] = useState<string>('');

  // The form as loaded: a save sends only what differs from it, so untouched settings are never rewritten
  const loaded = useRef<Record<string, unknown> | null>(null);

  const loadData = useCallback(async () => {
    if (!id) return;
    loaded.current = null;
    setLoading(true);
    setError(null);
    try {
      const [projRes, partnersRes, orgsRes, compsRes, stylesRes, tplRes] = await Promise.all([
        fetch(`/api/projects/${id}`, { cache: 'no-store' }),
        fetch('/api/admin/partners', { cache: 'no-store' }),
        fetch('/api/organizations', { cache: 'no-store' }),
        fetch('/api/admin/competitions?includeCounts=0', { cache: 'no-store' }),
        fetch('/api/report-styles', { cache: 'no-store' }),
        fetch('/api/report-templates?includeAssociations=false', { cache: 'no-store' }),
      ]);

      const [projData, partnersData, orgsData, compsData, stylesData, tplData] = await Promise.all([
        projRes.json().catch(() => null),
        partnersRes.json().catch(() => null),
        orgsRes.json().catch(() => null),
        compsRes.json().catch(() => null),
        stylesRes.json().catch(() => null),
        tplRes.json().catch(() => null),
      ]);

      if (!projData?.success || !projData?.project) {
        throw new Error(projData?.error || 'Event not found');
      }

      const p = projData.project;
      setEventName(p.eventName || '');
      setEventDate(p.eventDate ? String(p.eventDate).slice(0, 10) : '');
      setLocation(p.location || '');
      setDescription(p.description || '');
      setViewSlug(p.viewSlug || '');
      setEditSlug(p.editSlug || '');
      setPartner1Id(
        p.partner1Id ? String(p.partner1Id) : p.partner1?._id ? String(p.partner1._id) : null
      );
      setPartner2Id(
        p.partner2Id ? String(p.partner2Id) : p.partner2?._id ? String(p.partner2._id) : null
      );
      setOrganizationId(p.organizationId ? String(p.organizationId) : '');
      setOrganizationIds(
        Array.isArray(p.organizationIds) ? p.organizationIds.map((oid: unknown) => String(oid)) : []
      );
      setCompetitionId(p.competitionId ? String(p.competitionId) : '');
      setCompetitionType(p.competitionType || '');
      if (p.competition && typeof p.competition === 'object') {
        setSport(p.competition.sport || 'football');
        setFormat(p.competition.format || 'league');
        setDivision(p.competition.division || '');
        setTierLabel(p.competition.tierLabel || '');
        setSponsorTitle(p.competition.sponsorTitle || '');
        setSeason(p.competition.season || '2025/2026');
      }
      setStyleId(String(p.styleIdEnhanced || p.styleId || ''));
      setLayoutId(p.clickerSetId || '');
      setReportTemplateId(p.reportTemplateId ? String(p.reportTemplateId) : '');
      setShareAiReport(Boolean(p.shareAiReport));
      setHashtags(Array.isArray(p.hashtags) ? p.hashtags : []);
      setCategorizedHashtags(p.categorizedHashtags || {});
      setCameraEventId(p.externalRefs?.camera?.eventId || '');

      if (partnersData?.success) setPartners(partnersData.partners || []);
      if (orgsData?.success) setOrganizations(orgsData.organizations || []);
      if (compsData?.success && Array.isArray(compsData.competitions)) {
        setCompetitionsList(compsData.competitions);
      }
      if (Array.isArray(stylesData?.styles)) {
        const byName = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
        setStylesList([...stylesData.styles].sort((a, b) => byName.compare(a.name.trim(), b.name.trim())));
      }
      if (Array.isArray(tplData?.templates)) setTemplatesList(tplData.templates);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load event');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/admin/login');
      return;
    }
    if (user) {
      void fetch('/api/clicker-sets', { cache: 'no-store' }).then(res => res.json()).then(data => {
        if (Array.isArray(data.sets)) setLayouts(data.sets);
      }).catch(() => setLayouts([]));
      void loadData();
    }
  }, [authLoading, loadData, router, user]);

  const handleSelectCompetition = (nextCompId: string) => {
    setCompetitionId(nextCompId);
    const chosen = competitionsList.find((c) => c._id === nextCompId);
    if (!chosen) return;
    if (chosen.sport) setSport(chosen.sport);
    if (chosen.format) setFormat(chosen.format);
    if (chosen.division) setDivision(chosen.division);
    if (chosen.tierLabel) setTierLabel(chosen.tierLabel);
    if (chosen.sponsorTitle) setSponsorTitle(chosen.sponsorTitle);
    if (chosen.governingOrgId) setOrganizationId(chosen.governingOrgId);
    if (Array.isArray(chosen.defaultSponsorIds) && chosen.defaultSponsorIds.length > 0) {
      setOrganizationIds((prev) => Array.from(new Set([...prev, ...chosen.defaultSponsorIds!])));
    }
  };

  const toggleCoOrg = (orgId: string) => {
    setOrganizationIds((prev) =>
      prev.includes(orgId) ? prev.filter((item) => item !== orgId) : [...prev, orgId]
    );
  };

  const formPayload = () => {
    const mergedOrgIds = Array.from(new Set([...(organizationId ? [organizationId] : []), ...organizationIds]));
    const federationSet = new Set(
      organizations
        .filter((o) => (o.orgType || o.metadata?.orgType || 'federation') !== 'sponsor')
        .map((o) => o._id)
    );
    const roles = mergedOrgIds
      .filter((oid) => federationSet.has(oid))
      .map((oid) => ({
        organizationId: oid,
        role: oid === organizationId ? 'organiser' : 'co_organiser',
      }));

    return {
      eventName: eventName.trim(),
      eventDate: eventDate || undefined,
      location: location.trim(),
      description: description.trim(),
      viewSlug: viewSlug.trim() || undefined,
      editSlug: editSlug.trim() || undefined,
      partner1Id: partner1Id || null,
      partner2Id: partner2Id || null,
      organizationId: organizationId || null,
      organizationIds: mergedOrgIds,
      roles,
      competitionId: competitionId || null,
      competitionType: competitionType || null,
      competition: {
        ...(competitionId ? { competitionId } : {}),
        sport,
        governingOrgId: organizationId || null,
        format,
        division,
        tierLabel: tierLabel.trim() || null,
        sponsorTitle: sponsorTitle.trim() || null,
        season: season.trim() || '2025/2026',
      },
      styleId: styleId || null,
      clickerSetId: layoutId || null,
      reportTemplateId: reportTemplateId || null,
      shareAiReport,
      hashtags,
      categorizedHashtags,
    };
  };

  useEffect(() => {
    if (!loading && !loaded.current) loaded.current = formPayload();
  });

  const handleSave = async () => {
    if (!eventName.trim()) {
      setError('Event Name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const current: Record<string, unknown> = formPayload();
      const changed = Object.fromEntries(
        Object.entries(current).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(loaded.current?.[key]))
      );
      // the primary organisation and the list are saved together
      if ('organizationId' in changed || 'organizationIds' in changed) {
        Object.assign(changed, { organizationId: current.organizationId, organizationIds: current.organizationIds });
      }
      if (Object.keys(changed).length === 0) {
        setSuccessMessage('Nothing was changed.');
        return;
      }
      const res = await apiPut(`/api/projects/${id}`, changed);

      if (!res.success) {
        throw new Error(res.error || 'Failed to save event settings');
      }
      loaded.current = current;
      setSuccessMessage('Event settings saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save event settings');
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || loading) {
    return <div className={formStyles.loadingState}>Loading event setup…</div>;
  }

  return (
    <AdminEditorScaffold
      tabs={
        <EntityWorkspaceTabs
          ariaLabel="Event workspace navigation"
          backHref="/admin/events"
          backLabel="Events"
          tabs={[
            { label: 'Overview', href: `/admin/events/${id}`, icon: 'event' },
            { label: 'Setup & Edit', href: `/admin/events/${id}/edit`, icon: 'settings' },
            { label: 'Camera', href: `/admin/events/${id}/camera`, icon: 'photo_camera' },
            { label: 'Metrics Table', href: `/admin/events/${id}/kyc-data`, icon: 'table_chart' },
            { label: 'AI Photo Proof', href: `/admin/analytics/ai/${id}`, icon: 'smart_toy' },
            { label: 'Stats Recorder', href: `/edit/${editSlug || id}`, icon: 'edit' },
            { label: 'Classic Report', href: `/report/${viewSlug || id}`, icon: 'bar_chart' },
            { label: 'AI Dashboard', href: `/interactive-report/event/${viewSlug || id}`, icon: 'insights' },
          ]}
        />
      }
      header={
        <WorkspaceHeader
          eyebrow="Event Configuration"
          title={eventName || 'Edit Event'}
          subtitle="Manage matchup clubs, governing federations, competition metadata, report templates, and slugs."
          emoji="🏟️"
          secondaryActions={
            <Link href={`/admin/events/${id}/camera`} className="btn btn-secondary">
              📷 Camera Setup
            </Link>
          }
        />
      }
      onSave={handleSave}
      onCancel={() => router.push(`/admin/events/${id}`)}
      isSaving={saving}
      disableSave={!eventName.trim()}
      error={error}
      successMessage={successMessage}
      afterForm={
        id ? (
          <>
            <FormSection
              title="Bitly Links"
              description="Tracked short links attached to this event. Links save immediately without clicking Save Changes above."
            >
              <BitlyLinksEditor projectId={id} projectName={eventName} />
            </FormSection>
            <FormSection
              title="Photos for Fanmass analysis"
              description="Link a Google Drive folder or upload a .zip of photos; uploads save on their own and are never required to update event settings."
            >
              <DriveFoldersEditor projectId={id} projectName={eventName} />
              <PhotoUploadsEditor projectId={id} />
            </FormSection>
          </>
        ) : undefined
      }
    >
      <FormSection
        title="Event Details"
        description="Core schedule, venue location, and internal event description."
      >
        <div className={formStyles.gridTwo}>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-name`} className={formStyles.label}>
              Event Name
            </label>
            <input
              id={`${baseId}-name`}
              type="text"
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              className={formStyles.input}
              required
            />
          </div>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-date`} className={formStyles.label}>
              Event Date
            </label>
            <input
              id={`${baseId}-date`}
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className={formStyles.input}
            />
          </div>
        </div>

        <div className={formStyles.gridTwo}>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-loc`} className={formStyles.label}>
              Venue / Location
            </label>
            <input
              id={`${baseId}-loc`}
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. MVM Dome, Budapest"
              className={formStyles.input}
            />
          </div>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-desc`} className={formStyles.label}>
              Description
            </label>
            <input
              id={`${baseId}-desc`}
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional summary or matchday notes"
              className={formStyles.input}
            />
          </div>
        </div>
      </FormSection>

      <FormSection
        title="Matchup &amp; Governing Hierarchy"
        description="Assign Home &amp; Away clubs, primary governing federation, commercial sponsors, and canonical competition tier."
      >
        <div className={formStyles.gridTwo}>
          <div className={formStyles.fieldGroup}>
            <span className={formStyles.label}>Home Club / Organizer (Partner 1)</span>
            <PartnerSelector
              selectedPartnerId={partner1Id}
              partners={partners}
              onChange={setPartner1Id}
              placeholder="Search Home Club..."
            />
          </div>
          <div className={formStyles.fieldGroup}>
            <span className={formStyles.label}>Away Club / Opponent (Partner 2)</span>
            <PartnerSelector
              selectedPartnerId={partner2Id}
              partners={partners}
              onChange={setPartner2Id}
              placeholder="Search Away Club..."
            />
          </div>
        </div>

        <div className={formStyles.gridTwo}>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-comp`} className={formStyles.label}>
              Competition / League (Auto-fills Federation, Gender &amp; Default Sponsors)
            </label>
            <select
              id={`${baseId}-comp`}
              value={competitionId}
              onChange={(e) => handleSelectCompetition(e.target.value)}
              className={formStyles.select}
            >
              <option value="">None / Custom Competition</option>
              {competitionsList.map((comp) => (
                <option key={comp._id} value={comp._id}>
                  {comp.name}
                  {comp.division ? ` (${comp.division})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-org`} className={formStyles.label}>
              Primary Governing Federation / Body
            </label>
            <select
              id={`${baseId}-org`}
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
              className={formStyles.select}
            >
              <option value="">None (Standalone Partner Game)</option>
              {organizations
                .filter((o) => (o.orgType || o.metadata?.orgType || 'federation') !== 'sponsor')
                .map((org) => (
                  <option key={org._id} value={org._id}>
                    {org.name}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className={formStyles.gridTwo}>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-comptype`} className={formStyles.label}>
              Competition Classification
            </label>
            <select
              id={`${baseId}-comptype`}
              value={competitionType}
              onChange={(e) => setCompetitionType(e.target.value)}
              className={formStyles.select}
            >
              <option value="">Unspecified</option>
              <option value="domestic_league">Domestic League</option>
              <option value="international_club">International Club</option>
              <option value="national_team">National Team</option>
              <option value="domestic_cup">Domestic Cup</option>
              <option value="cup">Cup</option>
              <option value="friendly">Friendly</option>
              <option value="standalone">Standalone</option>
            </select>
          </div>

          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-season`} className={formStyles.label}>
              Season / Edition
            </label>
            <input
              id={`${baseId}-season`}
              type="text"
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              placeholder="e.g. 2026/2027, 2025/2026, or 2026"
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
              <option value="basketball">Basketball</option>
              <option value="handball">Handball</option>
              <option value="ice_hockey">Ice Hockey</option>
              <option value="volleyball">Volleyball</option>
              <option value="aquatics">Aquatics / Water Polo</option>
              <option value="motorsport">Motorsport</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-format`} className={formStyles.label}>
              Format
            </label>
            <select
              id={`${baseId}-format`}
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

          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-division`} className={formStyles.label}>
              Division
            </label>
            <select
              id={`${baseId}-division`}
              value={division}
              onChange={(e) => setDivision(e.target.value)}
              className={formStyles.select}
            >
              <option value="">Not set</option>
              <option value="men">Men</option>
              <option value="women">Women</option>
              <option value="mixed">Mixed</option>
              <option value="youth_u21">Youth U21</option>
              <option value="youth_u20">Youth U20</option>
            </select>
          </div>
        </div>

        <div className={formStyles.gridTwo}>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-tier`} className={formStyles.label}>
              Tier / League Label
            </label>
            <input
              id={`${baseId}-tier`}
              type="text"
              value={tierLabel}
              onChange={(e) => setTierLabel(e.target.value)}
              placeholder="e.g. EHF Champions League, NB I, NB I. A"
              className={formStyles.input}
            />
          </div>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-sponsor`} className={formStyles.label}>
              Commercial Title Sponsor Label
            </label>
            <input
              id={`${baseId}-sponsor`}
              type="text"
              value={sponsorTitle}
              onChange={(e) => setSponsorTitle(e.target.value)}
              placeholder="e.g. Machineseeker, Tippmix, OTP Bank, MOL"
              className={formStyles.input}
            />
          </div>
        </div>

        {organizations.some((o) => (o.orgType || o.metadata?.orgType) === 'sponsor') && (
          <div className={formStyles.fieldGroup}>
            <span className={formStyles.label}>Commercial Sponsors (Shown in Sponsor Reports)</span>
            <p className={formStyles.hint}>
              Select every commercial sponsor that activates at this event (e.g. MOL, Szerencsejáték Zrt. / Tippmix).
            </p>
            <div className={formStyles.checkboxGrid}>
              {organizations
                .filter((o) => (o.orgType || o.metadata?.orgType) === 'sponsor')
                .map((org) => (
                  <label key={org._id} className={formStyles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={organizationIds.includes(org._id)}
                      onChange={() => toggleCoOrg(org._id)}
                    />
                    <span>{org.name}</span>
                  </label>
                ))}
            </div>
          </div>
        )}

        {organizations.some(
          (o) => (o.orgType || o.metadata?.orgType || 'federation') !== 'sponsor' && o._id !== organizationId
        ) && (
          <div className={formStyles.fieldGroup}>
            <span className={formStyles.label}>Co-Organising Federations / Bodies (Optional)</span>
            <p className={formStyles.hint}>
              Use when an event has multiple organisers (e.g. FIBA + MKOSZ on FIBA 3x3 Hungary).
            </p>
            <div className={formStyles.checkboxGrid}>
              {organizations
                .filter(
                  (o) =>
                    (o.orgType || o.metadata?.orgType || 'federation') !== 'sponsor' &&
                    o._id !== organizationId
                )
                .map((org) => (
                  <label key={org._id} className={formStyles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={organizationIds.includes(org._id)}
                      onChange={() => toggleCoOrg(org._id)}
                    />
                    <span>{org.name}</span>
                  </label>
                ))}
            </div>
          </div>
        )}
      </FormSection>

      <FormSection
        title="Branding &amp; Report Defaults"
        description="Override visual theme and report template for this specific event (falls back to Partner 1 defaults when blank)."
      >
        <div className={formStyles.gridTwo}>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-style`} className={formStyles.label}>
              Report Visual Theme
            </label>
            <select
              id={`${baseId}-style`}
              value={styleId}
              onChange={(e) => setStyleId(e.target.value)}
              className={formStyles.select}
            >
              <option value="">Inherit from Home Club / Default</option>
              {stylesList.map((st) => (
                <option key={st._id} value={st._id}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>

          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-tpl`} className={formStyles.label}>
              Report Template
            </label>
            <select
              id={`${baseId}-tpl`}
              value={reportTemplateId}
              onChange={(e) => setReportTemplateId(e.target.value)}
              className={formStyles.select}
            >
              <option value="">Inherit from Home Club / Default</option>
              {templatesList.map((tpl) => (
                <option key={tpl._id} value={tpl._id}>
                  {tpl.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={formStyles.fieldGroup}>
          <label htmlFor={`${baseId}-layout`} className={formStyles.label}>Stats Recorder Layout</label>
          <select id={`${baseId}-layout`} className={formStyles.select} value={layoutId}
            disabled={!layouts.length} onChange={e => setLayoutId(e.target.value)}>
            <option value="">Inherit from {inherited.source} — {inheritedLayout?.name || 'Layout unavailable'}</option>
            {layoutId && !layouts.some(l => l._id === layoutId) && <option value={layoutId}>Assigned layout unavailable</option>}
            {layouts.map(l => <option key={l._id} value={l._id}>{l.name}{l.isDefault ? ' (default)' : ''}</option>)}
          </select>
          <p>Applies to Clicker and Manual for this event only. Builder follows the report template.</p>
          <div>
            <button type="button" className="btn btn-secondary" aria-expanded={preview} disabled={!previewId}
              onClick={() => setPreview(!preview)}>{preview ? 'Close Preview' : 'Preview Layout'}</button>{' '}
            <Link href="/admin/clicker-manager">Manage Layouts</Link>
          </div>
          {preview && previewId && <RecorderLayoutPreview key={previewId} id={previewId} defaultId={globalLayout?._id} />}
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

      <FormSection
        title="Slugs &amp; Security"
        description="Public report slug and private stats recorder slug."
      >
        <div className={formStyles.gridTwo}>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-viewslug`} className={formStyles.label}>
              Public Report Slug (/report/[slug])
            </label>
            <input
              id={`${baseId}-viewslug`}
              type="text"
              value={viewSlug}
              onChange={(e) => setViewSlug(e.target.value)}
              className={formStyles.input}
            />
          </div>
          <div className={formStyles.fieldGroup}>
            <label htmlFor={`${baseId}-editslug`} className={formStyles.label}>
              Matchday Recorder Slug (/edit/[slug])
            </label>
            <input
              id={`${baseId}-editslug`}
              type="text"
              value={editSlug}
              onChange={(e) => setEditSlug(e.target.value)}
              className={formStyles.input}
            />
          </div>
        </div>
      </FormSection>

      {/* Issue #568 section 6. ponytail: read-only; the Camera link is set by Camera provisioning, and Fanmass
          analysis follows the event's hashtags, so there is no per-event switch to edit here. */}
      <FormSection
        title="Cross-App Integrations"
        description="The Camera event this event is linked to. Fanmass analysis follows the event's hashtags."
      >
        <div className={formStyles.kvRow}>
          <span className={formStyles.kvLabel}>Connected Camera Event ID</span>
          <span className={formStyles.kvValue}>{cameraEventId || 'Not linked to a Camera event'}</span>
        </div>
      </FormSection>

      <FormSection
        title="Hashtags"
        description="General and categorized tags used for explorer reports and automated aggregations."
      >
        <UnifiedHashtagInput
          generalHashtags={hashtags}
          onGeneralChange={setHashtags}
          categorizedHashtags={categorizedHashtags}
          onCategorizedChange={setCategorizedHashtags}
        />
      </FormSection>
    </AdminEditorScaffold>
  );
}
