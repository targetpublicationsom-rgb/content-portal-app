/**
 * Helpers for calling the local orchestrator server (http://127.0.0.1:<port>).
 *
 * These calls cannot go through the shared axios instance in ./axios: that one
 * targets the remote content service (different baseURL, JSON content type,
 * x-api-key header, 10s timeout). The auth handling here mirrors its response
 * interceptor so an expired token behaves the same on both paths.
 */

// Reasons the orchestrator reports in its `detail` object, mapped to something
// a user can act on.
const REASON_MESSAGES: Record<string, string> = {
  gate_failed: 'QC gate has not passed for this job yet.',
  taxonomy_missing: 'Job is missing stream, standard or subject.',
  already_uploaded: 'This job has already been uploaded.',
  missing_artifact: 'A required artifact is missing.',
  empty_artifact: 'A required artifact is empty.',
  upload_failed: 'Upstream service rejected the upload.',
  service_unavailable: 'Upload service is not configured.'
}

/**
 * Turn a FastAPI error body into a readable message.
 *
 * `detail` is a plain string on some routes and an object such as
 * `{ reason, path, status_code }` on others - stringifying the object directly
 * yields "[object Object]".
 */
export function extractErrorMessage(body: unknown, fallback: string): string {
  const detail = (body as { detail?: unknown } | null)?.detail

  if (typeof detail === 'string' && detail.trim()) {
    return detail
  }

  if (detail && typeof detail === 'object') {
    const {
      reason,
      path,
      status_code: statusCode
    } = detail as {
      reason?: string
      path?: string
      status_code?: number
    }

    if (reason) {
      const base = REASON_MESSAGES[reason] || reason.replace(/_/g, ' ')
      if (path) {
        return `${base} (${path})`
      }
      if (statusCode) {
        return `${base} (status ${statusCode})`
      }
      return base
    }
  }

  return fallback
}

/**
 * Clear the stored session and send the user back to login.
 *
 * Mirrors the 401/498 branch of the axios response interceptor.
 */
export async function clearSessionAndRedirect(): Promise<void> {
  localStorage.removeItem('auth_token') // Legacy key
  localStorage.removeItem('auth_token_data') // New key with timestamp
  localStorage.removeItem('user')
  await window.api.clearAuthToken()
  window.location.hash = '/login'
}

/**
 * Read the `exp` claim out of a JWT.
 *
 * Returns null when the token is not a decodable JWT or carries no expiry.
 */
function getTokenExpiry(token: string): number | null {
  const parts = token.split('.')
  if (parts.length !== 3) {
    return null
  }

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const { exp } = JSON.parse(atob(padded))
    return typeof exp === 'number' ? exp : null
  } catch {
    return null
  }
}

/** True only when the token is a JWT whose `exp` has already passed. */
export function isTokenExpired(token: string): boolean {
  const exp = getTokenExpiry(token)
  if (exp === null) {
    return false
  }
  return exp * 1000 <= Date.now()
}

/**
 * Handle an auth failure returned by the local server.
 *
 * 498 is the upstream content service's "token invalid" code; the orchestrator
 * passes it through unchanged. Upstream sends it both for an expired token and
 * for a valid token presented to the wrong environment (the orchestrator's
 * UPLOAD_URL pointing at a different host than the one we logged in against),
 * so only sign the user out when the token really has expired. Re-login cannot
 * fix an environment mismatch, and clearing the session on every attempt would
 * trap the user in a logout loop.
 *
 * Returns true when the session was cleared.
 */
export async function handleAuthFailure(status: number, token: string | null): Promise<boolean> {
  if (status !== 401 && status !== 498) {
    return false
  }
  if (!token || !isTokenExpired(token)) {
    return false
  }
  await clearSessionAndRedirect()
  return true
}
