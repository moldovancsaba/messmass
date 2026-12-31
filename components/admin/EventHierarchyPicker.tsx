'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { seasonByDates, type CompetitionEdition } from '@/lib/competitionEditions';
import formStyles from '@/components/admin/WorkspaceFormFields.module.css';

export interface HierarchyOrgOption {
  _id: string;
  name: string;
  slug: string;
  orgType?: string;
}

export interface HierarchyCompOption {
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
  editions?: CompetitionEdition[];
}

export interface EventHierarchyValue {
  competitionId: string;
  organizationId: string;
  organizationIds: string[];
  sport: string;
  format: string;
  division: string;
  tierLabel: string;
  sponsorTitle: string;
  season: string;
}

export function deriveSeasonFromDate(eventDate?: string | null, format?: string | null): string {
  const s = String(eventDate || '').trim();
  const m = /^(\d{4})[-./](\d{1,2})/.exec(s);
  if (!m) return '';
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (format === 'tournament') return String(year);
  return month >= 7 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
}

export const EMPTY_EVENT_HIERARCHY: EventHierarchyValue = {
  competitionId: '',
  organizationId: '',
  organizationIds: [],
  sport: '',
  format: 'league',
  division: '',
  tierLabel: '',
  sponsorTitle: '',
  season: '',
};

interface SportPartner {
  categorizedHashtags?: Record<string, string[]>;
  sportsDb?: { strSport?: string };
}

const SPORT_VALUES: Record<string, string> = {
  football: 'football', soccer: 'football', handball: 'handball', basketball: 'basketball',
  icehockey: 'ice_hockey', volleyball: 'volleyball', waterpolo: 'aquatics', motorsport: 'motorsport',
};

/** The sport of an event from its partners: their sport hashtag or linked sports record. Empty when unknown or when they differ. */
export function sportOfPartners(partners: (SportPartner | undefined)[]): string {
  const sports = partners.filter(Boolean).map((p) => {
    const raw = [...(p?.categorizedHashtags?.sport ?? []), p?.sportsDb?.strSport ?? '']
      .map((t) => SPORT_VALUES[t.toLowerCase().replace(/[^a-z]/g, '')])
      .find(Boolean);
    return raw ?? '';
  });
  const known = [...new Set(sports.filter(Boolean))];
  return known.length === 1 ? known[0] : '';
}

export const SPORT_LABELS: Record<string, string> = {
  football: 'Football', handball: 'Handball', basketball: 'Basketball', ice_hockey: 'Ice Hockey',
  volleyball: 'Volleyball', aquatics: 'Aquatics', motorsport: 'Motorsport', other: 'Other',
};
export const DIVISION_LABELS: Record<string, string> = {
  men: 'Men', women: 'Women', mixed: 'Mixed / Open', youth_u21: 'Youth U21', youth_u20: 'Youth U20',
};

/** One line for a preview: what will be saved. */
export function describeHierarchy(value: EventHierarchyValue): string {
  return [
    `Sport: ${SPORT_LABELS[value.sport] ?? 'Not set'}`,
    `Gender: ${DIVISION_LABELS[value.division] ?? 'Not set'}`,
    `Season: ${value.season || 'Not set'}`,
  ].join(' · ');
}

export function buildEventHierarchyPayload(
  value: EventHierarchyValue,
  organizations: HierarchyOrgOption[]
) {
  const mergedOrgIds = Array.from(
    new Set([...(value.organizationId ? [value.organizationId] : []), ...value.organizationIds])
  );
  const federationSet = new Set(
    organizations.filter((o) => (o.orgType || 'federation') !== 'sponsor').map((o) => o._id)
  );
  const roles = mergedOrgIds
    .filter((oid) => federationSet.has(oid))
    .map((oid) => ({
      organizationId: oid,
      role: oid === value.organizationId ? ('organiser' as const) : ('co_organiser' as const),
    }));

  return {
    competitionId: value.competitionId || null,
    organizationId: value.organizationId || null,
    organizationIds: mergedOrgIds,
    roles,
    competition: {
      ...(value.competitionId ? { competitionId: value.competitionId } : {}),
      sport: value.sport,
      governingOrgId: value.organizationId || null,
      format: value.format || 'league',
      division: value.division,
      tierLabel: value.tierLabel.trim() || null,
      sponsorTitle: value.sponsorTitle.trim() || null,
      season: value.season.trim() || null,
    },
  };
}

interface EventHierarchyPickerProps {
  value: EventHierarchyValue;
  onChange: (next: EventHierarchyValue) => void;
  eventDate?: string;
  /** The chosen partners: the sport follows them until it is chosen by hand or by a competition. */
  partners?: (SportPartner | undefined)[];
  onLoadedOptions?: (orgs: HierarchyOrgOption[], comps: HierarchyCompOption[]) => void;
}

export default function EventHierarchyPicker({
  value,
  onChange,
  eventDate,
  partners,
  onLoadedOptions,
}: EventHierarchyPickerProps) {
  const baseId = useId();
  const [organizations, setOrganizations] = useState<HierarchyOrgOption[]>([]);
  const [competitions, setCompetitions] = useState<HierarchyCompOption[]>([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/organizations', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
      fetch('/api/admin/competitions?includeCounts=0', { cache: 'no-store' })
        .then((r) => r.json())
        .catch(() => null),
    ]).then(([orgRes, compRes]) => {
      if (!active) return;
      const orgs: HierarchyOrgOption[] = Array.isArray(orgRes?.organizations)
        ? orgRes.organizations
        : [];
      const comps: HierarchyCompOption[] = Array.isArray(compRes?.competitions)
        ? compRes.competitions
        : [];
      setOrganizations(orgs);
      setCompetitions(comps);
      onLoadedOptions?.(orgs, comps);
    });
    return () => {
      active = false;
    };
  }, [onLoadedOptions]);

  // The sport follows the partners and the season follows the date, until either is changed by hand.
  const partnerSport = sportOfPartners(partners ?? []);
  const dateSeason = eventDate ? deriveSeasonFromDate(eventDate, value.format) : '';
  const auto = useRef({ sport: '', season: '' });
  useEffect(() => {
    const next = { ...value };
    if (!value.competitionId && (value.sport === '' || value.sport === auto.current.sport)) next.sport = partnerSport;
    if (!value.competitionId && (value.season === '' || value.season === auto.current.season)) next.season = dateSeason;
    auto.current = { sport: partnerSport, season: dateSeason };
    if (next.sport !== value.sport || next.season !== value.season) onChange(next);
    // Only a new partner or date starts this; a change by hand must stay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerSport, dateSeason]);

  const federations = organizations.filter((o) => (o.orgType || 'federation') !== 'sponsor');
  const sponsors = organizations.filter((o) => o.orgType === 'sponsor');

  const handleSelectCompetition = (nextCompId: string) => {
    const chosen = competitions.find((c) => c._id === nextCompId);
    if (!chosen) {
      onChange({ ...value, competitionId: nextCompId });
      return;
    }
    const nextSponsors = Array.isArray(chosen.defaultSponsorIds) ? chosen.defaultSponsorIds : [];
    const nextOrgIds = Array.from(new Set([...value.organizationIds, ...nextSponsors]));
    const nextFormat = chosen.format || value.format;
    onChange({
      ...value,
      competitionId: nextCompId,
      sport: chosen.sport || value.sport,
      format: nextFormat,
      division: chosen.division || value.division,
      tierLabel: chosen.tierLabel || chosen.name,
      sponsorTitle: chosen.sponsorTitle || value.sponsorTitle,
      organizationId: chosen.governingOrgId || value.organizationId,
      organizationIds: nextOrgIds,
      season: eventDate
        ? seasonByDates(chosen.editions, eventDate) ?? deriveSeasonFromDate(eventDate, nextFormat)
        : value.season,
    });
  };

  const toggleOrg = (orgId: string) => {
    const next = value.organizationIds.includes(orgId)
      ? value.organizationIds.filter((x) => x !== orgId)
      : [...value.organizationIds, orgId];
    onChange({ ...value, organizationIds: next });
  };

  return (
    <div className={formStyles.kvList}>
      <div className={formStyles.gridTwo}>
        <div className={formStyles.fieldGroup}>
          <label htmlFor={`${baseId}-comp`} className={formStyles.label}>
            Competition / League (Auto-fills Federation, Gender &amp; Default Sponsors)
          </label>
          <select
            id={`${baseId}-comp`}
            value={value.competitionId}
            onChange={(e) => handleSelectCompetition(e.target.value)}
            className={formStyles.select}
          >
            <option value="">None / Standalone Event</option>
            {competitions.map((comp) => (
              <option key={comp._id} value={comp._id}>
                {comp.name}
                {comp.division ? ` (${comp.division})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className={formStyles.fieldGroup}>
          <label htmlFor={`${baseId}-fed`} className={formStyles.label}>
            Primary Governing Federation / Body
          </label>
          <select
            id={`${baseId}-fed`}
            value={value.organizationId}
            onChange={(e) => onChange({ ...value, organizationId: e.target.value })}
            className={formStyles.select}
          >
            <option value="">None (Standalone Partner Event)</option>
            {federations.map((org) => (
              <option key={org._id} value={org._id}>
                {org.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className={formStyles.gridThree}>
        <div className={formStyles.fieldGroup}>
          <label htmlFor={`${baseId}-season`} className={formStyles.label}>
            Season / Edition
          </label>
          <input
            id={`${baseId}-season`}
            type="text"
            value={value.season}
            onChange={(e) => onChange({ ...value, season: e.target.value })}
            placeholder="e.g. 2026/2027 or 2026"
            className={formStyles.input}
          />
        </div>

        <div className={formStyles.fieldGroup}>
          <label htmlFor={`${baseId}-sport`} className={formStyles.label}>
            Sport
          </label>
          <select
            id={`${baseId}-sport`}
            value={value.sport}
            onChange={(e) => onChange({ ...value, sport: e.target.value })}
            className={formStyles.select}
          >
            <option value="">Not set</option>
            <option value="football">Football</option>
            <option value="handball">Handball</option>
            <option value="basketball">Basketball</option>
            <option value="ice_hockey">Ice Hockey</option>
            <option value="volleyball">Volleyball</option>
            <option value="aquatics">Aquatics</option>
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
            value={value.division}
            onChange={(e) => onChange({ ...value, division: e.target.value })}
            className={formStyles.select}
          >
            <option value="">Not set</option>
            <option value="men">Men</option>
            <option value="women">Women</option>
            <option value="mixed">Mixed / Open</option>
            <option value="youth_u21">Youth U21</option>
            <option value="youth_u20">Youth U20</option>
          </select>
        </div>
      </div>

      {sponsors.length > 0 && (
        <div className={formStyles.fieldGroup}>
          <span className={formStyles.label}>Commercial Sponsors (Shown in Sponsor Reports)</span>
          <div className={formStyles.checkboxGrid}>
            {sponsors.map((sp) => (
              <label key={sp._id} className={formStyles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={value.organizationIds.includes(sp._id)}
                  onChange={() => toggleOrg(sp._id)}
                />
                <span>{sp.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {federations.filter((fed) => fed._id !== value.organizationId).length > 0 && (
        <div className={formStyles.fieldGroup}>
          <span className={formStyles.label}>Co-Organising Federations (Optional)</span>
          <div className={formStyles.checkboxGrid}>
            {federations
              .filter((fed) => fed._id !== value.organizationId)
              .map((fed) => (
                <label key={fed._id} className={formStyles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={value.organizationIds.includes(fed._id)}
                    onChange={() => toggleOrg(fed._id)}
                  />
                  <span>{fed.name}</span>
                </label>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
