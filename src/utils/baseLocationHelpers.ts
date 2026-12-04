/**
 * Helpers for safe extraction and display of Coach Registered Base Location.
 * Prevents "NaN" display and guarantees human-readable location names across
 * coaching locations and onboarding screens.
 */

export interface ExtractedBaseLocation {
  lat: number | null;
  lng: number | null;
  name: string;
  address: string;
  city: string;
  displayName: string;
}

export function formatCoords(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return null;
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (isNaN(numLat) || isNaN(numLng)) return null;
  return `${numLat.toFixed(4)}, ${numLng.toFixed(4)}`;
}

export function extractBaseLocation(
  baseObj: any, 
  fallbackCity: string = 'Hyderabad'
): ExtractedBaseLocation {
  const cleanFallback = (fallbackCity && fallbackCity !== '0.0' && fallbackCity.toLowerCase() !== 'city') 
    ? fallbackCity 
    : 'Hyderabad, Telangana';

  if (!baseObj || typeof baseObj !== 'object') {
    return {
      lat: null,
      lng: null,
      name: cleanFallback,
      address: cleanFallback,
      city: cleanFallback,
      displayName: cleanFallback
    };
  }

  // Handle nested objects: base, baseLocation, requestedBase, newBase, target, location, data
  const target = 
    baseObj.base || 
    baseObj.baseLocation || 
    baseObj.requestedBase || 
    baseObj.newBase || 
    baseObj.target || 
    baseObj.location || 
    baseObj.data ||
    baseObj;

  // Extract raw lat and lng
  let rawLat = target.lat ?? target.latitude ?? target.proposedLat ?? target.targetLat ?? baseObj.lat ?? baseObj.latitude;
  let rawLng = target.lng ?? target.longitude ?? target.proposedLng ?? target.targetLng ?? target.lon ?? baseObj.lng ?? baseObj.longitude ?? baseObj.lon;

  // Check GeoJSON coordinates [longitude, latitude]
  if ((rawLat === undefined || rawLng === undefined) && Array.isArray(target.coordinates) && target.coordinates.length >= 2) {
    rawLng = target.coordinates[0];
    rawLat = target.coordinates[1];
  } else if ((rawLat === undefined || rawLng === undefined) && Array.isArray(baseObj.coordinates) && baseObj.coordinates.length >= 2) {
    rawLng = baseObj.coordinates[0];
    rawLat = baseObj.coordinates[1];
  }

  const lat = (rawLat !== undefined && rawLat !== null && !isNaN(Number(rawLat))) ? Number(rawLat) : null;
  const lng = (rawLng !== undefined && rawLng !== null && !isNaN(Number(rawLng))) ? Number(rawLng) : null;

  // Extract text fields
  const address = (target.address || target.formattedAddress || target.street || baseObj.address || baseObj.formattedAddress || '').toString().trim();
  const name = (target.name || target.venueName || target.title || baseObj.name || '').toString().trim();
  const city = (target.city || target.town || target.district || baseObj.city || '').toString().trim();

  // Clean strings so literal "NaN", "undefined", or raw coordinates aren't mistakenly chosen as the main readable location name
  const isBadStr = (s: string) => {
    if (!s) return true;
    const lower = s.toLowerCase().trim();
    if (lower === 'nan' || lower === 'undefined' || lower === 'null' || lower === '0.0') return true;
    if (lower === 'nan, nan' || lower.startsWith('nan,') || lower.endsWith(', nan') || lower.includes('nan, nan')) return true;
    if (lower === 'selected venue' || lower === 'city') return true;
    return false;
  };

  const isRawCoords = (s: string) => /^\s*[-+]?[0-9]*\.?[0-9]+\s*,\s*[-+]?[0-9]*\.?[0-9]+\s*$/.test(s);

  let displayName = '';
  if (!isBadStr(address) && !isRawCoords(address)) {
    displayName = address;
  } else if (!isBadStr(name) && !isRawCoords(name) && name !== 'Base Location') {
    displayName = (!isBadStr(city) && city !== name) ? `${name}, ${city}` : name;
  } else if (!isBadStr(city)) {
    displayName = city;
  } else if (!isBadStr(cleanFallback)) {
    displayName = cleanFallback;
  } else if (!isBadStr(address)) {
    displayName = address;
  } else {
    displayName = 'Hyderabad, Telangana';
  }

  return {
    lat,
    lng,
    name,
    address,
    city,
    displayName
  };
}
