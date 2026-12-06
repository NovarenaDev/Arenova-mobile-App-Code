import { router } from 'expo-router';

/**
 * Safely navigates back if a back stack exists; otherwise replaces
 * with the provided fallback route to prevent unhandled GO_BACK errors.
 */
export function safeGoBack(fallback = '/') {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallback as any);
  }
}
