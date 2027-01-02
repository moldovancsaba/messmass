// app/api/integrations/camera/sso-session/route.ts
// WHAT: Retired. Camera posts here after a sign-in on camera, to be given a messmass session as well.
// WHY: The messmass session cookie belongs to the messmass host only, so a cookie handed over through camera's answer
//     would end up on camera's host. Opening the messmass admin signs the person in through SSO by itself.
//     Camera treats any refusal as "no messmass session" and goes on with its own sign-in.

import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json({ success: false, error: 'session_push_retired' }, { status: 410 });
}
