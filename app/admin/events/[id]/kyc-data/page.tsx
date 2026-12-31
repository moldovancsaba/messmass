'use client';

// WHAT: Event-specific KYC data table view
// WHY: Display all KYC variables for a single event in structured format
// USAGE: Linked from Events list via "KYC Data" button

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import MaterialIcon from '@/components/MaterialIcon';
import EntityWorkspaceTabs from '@/components/admin/EntityWorkspaceTabs';
import styles from '@/app/styles/kyc-data.module.css';

interface VariableMetadata {
  name: string;
  alias: string;
  type: 'number' | 'text' | 'derived';
  category: string;
  isSystemVariable: boolean;
}

interface ProjectData {
  _id: string;
  eventName: string;
  eventDate: string;
  stats: Record<string, any>;
}

export default function EventKYCDataPage() {
  const params = useParams();
  const id = params.id;
  const router = useRouter();
  const { user, loading: authLoading } = useAdminAuth();

  const [project, setProject] = useState<ProjectData | null>(null);
  const [variables, setVariables] = useState<VariableMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  
  const loadData = React.useCallback(async () => {
    try {
      setLoading(true);
      
      const projectRes = await fetch(`/api/projects?projectId=${id}&_t=${Date.now()}`, {
        cache: 'no-store'
      });
      const projectData = await projectRes.json();
      
      // WHAT: API now returns { project: {...} } for single project queries
      // WHY: Updated in v11.20.10 to support projectId query parameter
      if (!projectData.success || !projectData.project) {
        setError('Event not found');
        return;
      }
      
      const loadedProject = projectData.project;
      setProject(loadedProject);
      
      // Fetch variable metadata
      const varsRes = await fetch('/api/variables-config');
      const varsData = await varsRes.json();
      
      if (varsData.success) {
        setVariables(varsData.variables || []);
      }
      
    } catch (err) {
      console.error('Failed to load KYC data:', err);
      setError('Failed to load data');
    } finally {
      setLoading(false);
    }
  }, [id]);
  
  useEffect(() => {
    if (!id) return;
    loadData();
  }, [id, loadData]);
  
  if (authLoading || loading) {
    return (
      <div className="loading-container">
        <div className="loading-card">
          <div className="text-4xl mb-4">📊</div>
          <div className="text-gray-600">Loading the metrics…</div>
        </div>
      </div>
    );
  }
  
  if (error || !project) {
    return (
      <div className="page-container">
        <div className="error-card">
          <MaterialIcon name="error" className="text-error text-4xl mb-4" />
          <div className="text-lg">{error || 'Event not found'}</div>
          <button onClick={() => router.back()} className="btn-primary mt-4">
            Go Back
          </button>
        </div>
      </div>
    );
  }
  
  // Get unique categories
  const categories = ['all', ...new Set(variables.map(v => v.category))];
  
  // Filter variables with safe string access
  const filteredVariables = variables.filter(v => {
    const alias = v.alias || v.name; // Fallback to name if alias missing
    const matchesSearch = !searchQuery || 
      (v.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      alias.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = categoryFilter === 'all' || v.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });
  
  // Group by category
  const groupedVariables = filteredVariables.reduce((acc, v) => {
    if (!acc[v.category]) acc[v.category] = [];
    acc[v.category].push(v);
    return acc;
  }, {} as Record<string, VariableMetadata[]>);
  
  const eventId = String(id || '');

  return (
    <div className="page-container">
      <EntityWorkspaceTabs
        ariaLabel="Event workspace navigation"
        backHref="/admin/events"
        backLabel="Events"
        tabs={[
          { label: 'Overview', href: `/admin/events/${eventId}`, icon: 'event' },
          { label: 'Setup & Edit', href: `/admin/events/${eventId}/edit`, icon: 'settings' },
          { label: 'Camera', href: `/admin/events/${eventId}/camera`, icon: 'photo_camera' },
          { label: 'Metrics Table', href: `/admin/events/${eventId}/kyc-data`, icon: 'table_chart' },
          { label: 'AI Photo Proof', href: `/admin/analytics/ai/${eventId}`, icon: 'smart_toy' },
        ]}
      />
      {/* Header */}
      <div className={styles.headerSection}>
        <button
          onClick={() => router.back()}
          className={`back-link ${styles.backButton}`}
        >
          <MaterialIcon name="arrow_back" />
          <span>Back to Events</span>
        </button>
        
        <h1 className={styles.pageTitle}>
          Metrics Table
        </h1>
        <h2 className={styles.pageSubtitle}>
          {project.eventName}
        </h2>
        <div className={styles.pageMeta}>
          {new Date(project.eventDate).toLocaleDateString()} • ID: {project._id}
        </div>
      </div>
      
      {/* Search and Filter Controls */}
      <div className={styles.controlsRow}>
        <div className={styles.searchWrapper}>
          <input
            type="text"
            placeholder="Search variables..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={`form-input ${styles.searchInput}`}
          />
        </div>
        
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className={`form-input ${styles.categorySelect}`}
        >
          {categories.map(cat => (
            <option key={cat} value={cat}>
              {cat === 'all' ? 'All Categories' : cat}
            </option>
          ))}
        </select>
        
        <div className={styles.variableCount}>
          {filteredVariables.length} variable{filteredVariables.length !== 1 ? 's' : ''}
        </div>
      </div>
      
      {/* KYC Data Table */}
      {Object.keys(groupedVariables).length === 0 ? (
        <div className="empty-state">
          <MaterialIcon name="search_off" className="text-gray-400 text-5xl mb-4" />
          <div className="text-lg text-gray-600">No variables match your search</div>
        </div>
      ) : (
        Object.entries(groupedVariables).map(([category, vars]) => (
          <div key={category} className={styles.categorySection}>
            <h3 className={styles.categoryHeading}>
              {category}
            </h3>
            
            <div className={`card ${styles.tableCard}`}>
              <table className={styles.kycTable}>
                <thead>
                  <tr>
                    <th className={`${styles.headerLeft} ${styles.colVariable}`}>
                      Variable
                    </th>
                    <th className={`${styles.headerLeft} ${styles.colFieldName}`}>
                      Field Name
                    </th>
                    <th className={`${styles.headerRight} ${styles.colValue}`}>
                      Value
                    </th>
                    <th className={`${styles.headerCenter} ${styles.colType}`}>
                      Type
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {vars.map((v, idx) => {
                    const value = project.stats[v.name];
                    const isZero = value === 0 || value === '0';
                    const isEmpty = value === null || value === undefined || value === '';
                    
                    return (
                      <tr 
                        key={v.name}
                        className={isZero || isEmpty ? styles.rowZero : ''}
                      >
                        <td>
                          <div className={styles.variableName}>{v.alias || v.name}</div>
                          {v.isSystemVariable && (
                            <div className={styles.systemBadge}>
                              System Variable
                            </div>
                          )}
                        </td>
                        <td className={styles.fieldName}>
                          {v.name}
                        </td>
                        <td className={styles.numericValue}>
                          {isEmpty ? (
                            <span className={styles.emptyValue}>—</span>
                          ) : v.type === 'number' ? (
                            <span className={isZero ? styles.numericValueZero : styles.numericValueNormal}>
                              {typeof value === 'number' ? value.toLocaleString() : value}
                            </span>
                          ) : (
                            <span className={styles.textValue}>
                              {String(value)}
                            </span>
                          )}
                        </td>
                        <td className={styles.typeCell}>
                          <span className={`${styles.typeBadge} ${
                            v.type === 'number' ? styles.typeBadgeNumber :
                            v.type === 'text' ? styles.typeBadgeText :
                            styles.typeBadgeDerived
                          }`}>
                            {v.type}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
