export function formatFriendlyError(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  const raw =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message
        : fallback;

  const extractDeepMessage = (input: string, depth = 0): string => {
    const trimmed = input.trim();
    if (!trimmed) return fallback;
    if (depth > 4) return trimmed;

    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.error === 'string') {
            return extractDeepMessage(parsed.error, depth + 1);
          }
          if (parsed.error && typeof parsed.error === 'object') {
            const nestedErr = parsed.error as Record<string, unknown>;
            if (typeof nestedErr.message === 'string') {
              return extractDeepMessage(nestedErr.message, depth + 1);
            }
          }
          if (typeof parsed.message === 'string') {
            return extractDeepMessage(parsed.message, depth + 1);
          }
        }
      } catch {
        // Not valid JSON; continue with string analysis
      }
    }
    return trimmed;
  };

  const extracted = extractDeepMessage(raw);
  const lower = extracted.toLowerCase();

  if (
    lower.includes('503') ||
    lower.includes('high demand') ||
    lower.includes('service unavailable') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded')
  ) {
    return 'The AI service is momentarily busy due to high demand. Please try again in a moment.';
  }

  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('too many requests') ||
    lower.includes('quota')
  ) {
    return 'Too many requests right now. Please wait a few seconds and try again.';
  }

  if (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    return 'Permission denied for this action. Please make sure you are signed in with the right account.';
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('client is offline') ||
    lower.includes('err_network')
  ) {
    return 'Network connection issue. Please check your internet connection and try again.';
  }

  if (lower.includes('popup-closed-by-user') || lower.includes('cancelled-popup-request')) {
    return 'Google sign-in was closed before finishing. Please try again.';
  }

  if (lower.includes('popup-blocked')) {
    return 'Your browser blocked the Google sign-in popup. Please allow popups and try again.';
  }

  if (lower.includes('401') || lower.includes('authentication expired') || lower.includes('sign in again')) {
    return 'Your session expired. Please sign in again to continue.';
  }

  if (extracted.startsWith('{') && extracted.endsWith('}')) {
    return fallback;
  }

  return extracted;
}
