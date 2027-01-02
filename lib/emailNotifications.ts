// lib/emailNotifications.ts
// WHAT: Email transport utility for {messmass}
// WHY: Send the transactional emails the app actually uses (admin password
//      regeneration, and an email config self-test).
// HOW: Calls camera's shared internal email service
//      (POST /api/internal/messmass/email/send is NOT a route -- the actual
//      path is POST /api/internal/email/send on camera) instead of talking to
//      Resend directly. Camera is the one app in the SEYU stack with a
//      working Resend integration and verified sending domain; this avoids
//      messmass keeping its own separate Resend account/dependency/error
//      handling, duplicating logic camera already has. Auth is the e-mail
//      secret of lib/security/integrationSecret.ts.
//      messmass names one of camera's templates and gives its data; camera
//      writes the subject and the text (camera lib/email/relay-templates.ts).
//
// If CAMERA_BASE_URL / CAMERA_MESSMASS_INTERNAL_SECRET aren't configured,
// both functions return false without throwing (same "not configured, skip
// gracefully" contract the Resend-direct version had).

import config from './config';
import { secretForCamera } from './security/integrationSecret';

function cameraBase(): string {
  return (config.cameraBaseUrl || '').replace(/\/$/, '');
}

function emailServiceConfigured(): boolean {
  return Boolean(config.cameraBaseUrl && secretForCamera('email'));
}

async function sendViaCameraEmailService(params: {
  template: 'messmass.email_selftest' | 'messmass.password_regenerated';
  to: string;
  data: Record<string, string>;
}): Promise<{ sent: boolean; error?: string }> {
  if (!emailServiceConfigured()) {
    console.error('Email send skipped: CAMERA_BASE_URL / CAMERA_MESSMASS_INTERNAL_SECRET not configured');
    return { sent: false, error: 'camera_email_service_not_configured' };
  }

  try {
    const res = await fetch(`${cameraBase()}/api/internal/email/send`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-messmass-secret': secretForCamera('email'),
      },
      body: JSON.stringify(params),
    });

    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      data?: { sent?: boolean; error?: string; messageId?: string | null };
      error?: string | { message?: string };
    };

    if (!res.ok) {
      const message = (typeof json?.error === 'string' ? json.error : json?.error?.message) || `camera responded ${res.status}`;
      console.error('Email send failed (camera service error):', message);
      return { sent: false, error: message };
    }

    if (!json?.data?.sent) {
      console.error('Email send failed (Resend rejected via camera):', json?.data?.error);
      return { sent: false, error: json?.data?.error || 'unknown_error' };
    }

    return { sent: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('Email send failed (network error calling camera):', message);
    return { sent: false, error: message };
  }
}

/**
 * WHAT: Test email configuration
 * WHY: Verify the camera email service (and Resend behind it) works before relying on it
 */
export async function testEmailConfig(recipientEmail: string): Promise<boolean> {
  const result = await sendViaCameraEmailService({
    template: 'messmass.email_selftest',
    to: recipientEmail,
    data: { environment: process.env.VERCEL_ENV || 'local' },
  });

  if (result.sent) {
    console.log('✅ Test email sent successfully');
  }
  return result.sent;
}

/**
 * WHAT: Send new password to user
 * WHY: Send regenerated password securely via email
 */
export async function sendPasswordRegeneratedEmail(params: {
  userEmail: string;
  password: string;
}): Promise<boolean> {
  const result = await sendViaCameraEmailService({
    template: 'messmass.password_regenerated',
    to: params.userEmail,
    data: { password: params.password },
  });

  if (result.sent) {
    console.log('✅ Password email sent');
  } else {
    console.error('Failed to send password email:', result.error);
  }
  return result.sent;
}
