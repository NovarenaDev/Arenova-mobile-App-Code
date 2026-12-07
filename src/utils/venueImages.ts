const API_ORIGIN = 'https://api.getarenova.com';

export const DEFAULT_VENUE_IMAGES = [
  'https://images.unsplash.com/photo-1517649763962-0c623266010b?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1546519638-68e109498ffc?w=800&auto=format&fit=crop&q=80',
];

function normalizeImageUrl(raw: unknown): string | null {
  if (!raw) return null;
  let candidate = '';
  if (typeof raw === 'string') {
    candidate = raw.trim();
  } else if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const val = obj.url || obj.imageUrl || obj.secure_url || obj.src || obj.path;
    if (typeof val === 'string') candidate = val.trim();
  }
  if (!candidate) return null;
  if (candidate.startsWith('http://') || candidate.startsWith('https://')) {
    return candidate;
  }
  if (candidate.startsWith('/')) {
    return `${API_ORIGIN}${candidate}`;
  }
  return `${API_ORIGIN}/${candidate}`;
}

/**
 * Extracts and deduplicates all Admin-uploaded images for a venue.
 */
export function getVenueGalleryImages(venue: any, fallbackIndex = 0): string[] {
  if (!venue || typeof venue !== 'object') {
    return [DEFAULT_VENUE_IMAGES[fallbackIndex % DEFAULT_VENUE_IMAGES.length]];
  }

  const rawCandidates: unknown[] = [
    venue.imageUrl,
    venue.coverImage,
    venue.bannerImage,
    venue.thumbnail,
    venue.image,
    ...(Array.isArray(venue.images) ? venue.images : []),
    ...(Array.isArray(venue.imageUrls) ? venue.imageUrls : []),
    ...(Array.isArray(venue.photos) ? venue.photos : []),
    ...(Array.isArray(venue.media) ? venue.media : []),
  ];

  const seen = new Set<string>();
  const resolved: string[] = [];

  for (const item of rawCandidates) {
    const url = normalizeImageUrl(item);
    if (url && !seen.has(url)) {
      seen.add(url);
      resolved.push(url);
    }
  }

  if (resolved.length === 0) {
    return [DEFAULT_VENUE_IMAGES[fallbackIndex % DEFAULT_VENUE_IMAGES.length]];
  }

  return resolved;
}

/**
 * Returns the primary display image URL for a venue card or banner.
 */
export function getVenuePrimaryImage(venue: any, fallbackIndex = 0): string {
  return getVenueGalleryImages(venue, fallbackIndex)[0];
}
