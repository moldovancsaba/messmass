'use client';

import { buildMatchEvent, EMPTY_MATCH_STATS } from '@/lib/matchEvent';
import React, { useEffect, useState, useMemo } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import UnifiedAdminHeroWithSearch from '@/components/UnifiedAdminHeroWithSearch';
import ColoredCard from '@/components/ColoredCard';
import PartnerSelector from '@/components/PartnerSelector';
import EventHierarchyPicker, {
  EMPTY_EVENT_HIERARCHY,
  buildEventHierarchyPayload,
  type EventHierarchyValue,
  type HierarchyOrgOption,
} from '@/components/admin/EventHierarchyPicker';
import type { PartnerResponse } from '@/lib/partner.types';
import styles from '@/app/admin/events/PartnerLogos.module.css';
import { apiPost } from '@/lib/apiClient';
import LogoImage from '@/components/LogoImage';

/* What: Quick Add from Sheet page for bulk event import
   Why: Streamline creating projects from Google Sheets data */

// Hungarian to English month mapping
const MONTH_MAP: Record<string, string> = {
  'január': 'January',
  'február': 'February',
  'március': 'March',
  'április': 'April',
  'május': 'May',
  'június': 'June',
  'július': 'July',
  'augusztus': 'August',
  'szeptember': 'September',
  'október': 'October',
  'november': 'November',
  'december': 'December',
};

// Sport emoji to hashtag mapping
const SPORT_MAP: Record<string, string> = {
  '⚽': 'soccer',
  '🏒': 'icehockey',
  '🤾': 'handball',
  '🏐': 'volleyball',
  '🤽🏻‍♂️': 'waterpolo',
  '🤽': 'waterpolo', // fallback without skin tone
  '🏀': 'basketball',
  '🎮': 'esport',
};

/* What: Convert Hungarian characters to ASCII with underscores
   Why: Create clean hashtag-friendly names */
function toHashtag(text: string): string {
  const charMap: Record<string, string> = {
    'á': 'a', 'é': 'e', 'í': 'i', 'ó': 'o', 'ö': 'o', 'ő': 'o', 'ú': 'u', 'ü': 'u', 'ű': 'u',
    'Á': 'a', 'É': 'e', 'Í': 'i', 'Ó': 'o', 'Ö': 'o', 'Ő': 'o', 'Ú': 'u', 'Ü': 'u', 'Ű': 'u',
  };
  
  return text
    .split('')
    .map(char => charMap[char] || char)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/* What: Get season from month number
   Why: Categorize events by season for filtering */
function getSeason(month: number): string {
  // Month is 0-indexed (0 = January, 11 = December)
  if (month === 11 || month === 0 || month === 1) return 'winter';
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  return 'autumn'; // months 8, 9, 10 (September, October, November)
}

/* What: Parse Hungarian date to ISO format and extract time components
   Why: Convert "péntek, 17 október 2025   kezdés:  18:00" to YYYY-MM-DD and extract year, month, season */
function parseHungarianDate(dateStr: string): { isoDate: string; year: string; month: string; season: string } {
  try {
    // Extract day, month, year from format like "péntek, 17 október 2025"
    const parts = dateStr.split(',')[1]?.trim().split(/\s+/) || [];
    const day = parts[0];
    const monthHu = parts[1];
    const year = parts[2];
    
    const monthEn = MONTH_MAP[monthHu.toLowerCase()];
    if (!monthEn || !day || !year) {
      throw new Error('Invalid date format');
    }
    
    const date = new Date(`${monthEn} ${day}, ${year}`);
    if (isNaN(date.getTime())) {
      throw new Error('Invalid date');
    }
    
    const isoDate = date.toISOString().split('T')[0]; // YYYY-MM-DD
    const monthName = monthEn.toLowerCase();
    const season = getSeason(date.getMonth());
    
    return { isoDate, year, month: monthName, season };
  } catch (error) {
    console.error('Date parsing error:', error);
    const today = new Date();
    return {
      isoDate: today.toISOString().split('T')[0],
      year: today.getFullYear().toString(),
      month: today.toLocaleString('en', { month: 'long' }).toLowerCase(),
      season: getSeason(today.getMonth()),
    };
  }
}

/* What: Parse spreadsheet row into project data
   Why: Transform sheet format into {messmass} project structure */
function parseSheetRow(rawData: string) {
  const parts = rawData.split('\t').map(p => p.trim());
  
  // Extract sport emoji (first part)
  const sportEmoji = parts[0] || '';
  const sportHashtag = SPORT_MAP[sportEmoji] || 'other';
  
  // Extract date (second part) and time components
  const dateStr = parts[1] || '';
  const dateInfo = parseHungarianDate(dateStr);
  const eventDate = dateInfo.isoDate;
  
  // Extract teams and location (split by |)
  const remainder = parts.slice(2).join('\t');
  const pipeParts = remainder.split('|').map(p => p.trim());
  
  const homeTeam = pipeParts[0] || '';
  const visitorTeam = pipeParts[1] || '';
  const location = pipeParts[2] || '';
  const league = pipeParts[3] || '';
  
  // Create hashtags
  const homeHashtag = toHashtag(homeTeam);
  const visitorHashtag = toHashtag(visitorTeam);
  const locationHashtag = toHashtag(location);
  
  // Create event name
  const eventName = `${sportEmoji} ${homeTeam} - ${visitorTeam} @ ${league}`;
  
  // Combine all hashtags with category prefixes
  const hashtags = [
    `sport:${sportHashtag}`,
    `home:${homeHashtag}`,
    `visitor:${visitorHashtag}`,
    `location:${locationHashtag}`,
    `time:${dateInfo.year}`,
    `time:${dateInfo.month}`,
    `time:${dateInfo.season}`,
  ].filter(Boolean);
  
  return {
    eventName,
    eventDate,
    hashtags,
    rawData: {
      sport: sportEmoji,
      sportHashtag,
      homeTeam,
      visitorTeam,
      location,
      league,
      dateStr,
      year: dateInfo.year,
      month: dateInfo.month,
      season: dateInfo.season,
    },
  };
}

export default function QuickAddPage() {
  const router = useRouter();
  const [rawInput, setRawInput] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  
  // WHAT: Sports Match Quick Add state
  // WHY: New feature for creating events from partner selection
  const [activeTab, setActiveTab] = useState<'partners' | 'partnerEvent' | 'suggested'>('partners');
  const [partners, setPartners] = useState<PartnerResponse[]>([]);
  const [loadingPartners, setLoadingPartners] = useState(false);
  const [partner1Id, setPartner1Id] = useState<string>('');
  const [partner2Id, setPartner2Id] = useState<string>('');
  const [matchDate, setMatchDate] = useState<string>('');
  const [matchHierarchy, setMatchHierarchy] = useState<EventHierarchyValue>({ ...EMPTY_EVENT_HIERARCHY });
  const [matchPreview, setMatchPreview] = useState<any>(null);
  // Suggested Fixtures state
  const [suggestHomePartnerId, setSuggestHomePartnerId] = useState<string>('');
  const [suggestFixtures, setSuggestFixtures] = useState<any[]>([]);
  const [loadingFixtures, setLoadingFixtures] = useState(false);
  
  // WHAT: Partner Event state
  // WHY: Simple single-partner event creation
  const [partnerId, setPartnerId] = useState<string>('');
  const [eventName, setEventName] = useState<string>('');
  const [eventDate, setEventDate] = useState<string>('');
  const [partnerHierarchy, setPartnerHierarchy] = useState<EventHierarchyValue>({ ...EMPTY_EVENT_HIERARCHY, sport: 'other' });
  const [hierarchyOrgs, setHierarchyOrgs] = useState<HierarchyOrgOption[]>([]);
  const [partnerEventPreview, setPartnerEventPreview] = useState<any>(null);
  
  // WHAT: Load partners for sports match builder
  // WHY: Need partner data for dropdown selection
  useEffect(() => {
    if ((activeTab === 'partners' || activeTab === 'partnerEvent' || activeTab === 'suggested') && partners.length === 0) {
      loadPartners();
    }
  }, [activeTab, partners.length]);
  
  async function loadPartners() {
    setLoadingPartners(true);
    try {
      // WHAT: Load ALL partners with high limit
      // WHY: API defaults to limit=50 if not specified, need to override
      // HOW: Set limit=9999 to ensure all partners are loaded
      const res = await fetch('/api/partners?limit=9999&sortField=name&sortOrder=asc');
      const data = await res.json();
      if (data.success) {
        setPartners(data.partners);
        console.log(`✅ Loaded ${data.partners.length} partners for Quick Add`);
      }
    } catch (err) {
      console.error('Failed to load partners:', err);
    } finally {
      setLoadingPartners(false);
    }
  }

  /* What: Parse input and show preview
     Why: Let user verify before creating project */
  const handlePreview = () => {
    setError('');
    setSuccess('');
    
    if (!rawInput.trim()) {
      setError('Please paste sheet data');
      return;
    }
    
    try {
      const parsed = parseSheetRow(rawInput);
      setPreview(parsed);
    } catch (err) {
      setError('Failed to parse data. Please check format.');
      console.error(err);
    }
  };

  /* What: Create project from parsed data
     Why: Send to API and create new project */
  const handleCreate = async () => {
    if (!preview) return;
    
    setIsCreating(true);
    setError('');
    setSuccess('');
    
    try {
      // WHAT: Use apiPost() for automatic CSRF token handling
      const data = await apiPost('/api/projects', {
        eventName: preview.eventName,
        eventDate: preview.eventDate,
        hashtags: preview.hashtags,
        // Step 3 (PLAN.md): new events start empty instead of seeding synthetic 0s.
        stats: {},
      });

      if (!data.success) {
        throw new Error(data.error || 'Failed to create project');
      }

      setSuccess(`Project created successfully! ID: ${data.project._id}`);
      
      // Reset form after 2 seconds and redirect
      setTimeout(() => {
        router.push('/admin/events');
      }, 2000);
      
    } catch (err: any) {
      setError(err.message || 'Failed to create project');
      console.error(err);
    } finally {
      setIsCreating(false);
    }
  };

  /* What: Clear form and start over
     Why: Allow multiple entries without page reload */
  const handleReset = () => {
    setRawInput('');
    setPreview(null);
    setError('');
    setSuccess('');
  };
  
  // WHAT: Preview sports match from partners
  // WHY: Show generated event before creating
  const handleMatchPreview = () => {
    setError('');
    setSuccess('');
    setMatchPreview(null);
    
    if (!partner1Id || !partner2Id || !matchDate) {
      setError('Please select both partners and a date');
      return;
    }
    
    const partner1 = partners.find(p => p._id === partner1Id);
    const partner2 = partners.find(p => p._id === partner2Id);
    
    if (!partner1 || !partner2) {
      setError('Selected partners not found');
      return;
    }
    
    // WHAT: Name (without emoji) and hashtags by the shared match rule (lib/matchEvent.ts), the same as the Fanmass match-event route
    const { eventName, hashtags: uniqueHashtags, categorizedHashtags } = buildMatchEvent(partner1, partner2);

    // WHAT: Collect Bitly links from Partner 1 only
    // WHY: Home team's tracking links are used for the event
    const bitlyLinks = partner1.bitlyLinks || [];
    
    setMatchPreview({
      eventName,
      eventDate: matchDate,
      hashtags: uniqueHashtags,
      categorizedHashtags,
      bitlyLinks,
      partner1,
      partner2,
    });
  };
  
  // WHAT: Create project from sports match
  // WHY: Save generated event to database
  const handleMatchCreate = async () => {
    if (!matchPreview) return;
    
    setIsCreating(true);
    setError('');
    setSuccess('');
    
    try {
      // WHAT: Use apiPost() for automatic CSRF token handling
      const hierarchyPayload = buildEventHierarchyPayload(matchHierarchy, hierarchyOrgs);
      const data = await apiPost('/api/projects', {
        eventName: matchPreview.eventName,
        eventDate: matchPreview.eventDate,
        hashtags: matchPreview.hashtags,
        categorizedHashtags: matchPreview.categorizedHashtags,
        partner1Id: matchPreview.partner1._id,  // WHAT: Home team reference
        partner2Id: matchPreview.partner2._id,  // WHAT: Away team reference
        eventKind: 'match',
        ...hierarchyPayload,
        stats: EMPTY_MATCH_STATS,
      });

      if (!data.success) {
        throw new Error(data.error || 'Failed to create project');
      }
      const createdId = data.project?._id || data.projectId || '';
      setSuccess(`Match created successfully! ${matchPreview.eventName}`);
      
      // Redirect directly to the new Event Workspace (instead of losing context on the events list)
      setTimeout(() => {
        router.push(createdId ? `/admin/events/${createdId}` : '/admin/events');
      }, 1500);
      
    } catch (err: any) {
      setError(err.message || 'Failed to create match');
      console.error(err);
    } finally {
      setIsCreating(false);
    }
  };
  
  // WHAT: Reset match builder form
  const handleMatchReset = () => {
    setPartner1Id('');
    setPartner2Id('');
    setMatchDate('');
    setMatchPreview(null);
    setError('');
    setSuccess('');
  };
  
  // WHAT: Preview partner event
  // WHY: Show generated event before creating
  const handlePartnerEventPreview = () => {
    setError('');
    setSuccess('');
    setPartnerEventPreview(null);
    
    if (!partnerId || !eventName.trim() || !eventDate) {
      setError('Please select partner, enter event name, and choose a date');
      return;
    }
    
    const partner = partners.find(p => p._id === partnerId);
    
    if (!partner) {
      setError('Selected partner not found');
      return;
    }
    
    // WHAT: Collect hashtags from partner
    const allHashtags: string[] = [];
    const categorizedHashtags: { [key: string]: string[] } = {};
    
    if (partner.hashtags) {
      allHashtags.push(...partner.hashtags);
    }
    if (partner.categorizedHashtags) {
      Object.entries(partner.categorizedHashtags).forEach(([category, tags]) => {
        if (!categorizedHashtags[category]) {
          categorizedHashtags[category] = [];
        }
        categorizedHashtags[category].push(...tags);
      });
    }
    
    // WHAT: Collect Bitly links from partner
    const bitlyLinks = partner.bitlyLinks || [];
    
    setPartnerEventPreview({
      eventName: eventName.trim(),
      eventDate,
      hashtags: allHashtags,
      categorizedHashtags,
      bitlyLinks,
      partner,
    });
  };
  
  // WHAT: Create project from partner event
  // WHY: Save generated event to database
  const handlePartnerEventCreate = async () => {
    if (!partnerEventPreview) return;
    
    setIsCreating(true);
    setError('');
    setSuccess('');
    
    try {
      const hierarchyPayload = buildEventHierarchyPayload(partnerHierarchy, hierarchyOrgs);
      const data = await apiPost('/api/projects', {
        eventName: partnerEventPreview.eventName,
        eventDate: partnerEventPreview.eventDate,
        hashtags: partnerEventPreview.hashtags,
        categorizedHashtags: partnerEventPreview.categorizedHashtags,
        partner1Id: partnerEventPreview.partner._id,  // WHAT: Host partner reference
        ...hierarchyPayload,
        // Step 3 (PLAN.md): new events start empty instead of seeding synthetic 0s.
        stats: {},
      });

      if (!data.success) {
        throw new Error(data.error || 'Failed to create project');
      }
      const createdId = data.project?._id || data.projectId || '';
      setSuccess(`Event created successfully! ${partnerEventPreview.eventName}`);
      
      // Redirect directly to the new Event Workspace (instead of losing context on the events list)
      setTimeout(() => {
        router.push(createdId ? `/admin/events/${createdId}` : '/admin/events');
      }, 1500);
      
    } catch (err: any) {
      setError(err.message || 'Failed to create event');
      console.error(err);
    } finally {
      setIsCreating(false);
    }
  };
  
  // WHAT: Reset partner event form
  const handlePartnerEventReset = () => {
    setPartnerId('');
    setEventName('');
    setEventDate('');
    setPartnerEventPreview(null);
    setError('');
    setSuccess('');
  };

  return (
    <div className="page-container">
      <UnifiedAdminHeroWithSearch
        title="⚡ Quick Add"
        subtitle="Quickly create events: Sports Matches, Partner Events, or Suggested Fixtures"
        backLink="/admin/events"
      />
      
      {/* WHAT: Tab navigation for different quick add methods
       * WHY: Support partner-based creation methods */}
      <div className={styles.tabNavigation}>
        <button
          onClick={() => setActiveTab('partners')}
          className={`${styles.tabButton} ${activeTab === 'partners' ? styles.active : ''}`}
        >
          🤝 Sports Match
        </button>
        <button
          onClick={() => setActiveTab('partnerEvent')}
          className={`${styles.tabButton} ${activeTab === 'partnerEvent' ? styles.active : ''}`}
        >
          🎯 Partner Event
        </button>
        <button
          onClick={() => setActiveTab('suggested' as any)}
          className={`${styles.tabButton} ${activeTab === 'suggested' ? styles.active : ''}`}
        >
          ⚽ Suggested Fixtures
        </button>
      </div>

      
      {/* WHAT: Sports Match Tab Content
       * WHY: Partner-based event creation for sports matches */}
      {activeTab === 'partners' && (
        <>
          {/* Instructions */}
          <ColoredCard accentColor="var(--mm-success)" hoverable={false} className="mb-6 border-left-accent">
            <h3 className="section-subtitle mb-4">
              🤝 Sports Match Builder
            </h3>
            <p className="text-sm text-gray-600 mb-2">
              Create a sports match event by selecting two partners and a date.
            </p>
            <ul className="text-sm text-gray-600 list-disc-padded">
              <li className="mb-2"><strong>Partner 1 (Home):</strong> Provides emoji, location hashtags, and Bitly links</li>
              <li className="mb-2"><strong>Partner 2 (Away):</strong> Provides hashtags (excluding location)</li>
              <li><strong>Result:</strong> Event name format: [Emoji] Partner1 x Partner2</li>
            </ul>
          </ColoredCard>
          
          {/* Partner Selection Form */}
          <ColoredCard accentColor="var(--mm-chart-indigo)" hoverable={false} className="mb-6">
            <div className="form-group mb-4">
              <label htmlFor="partner1" className="form-label">
                Partner 1 (Home Team): *
              </label>
              <PartnerSelector
                selectedPartnerId={partner1Id}
                partners={partners}
                onChange={(id) => setPartner1Id(id || '')}
                placeholder="Search home team..."
                disabled={loadingPartners}
              />
            </div>
            
            <div className="form-group mb-4">
              <label htmlFor="partner2" className="form-label">
                Partner 2 (Away Team): *
              </label>
              <PartnerSelector
                selectedPartnerId={partner2Id}
                partners={partners}
                onChange={(id) => setPartner2Id(id || '')}
                placeholder="Search away team..."
                disabled={loadingPartners}
              />
            </div>
            
            <div className="form-group mb-4">
              <label htmlFor="matchDate" className="form-label">
                Match Date: *
              </label>
              <input
                id="matchDate"
                type="date"
                className="form-input"
                value={matchDate}
                onChange={(e) => setMatchDate(e.target.value)}
              />
            </div>

            <div className="form-group mb-4">
              <EventHierarchyPicker
                value={matchHierarchy}
                onChange={setMatchHierarchy}
                eventDate={matchDate}
                onLoadedOptions={(orgs) => setHierarchyOrgs(orgs)}
              />
            </div>
            
            <div className="flex gap-3">
              <button 
                onClick={handleMatchPreview}
                className="btn btn-small btn-primary"
                disabled={!partner1Id || !partner2Id || !matchDate || loadingPartners}
              >
                👀 Preview Match
              </button>
              {matchPreview && (
                <button 
                  onClick={handleMatchReset}
                  className="btn btn-small btn-secondary"
                >
                  Clear
                </button>
              )}
            </div>
          </ColoredCard>
          
          {/* Match Preview */}
          {matchPreview && (
            <ColoredCard accentColor="var(--mm-success)" hoverable={false} className="mb-6 border-left-accent">
              <h3 className="section-subtitle mb-4">
                👀 Match Preview:
              </h3>
              
              <div className="bg-gray-50 p-6 rounded-lg mb-6">
                <div className="mb-4 pb-4 border-bottom-default">
                  <strong className="block mb-2 text-gray-700">Event Name:</strong>
                  {/* WHAT: Match projects list layout with emoji and logos
                   * WHY: Show visual preview exactly as it will appear in projects list */}
                  <div className={styles.previewRow}>
                    {/* Standalone emoji */}
                    <span className={styles.previewEmoji}>
                      {matchPreview.partner1.showEmoji !== false ? matchPreview.partner1.emoji : ''}
                    </span>
                    
                    {/* Partner 1 (Home Team) logo */}
                    <LogoImage src={matchPreview.partner1.logoUrl} name={matchPreview.partner1.name} kind="club" className={styles.previewLogo} width={40} height={40} title={matchPreview.partner1.name} />
                    
                    {/* Event name */}
                    <span className={styles.previewEventName}>
                      {matchPreview.eventName}
                    </span>
                    
                    {/* Partner 2 (Away Team) logo */}
                    <LogoImage src={matchPreview.partner2.logoUrl} name={matchPreview.partner2.name} kind="club" className={styles.previewLogo} width={40} height={40} title={matchPreview.partner2.name} />
                  </div>
                </div>
                
                <div className="mb-4 pb-4 border-bottom-default">
                  <strong className="inline-block min-w-120 text-gray-700">Match Date:</strong>
                  <span className="text-gray-900">{matchPreview.eventDate}</span>
                </div>
                
                <div className="mb-4 pb-4 border-bottom-default">
                  <strong className="block mb-2 text-gray-700">Hashtags:</strong>
                  <div className="flex flex-wrap gap-2">
                    {matchPreview.hashtags.map((tag: string) => (
                      <span key={tag} className="hashtag-badge">
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
                
                {Object.keys(matchPreview.categorizedHashtags).length > 0 && (
                  <div className="mb-4 pb-4 border-bottom-default">
                    <strong className="block mb-2 text-gray-700">Categorized Hashtags:</strong>
                    {Object.entries(matchPreview.categorizedHashtags).map(([category, tags]: [string, any]) => (
                      <div key={category} className="mb-2">
                        <span className="text-sm font-semibold text-gray-600">{category}:</span>
                        <div className="flex flex-wrap gap-2 mt-1">
                          {tags.map((tag: string) => (
                            <span key={`${category}-${tag}`} className="hashtag-badge">
                              {category}:{tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                
                {matchPreview.bitlyLinks && matchPreview.bitlyLinks.length > 0 && (
                  <div className="mb-4 pb-4 border-bottom-default">
                    <strong className="block mb-2 text-gray-700">Bitly Links (from {matchPreview.partner1.name}):</strong>
                    <div className="flex flex-col gap-1">
                      {matchPreview.bitlyLinks.map((link: any) => (
                        <a
                          key={link._id}
                          href={`https://${link.bitlink}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-info"
                        >
                          {link.bitlink} - {link.title}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
                
                <div className="pt-4 border-top-default">
                  <h4 className="mb-3 text-base font-semibold text-gray-900">
                    Match Details:
                  </h4>
                  <ul className="list-none p-0 m-0">
                    <li className="mb-2 text-sm text-gray-600">
                      <strong>Home Team:</strong> {matchPreview.partner1.showEmoji !== false ? matchPreview.partner1.emoji : ''} {matchPreview.partner1.name}
                    </li>
                    <li className="mb-2 text-sm text-gray-600">
                      <strong>Away Team:</strong> {matchPreview.partner2.showEmoji !== false ? matchPreview.partner2.emoji : ''} {matchPreview.partner2.name}
                    </li>
                  </ul>
                </div>
              </div>

              <button 
                onClick={handleMatchCreate}
                className="btn btn-small btn-success"
                disabled={isCreating}
              >
                {isCreating ? 'Creating...' : '✅ Create Match Event'}
              </button>
            </ColoredCard>
          )}
        </>
      )}
      
      {/* WHAT: Partner Event Tab Content
       * WHY: Simple single-partner event creation for non-match events */}
      {activeTab === 'partnerEvent' && (
        <>
          {/* Instructions */}
          <ColoredCard accentColor="var(--mm-warning)" hoverable={false} className="mb-6 border-left-accent">
            <h3 className="section-subtitle mb-4">
              🎯 Single-Partner Event Builder
            </h3>
            <p className="text-sm text-gray-600 mb-2">
              Create an event hosted by a single partner (tournament day, fan zone, concert, festival, or brand activation).
            </p>
            <ul className="text-sm text-gray-600 list-disc-padded">
              <li className="mb-2"><strong>Partner (Host / Club / Venue):</strong> The partner hosting the event (distinct from the Governing Federation and Commercial Sponsors)</li>
              <li className="mb-2"><strong>Competition, Federation &amp; Sponsors:</strong> Select a Competition to auto-fill Governing Federation, Season, and default Commercial Sponsors (e.g. MOL, Tippmix)</li>
              <li><strong>Inherits:</strong> Hashtags and Bitly links from the selected partner</li>
            </ul>
          </ColoredCard>
          
          {/* Partner Event Form */}
          <ColoredCard accentColor="var(--mm-chart-indigo)" hoverable={false} className="mb-6">
            <div className="form-group mb-4">
              <label htmlFor="partnerEventPartner" className="form-label">
                Partner (Host / Club / Venue): *
              </label>
              <PartnerSelector
                selectedPartnerId={partnerId}
                partners={partners}
                onChange={(id) => setPartnerId(id || '')}
                placeholder="Search partner..."
                disabled={loadingPartners}
              />
            </div>
            
            <div className="form-group mb-4">
              <label htmlFor="partnerEventName" className="form-label">
                Event Name: *
              </label>
              <input
                id="partnerEventName"
                type="text"
                className="form-input"
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                placeholder="e.g., Women's EHF EURO 2026 Katowice - 05 December"
              />
            </div>
            
            <div className="form-group mb-4">
              <label htmlFor="partnerEventDate" className="form-label">
                Event Date: *
              </label>
              <input
                id="partnerEventDate"
                type="date"
                className="form-input"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
              />
            </div>

            <div className="form-group mb-4">
              <EventHierarchyPicker
                value={partnerHierarchy}
                onChange={setPartnerHierarchy}
                eventDate={eventDate}
                onLoadedOptions={(orgs) => setHierarchyOrgs(orgs)}
              />
            </div>
            
            <div className="flex gap-3">
              <button 
                onClick={handlePartnerEventPreview}
                className="btn btn-small btn-primary"
                disabled={!partnerId || !eventName.trim() || !eventDate || loadingPartners}
              >
                👀 Preview Event
              </button>
              {partnerEventPreview && (
                <button 
                  onClick={handlePartnerEventReset}
                  className="btn btn-small btn-secondary"
                >
                  Clear
                </button>
              )}
            </div>
          </ColoredCard>
          
          {/* Partner Event Preview */}
          {partnerEventPreview && (
            <ColoredCard accentColor="var(--mm-success)" hoverable={false} className="mb-6 border-left-accent">
              <h3 className="section-subtitle mb-4">
                👀 Event Preview:
              </h3>
              
              <div className="bg-gray-50 p-6 rounded-lg mb-6">
                <div className="mb-4 pb-4 border-bottom-default">
                  <strong className="block mb-2 text-gray-700">Event Name:</strong>
                  {/* WHAT: Event display with partner emoji and logo */}
                  <div className={styles.previewRow}>
                    {/* Partner emoji */}
                    <span className={styles.previewEmoji}>
                      {partnerEventPreview.partner.emoji}
                    </span>
                    
                    {/* Partner logo */}
                    <LogoImage src={partnerEventPreview.partner.logoUrl} name={partnerEventPreview.partner.name} className={styles.previewLogo} width={40} height={40} title={partnerEventPreview.partner.name} />
                    
                    {/* Event name */}
                    <span className={styles.previewEventName}>
                      {partnerEventPreview.eventName}
                    </span>
                  </div>
                </div>
                
                <div className="mb-4 pb-4 border-bottom-default">
                  <strong className="inline-block min-w-120 text-gray-700">Event Date:</strong>
                  <span className="text-gray-900">{partnerEventPreview.eventDate}</span>
                </div>
                
                {partnerEventPreview.hashtags.length > 0 && (
                  <div className="mb-4 pb-4 border-bottom-default">
                    <strong className="block mb-2 text-gray-700">Hashtags (from {partnerEventPreview.partner.name}):</strong>
                    <div className="flex flex-wrap gap-2">
                      {partnerEventPreview.hashtags.map((tag: string) => (
                        <span key={tag} className="hashtag-badge">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                
                {Object.keys(partnerEventPreview.categorizedHashtags).length > 0 && (
                  <div className="mb-4 pb-4 border-bottom-default">
                    <strong className="block mb-2 text-gray-700">Categorized Hashtags:</strong>
                    {Object.entries(partnerEventPreview.categorizedHashtags).map(([category, tags]: [string, any]) => (
                      <div key={category} className="mb-2">
                        <span className="text-sm font-semibold text-gray-600">{category}:</span>
                        <div className="flex flex-wrap gap-2 mt-1">
                          {tags.map((tag: string) => (
                            <span key={`${category}-${tag}`} className="hashtag-badge">
                              {category}:{tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                
                {partnerEventPreview.bitlyLinks && partnerEventPreview.bitlyLinks.length > 0 && (
                  <div className="mb-4 pb-4 border-bottom-default">
                    <strong className="block mb-2 text-gray-700">Bitly Links (from {partnerEventPreview.partner.name}):</strong>
                    <div className="flex flex-col gap-1">
                      {partnerEventPreview.bitlyLinks.map((link: any) => (
                        <a
                          key={link._id}
                          href={`https://${link.bitlink}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-info"
                        >
                          {link.bitlink} - {link.title}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
                
                <div className="pt-4 border-top-default">
                  <h4 className="mb-3 text-base font-semibold text-gray-900">
                    Event Details:
                  </h4>
                  <ul className="list-none p-0 m-0">
                    <li className="mb-2 text-sm text-gray-600">
                      <strong>Organizer:</strong> {partnerEventPreview.partner.emoji} {partnerEventPreview.partner.name}
                    </li>
                  </ul>
                </div>
              </div>

              <button 
                onClick={handlePartnerEventCreate}
                className="btn btn-small btn-success"
                disabled={isCreating}
              >
                {isCreating ? 'Creating...' : '✅ Create Event'}
              </button>
            </ColoredCard>
          )}
        </>
      )}
      
      {/* Suggested Fixtures Tab Content */}
      {activeTab === 'suggested' && (
        <>
          <ColoredCard accentColor="var(--mm-warning)" hoverable={false} className="mb-6 border-left-accent">
            <h3 className="section-subtitle mb-4">⚽ Suggested Fixtures</h3>
            <p className="text-sm text-gray-600 mb-2">Select a home partner to see upcoming fixtures from TheSportsDB. Create draft events in one click.</p>
            <ul className="text-sm text-gray-600 list-disc-padded">
              <li className="mb-2">Requires the home team to exist in partners.</li>
              <li className="mb-2">Opponent will be created as draft partner if missing (when allowed).</li>
              <li>Fixtures are cached locally and refreshed via admin sync.</li>
            </ul>
          </ColoredCard>

          <ColoredCard accentColor="var(--mm-chart-indigo)" hoverable={false} className="mb-6">
            <div className="form-group mb-4">
              <label className="form-label">Home Partner:</label>
              <PartnerSelector
                selectedPartnerId={suggestHomePartnerId}
                partners={partners}
                onChange={(id) => {
                  setSuggestHomePartnerId(id || '');
                  setSuggestFixtures([]);
                }}
                placeholder="Search home team..."
                disabled={loadingPartners}
              />
            </div>

            <div className="flex gap-3">
              <button
                className="btn btn-small btn-primary"
                disabled={!suggestHomePartnerId || loadingPartners}
                onClick={async () => {
                  setError(''); setSuccess(''); setLoadingFixtures(true);
                  try {
                    const partner = partners.find(p => p._id === suggestHomePartnerId);
                    const teamId = partner?.sportsDb?.teamId;
                    const res = await fetch(`/api/sports-db/fixtures?partnerId=${encodeURIComponent(suggestHomePartnerId)}&homeOnly=true&status=Not%20Started&limit=25`);
                    const data = await res.json();
                    if (data.success) setSuggestFixtures(data.fixtures);
                    else setError(data.error || 'Failed to load fixtures');
                  } catch (e) {
                    setError('Failed to load fixtures');
                  } finally {
                    setLoadingFixtures(false);
                  }
                }}
              >
                🔄 Load Fixtures
              </button>
              {suggestFixtures.length > 0 && (
                <button className="btn btn-small btn-secondary" onClick={() => setSuggestFixtures([])}>Clear</button>
              )}
            </div>
          </ColoredCard>

          {loadingFixtures && (
            <ColoredCard accentColor="var(--mm-color-primary-500)" hoverable={false} className="mb-6">
              <p className="m-0 text-sm text-gray-600">Loading fixtures…</p>
            </ColoredCard>
          )}

          {suggestFixtures.length > 0 && (
            <ColoredCard accentColor="var(--mm-success)" hoverable={false} className="mb-6 border-left-accent">
              <h3 className="section-subtitle mb-4">Upcoming Fixtures</h3>
              <div className="flex flex-col gap-3">
                {suggestFixtures.map((fx: any) => (
                  <div key={fx.eventId} className="flex items-center justify-between p-3 rounded-md border bg-white">
                    <div className="flex items-center gap-3">
                      <span className="text-gray-700 text-sm">{fx.date}</span>
                      <span className="text-gray-900 font-medium">{fx.homeTeam?.name || 'Home'} x {fx.awayTeam?.name || 'Away'}</span>
                      {fx.leagueName && (
                        <span className="text-xs text-gray-500">{fx.leagueName}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        className="btn btn-small btn-success"
                        onClick={async () => {
                          setIsCreating(true); setError(''); setSuccess('');
                          try {
                            const resp = await apiPost('/api/sports-db/fixtures/draft', { eventId: fx.eventId });
                            if (!resp.success) throw new Error(resp.error || 'Failed');
                            setSuccess('Draft event created');
                            setTimeout(() => { router.push('/admin/events'); }, 1200);
                          } catch (e: any) {
                            setError(e.message || 'Failed to create draft');
                          } finally {
                            setIsCreating(false);
                          }
                        }}
                      >
                        ✅ Create Draft
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </ColoredCard>
          )}
        </>
      )}

      {/* Error and Success Messages (shared across tabs) */}
      {error && (
        <ColoredCard accentColor="var(--mm-color-error-500)" hoverable={false} className="mb-6 error-box">
          <p className="m-0 font-medium text-error">❌ {error}</p>
        </ColoredCard>
      )}

      {success && (
        <ColoredCard accentColor="var(--mm-color-success-500)" hoverable={false} className="mb-6 success-box">
          <p className="m-0 font-medium text-success">✅ {success}</p>
        </ColoredCard>
      )}
    </div>
  );
}
