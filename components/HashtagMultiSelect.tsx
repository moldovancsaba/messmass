'use client';

import React, { useState, useEffect } from 'react';
import { ChoiceChip } from '@sovereignsquad/gds-core/client';
import ColoredHashtagBubble from './ColoredHashtagBubble';
import styles from './HashtagMultiSelect.module.css';

// WHAT: ChoiceChipProps doesn't declare the native <button> attributes Badge forwards
// once it renders with onClick (component="button" internally) -- `disabled` is a real,
// runtime-forwarded prop (Mantine's Badge is polymorphic), just not typed on GDS's
// ChoiceChip wrapper. Cast once here rather than reaching for `any` at the call site.
const SelectableChoiceChip = ChoiceChip as React.ComponentType<
  React.ComponentProps<typeof ChoiceChip> & { disabled?: boolean }
>;

interface HashtagItem {
  hashtag: string;
  slug: string;
  /** Events carrying the hashtag. */
  count: number;
  /** Photos Fanmass tagged with it (drive and Camera photos), when the list includes photo hashtags. */
  photos?: number;
}

/**
 * HashtagMultiSelect Component
 * 
 * What: Pure hashtag selection UI component without action buttons.
 * Why: Apply Filter action moved to admin filter page actions row to centralize
 *      all filter controls (Apply, Share, Export) in one location for better UX.
 *      This component now focuses solely on hashtag selection and preview.
 */
interface HashtagMultiSelectProps {
  hashtags: HashtagItem[];
  selectedHashtags: string[];
  onSelectionChange: (selected: string[]) => void;
  disabled?: boolean;
  showPreview?: boolean;
  className?: string;
  isLoading?: boolean;
  totalHashtags?: number; // Total count from server pagination (if available)
}

interface MatchPreview {
  count: number;
  photos: number;
}

export default function HashtagMultiSelect({
  hashtags,
  selectedHashtags,
  onSelectionChange,
  disabled = false,
  showPreview = true,
  className = '',
  isLoading = false,
  totalHashtags
}: HashtagMultiSelectProps) {
  const [matchPreview, setMatchPreview] = useState<MatchPreview | null>(null);

  // Function to preview match count for selected hashtags
  const previewMatches = async (tags: string[]) => {
    if (tags.length === 0) {
      setMatchPreview(null);
      return;
    }
    
    try {
      const tagsParam = tags.join(',');
      const response = await fetch(`/api/hashtags/filter?tags=${encodeURIComponent(tagsParam)}`);
      const data = await response.json();
      
      if (data.success) {
        setMatchPreview({ count: data.filter.matchCount, photos: data.filter.photoCount ?? 0 });
      } else {
        setMatchPreview({ count: 0, photos: 0 });
      }
    } catch (error) {
      console.error('Failed to preview matches:', error);
      setMatchPreview({ count: 0, photos: 0 });
    }
  };

  // Preview matches when selection changes (debounced)
  useEffect(() => {
    if (showPreview) {
      setMatchPreview(null); // the last count belongs to other hashtags
      const timeoutId = setTimeout(() => {
        previewMatches(selectedHashtags);
      }, 300);
      
      return () => clearTimeout(timeoutId);
    }
  }, [selectedHashtags, showPreview]);

  // Handle individual hashtag toggle
  const handleHashtagToggle = (hashtag: string) => {
    if (disabled) return;
    
    const newSelection = selectedHashtags.includes(hashtag)
      ? selectedHashtags.filter(tag => tag !== hashtag)
      : [...selectedHashtags, hashtag];
    
    onSelectionChange(newSelection);
  };

  // Handle clear all
  const handleClearAll = () => {
    if (disabled) return;
    onSelectionChange([]);
  };

  // Handle select all (limit to reasonable amount)
  const handleSelectAll = () => {
    if (disabled) return;
    const allHashtags = hashtags.slice(0, 10).map(item => item.hashtag); // Limit to first 10
    onSelectionChange(allHashtags);
  };

  // Sort hashtags by usage count (descending) then alphabetically
  const sortedHashtags = [...hashtags].sort((a, b) => {
    const usage = (item: HashtagItem) => item.count + (item.photos ?? 0);
    if (usage(a) !== usage(b)) {
      return usage(b) - usage(a);
    }
    return a.hashtag.localeCompare(b.hashtag);
  });

  return (
    <div className={`hashtag-multi-select ${className}`}>
      {/* Preview Results - Only show if we have selections */}
      {showPreview && selectedHashtags.length > 0 && (
        <div className={styles.previewContainer}>
          <div className={`${styles.previewBox} ${!matchPreview || matchPreview.count + matchPreview.photos > 0 ? styles.success : styles.error}`}>
            {matchPreview ? (
              <>
                📊 {matchPreview.count} event{matchPreview.count !== 1 ? 's' : ''}
                {matchPreview.photos > 0 ? ` and ${matchPreview.photos} photo${matchPreview.photos !== 1 ? 's' : ''}` : ''} match your filter
              </>
            ) : 'Counting events…'}
          </div>
        </div>
      )}

      {/* Selected Hashtags Display */}
      {selectedHashtags.length > 0 && (
        <div className={styles.selectedContainer}>
          <div className={styles.selectedTitle}>
            Selected Filters ({selectedHashtags.length}):
          </div>
          <div className={styles.selectedTags}>
            {selectedHashtags.map((hashtag, index) => (
              <div key={hashtag} className={styles.selectedTag}>
                {index > 0 && (
                  <span className={styles.andSeparator}>
                    AND
                  </span>
                )}
                <ColoredHashtagBubble
                  hashtag={hashtag}
                  customStyle={{
                    fontSize: '1rem',
                    fontWeight: '600'
                  }}
                  removable={!disabled}
                  onRemove={() => handleHashtagToggle(hashtag)}
                  interactive={true}
                  onClick={() => handleHashtagToggle(hashtag)}
                  ariaLabel={`Remove ${hashtag} filter`}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hashtag Selection Grid */}
      <div className={styles.selectionSection}>
        <div className={styles.sectionHeader}>
          <h4 className={styles.sectionTitle}>
            {/* WHAT: Show total available hashtags from server if provided, otherwise show current page count
             * WHY: Consistent with "Showing X of Y" pattern across admin pages */}
            Available Hashtags ({totalHashtags != null ? totalHashtags : hashtags.length})
          </h4>
          <div className={styles.actionButtons}>
            <button
              onClick={handleSelectAll}
              disabled={disabled || hashtags.length === 0}
              className="btn btn-small btn-secondary"
            >
              Select All
            </button>
            <button
              onClick={handleClearAll}
              disabled={disabled || selectedHashtags.length === 0}
              className="btn btn-small btn-danger"
            >
              Clear All
            </button>
          </div>
        </div>

        {/* Hashtags Grid */}
        {(() => {
          // Group hashtags by category vs traditional
          const traditionalHashtags = sortedHashtags.filter(item => !item.hashtag.includes(':'));
          const categorizedHashtags = sortedHashtags.filter(item => item.hashtag.includes(':'));
          
          // Group categorized hashtags by category
          const categorizedByCategory = categorizedHashtags.reduce((acc, item) => {
            const [category] = item.hashtag.split(':');
            if (!acc[category]) acc[category] = [];
            acc[category].push(item);
            return acc;
          }, {} as Record<string, typeof sortedHashtags>);
          
          const renderHashtagGridItem = (item: HashtagItem) => {
            const isSelected = selectedHashtags.includes(item.hashtag);
            return (
              <SelectableChoiceChip
                key={item.hashtag}
                active={isSelected}
                onClick={() => handleHashtagToggle(item.hashtag)}
                disabled={disabled}
                className={`${styles.hashtagItem} ${disabled ? styles.disabled : ''}`}
                aria-label={`${item.hashtag}, ${item.count} event${item.count === 1 ? '' : 's'}${item.photos ? `, ${item.photos} photo${item.photos === 1 ? '' : 's'}` : ''}${isSelected ? ', selected' : ''}`}
                label={
                  <span className={styles.hashtagContent}>
                    <ColoredHashtagBubble
                      hashtag={item.hashtag}
                      small
                      customStyle={{
                        fontSize: '0.875rem',
                        fontWeight: '500'
                      }}
                    />
                    <span className={styles.countBadge} title="Events">
                      {item.count}
                    </span>
                    {item.photos ? (
                      <span className={styles.countBadge} title="Photos tagged by Fanmass">
                        📷 {item.photos}
                      </span>
                    ) : null}
                  </span>
                }
              />
            );
          };

          return (
            <div>
              {/* Traditional Hashtags */}
              {traditionalHashtags.length > 0 && (
                <div className={styles.categorySection}>
                  <h5 className={styles.categoryTitle}>
                    🏷️ General Hashtags ({traditionalHashtags.length})
                  </h5>
                  <div className={styles.hashtagsGrid}>
                    {traditionalHashtags.map(renderHashtagGridItem)}
                  </div>
                </div>
              )}

              {/* Categorized Hashtags */}
              {Object.entries(categorizedByCategory).map(([category, categoryHashtags]) => (
                <div key={category} className={styles.categorySection}>
                  <h5 className={styles.categoryTitle}>
                    📂 {category.charAt(0).toUpperCase() + category.slice(1)} Category ({categoryHashtags.length})
                  </h5>
                  <div className={styles.hashtagsGrid}>
                    {categoryHashtags.map(renderHashtagGridItem)}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </div>

      {/* No hashtags available message */}
      {hashtags.length === 0 && (
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>🏷️</div>
          <div className={styles.emptyTitle}>
            {isLoading ? 'Loading hashtags…' : 'No hashtags found'}
          </div>
          <div className={styles.emptySubtitle}>
            {isLoading ? 'One moment.' : 'Try another word in the search field.'}
          </div>
        </div>
      )}
    </div>
  );
}
