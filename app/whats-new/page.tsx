import type { Metadata } from 'next';
import { getReleaseNotes } from '@/lib/releaseNotesParser';
import { getAdminUser } from '@/lib/auth';
import WhatsNewClient from './WhatsNewClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: "What's New & Release Notes — Messmass",
  description: 'Chronological release notes, newly shipped capabilities, and continuous improvements across Messmass.',
};

export default async function WhatsNewPage() {
  const notes = getReleaseNotes(50);
  return <WhatsNewClient initialNotes={notes} signedIn={Boolean(await getAdminUser())} />;
}
