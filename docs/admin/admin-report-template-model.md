# Admin Report Template Model and Selection Rules
Status: Active
Spec Version: 1.1.0
Created: 2026-01-16T11:09:32.000Z
Last Updated: 2026-12-11T13:00:00.000Z
Canonical: Yes
Owner: Admin (Katja)
Audience: Admin operators, developers

1 Purpose
- Document the Admin-side report template data model used by the Visualization Editor.
- Record the selection rules for resolving templates for event and partner reports.

2 Canonical Sources (Code)
- app/admin/visualization/page.tsx (template editor UI + model mapping)
- lib/reportTemplateTypes.ts (shared ReportTemplate types)
- app/api/report-templates/route.ts (CRUD API)
- app/api/data-blocks/route.ts (data block CRUD)
- app/api/report-config/[identifier]/route.ts (runtime template resolution)
- app/admin/events/page.tsx (event template assignment)
- app/admin/partners/page.tsx (partner template assignment)
- app/admin/project-partners/page.tsx (template inheritance note)

3 Data Model (Admin View)

3.1 ReportTemplate (report_templates collection)
Fields used by the Admin Visualization Editor:
- _id: string (Mongo ObjectId as string)
- name: string
- description?: string
- type: 'event' | 'partner' | 'global'
- isDefault: boolean
- dataBlocks: Array<{ blockId: string; order: number }>
- gridSettings: { desktopUnits: number; tabletUnits: number; mobileUnits: number }
- heroSettings?: HeroBlockSettings
- alignmentSettings?: BlockAlignmentSettings

Notes:
- The Admin UI does not currently set blockLayoutMode, fontSyncSettings, or styleId.
- `gridSettings` uses `desktopUnits: 6, tabletUnits: 3, mobileUnits: 1` (KPI rows automatically render in a 2-column `.metricRow` grid on mobile viewports `<=768px`).
- isDefault is enforced server-side as unique (existing default is cleared when a new default is created).

3.2 DataVisualizationBlock (data_blocks collection)
Fields used by the Admin Visualization Editor:
- _id: string
- name: string
- charts: Array<BlockChart>
- order: number
- isActive: boolean
- showTitle?: boolean

BlockChart fields (stored in data_blocks):
- chartId: string (references chart_configurations)
- order: number (horizontal order inside the block)
- width: number (kept in sync with unitSize on the 6-unit desktop grid: `1` for KPI/ValueChain, `2` for Image, `3` for Bar/Pie, `6` for Text/Table)
- unitSize?: 1 | 2 | 3 | 4 | 6 (LayoutV2 unit allocation)
- aspectRatio?: '1:1' | '2:1' | '16:9' | '9:16'

Notes:
- width is still persisted for legacy compatibility but should equal unitSize.
- unitSize + aspectRatio are normalized on load and saved explicitly by the editor.

3.3 Chart Configuration (chart_configurations collection)
- chartId: string
- type: 'kpi' | 'pie' | 'bar' | 'text' | 'table' | 'image'
- aspectRatio?: '1:1' | '16:9' | '9:16' (used for default LayoutV2 settings)

4 Admin Visualization Editor Mapping

4.1 Load flow
- GET /api/report-templates?includeAssociations=false
- GET /api/data-blocks (filter by template dataBlocks blockId)
- GET /api/chart-configs (available charts list)
- GET /api/chart-config/public (preview configuration)

4.2 Save flow
- PUT /api/data-blocks (when block content changes)
- PUT /api/report-templates?templateId=... (save dataBlocks order + gridSettings + heroSettings + alignmentSettings)

4.3 Template copy behavior
- Template copy duplicates data_blocks to avoid shared state between templates.

5 Template Assignment Points (Admin UI)

5.1 Event (project) templates
- Field: projects.reportTemplateId
- UI: app/admin/events/page.tsx (Create/Edit Event)
- Hint shown in UI: if not set, event uses partner template or default template.

5.2 Partner templates
- Field: partners.reportTemplateId
- UI: app/admin/partners/page.tsx (Create/Edit Partner)
- Hint shown in UI: all events from this partner use this template by default.

5.3 Template inheritance note
- UI: app/admin/project-partners/page.tsx
- Explicit hierarchy shown in UI: Project -> Partner -> Default -> Hardcoded.
- That page (app/api/admin/project-partners/route.ts) writes the legacy projects.partner1 / partner2 fields; events created or edited in /admin/events store partner1Id / partner2Id. Template resolution accepts both (partner1Id first).

6 Selection Rules (Runtime Resolution)

Canonical logic: app/api/report-config/[identifier]/route.ts

6.1 Event report (entityType: project)
1) Project-specific template (projects.reportTemplateId)
2) Partner template via the event's partner (partners.reportTemplateId): projects.partner1Id, else the legacy projects.partner1 that older documents and /admin/project-partners still carry (lib/projectPartnerRef.ts, messmass#430); partner2Id / partner2 is not used for template resolution
3) Default template (report_templates where isDefault = true)
4) Hardcoded fallback (HARDCODED_DEFAULT_TEMPLATE)

6.2 Partner report (entityType: partner)
1) Partner-specific template (partners.reportTemplateId)
2) Default template (report_templates where isDefault = true)
3) Hardcoded fallback

6.3 Special case
- identifier == '__default_event__' forces the default event template (type: 'event', isDefault: true).

6.4 Type filtering
- Default template lookup does not filter by template type.
- Admin assignment UI allows any template type to be selected for events/partners.

7 Selection Rule Summary (Admin-facing)
- Event template overrides partner template.
- Partner template overrides global default.
- If no database default exists, the system uses the hardcoded fallback.

8 Deleting a template and bringing it back
- DELETE /api/report-templates refuses the default template, and answers 409 (code template_in_use, with usage counts) while an event, partner, saved report variant, organization or V3 mirror record uses it (lib/reportTemplateUsage.ts).
- Before the delete the whole template is copied to report_templates_deleted as { template, deletedAt, deletedBy }. If the copy fails, nothing is deleted.
- To bring one back: insert the `template` object of that copy into report_templates unchanged (same _id). There is no screen for this.

9 References
- docs/admin/admin-layout-v2-schema.md
- docs/admin/admin-layout-v2-template-builder.md
