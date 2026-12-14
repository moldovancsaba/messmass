// lib/featureFlags.ts
// WHAT: Feature flag system for zero-downtime migrations and gradual rollouts
// WHY: Enable instant rollback capability and phased feature deployment
// HOW: Environment-based flags with runtime checks

/**
 * Feature Flags Configuration
 * 
 * WHAT: Centralized feature flag management for security migrations
 * WHY: Allows instant rollback via environment variable changes without code deployment
 * HOW: Flags are checked at runtime, can be toggled via Vercel environment variables
 * 
 * USAGE:
 *   import { FEATURE_FLAGS } from '@/lib/featureFlags';
 *   if (FEATURE_FLAGS.USE_BCRYPT_AUTH) {
 *     // New secure implementation
 *   } else {
 *     // Legacy implementation
 *   }
 */

export const FEATURE_FLAGS = {
  /** Permanently enabled — plaintext password fallback retired. */
  USE_BCRYPT_AUTH: true,

  /** Permanently enabled — unsigned Base64 session token fallback retired. */
  USE_JWT_SESSIONS: true,

  /** Permanently enabled — unsanitized HTML fallback retired. */
  USE_SANITIZED_HTML: true,

  /* USE_SAFE_FORMULA_PARSER was removed on 2026-09-16 (F-014, messmass#389).
   * It documented "ROLLBACK: Set ENABLE_SAFE_FORMULA_PARSER=false in Vercel",
   * but lib/formulaEngine.ts never read the flag -- the safe parser is the only
   * code path and there is no `new Function` or `eval` left in first-party
   * source to fall back to. So the rollback did nothing, and someone following
   * it during an incident would have set the variable, seen no change, and lost
   * time. It was also listed as a REQUIRED production flag below, meaning an
   * unset variable would crash a deploy over a control that does not exist.
   * The other flags here are real: each is read by lib/users.ts,
   * lib/auth/mintSession.ts and lib/sanitize.ts respectively.
   */
} as const;

/**
 * WHAT: Get feature flag status for logging/monitoring
 * WHY: Track which features are enabled in production
 */
export function getFeatureFlagStatus(): Record<string, boolean> {
  return {
    USE_BCRYPT_AUTH: FEATURE_FLAGS.USE_BCRYPT_AUTH,
    USE_JWT_SESSIONS: FEATURE_FLAGS.USE_JWT_SESSIONS,
    USE_SANITIZED_HTML: FEATURE_FLAGS.USE_SANITIZED_HTML,
  };
}

/**
 * WHAT: Validate required security feature flags in production
 * WHY: Fail fast if security features are disabled in production (P0 security requirement)
 * HOW: Checks NODE_ENV and required flags, throws with clear error message if validation fails
 * 
 * @throws Error if production environment and required flags are not enabled
 */
export function validateSecurityFeatureFlags(): void {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';

  // WHAT: Detect if we're in Next.js build/prerender phase
  // WHY: Next.js tries to validate during static generation - skip gracefully
  // HOW: Check for webpack/build indicators and lack of server runtime
  const isBuildPhase = typeof window === 'undefined' && 
                      (process.env.__NEXT_PRIVATE_PREBUNDLED_REACT === 'next' ||
                       process.env.NEXT_PHASE === 'phase-production-build');

  // Skip validation during build phase or non-production
  if (!isProduction || isBuildPhase) {
    return;
  }

  const requiredFlags = [
    { envVar: 'ENABLE_BCRYPT_AUTH', flag: FEATURE_FLAGS.USE_BCRYPT_AUTH, name: 'Password Security (bcrypt)' },
    { envVar: 'ENABLE_JWT_SESSIONS', flag: FEATURE_FLAGS.USE_JWT_SESSIONS, name: 'Session Security (JWT)' },
    { envVar: 'ENABLE_HTML_SANITIZATION', flag: FEATURE_FLAGS.USE_SANITIZED_HTML, name: 'XSS Protection (HTML sanitization)' },
  ] as const;

  const missingFlags: Array<{ envVar: string; name: string }> = [];
  for (const { envVar, flag, name } of requiredFlags) {
    if (!flag) {
      missingFlags.push({ envVar, name });
    }
  }

  if (missingFlags.length > 0) {
    const errorMessage = [
      '❌ CRITICAL SECURITY ERROR: Required security feature flags are not enabled in production.',
      '',
      'Missing flags:',
      ...missingFlags.map(({ name, envVar }) => `  - ${name} (${envVar})`),
      '',
      'Remediation:',
      '1. Set the following environment variables in your production environment (Vercel/your hosting):',
      ...missingFlags.map(({ envVar }) => `   ${envVar}=true`),
      '',
      '2. Redeploy the application',
      '',
      '3. Verify flags are enabled:',
      '   - Check Vercel environment variables',
      '   - Verify application starts without this error',
      '',
      'This is a P0 security requirement. The application will not start until all required flags are enabled.',
    ].join('\n');

    throw new Error(errorMessage);
  }
}

