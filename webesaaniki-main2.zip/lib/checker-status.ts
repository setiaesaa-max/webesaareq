const KNOWN_CHECKER_STATUSES = new Set(['login', 'captcha', 'verify', 'unregistered', 'disabled', 'failed'])

export function isCheckerErrorStatus(status: string) {
  return status === 'system_error' || status === 'failed' || !KNOWN_CHECKER_STATUSES.has(status)
}
