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

/**
 * Allowlisted notification deep-link resolver for structured inbox/push payloads.
 */
export function resolveNotificationRoute(
  navigation?: { screen?: string; params?: Record<string, any> } | null,
  role?: string | null
): { pathname: string; params?: Record<string, string> } | null {
  const screen = String(navigation?.screen || '').trim();
  const targetId = navigation?.params?.id ? String(navigation.params.id) : '';
  if (!screen) return null;

  switch (screen) {
    case 'CoachingBooking':
    case 'CoachSession':
      return targetId ? { pathname: '/session-summary', params: { id: targetId } } : null;
    case 'Invoice':
    case 'Refund':
      return {
        pathname:
          role === 'parent'
            ? '/(parent)/(parent-tabs)/activity'
            : '/(individual)/(individual-tabs)/activity',
      };
    case 'CoachProfile':
      return { pathname: '/(coach)/(coach-tabs)/profile' };
    case 'CoachBaseChange':
      return { pathname: '/(coach)/locations' };
    case 'CoachLeave':
    case 'CoachEmployment':
      return { pathname: '/(coach)/(coach-tabs)/schedule' };
    case 'CoachWallet':
    case 'CoachEarnings':
      return { pathname: '/(coach)/wallet' };
    default:
      return null;
  }
}
