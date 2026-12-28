/**
 * Formats a coach's location into a minimal "Area, City/District" label
 * (e.g., "Kukatpally, Hyderabad") without lengthy street addresses, PIN codes, or country names.
 */
const IGNORED_TAIL_PARTS = new Set([
  'india',
  'telangana',
  'andhra pradesh',
  'karnataka',
  'tamil nadu',
  'maharashtra',
  'kerala',
  'delhi',
  'gujarat',
  'rajasthan',
  'uttar pradesh',
  'west bengal',
]);

function parseAddressObject(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return {};
    if (trimmed.startsWith('{')) {
      try {
        return JSON.parse(trimmed) || {};
      } catch {
        return { address: trimmed };
      }
    }
    return { address: trimmed };
  }
  if (typeof raw === 'object') return raw;
  return {};
}

function extractAreaAndCityFromString(str: string): { area?: string; city?: string } {
  const parts = str
    .split(',')
    .map((p) => p.replace(/\b\d{6}\b/g, '').trim())
    .filter((p) => p.length > 1 && !IGNORED_TAIL_PARTS.has(p.toLowerCase()));

  if (parts.length === 0) return {};
  if (parts.length === 1) return { city: parts[0] };
  return {
    area: parts[parts.length - 2],
    city: parts[parts.length - 1],
  };
}

export function formatMinimalCoachLocation(coach: any, fallback = ''): string {
  if (!coach) return fallback;
  const prof = coach.profile || {};
  const candidates = [
    parseAddressObject(coach.baseLocation),
    parseAddressObject(prof.baseLocation),
    parseAddressObject(coach.location),
    parseAddressObject(prof.location),
    parseAddressObject(coach.address),
    parseAddressObject(prof.address),
    parseAddressObject(Array.isArray(coach.venues) ? coach.venues[0] : null),
    parseAddressObject(Array.isArray(coach.locations) ? coach.locations[0] : null),
  ];

  const pickField = (keys: string[]) => {
    for (const k of keys) {
      if (typeof coach[k] === 'string' && coach[k].trim()) return coach[k].trim();
      if (typeof prof[k] === 'string' && prof[k].trim()) return prof[k].trim();
      for (const obj of candidates) {
        if (typeof obj[k] === 'string' && obj[k].trim()) return obj[k].trim();
      }
    }
    return '';
  };

  let area = pickField(['area', 'locality', 'suburb', 'neighborhood', 'district', 'subregion']);
  let city = pickField(['city', 'town']);

  const rawAddressStr = pickField(['formattedAddress', 'address', 'street']);
  if (rawAddressStr && (!area || !city)) {
    const extracted = extractAreaAndCityFromString(rawAddressStr);
    if (!area && extracted.area && extracted.area.toLowerCase() !== city.toLowerCase()) {
      area = extracted.area;
    }
    if (!city && extracted.city) {
      city = extracted.city;
    }
  }

  area = area.replace(/\b\d{6}\b/g, '').trim();
  city = city.replace(/\b\d{6}\b/g, '').trim();

  if (area && city && area.toLowerCase() !== city.toLowerCase()) {
    return `${area}, ${city}`;
  }
  return city || area || fallback;
}
