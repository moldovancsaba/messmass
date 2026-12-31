import Link from 'next/link';
import { PublicReportState } from './PublicReportShell';

/** One message for every report that cannot be shown; the technical reason stays out of it. */
export default function ReportNotFound() {
  return (
    <PublicReportState
      title="This report cannot be shown"
      message="It does not exist, was moved, or could not be loaded. Check the link and try again, or ask your Messmass contact person."
      action={<Link href="/" className="btn btn-secondary">Go to the start page</Link>}
    />
  );
}
