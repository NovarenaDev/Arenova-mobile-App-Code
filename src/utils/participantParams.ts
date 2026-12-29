/**
 * Serializes participant selection for Direct Coaching v3 APIs (PR #31):
 * - Player self or Parent self only: omit both participantId and participantIds
 * - Parent selects 1 child: participantId=<childId>
 * - Parent selects 2+ attendees (including Parent+Child or children-only): participantIds=[...]
 *   with Parent User ID included ONLY when Myself is attending.
 */
export function buildParticipantJsonBody(
  selectedIds: string[],
  parentUserId?: string
): { participantId?: string; participantIds?: string[] } {
  const unique = Array.from(new Set(selectedIds.filter(Boolean)));
  if (unique.length === 0) return {};

  const includesSelf = unique.includes('self');
  const childIds = unique.filter((id) => id !== 'self');

  if (unique.length === 1) {
    if (includesSelf) return {};
    return { participantId: childIds[0] };
  }

  const resolvedIds = [
    ...(includesSelf && parentUserId ? [parentUserId] : []),
    ...childIds,
  ];
  const deduped = Array.from(new Set(resolvedIds.filter(Boolean)));
  if (deduped.length >= 2) {
    return { participantIds: deduped };
  }
  if (deduped.length === 1 && !includesSelf) {
    return { participantId: deduped[0] };
  }
  return {};
}

export function appendParticipantQueryParams(
  params: URLSearchParams,
  selectedIds: string[],
  parentUserId?: string
): void {
  const body = buildParticipantJsonBody(selectedIds, parentUserId);
  if (body.participantIds && body.participantIds.length >= 2) {
    body.participantIds.forEach((id) => params.append('participantIds', id));
  } else if (body.participantId) {
    params.set('participantId', body.participantId);
  }
}
