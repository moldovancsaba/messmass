// app/admin/brand-assets/page.tsx
// WHAT: Unified Brand Asset & Official Logo Management Console for {messmass}.
// WHY: Single source of truth for original brand logos. Provides deduplication,
//      brand merging with alias retraining, and brand-to-club reclassification.

'use client';
/* eslint-disable react/forbid-dom-props */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useGdsConfirm } from '@sovereignsquad/gds-core/client';
import { ensureCsrfToken } from '@/lib/apiClient';
import { INTERACTIVE_REPORT_THEME } from '@/lib/theme/interactiveReportPalette';
import { SPORT_FRANCHISES_DIRECTORY } from '@/lib/brandEntityClustering';
import styles from './page.module.css';

interface BrandAsset {
  _id?: string;
  name: string;
  canonicalSlug: string;
  aliases: string[];
  logoUrl: string;
  darkLogoUrl?: string;
  category?: string;
  accentColor?: string;
  updatedAt?: string;
  isDiscovered?: boolean;
  isVectorSvg?: boolean;
  sightings?: number;
}

type FormatFilter = 'all' | 'svg' | 'raster' | 'missing';

function HighlightMatch({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <span>{text}</span>;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return <span>{text}</span>;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + query.length);
  const after = text.slice(idx + query.length);
  return (
    <span>
      {before}
      <mark style={{ background: INTERACTIVE_REPORT_THEME.yellowHighlightBg, color: INTERACTIVE_REPORT_THEME.yellowHighlightText, padding: '1px 2px', borderRadius: '2px', fontWeight: 700 }}>
        {match}
      </mark>
      {after}
    </span>
  );
}

export default function BrandAssetsAdminPage() {
  const [assets, setAssets] = useState<BrandAsset[]>([]);
  const [unconfigured, setUnconfigured] = useState<BrandAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [selectedSlugs, setSelectedSlugs] = useState<Set<string>>(new Set());

  // Edit/Upload Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState<Partial<BrandAsset> | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string>('');

  // Merge Modal
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergeSources, setMergeSources] = useState<string[]>([]);
  const [targetBrandName, setTargetBrandName] = useState<string>('');
  const [targetSearchQuery, setTargetSearchQuery] = useState<string>('');

  // Reclassify / Move to Club Modal
  const [clubModalOpen, setClubModalOpen] = useState(false);
  const [movingBrand, setMovingBrand] = useState<string>('');
  const [targetClubName, setTargetClubName] = useState<string>('');

  const [successMsg, setSuccessMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const { confirm } = useGdsConfirm();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // WHAT: Say why a change did not happen, where the person is looking: the
  //     message shows inside the open window, or above the list. Pressing the
  //     same button again is the retry; what was typed stays.
  const showFailure = async (res: Response | null, fallback: string) => {
    const json = res ? await res.json().catch(() => null) : null;
    setErrorMsg(
      res?.status === 403 ? 'Only administrators can change brands.' : (res?.status ?? 500) !== 500 || json?.code ? json?.error || fallback : fallback
    );
  };
  const failure = errorMsg && (
    <div role="alert" className={styles.errorBanner}>{errorMsg}</div>
  );

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/brand-assets');
      if (res.ok) {
        const json = await res.json();
        setAssets(json.assets || []);
        setUnconfigured(json.unconfigured || []);
      }
    } catch (err) {
      console.error('Failed to load brand assets:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!modalOpen && !mergeModalOpen && !clubModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || saving) return;
      if (clubModalOpen) setClubModalOpen(false);
      else if (mergeModalOpen) setMergeModalOpen(false);
      else if (modalOpen) setModalOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, mergeModalOpen, clubModalOpen, saving]);

  const allAvailableBrands = useMemo(() => {
    const list: string[] = [];
    for (const a of assets) {
      if (a.name && !list.includes(a.name)) list.push(a.name);
    }
    for (const u of unconfigured) {
      if (u.name && !list.includes(u.name)) list.push(u.name);
    }
    return list.sort((a, b) => a.localeCompare(b));
  }, [assets, unconfigured]);

  // Candidate brands for merge (excluding source brands currently selected)
  const candidateMergeBrands = useMemo(() => {
    return allAvailableBrands.filter((b) => !mergeSources.includes(b));
  }, [allAvailableBrands, mergeSources]);

  // Predictive filtered list of target brands based on real-time input
  const filteredTargetBrands = useMemo(() => {
    const q = targetBrandName.trim().toLowerCase();
    if (!q) {
      return candidateMergeBrands.slice(0, 50);
    }
    return candidateMergeBrands
      .filter((b) => b.toLowerCase().includes(q))
      .sort((a, b) => {
        const aLow = a.toLowerCase();
        const bLow = b.toLowerCase();
        const aExact = aLow === q;
        const bExact = bLow === q;
        if (aExact && !bExact) return -1;
        if (!aExact && bExact) return 1;
        const aStarts = aLow.startsWith(q);
        const bStarts = bLow.startsWith(q);
        if (aStarts && !bStarts) return -1;
        if (!aStarts && bStarts) return 1;
        return a.localeCompare(b);
      });
  }, [candidateMergeBrands, targetBrandName]);

  const isExactTargetMatch = useMemo(() => {
    const q = targetBrandName.trim().toLowerCase();
    if (!q) return false;
    return candidateMergeBrands.some((b) => b.toLowerCase() === q);
  }, [candidateMergeBrands, targetBrandName]);

  // Known sports clubs for predictive move-to-club autocomplete
  const allKnownClubs = useMemo(() => {
    const set = new Set<string>();
    for (const info of Object.values(SPORT_FRANCHISES_DIRECTORY)) {
      if (info.name) set.add(info.name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, []);

  const filteredTargetClubs = useMemo(() => {
    const q = targetClubName.trim().toLowerCase();
    if (!q) return allKnownClubs.slice(0, 40);
    return allKnownClubs
      .filter((c) => c.toLowerCase().includes(q))
      .sort((a, b) => {
        const aLow = a.toLowerCase();
        const bLow = b.toLowerCase();
        if (aLow === q && bLow !== q) return -1;
        if (bLow === q && aLow !== q) return 1;
        if (aLow.startsWith(q) && !bLow.startsWith(q)) return -1;
        if (bLow.startsWith(q) && !aLow.startsWith(q)) return 1;
        return a.localeCompare(b);
      });
  }, [allKnownClubs, targetClubName]);

  const isExactClubMatch = useMemo(() => {
    const q = targetClubName.trim().toLowerCase();
    if (!q) return false;
    return allKnownClubs.some((c) => c.toLowerCase() === q);
  }, [allKnownClubs, targetClubName]);

  const isAssetSvg = (a: BrandAsset) => {
    if (typeof a.isVectorSvg === 'boolean') return a.isVectorSvg;
    const u = (a.logoUrl || '').toLowerCase();
    return u.endsWith('.svg') || u.includes('.svg?') || u.startsWith('data:image/svg+xml');
  };

  const brandCounts = useMemo(() => {
    let svg = 0;
    let raster = 0;
    let missingReg = 0;
    for (const a of assets) {
      if (!a.logoUrl) missingReg++;
      else if (isAssetSvg(a)) svg++;
      else raster++;
    }
    return {
      all: assets.length + unconfigured.length,
      svg,
      raster,
      missing: missingReg + unconfigured.length,
    };
  }, [assets, unconfigured]);

  const filteredAssets = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return assets.filter((a) => {
      if (formatFilter === 'svg' && !isAssetSvg(a)) return false;
      if (formatFilter === 'raster' && (!a.logoUrl || isAssetSvg(a))) return false;
      if (formatFilter === 'missing' && Boolean(a.logoUrl)) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.canonicalSlug.toLowerCase().includes(q) ||
        (a.aliases && a.aliases.some((al) => al.toLowerCase().includes(q)))
      );
    });
  }, [assets, searchQuery, formatFilter]);

  const filteredUnconfigured = useMemo(() => {
    if (formatFilter === 'svg' || formatFilter === 'raster') return [];
    const q = searchQuery.toLowerCase().trim();
    if (!q) return unconfigured;
    return unconfigured.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.canonicalSlug.toLowerCase().includes(q) ||
        (u.aliases && u.aliases.some((al) => al.toLowerCase().includes(q)))
    );
  }, [unconfigured, searchQuery, formatFilter]);

  // Open Edit / Upload Modal
  const openEditModal = (brand: Partial<BrandAsset>) => {
    setEditingBrand({
      name: brand.name || '',
      canonicalSlug: brand.canonicalSlug || '',
      aliases: brand.aliases || [],
      logoUrl: brand.logoUrl || '',
      darkLogoUrl: brand.darkLogoUrl || '',
      accentColor: brand.accentColor || INTERACTIVE_REPORT_THEME.blueDark,
    });
    setUploadFile(null);
    setFilePreview(brand.logoUrl || '');
    setErrorMsg('');
    setModalOpen(true);
  };

  // Open Merge Modal for a single brand
  const openMergeModal = (sourceName: string) => {
    setMergeSources([sourceName]);
    setTargetBrandName('');
    setTargetSearchQuery('');
    setErrorMsg('');
    setMergeModalOpen(true);
  };

  // Open Merge Modal for batch selection
  const openBatchMergeModal = () => {
    const names: string[] = [];
    for (const slug of selectedSlugs) {
      const found = assets.find((a) => a.canonicalSlug === slug) || unconfigured.find((u) => u.canonicalSlug === slug);
      if (found) names.push(found.name);
    }
    if (names.length === 0) return;
    setMergeSources(names);
    setTargetBrandName('');
    setTargetSearchQuery('');
    setErrorMsg('');
    setMergeModalOpen(true);
  };

  // Open Move to Club Modal
  const openMoveToClubModal = (brandName: string) => {
    setMovingBrand(brandName);
    setTargetClubName(brandName);
    setErrorMsg('');
    setClubModalOpen(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadFile(file);
      const reader = new FileReader();
      reader.onload = () => {
        setFilePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBrand?.name) return;

    try {
      setSaving(true);
      setErrorMsg('');
      const formData = new FormData();
      formData.append('name', editingBrand.name);
      formData.append('accentColor', editingBrand.accentColor || '');
      formData.append('aliases', (editingBrand.aliases || []).join(','));

      if (uploadFile) {
        formData.append('file', uploadFile);
      } else if (editingBrand.logoUrl) {
        formData.append('logoUrl', editingBrand.logoUrl);
      }

      if (editingBrand.darkLogoUrl) {
        formData.append('darkLogoUrl', editingBrand.darkLogoUrl);
      }

      const csrfToken = await ensureCsrfToken();
      const headers: Record<string, string> = {};
      if (csrfToken) {
        headers['X-CSRF-Token'] = csrfToken;
      }

      const res = await fetch('/api/brand-assets', {
        method: 'POST',
        body: formData,
        headers,
      });

      if (res.ok) {
        setModalOpen(false);
        setSuccessMsg(`Official logo for "${editingBrand.name}" saved! All reports updated automatically.`);
        setTimeout(() => setSuccessMsg(''), 5000);
        await loadData();
      } else {
        await showFailure(res, 'The brand was not saved. Please try again.');
      }
    } catch (err) {
      console.error('Save error:', err);
      await showFailure(null, 'The brand was not saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Execute Merge Request
  const handleExecuteMerge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetBrandName.trim() || mergeSources.length === 0) return;

    try {
      setSaving(true);
      setErrorMsg('');
      const csrfToken = await ensureCsrfToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (csrfToken) {
        headers['X-CSRF-Token'] = csrfToken;
      }

      const res = await fetch('/api/brand-assets', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'merge',
          targetBrand: targetBrandName.trim(),
          sourceBrands: mergeSources,
        }),
      });

      if (res.ok) {
        const json = await res.json();
        setMergeModalOpen(false);
        setSelectedSlugs(new Set());
        setSuccessMsg(
          `Merged ${mergeSources.length} ${mergeSources.length === 1 ? 'brand' : 'brands'} into "${json.targetBrand}"; ${json.logosInherited} ${json.logosInherited === 1 ? 'logo' : 'logos'} carried over.`
        );
        setTimeout(() => setSuccessMsg(''), 6000);
        await loadData();
      } else {
        await showFailure(res, 'The brands were not merged and nothing was changed. Please try again.');
      }
    } catch (err) {
      console.error('Merge error:', err);
      await showFailure(null, 'No answer from the server. Refresh the list to see whether the brands were merged.');
    } finally {
      setSaving(false);
    }
  };

  // Execute Move to Club Request
  const handleExecuteMoveToClub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movingBrand.trim()) return;

    try {
      setSaving(true);
      setErrorMsg('');
      const csrfToken = await ensureCsrfToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (csrfToken) {
        headers['X-CSRF-Token'] = csrfToken;
      }

      const res = await fetch('/api/brand-assets', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'move-to-club',
          brandName: movingBrand.trim(),
          clubName: (targetClubName || movingBrand).trim(),
        }),
      });

      if (res.ok) {
        const json = await res.json();
        setClubModalOpen(false);
        setSuccessMsg(
          json.message ||
            `Successfully reclassified "${movingBrand}" as a sports club. Vision model trained for future sightings.`
        );
        setTimeout(() => setSuccessMsg(''), 6000);
        await loadData();
      } else {
        await showFailure(res, 'The brand was not moved and nothing was changed. Please try again.');
      }
    } catch (err) {
      console.error('Reclassify error:', err);
      await showFailure(null, 'No answer from the server. Refresh the list to see whether the brand was moved.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (slug: string, name: string) => {
    const ok = await confirm({
      title: 'Delete brand',
      message: `Remove "${name}" and its logo from the brand list? A copy is kept in the backup.`,
      danger: true,
    });
    if (!ok) return;
    setErrorMsg('');
    try {
      const csrfToken = await ensureCsrfToken();
      const headers: Record<string, string> = {};
      if (csrfToken) {
        headers['X-CSRF-Token'] = csrfToken;
      }

      const res = await fetch(`/api/brand-assets/${slug}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        await loadData();
      } else {
        await showFailure(res, `"${name}" was not deleted. Please try again.`);
      }
    } catch (err) {
      console.error('Delete error:', err);
      await showFailure(null, 'No answer from the server. Refresh the list to see whether the brand was deleted.');
    }
  };

  const toggleSelectSlug = (slug: string) => {
    const next = new Set(selectedSlugs);
    if (next.has(slug)) next.delete(slug);
    else next.add(slug);
    setSelectedSlugs(next);
  };

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.titleArea}>
          <h1>🏷️ Brand Logos &amp; Unified Asset Registry</h1>
          <p className={styles.subtitle}>
            Upload official brand logos, merge duplicate brand detections into canonical records, and reclassify misplaced sports clubs. Merges train the AI vision model so all recognized aliases unify automatically.
          </p>
        </div>

        <div className={styles.headerActions}>
          {/* Quick Search */}
          <div style={{ position: 'relative' }}>
            <input
              type="text"
              placeholder="Search brands or aliases..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={styles.searchBar}
            />
            <span style={{ position: 'absolute', left: '10px', top: '8px', fontSize: '13px', color: INTERACTIVE_REPORT_THEME.slateLight }}>
              🔍
            </span>
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '7px',
                  border: 'none',
                  background: 'none',
                  cursor: 'pointer',
                  color: INTERACTIVE_REPORT_THEME.slateLight,
                }}
              >
                ✕
              </button>
            )}
          </div>

          <Link href="/resources/brands" className={styles.refreshBtn}>
            🌐 Public Catalog
          </Link>
          <Link href="/admin/club-logos" className={styles.refreshBtn}>
            🛡️ Club Logos
          </Link>
          <button onClick={loadData} className={styles.refreshBtn}>
            🔄 Refresh
          </button>
          <button
            onClick={() => openEditModal({ name: '' })}
            className={styles.primaryBtn}
          >
            ➕ Register New Brand
          </button>
        </div>
      </div>

      {successMsg && <div role="status" className={styles.alertBanner}>✅ {successMsg}</div>}
      {!modalOpen && !mergeModalOpen && !clubModalOpen && failure}

      {/* Format Filter Strip */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '20px' }}>
        {(
          [
            { key: 'all', label: `All Brands (${brandCounts.all})` },
            { key: 'svg', label: `Vector SVG (${brandCounts.svg})` },
            { key: 'raster', label: `Pixel / Raster (${brandCounts.raster})` },
            { key: 'missing', label: `Missing Logo (${brandCounts.missing})` },
          ] as Array<{ key: FormatFilter; label: string }>
        ).map((tab) => {
          const active = formatFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFormatFilter(tab.key)}
              className={active ? styles.primaryBtn : styles.refreshBtn}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Section 1: Configured Official Brand Logos */}
      <div className={styles.sectionTitle}>
        <span>Official Brand Logos ({filteredAssets.length})</span>
        <span className={styles.sectionBadge}>Unified Live Source</span>
      </div>

      {loading ? (
        <div className={styles.subtitle}>Loading official brand registry from MongoDB Atlas...</div>
      ) : filteredAssets.length === 0 ? (
        <div className={styles.alertBanner} style={{ background: INTERACTIVE_REPORT_THEME.slateSubtleBg, borderColor: INTERACTIVE_REPORT_THEME.slateLightBorder, color: INTERACTIVE_REPORT_THEME.slateMuted }}>
          {searchQuery
            ? `No official brand logos match "${searchQuery}".`
            : 'No official brand logos uploaded yet. Click on any discovered brand below or "Register New Brand" to upload the authentic logo file!'}
        </div>
      ) : (
        <div className={styles.grid}>
          {filteredAssets.map((asset) => {
            const isChecked = selectedSlugs.has(asset.canonicalSlug);
            return (
              <div
                key={asset.canonicalSlug}
                className={styles.card}
                style={{
                  borderColor: isChecked ? INTERACTIVE_REPORT_THEME.blueAccent : undefined,
                  boxShadow: isChecked ? `0 0 0 2px ${INTERACTIVE_REPORT_THEME.blueAccent}` : undefined,
                }}
              >
                <div className={styles.cardTop}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelectSlug(asset.canonicalSlug)}
                      style={{ marginTop: '4px', cursor: 'pointer', width: '16px', height: '16px' }}
                      title="Select for batch merge"
                    />
                    <div className={styles.brandMeta}>
                      <h3 className={styles.brandName}>{asset.name}</h3>
                      <span className={styles.brandSlug}>/{asset.canonicalSlug}</span>
                    </div>
                  </div>
                  <span className={`${styles.categoryTag} ${asset.logoUrl ? (isAssetSvg(asset) ? styles.categoryPartner : styles.categoryApparel) : styles.categoryApparel}`}>
                    {!asset.logoUrl ? 'Missing Logo' : isAssetSvg(asset) ? 'SVG' : 'Pixel'}
                  </span>
                </div>

                {/* Aliases Pill Strip */}
                {asset.aliases && asset.aliases.length > 1 && (
                  <div style={{ fontSize: '11px', color: INTERACTIVE_REPORT_THEME.slateMuted, margin: '4px 0 8px 0', lineHeight: 1.3 }}>
                    <span style={{ fontWeight: 600 }}>Trained Aliases:</span>{' '}
                    {asset.aliases.filter((al) => al.toLowerCase() !== asset.name.toLowerCase()).join(', ')}
                  </div>
                )}

                {/* Logo Preview */}
                <div className={styles.logoPreviewArea}>
                  {asset.logoUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={asset.logoUrl}
                      alt={asset.name}
                      className={styles.logoImg}
                      loading="lazy"
                    />
                  ) : (
                    <div className={styles.noLogoPlaceholder}>
                      <span>📷 No logo file</span>
                      <small>Using typographic fallback</small>
                    </div>
                  )}
                </div>

                {/* Action Buttons: Edit, Merge, Move to Club, Delete */}
                <div className={styles.cardActions} style={{ flexWrap: 'wrap', gap: '6px' }}>
                  <button
                    onClick={() => openEditModal(asset)}
                    className={styles.uploadActionBtn}
                    style={{ flex: 1 }}
                  >
                    ✏️ Edit Logo
                  </button>
                  <button
                    onClick={() => openMergeModal(asset.name)}
                    className={styles.actionBtnSecondary}
                    title="Merge duplicate brand into another canonical brand"
                  >
                    🔗 Merge
                  </button>
                  <button
                    onClick={() => openMoveToClubModal(asset.name)}
                    className={styles.actionBtnClub}
                    title="Move this entity to Sports Clubs & Jerseys"
                  >
                    🏟️ Move to Club
                  </button>
                  <button
                    onClick={() => handleDelete(asset.canonicalSlug, asset.name)}
                    className={styles.deleteBtn}
                    title="Delete"
                    aria-label={`Delete ${asset.name}`}
                  >
                    🗑️
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Section 2: Discovered Brands in Reports (Needing Official Logo or Merge) */}
      {filteredUnconfigured.length > 0 && (
        <>
          <div className={styles.sectionTitle} style={{ marginTop: '48px' }}>
            <span>Brands Discovered in Event Photos ({filteredUnconfigured.length})</span>
            <span className={styles.sectionBadge} style={{ background: INTERACTIVE_REPORT_THEME.amberBg, color: INTERACTIVE_REPORT_THEME.amberText }}>
              Pending Official Logo or Merge
            </span>
          </div>
          <p className={styles.subtitle} style={{ marginBottom: '16px' }}>
            These brands were automatically extracted by the Fanmass Vision model from the 11,312 fan selfies.
            You can <strong>Upload an Official Logo</strong>, <strong>Merge</strong> duplicates into a primary brand, or <strong>Move to Club</strong> if it is actually a sports team.
          </p>

          <div className={styles.grid}>
            {filteredUnconfigured.map((item) => {
              const isChecked = selectedSlugs.has(item.canonicalSlug);
              return (
                <div
                  key={item.canonicalSlug}
                  className={styles.card}
                  style={{
                    background: INTERACTIVE_REPORT_THEME.grayBg,
                    borderColor: isChecked ? INTERACTIVE_REPORT_THEME.blueAccent : undefined,
                    boxShadow: isChecked ? `0 0 0 2px ${INTERACTIVE_REPORT_THEME.blueAccent}` : undefined,
                  }}
                >
                  <div className={styles.cardTop}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelectSlug(item.canonicalSlug)}
                        style={{ marginTop: '4px', cursor: 'pointer', width: '16px', height: '16px' }}
                        title="Select for batch merge"
                      />
                      <div className={styles.brandMeta}>
                        <h3 className={styles.brandName}>{item.name}</h3>
                        <span className={styles.brandSlug}>
                          {item.sightings ? `${item.sightings} sightings · Needs logo` : 'Discovered in event photos'}
                        </span>
                      </div>
                    </div>
                    <span className={`${styles.categoryTag} ${styles.categoryApparel}`}>
                      Pending Logo
                    </span>
                  </div>

                  <div className={styles.logoPreviewArea} style={{ background: INTERACTIVE_REPORT_THEME.white }}>
                    <div className={styles.noLogoPlaceholder}>
                      <span style={{ fontSize: '20px' }}>📁</span>
                      <strong>Original Logo Needed</strong>
                      <small>Currently displayed as text wordmark</small>
                    </div>
                  </div>

                  <div className={styles.cardActions} style={{ flexWrap: 'wrap', gap: '6px' }}>
                    <button
                      onClick={() => openEditModal(item)}
                      className={styles.primaryBtn}
                      style={{ flex: '1 1 100%', justifyContent: 'center' }}
                    >
                      ⬆️ Upload Logo
                    </button>
                    <button
                      onClick={() => openMergeModal(item.name)}
                      className={styles.actionBtnSecondary}
                      style={{ flex: 1, justifyContent: 'center' }}
                      title="Merge into an existing brand"
                    >
                      🔗 Merge into...
                    </button>
                    <button
                      onClick={() => openMoveToClubModal(item.name)}
                      className={styles.actionBtnClub}
                      style={{ flex: 1, justifyContent: 'center' }}
                      title="Move this entity to Sports Clubs & Jerseys"
                    >
                      🏟️ Move to Club
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Floating Batch Merge Toolbar */}
      {selectedSlugs.size >= 1 && (
        <div className={styles.batchToolbar}>
          <span>
            <strong>{selectedSlugs.size}</strong> brand(s) selected
          </span>
          <button onClick={openBatchMergeModal} className={styles.batchBtn}>
            🔗 Merge Selected ({selectedSlugs.size}) into...
          </button>
          <button onClick={() => setSelectedSlugs(new Set())} className={styles.batchDeselectBtn}>
            ✕ Deselect All
          </button>
        </div>
      )}

      {/* 1. Upload / Edit Brand Modal */}
      {modalOpen && editingBrand && (
        <div
          className={styles.modalOverlay}
          onClick={() => {
            if (!saving) setModalOpen(false);
          }}
        >
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>
                {editingBrand.canonicalSlug ? `Configure Logo: ${editingBrand.name}` : 'Register New Brand Asset'}
              </h2>
              <button onClick={() => setModalOpen(false)} className={styles.closeModalBtn}>
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className={styles.formGroup}>
                <label className={styles.label}>Brand Name *</label>
                <input
                  type="text"
                  required
                  value={editingBrand.name || ''}
                  onChange={(e) => setEditingBrand({ ...editingBrand, name: e.target.value })}
                  placeholder="e.g. Tippmix, Szerencsejáték Zrt, Nike, Puma"
                  className={styles.input}
                />
              </div>

              {/* Upload Official Logo File */}
              <div className={styles.formGroup}>
                <label className={styles.label}>Upload Official Logo File (PNG, SVG, WEBP)</label>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept="image/png,image/svg+xml,image/webp,image/jpeg"
                  style={{ display: 'none' }}
                />
                <div onClick={() => fileInputRef.current?.click()} className={styles.fileDropArea}>
                  <span style={{ fontSize: '24px' }}>📤</span>
                  <strong>Click to select high-resolution official logo file</strong>
                  <small>Original vector SVG or transparent high-res PNG recommended</small>
                </div>
              </div>

              {/* Direct URL Fallback */}
              <div className={styles.formGroup}>
                <label className={styles.label}>Or Paste Official Logo CDN URL</label>
                <input
                  type="url"
                  value={editingBrand.logoUrl || ''}
                  onChange={(e) => {
                    setEditingBrand({ ...editingBrand, logoUrl: e.target.value });
                    setFilePreview(e.target.value);
                  }}
                  placeholder="https://pub-....r2.dev/logos/brand.svg"
                  className={styles.input}
                />
              </div>

              {/* Logo Preview */}
              {filePreview && (
                <div className={styles.formGroup}>
                  <label className={styles.label}>Logo Preview (Original Rendering)</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div className={styles.previewBoxLight}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={filePreview} alt="Preview Light" className={styles.previewImg} />
                    </div>
                    <div className={styles.previewBoxDark}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={filePreview} alt="Preview Dark" className={styles.previewImg} />
                    </div>
                  </div>
                </div>
              )}

              {/* Accent Color */}
              <div className={styles.formGroup}>
                <label className={styles.label}>Brand Accent Color (Hex, optional)</label>
                <input
                  type="text"
                  value={editingBrand.accentColor || ''}
                  onChange={(e) => setEditingBrand({ ...editingBrand, accentColor: e.target.value })}
                  placeholder="e.g. 1e3a8a"
                  className={styles.input}
                />
              </div>

              {/* Aliases */}
              <div className={styles.formGroup}>
                <label className={styles.label}>Aliases (comma-separated, for automatic vision matching)</label>
                <input
                  type="text"
                  value={(editingBrand.aliases || []).join(', ')}
                  onChange={(e) =>
                    setEditingBrand({
                      ...editingBrand,
                      aliases: e.target.value.split(',').map((s) => s.trim().toLowerCase()),
                    })
                  }
                  placeholder="e.g. szrt, szerencsejatek, szerencsejáték"
                  className={styles.input}
                />
              </div>

              {failure}
              <div className={styles.modalFooter}>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className={styles.cancelBtn}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !editingBrand.name}
                  className={styles.saveBtn}
                >
                  {saving ? 'Saving & Updating Reports...' : 'Save Official Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Merge Duplicate Brands Modal */}
      {mergeModalOpen && (
        <div
          className={styles.modalOverlay}
          onClick={() => {
            if (!saving) setMergeModalOpen(false);
          }}
        >
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>🔗 Merge Duplicate Brand Records</h2>
              <button onClick={() => setMergeModalOpen(false)} className={styles.closeModalBtn}>
                ✕
              </button>
            </div>

            <form onSubmit={handleExecuteMerge} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: INTERACTIVE_REPORT_THEME.slateSubtleBg, padding: '12px 16px', borderRadius: '8px', border: `1px solid ${INTERACTIVE_REPORT_THEME.slateLightBorder}`, fontSize: '13px', lineHeight: 1.5, color: INTERACTIVE_REPORT_THEME.slateMedium }}>
                <div style={{ fontWeight: 700, color: INTERACTIVE_REPORT_THEME.slateDark, marginBottom: '4px' }}>
                  🧠 AI Retraining &amp; Data Unification
                </div>
                Merging unifies all past selfie sightings, exposure rates, and photo presence under the primary target brand. The source name(s) will be permanently saved as aliases, automatically retraining the vision pipeline to map future detections to the target.
              </div>

              {/* Source Brands Being Merged */}
              <div className={styles.formGroup}>
                <label className={styles.label}>Source Brand(s) to be Merged ({mergeSources.length})</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', background: INTERACTIVE_REPORT_THEME.white, padding: '8px', borderRadius: '8px', border: `1px solid ${INTERACTIVE_REPORT_THEME.slateBorder}` }}>
                  {mergeSources.map((src) => (
                    <span
                      key={src}
                      style={{
                        background: INTERACTIVE_REPORT_THEME.redBg,
                        color: INTERACTIVE_REPORT_THEME.redText,
                        padding: '4px 8px',
                        borderRadius: '6px',
                        fontSize: '12px',
                        fontWeight: 600,
                      }}
                    >
                      {src}
                    </span>
                  ))}
                </div>
              </div>

              {/* Target Brand Input / Predictive Combobox */}
              <div className={styles.formGroup}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className={styles.label}>Primary Target Brand to Keep *</label>
                  {isExactTargetMatch ? (
                    <span style={{ fontSize: '11px', color: INTERACTIVE_REPORT_THEME.greenText, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                      ✓ Existing Canonical Brand
                    </span>
                  ) : targetBrandName.trim() ? (
                    <span style={{ fontSize: '11px', color: INTERACTIVE_REPORT_THEME.bluePrimaryStrong, fontWeight: 600 }}>
                      ✨ Will create new canonical brand
                    </span>
                  ) : null}
                </div>

                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    required
                    placeholder="Type to search and filter canonical brands (e.g. Tippmix, Nike)..."
                    value={targetBrandName}
                    onChange={(e) => setTargetBrandName(e.target.value)}
                    className={styles.input}
                    style={{ width: '100%', fontWeight: 600, paddingRight: targetBrandName ? '30px' : '12px' }}
                    autoFocus
                  />
                  {targetBrandName && (
                    <button
                      type="button"
                      onClick={() => setTargetBrandName('')}
                      style={{
                        position: 'absolute',
                        right: '8px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'transparent',
                        border: 'none',
                        color: INTERACTIVE_REPORT_THEME.slateLight,
                        cursor: 'pointer',
                        fontSize: '14px',
                        padding: '2px',
                      }}
                      title="Clear input"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Predictive Filtered List */}
                <div style={{ marginTop: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: INTERACTIVE_REPORT_THEME.slateMuted, fontWeight: 600, marginBottom: '4px' }}>
                    <span>
                      {targetBrandName.trim()
                        ? `Filtered Matching Brands (${filteredTargetBrands.length})`
                        : `Available Canonical Brands (${candidateMergeBrands.length})`}
                    </span>
                    <span>Click brand to select</span>
                  </div>

                  <div style={{ maxHeight: '160px', overflowY: 'auto', border: `1px solid ${INTERACTIVE_REPORT_THEME.slateLightBorder}`, borderRadius: '8px', background: INTERACTIVE_REPORT_THEME.white }}>
                    {filteredTargetBrands.length > 0 ? (
                      filteredTargetBrands.map((b) => {
                        const isSelected = targetBrandName.trim().toLowerCase() === b.toLowerCase();
                        const hasConfiguredLogo = assets.some((a) => a.name.toLowerCase() === b.toLowerCase() && a.logoUrl);
                        return (
                          <div
                            key={b}
                            onClick={() => setTargetBrandName(b)}
                            style={{
                              padding: '8px 12px',
                              fontSize: '12px',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              background: isSelected ? INTERACTIVE_REPORT_THEME.blueLight : 'transparent',
                              color: isSelected ? INTERACTIVE_REPORT_THEME.bluePrimaryStrong : INTERACTIVE_REPORT_THEME.slateText,
                              fontWeight: isSelected ? 700 : 500,
                              borderBottom: `1px solid ${INTERACTIVE_REPORT_THEME.grayBorder}`,
                              transition: 'background 0.1s ease',
                            }}
                          >
                            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              {isSelected ? '✓ ' : '• '}
                              <HighlightMatch text={b} query={targetBrandName.trim()} />
                            </span>
                            <span style={{ fontSize: '10px', color: hasConfiguredLogo ? INTERACTIVE_REPORT_THEME.greenPrimary : INTERACTIVE_REPORT_THEME.slateLight, fontWeight: 600 }}>
                              {hasConfiguredLogo ? '🖼️ Verified Logo' : 'Pending Logo'}
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div style={{ padding: '14px', textAlign: 'center', fontSize: '12px', color: INTERACTIVE_REPORT_THEME.slateMuted }}>
                        <div>No existing brand matches &quot;<strong>{targetBrandName}</strong>&quot;</div>
                        <div style={{ fontSize: '11px', color: INTERACTIVE_REPORT_THEME.slateLight, marginTop: '3px' }}>
                          Merging will establish &quot;{targetBrandName}&quot; as a new canonical brand and map source aliases to it.
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {failure}
              <div className={styles.modalFooter}>
                <button
                  type="button"
                  onClick={() => setMergeModalOpen(false)}
                  className={styles.cancelBtn}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !targetBrandName.trim()}
                  className={styles.saveBtn}
                  style={{ background: INTERACTIVE_REPORT_THEME.bluePrimary }}
                >
                  {saving ? 'Merging & Retraining...' : `Confirm Merge into "${targetBrandName || 'Target'}"`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Reclassify / Move Brand to Club Modal */}
      {clubModalOpen && (
        <div
          className={styles.modalOverlay}
          onClick={() => {
            if (!saving) setClubModalOpen(false);
          }}
        >
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>🏟️ Move Entity to Sports Clubs</h2>
              <button onClick={() => setClubModalOpen(false)} className={styles.closeModalBtn}>
                ✕
              </button>
            </div>

            <form onSubmit={handleExecuteMoveToClub} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: INTERACTIVE_REPORT_THEME.pinkBg, padding: '12px 16px', borderRadius: '8px', border: `1px solid ${INTERACTIVE_REPORT_THEME.pinkBorder}`, fontSize: '13px', lineHeight: 1.5, color: INTERACTIVE_REPORT_THEME.pinkText }}>
                <div style={{ fontWeight: 700, color: INTERACTIVE_REPORT_THEME.pinkDark, marginBottom: '4px' }}>
                  🏟️ Entity Reclassification (Brand ➔ Sports Club)
                </div>
                If &quot;<strong>{movingBrand}</strong>&quot; is actually a sports club, team, or jersey crest (rather than a corporate sponsor), moving it here will transfer all sightings into the <strong>Club Allegiance &amp; Jersey Detection Matrix</strong> and instruct the AI vision worker to classify it as a sports club in all future photos.
              </div>

              <div className={styles.formGroup}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className={styles.label}>Official Sports Club Name *</label>
                  {isExactClubMatch ? (
                    <span style={{ fontSize: '11px', color: INTERACTIVE_REPORT_THEME.greenText, fontWeight: 700 }}>
                      ✓ Verified Hungarian Sports Club
                    </span>
                  ) : targetClubName.trim() ? (
                    <span style={{ fontSize: '11px', color: INTERACTIVE_REPORT_THEME.pinkDeep, fontWeight: 600 }}>
                      🏟️ Custom Club Name
                    </span>
                  ) : null}
                </div>

                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    required
                    value={targetClubName}
                    onChange={(e) => setTargetClubName(e.target.value)}
                    placeholder="Type to filter clubs (e.g. Fehérvár, DVTK, Soproni KC)..."
                    className={styles.input}
                    style={{ width: '100%', fontWeight: 600, paddingRight: targetClubName ? '30px' : '12px' }}
                    autoFocus
                  />
                  {targetClubName && (
                    <button
                      type="button"
                      onClick={() => setTargetClubName('')}
                      style={{
                        position: 'absolute',
                        right: '8px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'transparent',
                        border: 'none',
                        color: INTERACTIVE_REPORT_THEME.slateLight,
                        cursor: 'pointer',
                        fontSize: '14px',
                        padding: '2px',
                      }}
                      title="Clear input"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Predictive Filtered List of Clubs */}
                <div style={{ marginTop: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: INTERACTIVE_REPORT_THEME.slateMuted, fontWeight: 600, marginBottom: '4px' }}>
                    <span>
                      {targetClubName.trim()
                        ? `Filtered Matching Clubs (${filteredTargetClubs.length})`
                        : `Known Sports Clubs (${allKnownClubs.length})`}
                    </span>
                    <span>Click club to select</span>
                  </div>

                  <div style={{ maxHeight: '160px', overflowY: 'auto', border: `1px solid ${INTERACTIVE_REPORT_THEME.slateLightBorder}`, borderRadius: '8px', background: INTERACTIVE_REPORT_THEME.white }}>
                    {filteredTargetClubs.length > 0 ? (
                      filteredTargetClubs.map((club) => {
                        const isSelected = targetClubName.trim().toLowerCase() === club.toLowerCase();
                        return (
                          <div
                            key={club}
                            onClick={() => setTargetClubName(club)}
                            style={{
                              padding: '8px 12px',
                              fontSize: '12px',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              background: isSelected ? INTERACTIVE_REPORT_THEME.pinkBg : 'transparent',
                              color: isSelected ? INTERACTIVE_REPORT_THEME.pinkDeep : INTERACTIVE_REPORT_THEME.slateText,
                              fontWeight: isSelected ? 700 : 500,
                              borderBottom: `1px solid ${INTERACTIVE_REPORT_THEME.grayBorder}`,
                              transition: 'background 0.1s ease',
                            }}
                          >
                            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              {isSelected ? '✓ ' : '🏟️ '}
                              <HighlightMatch text={club} query={targetClubName.trim()} />
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div style={{ padding: '14px', textAlign: 'center', fontSize: '12px', color: INTERACTIVE_REPORT_THEME.slateMuted }}>
                        <div>No known sports club matches &quot;<strong>{targetClubName}</strong>&quot;</div>
                        <div style={{ fontSize: '11px', color: INTERACTIVE_REPORT_THEME.slateLight, marginTop: '2px' }}>
                          Moving will register &quot;{targetClubName}&quot; as a new custom club in the allegiance matrix.
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {failure}
              <div className={styles.modalFooter}>
                <button
                  type="button"
                  onClick={() => setClubModalOpen(false)}
                  className={styles.cancelBtn}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !targetClubName.trim()}
                  className={styles.saveBtn}
                  style={{ background: INTERACTIVE_REPORT_THEME.pinkDeep }}
                >
                  {saving ? 'Reclassifying...' : `Move to Sports Clubs ➔`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
