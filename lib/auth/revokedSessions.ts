// lib/auth/revokedSessions.ts
// WHAT: Sessions ended by signing out. The id is the random `token` claim every session has carried
//     since signed sessions exist, so sessions from before this file can be ended too.
// WHY: Deleting the cookie ends the session in one browser only; a copy stayed valid until it expired.
// HOW: One document per sign-out, removed by MongoDB when the session would have expired anyway.

import getDb from '@/lib/db';
import { SESSION_MAX_AGE_SECONDS } from './sessionCookie';

const COLLECTION = 'revoked_admin_sessions';
type RevokedSession = { _id: string; userId: string; revokedAt: Date; expiresAt: Date };

export async function isSessionRevoked(sessionId: string): Promise<boolean> {
  if (!sessionId) return false;
  const db = await getDb();
  return Boolean(await db.collection<RevokedSession>(COLLECTION).findOne({ _id: sessionId }, { projection: { _id: 1 } }));
}

export async function revokeSession(session: { token: string; userId: string }): Promise<void> {
  if (!session.token) return;
  const collection = (await getDb()).collection<RevokedSession>(COLLECTION);
  const now = Date.now();
  await collection.updateOne(
    { _id: session.token },
    { $setOnInsert: { userId: session.userId, revokedAt: new Date(now), expiresAt: new Date(now + SESSION_MAX_AGE_SECONDS * 1000) } },
    { upsert: true }
  );
  await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}
