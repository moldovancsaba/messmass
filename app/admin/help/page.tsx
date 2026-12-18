'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import UnifiedAdminHeroWithSearch from '@/components/UnifiedAdminHeroWithSearch';
import styles from './page.module.css';
import type { UserRole } from '@/lib/users';

/* What: Admin help page displaying the current workspace model with role-aware guidance
   Why: Keep in-product guidance aligned with the active admin IA and workflow patterns */

export default function HelpPage() {
  const [userRole, setUserRole] = useState<UserRole | undefined>(undefined);
  const [userName, setUserName] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const response = await fetch('/api/admin/auth', { cache: 'no-store' });
        if (response.ok) {
          const data = await response.json();
          if (data.user) {
            setUserRole(data.user.role as UserRole);
            setUserName(data.user.name || data.user.email);
          }
        }
      } catch (error) {
        console.error('Failed to fetch user:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchUser();
  }, []);

  return (
    <div className="page-container">
      <UnifiedAdminHeroWithSearch
        title="📖 Help"
        subtitle="How to use the {messmass} admin workspace, reporting workspace, and analytics workspace"
        backLink="/admin"
      />
      <div className={styles.content}>
        {!loading && userRole === 'guest' && (
          <div className={styles.guestBox}>
            <h2 className={styles.guestHeading}>👋 Welcome, {userName}!</h2>
            <p className={styles.guestText}>
              You&apos;re currently logged in as a <strong>Guest</strong>. Guest access is
              intentionally limited to the help surface so you can understand the product map
              before higher-permission work is enabled.
            </p>
            <p className={styles.guestText}>
              <strong>🔒 Limited Access:</strong> To work with Events, Partners,
              Reporting, Analytics, or Organizations, ask a superadmin to upgrade your role.
            </p>
            <div className={styles.guestInnerBox}>
              <p className={styles.guestInnerHeading}>⬆️ Current role ladder:</p>
              <ol className={styles.guestList}>
                <li>Contact a <strong>Superadmin</strong> in your organization.</li>
                <li>
                  Provide your email:{' '}
                  <strong>{userName.includes('@') ? userName : 'Check with admin'}</strong>
                </li>
                <li>
                  Request the role that matches your workflow:
                  <ul className={styles.guestNestedList}>
                    <li>
                      <strong>User:</strong> Events, Partners, Organizations, and day-to-day
                      entity management
                    </li>
                    <li>
                      <strong>Admin:</strong> User access plus Reporting Workspace, Intelligence
                      (AI Analytics &amp; Proof Review), Directory &amp; Assets (Competitions,
                      Club Logos, Brand Logos), Metrics &amp; Fields, and Stats Recorder Layouts
                    </li>
                    <li>
                      <strong>Superadmin:</strong> Full system access, user management, and
                      system administration
                    </li>
                  </ul>
                </li>
              </ol>
            </div>
          </div>
        )}

        <nav className={styles.toc}>
          <h2>Table of Contents</h2>
          <ul>
            <li><a href="#tutorials">Tutorials</a></li>
            <li><a href="#workspace-map">Workspace Map</a></li>
            <li><a href="#core-workflows">Core Workflows</a></li>
            <li><a href="#reporting-workspace">Reporting Workspace</a></li>
            <li><a href="#analytics-workspace">Analytics Workspace</a></li>
            <li><a href="#sharing-export">Sharing and Export</a></li>
            <li><a href="#organizations">Organizations</a></li>
            <li><a href="#troubleshooting">Troubleshooting</a></li>
          </ul>
        </nav>

        <section id="workspace-map" className={styles.section}>
          <h2>🧭 Workspace Map</h2>

          <h3>Start from Admin Workspace</h3>
          <p>
            <code>/admin</code> is the single command center for authenticated users. Use it
            to enter the product by job, not by old internal route names.
          </p>
          <ul>
            <li>
              <strong>Operations:</strong>{' '}
              <Link href="/admin/help/guides/events">Events</Link> (<code>/admin/events</code>),{' '}
              <Link href="/admin/help/guides/events#use-case-1-create-a-sports-match">Quick Add</Link> (<code>/admin/quick-add</code>),{' '}
              <Link href="/admin/help/guides/organisations">Partner Activation</Link> (<code>/admin/analytics/sponsorship/activation</code>),{' '}
              <Link href="/admin/help/guides/getting-started">Messages</Link> (<code>/admin/messages</code>)
            </li>
            <li>
              <strong>Directory &amp; Assets:</strong>{' '}
              <Link href="/admin/help/guides/partners">Partners</Link> (<code>/admin/partners</code>),{' '}
              <Link href="/admin/help/guides/events">Matchup Assignments</Link> (<code>/admin/project-partners</code>),{' '}
              <Link href="/admin/help/guides/brand-and-club-logos#use-case-5-audit--update-club-national-team--federation-logos">Club Clusters</Link> (<code>/admin/club-clusters</code>),{' '}
              <Link href="/admin/help/guides/organisations">Organizations</Link> (<code>/admin/organizations</code>),{' '}
              <Link href="/admin/help/guides/organisations#use-case-2-manage-competitions--season-editions">Competitions</Link> (<code>/admin/competitions</code>),{' '}
              <Link href="/admin/help/guides/brand-and-club-logos">Club Logos</Link> (<code>/admin/club-logos</code>),{' '}
              <Link href="/admin/help/guides/brand-and-club-logos">Brand Logos</Link> (<code>/admin/brand-assets</code>)
            </li>
            <li>
              <strong>Reporting:</strong>{' '}
              <Link href="/admin/help/guides/reports">Reporting Workspace</Link> (<code>/admin/reports</code>),{' '}
              <Link href="/admin/help/guides/reports#use-case-3-customize-a-reports-layout-blocks-and-theme">Report Builder</Link> (<code>/admin/visualization</code>),{' '}
              <Link href="/admin/help/guides/report-themes">Report Themes</Link> (<code>/admin/styles</code>),{' '}
              <Link href="/admin/help/guides/reports#use-case-3-customize-a-reports-layout-blocks-and-theme">Report Preview</Link> (<code>/admin/report-preview</code>),{' '}
              <Link href="/admin/help/guides/charts-formulas">Charts &amp; KPI Formulas</Link> (<code>/admin/charts</code>),{' '}
              <Link href="/admin/help/guides/content-library">Content Library</Link> (<code>/admin/content-library</code>),{' '}
              <Link href="/admin/help/guides/reports#use-case-4-use-the-global-report">Global Report</Link> (<code>/admin/global/reports</code>)
            </li>
            <li>
              <strong>Data &amp; Tagging:</strong>{' '}
              <Link href="/admin/help/guides/variables-kyc">Metrics &amp; Fields</Link> (<code>/admin/kyc</code>),{' '}
              <Link href="/admin/help/guides/clicker-sets">Stats Recorder Layouts</Link> (<code>/admin/clicker-manager</code>),{' '}
              <Link href="/admin/help/guides/hashtags-filters">Filters, Hashtags &amp; Categories</Link> (<code>/admin/filter</code>, <code>/admin/hashtags</code>, <code>/admin/categories</code>),{' '}
              <Link href="/admin/help/guides/bitly">Bitly Links</Link> (<code>/admin/bitly</code>)
            </li>
            <li>
              <strong>Intelligence:</strong>{' '}
              <Link href="/admin/help/guides/organisations">Analytics Hub &amp; Sponsorship Hub</Link> (<code>/admin/analytics</code>),{' '}
              <Link href="/admin/help/guides/fanmass">AI Analytics</Link> (<code>/admin/analytics/ai</code>),{' '}
              <Link href="/admin/help/guides/fanmass#use-case-5-review-and-confirm-brand--club-proofs-at-high-speed">Fanmass Proof Review</Link> (<code>/admin/fanmass-evidence</code>)
            </li>
            <li>
              <strong>System:</strong>{' '}
              <Link href="/admin/help/guides/authentication-sso">Users &amp; Roles</Link> (<code>/admin/users</code>),{' '}
              <Link href="/admin/help/guides/getting-started">Main Page &amp; Cache</Link> (<code>/admin/mainpage</code>, <code>/admin/cache</code>),{' '}
              <Link href="/admin/help/guides">All User Guides</Link> (<code>/admin/help/guides</code>)
            </li>
          </ul>

          <h3>Canonical Workspace Rules</h3>
          <ul>
            <li>
              Use <code>/admin/reports</code> when you are changing how reports are built,
              themed, populated, or exported.
            </li>
            <li>
              Use <code>/admin/analytics</code> when you are reviewing performance, proof,
              trends, or executive summaries.
            </li>
            <li>
              Use <code>/admin/events</code>, <code>/admin/partners</code>, and{' '}
              <code>/admin/organizations</code> when you are managing entities and their setup.
            </li>
            <li>
              Legacy routes like <code>/admin/dashboard</code> and <code>/admin/insights</code>{' '}
              now redirect into the canonical workspace model.
            </li>
          </ul>
        </section>

        <section id="tutorials" className={styles.section}>
          <h2>📚 Tutorials</h2>

          <h3>Step-by-step guides</h3>
          <p>
            Task-oriented tutorials for creating and managing every core object, and for
            connecting messmass to the apps it works with. Read them online here — the same
            text is version-controlled in the repository under <code>docs/guides/</code>.
          </p>
          <p>
            <Link href="/admin/help/guides"><strong>📖 Open the user guides →</strong></Link>
          </p>

          <h3>Core objects &amp; daily use cases</h3>
          <ul>
            <li><Link href="/admin/help/guides/getting-started"><strong>Getting Started</strong></Link>: workspace map, roles, and login</li>
            <li><Link href="/admin/help/guides/organisations"><strong>Organisations, Competitions &amp; Sponsors</strong></Link>: federations, sponsors, editions, period reports, and sponsor pass-through — <code>/admin/organizations</code>, <code>/admin/competitions</code></li>
            <li><Link href="/admin/help/guides/partners"><strong>Partners</strong></Link>: teams, clubs, venues, and hosts — <code>/admin/partners</code></li>
            <li><Link href="/admin/help/guides/events"><strong>Events (Create, Edit Date &amp; Hierarchy)</strong></Link>: create matches/events, change dates, manage sponsors &amp; slugs — <code>/admin/events</code>, <code>/admin/quick-add</code></li>
            <li><Link href="/admin/help/guides/collecting-data"><strong>Collecting event data</strong></Link>: Matchday Stats Recorder (Clicker, Manual &amp; Builder modes) — <code>/edit/[event-slug]</code></li>
            <li><Link href="/admin/help/guides/reports"><strong>Building &amp; exporting reports</strong></Link>: Classic &amp; AI reports, unified PDF/CSV export, optional AI switcher — <code>/admin/reports</code></li>
            <li><Link href="/admin/help/guides/report-themes"><strong>Report themes &amp; styles</strong></Link>: colours and fonts — <code>/admin/styles</code></li>
            <li><Link href="/admin/help/guides/report-variants"><strong>Report variants</strong></Link>: time-scoped, publishable report versions</li>
            <li><Link href="/admin/help/guides/sharing-access"><strong>Sharing &amp; access</strong></Link>: links, page passwords, sponsor pass-through, and edit-link security</li>
            <li><Link href="/admin/help/guides/brand-and-club-logos"><strong>Brand Logos &amp; Club Logos</strong></Link>: separate registries, SVG/Pixel/Missing filters, merges, and reclassification — <code>/admin/brand-assets</code>, <code>/admin/club-logos</code></li>
          </ul>

          <h3>Building blocks</h3>
          <ul>
            <li><Link href="/admin/help/guides/variables-kyc"><strong>Metrics &amp; Fields (KYC)</strong></Link>: the single source of truth for every stat — <code>/admin/kyc</code></li>
            <li><Link href="/admin/help/guides/clicker-sets"><strong>Stats Recorder Layouts</strong></Link>: the live capture layout — <code>/admin/clicker-manager</code></li>
            <li><Link href="/admin/help/guides/charts-formulas"><strong>Charts &amp; KPI formulas</strong></Link>: chart types and the <code>[variable]</code> language — <code>/admin/charts</code></li>
            <li><Link href="/admin/help/guides/content-library"><strong>Content Library</strong></Link>: reusable image/text assets — <code>/admin/content-library</code></li>
            <li><Link href="/admin/help/guides/hashtags-filters"><strong>Hashtags &amp; filters</strong></Link>: tagging and cross-event filter reports — <code>/admin/hashtags</code>, <code>/admin/filter</code></li>
          </ul>

          <h3>Integrations &amp; AI Photo Intelligence</h3>
          <ul>
            <li><Link href="/admin/help/guides/fanmass"><strong>Fanmass &amp; AI Analytics</strong></Link>: upload <code>.zip</code> photo packages &amp; Drive folders, monitor live worker, and review proofs at 100/page — <code>/admin/analytics/ai</code>, <code>/admin/fanmass-evidence</code></li>
            <li><Link href="/admin/help/guides/camera-app"><strong>Camera app</strong></Link>: provisioning orgs/partners/events into the selfie-capture app</li>
            <li><Link href="/admin/help/guides/bitly"><strong>Bitly</strong></Link>: stored short-link click numbers attributed to events/partners — <code>/admin/bitly</code></li>
            <li><Link href="/admin/help/guides/sport-databases"><strong>Sport databases</strong></Link>: Football-Data.org, API-Football, and TheSportsDB enrichment</li>
            <li><Link href="/admin/help/guides/google-sheets"><strong>Google Sheets</strong></Link>: managing a partner&apos;s events from a spreadsheet</li>
            <li><Link href="/admin/help/guides/authentication-sso"><strong>Authentication &amp; SSO</strong></Link>: sign-in, roles, SSO, and API keys</li>
          </ul>
        </section>

        <section id="core-workflows" className={styles.section}>
          <h2>⚙️ Core Workflows</h2>

          <h3>Event Setup, Editing Dates &amp; Photo Uploads</h3>
          <ol>
            <li>Create new matches via <strong>Quick Add</strong> (<code>/admin/quick-add</code>) or <strong>Create Event</strong> on <code>/admin/events</code>; picking a <strong>Competition / League</strong> auto-fills federation, gender, season, and default sponsors.</li>
            <li>To modify an event&apos;s <strong>Event Date</strong>, matchup, hierarchy, theme, template, or optional <strong>Share AI Report</strong> switcher, open the full-page editor at <code>/admin/events/[id]/edit</code> (<strong>Setup &amp; Edit</strong> tab) and click <strong>Save Changes</strong>.</li>
            <li>To upload a <code>.zip</code> photo package or connect a Google Drive folder for Fanmass AI analysis, scroll to <strong>Photos for Fanmass analysis</strong> on <code>/admin/events/[id]/edit</code>.</li>
          </ol>

          <h3>Live Event Tracking</h3>
          <p>
            Use the Matchday Stats Recorder at <code>/edit/[event-slug]</code> for live collection:
          </p>
          <ul>
            <li><strong>Clicker Mode:</strong> Fast tap-based counters during live events</li>
            <li><strong>Manual Mode:</strong> Exact numeric, text, and image field entry</li>
            <li><strong>Builder Mode:</strong> Visual template-layout editing with Report Content slots</li>
          </ul>
        </section>

        <section id="reporting-workspace" className={styles.section}>
          <h2>🧱 Reporting Workspace</h2>

          <h3>What Lives Here</h3>
          <p>
            <code>/admin/reports</code> is the canonical home for report authoring.
          </p>
          <ul>
            <li><strong>Report Builder:</strong> Compose report structures and content (<code>/admin/visualization</code>)</li>
            <li><strong>Report Themes:</strong> Control visual styling and brand presentation (<code>/admin/styles</code>)</li>
            <li><strong>Report Preview:</strong> Preview any template and theme with sample values (<code>/admin/report-preview</code>)</li>
            <li><strong>Charts &amp; KPI Formulas:</strong> Manage chart logic and formula expressions (<code>/admin/charts</code>)</li>
            <li><strong>Content Library:</strong> Reusable report images and text assets (<code>/admin/content-library</code>)</li>
            <li><strong>Global Report:</strong> Portfolio-wide report, variants, and password controls (<code>/admin/global/reports</code>)</li>
          </ul>

          <h3>Data Dependencies</h3>
          <p>
            <strong>Metrics &amp; Fields</strong> (<code>/admin/kyc</code>) and <strong>Stats Recorder Layouts</strong> (<code>/admin/clicker-manager</code>) live under <strong>Data &amp; Tagging</strong> and define the schema and live inputs feeding every report.
          </p>

          <h3>Common Reporting Path</h3>
          <ol>
            <li>Start in <code>/admin/reports</code>.</li>
            <li>Adjust variables or clicker layout if the data model needs to change.</li>
            <li>Update themes, content, or builder composition.</li>
            <li>Open a report to review the output with real project data.</li>
          </ol>
        </section>

        <section id="analytics-workspace" className={styles.section}>
          <h2>📊 Analytics Workspace</h2>

          <h3>Canonical Entry Point</h3>
          <p>
            <code>/admin/analytics</code> is the only analytics home. Use it to move into the
            right analysis lens instead of starting from legacy dashboard routes.
          </p>

          <h3>Primary Intelligence Surfaces</h3>
          <ul>
            <li><strong>Sponsorship Hub:</strong> Unified sponsorship evidence and performance rollups</li>
            <li><strong>Executive / Marketing / Operations:</strong> Role-specific decision views</li>
            <li><strong>Automated Insights:</strong> Synthesized cross-event findings (<code>/admin/analytics/combined-insights</code>)</li>
            <li><strong>AI Analytics:</strong> Live Fanmass worker &amp; rescan status card plus per-event photo results (<code>/admin/analytics/ai</code>)</li>
            <li><strong>Fanmass Proof Review:</strong> High-speed zero-reload verification (100/page, bulk actions, Auto-verified ≥90% text / ≥80% overall) at <code>/admin/fanmass-evidence</code></li>
          </ul>

          <h3>Recommended Analytics Path</h3>
          <ol>
            <li>Start from <code>/admin/analytics</code>.</li>
            <li>Choose the correct lens for the decision you are making.</li>
            <li>Use shared workspace navigation to move between hub, activation, and insights.</li>
            <li>Jump back into reports or entity pages only when you need to act on a finding.</li>
          </ol>
        </section>

        <section id="sharing-export" className={styles.section}>
          <h2>🔗 Sharing and Export</h2>

          <h3>Open First, Share Second</h3>
          <p>
            Across Events, Partners, and Organizations, the primary workflow is now direct open.
            Use <strong>Open Report</strong> or <strong>Open Editor</strong> first, then use
            share actions when you need a recipient-safe link.
          </p>

          <h3>Shareable Outputs (Classic &amp; AI)</h3>
          <ul>
            <li><strong>Event Report:</strong> <code>/report/[event-slug]</code> · AI: <code>/interactive-report/event/[id]</code></li>
            <li><strong>Partner Report:</strong> <code>/partner-report/[partner-slug]</code> · AI: <code>/interactive-report/partner/[slug]</code></li>
            <li><strong>Organization / Sponsor Report:</strong> <code>/organization-report/[id]</code> · AI: <code>/interactive-report/organization/[slug]</code></li>
            <li><strong>Competition Report:</strong> <code>/competition-report/[id]</code> (with <code>?edition=</code> switcher) · AI: <code>/interactive-report/competition/[slug]</code></li>
            <li><strong>Global Report:</strong> <code>/interactive-report/global</code> (classic view: <code>?report=classic</code>)</li>
          </ul>

          <h3>Export Types &amp; AI Switcher</h3>
          <ul>
            <li><strong>Export PDF:</strong> Unified server-rendered PDF export (<code>/api/export/pdf</code>) across both Classic and AI reports</li>
            <li><strong>Export CSV:</strong> Structured spreadsheet export across Classic, Filter, and AI reports</li>
            <li><strong>Optional AI Switcher:</strong> Hidden by default; enable per entity via <strong>Show Classic / AI Report switcher on public report</strong></li>
          </ul>
        </section>

        <section id="organizations" className={styles.section}>
          <h2>🏢 Organizations</h2>

          <h3>When to Use Organizations</h3>
          <p>
            Organizations group partners and support organization-level reporting and member
            management.
          </p>
          <ul>
            <li><strong>Admin UI:</strong> <code>/admin/organizations</code></li>
            <li><strong>Report UI:</strong> <code>/organization-report/[id]</code></li>
            <li><strong>Content editor:</strong> <code>/organization-edit/[id]</code></li>
          </ul>

          <h3>Typical Organization Workflow</h3>
          <ol>
            <li>Create or open the organization.</li>
            <li>Assign partner members.</li>
            <li>Configure organization reporting settings.</li>
            <li>Open the organization report for aggregate review.</li>
          </ol>
        </section>

        <section id="troubleshooting" className={styles.section}>
          <h2>🔧 Troubleshooting</h2>

          <h3>If You Cannot Find a Feature</h3>
          <ul>
            <li>Start from <code>/admin</code> and use the workspace grouping, not old bookmark names.</li>
            <li>Check whether the feature belongs to <strong>Reports</strong>, <strong>Analytics</strong>, or an entity page.</li>
            <li>If a bookmarked route redirects, the new canonical surface has replaced it.</li>
          </ul>

          <h3>If You Cannot Access a Page</h3>
          <ul>
            <li>Your role may not include that workspace.</li>
            <li>Guests can use Help only.</li>
            <li>Users can manage core entities and execution flows.</li>
            <li>Admins and Superadmins can access the reporting and analytics workspaces.</li>
          </ul>

          <h3>If Report Output Looks Wrong</h3>
          <ul>
            <li>Check the event or partner setup first.</li>
            <li>Then check <code>/admin/reports</code> for theme, content, builder, variables, or clicker dependencies.</li>
            <li>Use analytics surfaces to confirm whether the underlying data is missing or only the presentation layer is off.</li>
          </ul>
        </section>

        <div className={styles.footer}>
          <p>
            Need deeper implementation context? Start with{' '}
            <a href="/admin">Admin Workspace</a>, then move into the canonical Reports or Analytics workspaces.
          </p>
        </div>
      </div>
    </div>
  );
}
