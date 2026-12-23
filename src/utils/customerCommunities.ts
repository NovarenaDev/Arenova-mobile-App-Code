import * as SecureStore from 'expo-secure-store';
import { api } from '@/services/api';

export interface CustomerCommunity {
  id: string;
  revision?: number;
  name: string;
  address: string;
  city: string;
  contactNumber: string;
  lat: number;
  lng: number;
  blockTower?: string;
  landmark?: string;
  facilityInstructions?: string;
  stateCode?: string;
  updatedAt?: string;
}

const INDIAN_STATE_CODE_ENTRIES: Array<[string, string]> = [
  ['andhra pradesh', '37'], ['arunachal pradesh', '12'], ['assam', '18'], ['bihar', '10'],
  ['chhattisgarh', '22'], ['goa', '30'], ['gujarat', '24'], ['haryana', '06'],
  ['himachal pradesh', '02'], ['jharkhand', '20'], ['karnataka', '29'], ['kerala', '32'],
  ['madhya pradesh', '23'], ['maharashtra', '27'], ['manipur', '14'], ['meghalaya', '17'],
  ['mizoram', '15'], ['nagaland', '13'], ['odisha', '21'], ['punjab', '03'],
  ['rajasthan', '08'], ['sikkim', '11'], ['tamil nadu', '33'], ['telangana', '36'],
  ['tripura', '16'], ['uttar pradesh', '09'], ['uttarakhand', '05'], ['west bengal', '19'],
  ['delhi', '07'], ['chandigarh', '04'], ['puducherry', '34'], ['jammu', '01'],
  // Major cities -> state code
  ['hyderabad', '36'], ['secunderabad', '36'], ['warangal', '36'],
  ['bengaluru', '29'], ['bangalore', '29'], ['mysuru', '29'],
  ['mumbai', '27'], ['pune', '27'], ['nagpur', '27'], ['thane', '27'],
  ['chennai', '33'], ['coimbatore', '33'], ['madurai', '33'],
  ['visakhapatnam', '37'], ['vijayawada', '37'], ['tirupati', '37'],
  ['kolkata', '19'], ['ahmedabad', '24'], ['surat', '24'],
  ['jaipur', '08'], ['lucknow', '09'], ['noida', '09'], ['gurgaon', '06'], ['gurugram', '06'],
  ['kochi', '32'], ['thiruvananthapuram', '32'],
];

export function inferIndianStateCode(value?: string): string {
  const lower = String(value || '').trim().toLowerCase();
  if (/^\d{2}$/.test(lower)) return lower;
  for (const [key, code] of INDIAN_STATE_CODE_ENTRIES) {
    if (lower.includes(key)) return code;
  }
  return '36';
}

const storageKey = (userId: string) => `arenova_communities_${userId || 'guest'}`.replace(/[^a-zA-Z0-9._-]/g, '_');

function mapServerCommunity(c: any): CustomerCommunity {
  const pt = c?.point?.coordinates || c?.location?.coordinates;
  const lat = typeof c?.lat === 'number' ? c.lat : (Array.isArray(pt) && pt.length >= 2 ? Number(pt[1]) : 0);
  const lng = typeof c?.lng === 'number' ? c.lng : (Array.isArray(pt) && pt.length >= 2 ? Number(pt[0]) : 0);
  return {
    id: String(c?.id || c?._id || ''),
    revision: typeof c?.revision === 'number' ? c.revision : 1,
    name: c?.name || '',
    address: c?.address || '',
    city: c?.city || '',
    contactNumber: c?.contactNumber || '',
    lat,
    lng,
    blockTower: c?.blockOrTower || c?.blockTower || undefined,
    landmark: c?.landmark || undefined,
    facilityInstructions: c?.facilityInstructions || undefined,
    stateCode: c?.stateCode || undefined,
    updatedAt: c?.updatedAt,
  };
}

export async function loadCustomerCommunities(userId: string): Promise<CustomerCommunity[]> {
  try {
    const res = await api.get('/v3/saved-communities', { params: { limit: 20 } });
    const list = res.data?.data?.communities || res.data?.communities || [];
    if (Array.isArray(list)) {
      const mapped = list.map(mapServerCommunity).filter((c) => c.id);
      await saveCustomerCommunities(userId, mapped);
      return mapped;
    }
  } catch (_) {}

  try {
    const raw = await SecureStore.getItemAsync(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveCustomerCommunities(userId: string, list: CustomerCommunity[]): Promise<void> {
  try {
    await SecureStore.setItemAsync(storageKey(userId), JSON.stringify(list));
  } catch (_) {}
}

export async function upsertSavedCommunityV3(
  userId: string,
  entry: Omit<CustomerCommunity, 'id'> & { id?: string; expectedRevision?: number },
  currentList: CustomerCommunity[]
): Promise<{ saved: CustomerCommunity; list: CustomerCommunity[] }> {
  const payload: any = {
    name: entry.name,
    address: entry.address,
    city: entry.city,
    contactNumber: entry.contactNumber,
    lat: entry.lat,
    lng: entry.lng,
    ...(entry.blockTower ? { blockOrTower: entry.blockTower } : {}),
    ...(entry.landmark ? { landmark: entry.landmark } : {}),
    ...(entry.facilityInstructions ? { facilityInstructions: entry.facilityInstructions } : {}),
    stateCode: entry.stateCode || inferIndianStateCode(entry.city || entry.address),
  };

  let saved: CustomerCommunity = {
    ...entry,
    id: entry.id || `comm_${Date.now()}`,
    revision: entry.expectedRevision ?? 1,
  };

  try {
    if (entry.id && !entry.id.startsWith('comm_')) {
      const res = await api.patch(`/v3/saved-communities/${entry.id}`, {
        ...payload,
        expectedRevision: entry.expectedRevision ?? 1,
      });
      const d = res.data?.data || res.data;
      if (d) {
        saved = {
          ...saved,
          id: String(d.id || d._id || entry.id),
          revision: typeof d.revision === 'number' ? d.revision : (saved.revision || 1) + 1,
        };
      }
    } else {
      const res = await api.post('/v3/saved-communities', payload);
      const d = res.data?.data || res.data;
      if (d?.id || d?._id) {
        saved = {
          ...saved,
          id: String(d.id || d._id),
          revision: typeof d.revision === 'number' ? d.revision : 1,
        };
      }
    }
  } catch (err: any) {
    // Re-throw validation/conflict errors when server responded, fall back only on 404/network
    const status = err?.response?.status;
    if (status && status !== 404 && status !== 503) {
      throw err;
    }
  }

  const nextList = entry.id
    ? currentList.map((c) => (c.id === entry.id ? saved : c))
    : [saved, ...currentList];

  await saveCustomerCommunities(userId, nextList);
  return { saved, list: nextList };
}

export async function archiveSavedCommunityV3(
  userId: string,
  communityId: string,
  currentList: CustomerCommunity[]
): Promise<CustomerCommunity[]> {
  try {
    if (!communityId.startsWith('comm_')) {
      await api.delete(`/v3/saved-communities/${communityId}`);
    }
  } catch (_) {}
  const nextList = currentList.filter((c) => c.id !== communityId);
  await saveCustomerCommunities(userId, nextList);
  return nextList;
}

export function calculateDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Extracts the Coach's approved base location coordinates (not live GPS).
 */
export function extractCoachBaseCoords(coach: any): { lat: number; lng: number } | null {
  if (!coach || typeof coach !== 'object') return null;

  const base = coach.baseLocation || coach.approvedBase || coach.profile?.baseLocation || coach.location;
  if (base && typeof base === 'object') {
    const pt = base.point?.coordinates || base.coordinates;
    if (Array.isArray(pt) && pt.length >= 2) {
      const lng = Number(pt[0]);
      const lat = Number(pt[1]);
      if (!Number.isNaN(lat) && !Number.isNaN(lng) && (lat !== 0 || lng !== 0)) {
        return { lat, lng };
      }
    }
    if (typeof base.lat === 'number' && typeof base.lng === 'number' && (base.lat !== 0 || base.lng !== 0)) {
      return { lat: base.lat, lng: base.lng };
    }
    if (typeof base.latitude === 'number' && typeof base.longitude === 'number' && (base.latitude !== 0 || base.longitude !== 0)) {
      return { lat: base.latitude, lng: base.longitude };
    }
  }

  if (typeof coach.baseLat === 'number' && typeof coach.baseLng === 'number') {
    return { lat: coach.baseLat, lng: coach.baseLng };
  }
  if (typeof coach.lat === 'number' && typeof coach.lng === 'number') {
    return { lat: coach.lat, lng: coach.lng };
  }

  return null;
}
