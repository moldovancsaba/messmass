/** The one tab row of a partner in the admin: the same tabs in the same order on every partner page. */
export function partnerWorkspaceTabs(id: string, publicSlug?: string | null) {
  const report = encodeURIComponent(publicSlug || id); // the public pages open by id too
  return [
    { label: 'Overview', href: `/admin/partners/${id}`, icon: 'handshake' },
    { label: 'Setup & Edit', href: `/admin/partners/${id}/edit`, icon: 'settings' },
    { label: 'Reports & Variants', href: `/admin/partners/${id}/reports`, icon: 'view_list' },
    { label: 'Classic Report', href: `/partner-report/${report}`, icon: 'bar_chart' },
    { label: 'AI Report', href: `/interactive-report/partner/${report}`, icon: 'insights' },
    { label: 'Analytics', href: `/admin/partners/${id}/analytics`, icon: 'insert_chart' },
    { label: 'Metrics Table', href: `/admin/partners/${id}/kyc-data`, icon: 'table_chart' },
    { label: 'Lifecycle', href: `/admin/partners/${id}/lifecycle`, icon: 'history' },
  ];
}
