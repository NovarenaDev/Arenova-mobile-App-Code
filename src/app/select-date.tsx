import React, { useState, useMemo, useEffect } from 'react';
import { View, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Modal, Image, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Typography } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Calendar } from 'react-native-calendars';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore, showThemedModal } from '@/store';
import { resolveSessionSport, resolveSessionTitle } from '@/utils/sessionFormatter';
import { formatMinimalCoachLocation } from '@/utils/locationFormat';
import { appendParticipantQueryParams } from '@/utils/participantParams';
import * as Location from 'expo-location';
import {
  CustomerCommunity,
  loadCustomerCommunities,
  upsertSavedCommunityV3,
  archiveSavedCommunityV3,
  calculateDistanceKm,
  extractCoachBaseCoords,
} from '@/utils/customerCommunities';

interface Slot {
  _id: string;
  id?: string;
  title?: string;
  sport?: string;
  sportName?: string;
  startTime: string;
  endTime: string;
  status?: string;
  price?: number;
  pricePerPerson?: number;
  capacity?: number;
  bookedCount?: number;
}

export default function SelectDateScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, children: storeChildren } = useAuthStore();
  const { coachId, sport: paramSport, date: paramDate, participantId: paramParticipantId, participantIds: paramParticipantIds, lat: paramLat, lng: paramLng, venueId: paramVenueId, venueName: paramVenueName, venueCity: paramVenueCity, venueAddress: paramVenueAddress } = useLocalSearchParams<{
    coachId?: string;
    sport?: string;
    date?: string;
    participantId?: string;
    participantIds?: string;
    lat?: string;
    lng?: string;
    venueId?: string;
    venueName?: string;
    venueCity?: string;
    venueAddress?: string;
  }>();

  useEffect(() => {
    if (user?.role === 'coach') {
      showThemedModal({
        title: 'Athlete & Parent Feature',
        message: 'Slot booking is designed for athletes and parents. Coaches can view their assigned sessions from the Coach Dashboard.',
        variant: 'primary',
        iconName: 'information-circle-outline',
        confirmText: 'Back to Dashboard'
      });
      router.replace('/(coach)/(coach-tabs)/coach-dashboard');
    }
  }, [user, router]);

  const nowLocal = new Date();
  const today = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
  const [selectedDate, setSelectedDate] = useState(paramDate || today);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [selectedCourtId, setSelectedCourtId] = useState<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [selectedSport, setSelectedSport] = useState<string>(paramSport || '');
  const [calendarModalVisible, setCalendarModalVisible] = useState(false);
  const [venueModalVisible, setVenueModalVisible] = useState(false);
  const [communities, setCommunities] = useState<CustomerCommunity[]>([]);
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(null);
  const [editingCommunityId, setEditingCommunityId] = useState<string | null>(null);
  const [commName, setCommName] = useState('');
  const [commAddress, setCommAddress] = useState('');
  const [commCity, setCommCity] = useState('');
  const [commContact, setCommContact] = useState('');
  const [commBlockTower, setCommBlockTower] = useState('');
  const [commLandmark, setCommLandmark] = useState('');
  const [commInstructions, setCommInstructions] = useState('');
  const [commLat, setCommLat] = useState<number | null>(null);
  const [commLng, setCommLng] = useState<number | null>(null);
  const [isLocatingComm, setIsLocatingComm] = useState(false);

  useEffect(() => {
    let mounted = true;
    loadCustomerCommunities(user?.id || 'guest').then((saved) => {
      if (!mounted) return;
      setCommunities(saved);
      if (saved.length > 0) {
        setSelectedCommunityId((prev) => prev || saved[0].id);
      }
    });
    return () => { mounted = false; };
  }, [user?.id]);
  const [selectedVenueState, setSelectedVenueState] = useState<{
    id: string;
    name: string;
    city: string;
    image?: string;
  } | null>(
    paramVenueName
      ? {
          id: paramVenueId || '',
          name: paramVenueName,
          city: paramVenueAddress || paramVenueCity || '',
        }
      : null
  );
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    paramLat && paramLng && !Number.isNaN(Number(paramLat)) && !Number.isNaN(Number(paramLng))
      ? { lat: Number(paramLat), lng: Number(paramLng) }
      : null
  );

  const [v3AvailabilityError, setV3AvailabilityError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const pos =
            (await Location.getLastKnownPositionAsync().catch(() => null)) ||
            (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
          if (mounted && pos?.coords) {
            setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          }
        }
      } catch (_) {}
    })();
    return () => { mounted = false; };
  }, []);

  const { data: coachResponse, isLoading: isLoadingCoach } = useQuery({
    queryKey: ['coachProfile', coachId],
    queryFn: async () => {
      if (!coachId) return null;
      const res = await api.get(`/coaches/${coachId}`);
      return res.data?.data || res.data;
    },
    enabled: !!coachId
  });

  const { data: childrenResponse } = useQuery({
    queryKey: ['myChildren'],
    queryFn: async () => {
      try {
        const res = await api.get('/users/me/children');
        return res.data?.data || res.data || [];
      } catch {
        return [];
      }
    },
    enabled: user?.role === 'parent',
  });

  const coach = coachResponse?.data || coachResponse || null;
  const coachName = coach?.name || `${coach?.firstName || ''} ${coach?.lastName || ''}`.trim() || 'Coach';
  const coachInitials = coachName.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase();
  const sportsList: string[] = Array.isArray(coach?.sports) && coach.sports.length > 0
    ? coach.sports
    : [coach?.sport || 'Sports'];
  const coachSport = selectedSport || sportsList[0];
  const coachLocation = formatMinimalCoachLocation(
    coach,
    paramVenueCity || paramVenueAddress || paramVenueName || ''
  );

  const { data: realVenuesData = [] } = useQuery({
    queryKey: ['selectDateVenues', coachId, coachSport, coords?.lat, coords?.lng],
    queryFn: async () => {
      if (coords && coachId) {
        try {
          const res = await api.get(`/v2/coaches/${coachId}/venues`, {
            params: {
              lat: coords.lat,
              lng: coords.lng,
              ...(coachSport ? { sport: coachSport } : {}),
              offset: 0,
              limit: 20,
            }
          });
          const list = res.data?.data?.venues || res.data?.data || [];
          if (Array.isArray(list) && list.length > 0) return list;
        } catch (_) {}
      }
      if (coords && coachSport) {
        try {
          const res = await api.get('/v2/venues', {
            params: { sport: coachSport, type: 'COMMUNITIES', lat: coords.lat, lng: coords.lng }
          });
          const list = res.data?.data?.venues || res.data?.data || res.data || [];
          if (Array.isArray(list) && list.length > 0) return list;
        } catch (_) {}
      }
      try {
        const res = await api.get('/venues');
        const list = res.data?.data?.venues || res.data?.data || res.data || [];
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    enabled: !!coachSport,
  });

  const availableVenues = useMemo(() => {
    const coachVenues = Array.isArray(coach?.venues) ? coach.venues : (Array.isArray(coach?.locations) ? coach.locations : []);
    const apiVenues = Array.isArray(realVenuesData) ? realVenuesData : [];
    const combined = [...coachVenues, ...apiVenues];
    const seen = new Set<string>();
    return combined
      .filter((v: any) => {
        const key = String(v._id || v.id || v.name || '').toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((v: any, idx: number) => ({
        id: String(v._id || v.id || idx),
        name: v.name || v.venueName || 'Coaching Venue',
        city: v.address || v.city || coachLocation || 'Verified Venue',
        image: v.imageUrl || v.image,
      }));
  }, [coach?.venues, coach?.locations, realVenuesData, coachLocation]);

  useEffect(() => {
    if (!selectedVenueState && availableVenues.length > 0) {
      setSelectedVenueState(availableVenues[0]);
    }
  }, [availableVenues, selectedVenueState]);

  const activeVenue = selectedVenueState || availableVenues[0] || null;
  const venueName = activeVenue?.name || '';
  const resolvedVenueCity = activeVenue?.city || coachLocation || '';
  const prof = coach?.profile || {};
  const stats = coach?.stats || {};
  const numericRating = Number(coach?.rating ?? coach?.averageRating ?? prof?.rating ?? prof?.averageRating ?? stats?.rating ?? 0);
  const rating = numericRating > 0 ? numericRating.toFixed(1) : 'New';
  const reviews = Number(coach?.reviewsCount ?? coach?.totalRatings ?? prof?.reviewsCount ?? prof?.totalRatings ?? stats?.reviewsCount ?? (Array.isArray(coach?.reviews) ? coach.reviews.length : coach?.reviews) ?? 0);
  const experienceNum = Number(coach?.experience ?? prof?.experience ?? stats?.experience ?? 0);
  const experience = coach?.exp || prof?.exp || (experienceNum > 0 ? `${experienceNum} Yrs` : '0 Yrs');
  const sessionsOrTrained = Number(
    coach?.studentsTrained ?? coach?.playersTrained ?? coach?.completedSessions ?? coach?.totalSessions ??
    prof?.studentsTrained ?? prof?.playersTrained ?? prof?.completedSessions ?? prof?.totalSessions ??
    stats?.studentsTrained ?? stats?.completedSessions ?? stats?.totalSessions ?? 0
  );

  useEffect(() => {
    if (!selectedSport && sportsList.length > 0) {
      setSelectedSport(sportsList[0]);
    }
  }, [sportsList.length]);

  const playersList = useMemo(() => {
    const selfName = user?.name?.trim() || 'Myself';
    const isSelfIncomplete = !user?.name?.trim();
    if (user?.role === 'parent') {
      const apiChildren = Array.isArray(childrenResponse) ? childrenResponse : [];
      const list = apiChildren.length > 0 ? apiChildren : (storeChildren || []);
      const selfEntry = {
        id: 'self',
        name: selfName,
        age: isSelfIncomplete ? 'Complete profile' : 'Myself (Parent)',
        isChild: false,
        isSelf: true,
        isIncomplete: isSelfIncomplete,
      };
      const childEntries = list.map((c: any) => ({
        id: c._id || c.id,
        name: c.name || 'Child',
        age: c.age ? `Age: ${c.age} Years` : (c.sport || 'Child Player'),
        isChild: true,
        isSelf: false,
        isIncomplete: false,
      }));
      return [selfEntry, ...childEntries];
    }
    return [{
      id: 'self',
      name: selfName,
      age: isSelfIncomplete ? 'Complete profile' : 'Player Account',
      isChild: false,
      isSelf: true,
      isIncomplete: isSelfIncomplete,
    }];
  }, [user, childrenResponse, storeChildren]);

  useEffect(() => {
    if (playersList.length === 0) return;
    if (!selectedPlayerId) {
      const parsedMulti = paramParticipantIds
        ? paramParticipantIds.split(',').map((s) => s.trim()).filter((id) => playersList.some((p) => p.id === id))
        : [];
      if (parsedMulti.length > 0) {
        setSelectedPlayerId(parsedMulti[0]);
        setSelectedPlayerIds(parsedMulti);
        return;
      }
      const matched = paramParticipantId
        ? playersList.find((p) => p.id === paramParticipantId)
        : null;
      const initialId = matched ? matched.id : playersList[0].id;
      setSelectedPlayerId(initialId);
      setSelectedPlayerIds([initialId]);
    } else if (selectedPlayerIds.length === 0) {
      setSelectedPlayerIds([selectedPlayerId]);
    }
  }, [playersList, selectedPlayerId, paramParticipantId, paramParticipantIds]);

  const dateStrip = useMemo(() => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return Array.from({ length: 30 }, (_, idx) => {
      const d = new Date();
      d.setDate(d.getDate() + idx);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        iso,
        dayName: idx === 0 ? 'Today' : days[d.getDay()],
        label: `${months[d.getMonth()]} ${d.getDate()}`,
      };
    });
  }, []);

  const effectiveV3Sport = (coachSport && coachSport.toLowerCase() !== 'sports')
    ? coachSport
    : (sportsList[0] || '');

  const extractHHmm = (iso?: string) => {
    if (!iso) return '';
    try {
      const formatted = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(iso));
      return formatted.startsWith('24:') ? `00:${formatted.slice(3)}` : formatted;
    } catch {
      return '';
    }
  };

  const normalizeV3SlotList = (rawList: any[], dateIso: string) =>
    rawList.map((s: any, idx: number) => {
      const st = s.startTime || s.start || extractHHmm(s.startAt);
      const en = s.endTime || s.end || extractHHmm(s.endAt);
      return {
        _id: s.id || s.slotId || `v3_${dateIso}_${st || idx}`,
        id: s.id || s.slotId || `v3_${dateIso}_${st || idx}`,
        startTime: st,
        endTime: en,
        startAt: s.startAt,
        endAt: s.endAt,
        price: typeof s.pricePaise === 'number' ? Math.round(s.pricePaise / 100) : s.price,
        pricePaise: s.pricePaise,
        sport: s.sport || effectiveV3Sport,
        status: s.available === false || s.bookable === false ? 'unavailable' : 'available',
      };
    });

  const effectiveCoords = coords || (communities[0] ? { lat: communities[0].lat, lng: communities[0].lng } : null);

  const activeAvailabilityIds = user?.role === 'parent'
    ? (selectedPlayerIds.length > 0 ? selectedPlayerIds : (selectedPlayerId ? [selectedPlayerId] : ['self']))
    : ['self'];

  const { data: v3RollingDays = [] } = useQuery({
    queryKey: ['coachRollingV3Days', coachId, effectiveV3Sport, activeAvailabilityIds.join(','), effectiveCoords?.lat, effectiveCoords?.lng],
    queryFn: async () => {
      if (!coachId || !effectiveCoords || !effectiveV3Sport) return [];
      try {
        setV3AvailabilityError(null);
        const qs = new URLSearchParams({
          lat: String(effectiveCoords.lat),
          lng: String(effectiveCoords.lng),
          sport: effectiveV3Sport,
        });
        appendParticipantQueryParams(qs, activeAvailabilityIds, user?.id);
        const res = await api.get(`/v3/coaches/${coachId}/availability?${qs.toString()}`);
        const payload = res.data?.data || res.data || {};
        const days = payload?.days || res.data?.days || [];
        if (Array.isArray(days)) {
          const totalOpen = days.reduce((sum: number, d: any) => {
            const list = Array.isArray(d?.slots) ? d.slots : (Array.isArray(d?.ranges) ? d.ranges : []);
            return sum + list.length;
          }, 0);
          if (totalOpen === 0) {
            setV3AvailabilityError('No open slots found for this coach in the next 30 days. Ensure the coach has added availability for this sport, has an approved base within 5 km, and is approved for live bookings.');
          }
          return days;
        }
        return [];
      } catch (err: any) {
        const code = err?.response?.data?.code || err?.response?.data?.errorCode || '';
        const msg = err?.response?.data?.message || '';
        if (code === 'COACH_DISCOVERY_NOT_FOUND' || err?.response?.status === 404) {
          setV3AvailabilityError('This coach has no bookable slots within 5 km of your current GPS (or is not yet live-eligible).');
        } else if (msg) {
          setV3AvailabilityError(msg);
        }
        return [];
      }
    },
    enabled: !!coachId && !!effectiveCoords && !!effectiveV3Sport,
  });

  useEffect(() => {
    if (paramDate || !Array.isArray(v3RollingDays) || v3RollingDays.length === 0) return;
    const currentDay = v3RollingDays.find((d: any) => (d?.date || d?.localDate) === selectedDate);
    const currentList = Array.isArray(currentDay?.slots) ? currentDay.slots : (Array.isArray(currentDay?.ranges) ? currentDay.ranges : []);
    if (!currentDay || currentList.length === 0) {
      const firstOpenDay = v3RollingDays.find((d: any) => {
        const list = Array.isArray(d?.slots) ? d.slots : (Array.isArray(d?.ranges) ? d.ranges : []);
        return list.length > 0;
      });
      const firstIso = firstOpenDay?.date || firstOpenDay?.localDate;
      if (firstIso && firstIso !== selectedDate) {
        setSelectedDate(firstIso);
      }
    }
  }, [v3RollingDays, paramDate]);

  const { data: slotsResponse, isLoading: isLoadingSlots } = useQuery({
    queryKey: ['coachSlots', coachId, selectedDate, effectiveV3Sport, activeAvailabilityIds.join(','), effectiveCoords?.lat, effectiveCoords?.lng, v3RollingDays.length],
    queryFn: async () => {
      if (!coachId || !selectedDate) return null;
      if (Array.isArray(v3RollingDays) && v3RollingDays.length > 0) {
        const matchedDay = v3RollingDays.find((d: any) => (d?.date || d?.localDate) === selectedDate);
        const daySlots = Array.isArray(matchedDay?.slots)
          ? matchedDay.slots
          : (Array.isArray(matchedDay?.ranges) ? matchedDay.ranges : []);
        return {
          isV3: true,
          data: normalizeV3SlotList(daySlots, selectedDate),
        };
      }
      if (effectiveCoords && effectiveV3Sport) {
        try {
          const qs = new URLSearchParams({
            lat: String(effectiveCoords.lat),
            lng: String(effectiveCoords.lng),
            sport: effectiveV3Sport,
            date: selectedDate,
          });
          appendParticipantQueryParams(qs, activeAvailabilityIds, user?.id);
          const v3Res = await api.get(`/v3/coaches/${coachId}/availability?${qs.toString()}`);
          const payload = v3Res.data?.data || v3Res.data || {};
          const days = payload?.days || v3Res.data?.days;
          if (Array.isArray(days)) {
            const matchedDay = days.find((d: any) => (d?.date || d?.localDate) === selectedDate);
            const daySlots = Array.isArray(matchedDay?.slots)
              ? matchedDay.slots
              : (Array.isArray(matchedDay?.ranges) ? matchedDay.ranges : []);
            return {
              isV3: true,
              data: normalizeV3SlotList(daySlots, selectedDate),
            };
          }
          const flatSlots = payload?.slots || v3Res.data?.slots;
          if (Array.isArray(flatSlots)) {
            return {
              isV3: true,
              data: normalizeV3SlotList(flatSlots, selectedDate),
            };
          }
        } catch (errV3: any) {
          if (errV3?.response?.status && errV3.response.status !== 404) {
            return { isV3: true, data: [] };
          }
        }
      }
      try {
        const res = await api.get(`/slots/coaches/${coachId}/slots`, { params: { date: selectedDate, ...(coachSport ? { sport: coachSport } : {}) } });
        return res.data;
      } catch {
        try {
          const res2 = await api.get(`/coaches/${coachId}/slots`, { params: { date: selectedDate, ...(coachSport ? { sport: coachSport } : {}) } });
          return res2.data;
        } catch {
          try {
            const res3 = await api.get('/coach-app/slots', { params: { coachId, date: selectedDate, ...(coachSport ? { sport: coachSport } : {}) } });
            return res3.data;
          } catch {
            return null;
          }
        }
      }
    },
    enabled: !!coachId && !!selectedDate
  });

  const rawSlotsList = Array.isArray(slotsResponse)
    ? slotsResponse
    : (Array.isArray(slotsResponse?.data)
      ? slotsResponse.data
      : (slotsResponse?.data?.slots || slotsResponse?.slots || []));

  let slots: Slot[] = Array.isArray(rawSlotsList) ? rawSlotsList : [];

  if (!slotsResponse?.isV3 && slots.length === 0 && coach?.availability && Array.isArray(coach.availability)) {
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    const dayName = dayNames[dateObj.getDay()];

    const matchingAvail = coach.availability.filter((a: any) =>
      a.day &&
      a.day.toLowerCase() === dayName.toLowerCase() &&
      (!a.sport || !coachSport || String(a.sport).toLowerCase() === coachSport.toLowerCase())
    );

    const coachBasePrice = Number(
      coach?.individualPrice ??
      coach?.pricePerSession ??
      coach?.fee ??
      coach?.requestedIndividualPrice ??
      coach?.profile?.individualPrice ??
      coach?.profile?.pricePerSession ??
      coach?.profile?.requestedIndividualPrice ??
      coach?.groupPricePerPerson ??
      coach?.requestedGroupPricePerPerson ??
      0
    );

    if (matchingAvail.length > 0) {
      slots = matchingAvail.map((a: any, idx: number) => ({
        _id: a._id || a.id || `avail_${selectedDate}_${idx}`,
        id: a._id || a.id || `avail_${selectedDate}_${idx}`,
        startTime: a.startTime,
        endTime: a.endTime,
        price: Number(a.price ?? a.pricePerPerson ?? coachBasePrice),
        status: 'available',
        sport: coachSport
      }));
    }
  }

  const isSlotPastOrLate = (dateStr: string, startTimeStr: string): boolean => {
    if (!dateStr || !startTimeStr) return false;
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (dateStr < todayStr) return true;
    if (dateStr > todayStr) return false;

    const [year, month, day] = dateStr.split('-').map(Number);
    const clean = startTimeStr.trim().toUpperCase();
    let hours = 0;
    let minutes = 0;

    if (clean.includes('T')) {
      const parsed = new Date(startTimeStr);
      if (!isNaN(parsed.getTime())) {
        return parsed.getTime() <= now.getTime();
      }
    } else {
      const isPM = clean.includes('PM');
      const isAM = clean.includes('AM');
      const timeOnly = clean.replace(/[APM\s]/g, '');
      const parts = timeOnly.split(':').map(Number);
      hours = parts[0] || 0;
      minutes = parts.length >= 2 && !isNaN(parts[1]) ? parts[1] : 0;
      if (isPM && hours < 12) hours += 12;
      else if (isAM && hours === 12) hours = 0;
    }

    const slotStartDateTime = new Date(year, month - 1, day, hours, minutes, 0, 0);
    return slotStartDateTime.getTime() <= now.getTime();
  };

  const availableSlots = slots.filter((slot) => {
    if (isSlotPastOrLate(selectedDate, slot.startTime)) return false;
    const status = String(slot.status || '').toLowerCase();
    if (status === 'cancelled' || status === 'completed' || status === 'past') return false;
    const slotSport = String((slot as any).sport || (slot as any).sportName || '').trim();
    if (coachSport && slotSport && coachSport.toLowerCase() !== 'sports') {
      if (slotSport.toLowerCase() !== coachSport.toLowerCase()) return false;
    }
    return true;
  });

  useEffect(() => {
    if (selectedSlotId && !availableSlots.some(s => (s._id || s.id) === selectedSlotId)) {
      setSelectedSlotId(null);
    }
  }, [selectedDate, availableSlots, selectedSlotId]);

  const formatSlotTime = (timeStr: string) => {
    if (!timeStr) return '';
    if (timeStr.includes('AM') || timeStr.includes('PM')) return timeStr;
    const parts = timeStr.split(':');
    if (parts.length < 2) return timeStr;
    const h = parseInt(parts[0], 10);
    const m = parts[1];
    if (isNaN(h)) return timeStr;
    const ampm = h >= 12 ? 'PM' : 'AM';
    const displayHour = h % 12 || 12;
    return `${displayHour}:${m} ${ampm}`;
  };

  const selectedSlot: any = availableSlots.find(s => (s._id || s.id) === selectedSlotId);
  const isGroupSlot = selectedSlot ? Number(selectedSlot.capacity || 1) > 1 : false;

  const activeSelectedIds = user?.role === 'parent'
    ? (selectedPlayerIds.length > 0 ? selectedPlayerIds : (selectedPlayerId ? [selectedPlayerId] : (playersList[0]?.id ? [playersList[0].id] : [])))
    : (selectedPlayerId ? [selectedPlayerId] : (playersList[0]?.id ? [playersList[0].id] : []));

  const selectedPlayers = playersList.filter(p => activeSelectedIds.includes(p.id));
  const selectedPlayer = selectedPlayers[0] || playersList[0];
  const attendeeCount = Math.max(selectedPlayers.length, 1);
  const isGroupBooking = isGroupSlot || attendeeCount > 1;

  const slotDerivedPrice = selectedSlot
    ? (selectedSlot.pricePerPerson ?? selectedSlot.price ?? (selectedSlot.pricePaise ? selectedSlot.pricePaise / 100 : undefined) ?? (selectedSlot.amountPaise ? selectedSlot.amountPaise / 100 : undefined))
    : undefined;
  const coachIndividualPrice = Number(
    coach?.individualPrice ??
    coach?.pricePerSession ??
    coach?.fee ??
    coach?.requestedIndividualPrice ??
    coach?.profile?.individualPrice ??
    coach?.profile?.pricePerSession ??
    coach?.profile?.requestedIndividualPrice ??
    0
  );
  const coachGroupPrice = Number(
    coach?.groupPricePerPerson ??
    coach?.requestedGroupPricePerPerson ??
    coach?.profile?.groupPricePerPerson ??
    coach?.profile?.requestedGroupPricePerPerson ??
    0
  );
  const unitFee = Number(slotDerivedPrice ?? (isGroupBooking && coachGroupPrice > 0 ? coachGroupPrice : coachIndividualPrice) ?? 0);
  const displayFee = isGroupBooking ? unitFee * attendeeCount : unitFee;

  const handleTogglePlayer = (playerId: string) => {
    if (user?.role === 'parent') {
      setSelectedPlayerIds((prev) => {
        const current = prev.length > 0 ? prev : (selectedPlayerId ? [selectedPlayerId] : []);
        const exists = current.includes(playerId);
        let next: string[];
        if (exists) {
          // Keep at least one player selected
          next = current.length > 1 ? current.filter((id) => id !== playerId) : current;
        } else {
          next = [...current, playerId];
        }
        setSelectedPlayerId(next[0] || playerId);
        return next;
      });
      return;
    }
    setSelectedPlayerId(playerId);
    setSelectedPlayerIds([playerId]);
  };

  const selectedCommunity = useMemo(
    () => communities.find((c) => c.id === selectedCommunityId) || null,
    [communities, selectedCommunityId]
  );

  const coachBaseCoords = useMemo(() => extractCoachBaseCoords(coach), [coach]);

  const communityDistanceKm = useMemo(() => {
    if (!selectedCommunity || !coachBaseCoords) return null;
    return calculateDistanceKm(
      coachBaseCoords.lat,
      coachBaseCoords.lng,
      selectedCommunity.lat,
      selectedCommunity.lng
    );
  }, [selectedCommunity, coachBaseCoords]);

  const isCommunityOutOfRange = communityDistanceKm !== null && communityDistanceKm > 5;

  const openCommunityForm = (existing?: CustomerCommunity) => {
    if (existing) {
      setEditingCommunityId(existing.id);
      setCommName(existing.name);
      setCommAddress(existing.address);
      setCommCity(existing.city);
      setCommContact(existing.contactNumber);
      setCommBlockTower(existing.blockTower || '');
      setCommLandmark(existing.landmark || '');
      setCommInstructions(existing.facilityInstructions || '');
      setCommLat(existing.lat);
      setCommLng(existing.lng);
    } else {
      setEditingCommunityId(null);
      setCommName('');
      setCommAddress('');
      setCommCity(coachLocation || '');
      setCommContact(user?.phone || '');
      setCommBlockTower('');
      setCommLandmark('');
      setCommInstructions('');
      setCommLat(coords?.lat ?? null);
      setCommLng(coords?.lng ?? null);
    }
    setVenueModalVisible(true);
  };

  const handleUseCurrentGpsForCommunity = async () => {
    setIsLocatingComm(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Location Required', 'Please enable location permission to pin your community.');
        setIsLocatingComm(false);
        return;
      }
      const pos =
        (await Location.getLastKnownPositionAsync().catch(() => null)) ||
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      if (pos?.coords) {
        setCommLat(pos.coords.latitude);
        setCommLng(pos.coords.longitude);
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        try {
          const rev = await Location.reverseGeocodeAsync({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          });
          if (rev?.[0]) {
            const addr = [rev[0].name, rev[0].street, rev[0].district].filter(Boolean).join(', ');
            const cityVal = (rev[0].city || rev[0].region || '').trim();
            if (addr && !commAddress) setCommAddress(addr);
            if (cityVal && !commCity) setCommCity(cityVal);
          }
        } catch (_) {}
      }
    } catch (_) {
      Alert.alert('GPS Error', 'Could not fetch current GPS location. Please try again.');
    } finally {
      setIsLocatingComm(false);
    }
  };

  const handleSaveCommunity = async () => {
    if (!commName.trim()) {
      Alert.alert('Required', 'Please enter your community name.');
      return;
    }
    if (!commAddress.trim()) {
      Alert.alert('Required', 'Please enter the community address.');
      return;
    }
    if (!commCity.trim()) {
      Alert.alert('Required', 'Please enter the city.');
      return;
    }
    if (!commContact.trim() || commContact.trim().length < 8) {
      Alert.alert('Required', 'Please enter a valid contact number.');
      return;
    }
    if (commLat === null || commLng === null) {
      Alert.alert('Map Location Required', 'Please tap "Use Current GPS Location" to set the community coordinates.');
      return;
    }

    try {
      const existing = editingCommunityId ? communities.find((c) => c.id === editingCommunityId) : undefined;
      const { saved, list } = await upsertSavedCommunityV3(
        user?.id || 'guest',
        {
          id: editingCommunityId || undefined,
          expectedRevision: existing?.revision ?? 1,
          name: commName.trim(),
          address: commAddress.trim(),
          city: commCity.trim(),
          contactNumber: commContact.trim(),
          lat: commLat,
          lng: commLng,
          blockTower: commBlockTower.trim() || undefined,
          landmark: commLandmark.trim() || undefined,
          facilityInstructions: commInstructions.trim() || undefined,
        },
        communities
      );
      setCommunities(list);
      setSelectedCommunityId(saved.id);
      setVenueModalVisible(false);
    } catch (err: any) {
      Alert.alert('Community Error', err?.response?.data?.message || 'Could not save community. Please try again.');
    }
  };

  const formatReadableDate = (iso: string) => {
    try {
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return iso;
    }
  };

  const handleContinueToCheckout = () => {
    if (user?.role === 'parent' && !selectedPlayer) {
      Alert.alert('Select Player', 'Please select or add a player for this session.');
      return;
    }
    if (selectedPlayers.some((p: any) => p.isSelf && p.isIncomplete)) {
      Alert.alert(
        'Complete Your Profile',
        'Please add your name in your profile before booking a session for yourself.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Edit Profile',
            onPress: () => router.push(user?.role === 'parent' ? '/(parent)/profile/edit' : '/(individual)/profile/edit' as any),
          },
        ]
      );
      return;
    }
    if (!selectedDate) {
      Alert.alert('Select Date', 'Please select a date.');
      return;
    }
    if (!selectedSlotId || !selectedSlot) {
      Alert.alert('Select Time Slot', 'Please select an available time slot.');
      return;
    }
    if (!selectedCommunity) {
      Alert.alert('Community Venue Required', 'Please select or add your Community Venue before proceeding.');
      openCommunityForm();
      return;
    }
    if (isCommunityOutOfRange) {
      Alert.alert(
        'Coach Unavailable',
        'This Coach is unavailable at the selected community location. Please select another Coach.'
      );
      return;
    }
    const resolvedSport = resolveSessionSport(selectedSlot, coach) || coachSport;
    const finalTotal = displayFee;
    const timeFormatted = `${formatSlotTime(selectedSlot.startTime)} - ${formatSlotTime(selectedSlot.endTime)}`;
    const sessionTitle = resolveSessionTitle(selectedSlot, coach) || `${resolvedSport} Coaching`;
    const childIdsList = selectedPlayers.filter(p => p.isChild).map(p => p.id);
    const childIdsParam = childIdsList.join(',');
    const includeSelfParam = selectedPlayers.some(p => p.isSelf) ? 'true' : 'false';
    const studentNamesParam = selectedPlayers.map(p => p.isSelf ? `${p.name} (Myself)` : p.name).join(', ') || user?.name || 'Myself';
    const fullLocation = `${selectedCommunity.name}, ${selectedCommunity.address}, ${selectedCommunity.city}`;
    const firstSelectedChild = selectedPlayers.find(p => p.isChild);
    const participantIdVal = firstSelectedChild ? firstSelectedChild.id : '';

    router.push({
      pathname: '/payment',
      params: {
        coachId: coachId || '',
        slotId: selectedSlotId,
        occurrenceId: '',
        courtId: '',
        courtName: '',
        participantId: participantIdVal,
        lat: String(selectedCommunity.lat),
        lng: String(selectedCommunity.lng),
        coachBaseLat: coachBaseCoords ? String(coachBaseCoords.lat) : '',
        coachBaseLng: coachBaseCoords ? String(coachBaseCoords.lng) : '',
        venueId: '',
        venueConfirmed: 'true',
        savedCommunityId: selectedCommunity.id,
        rawStartTime: selectedSlot.startTime,
        communityName: selectedCommunity.name,
        communityAddress: selectedCommunity.address,
        communityCity: selectedCommunity.city,
        communityContact: selectedCommunity.contactNumber,
        communityBlockTower: selectedCommunity.blockTower || '',
        communityLandmark: selectedCommunity.landmark || '',
        communityInstructions: selectedCommunity.facilityInstructions || '',
        childId: firstSelectedChild ? firstSelectedChild.id : '',
        childIds: childIdsParam,
        includeSelf: includeSelfParam,
        attendeeCount: String(attendeeCount),
        unitPrice: String(unitFee),
        sessionType: isGroupBooking ? 'group' : 'individual',
        studentName: studentNamesParam,
        date: selectedDate,
        time: timeFormatted,
        price: String(unitFee),
        totalAmount: String(finalTotal),
        coachName,
        coachSport: resolvedSport,
        sessionTitle,
        location: fullLocation,
        venueName: selectedCommunity.name,
        venueCity: selectedCommunity.city,
        coachExperience: String(experience),
        coachRating: String(rating),
        coachReviews: String(reviews),
      }
    });
  };

  const getSportIcon = (sportName: string): any => {
    const s = sportName.toLowerCase();
    if (s.includes('badminton') || s.includes('tennis') || s.includes('pickleball')) return 'tennisball-outline';
    if (s.includes('football') || s.includes('soccer')) return 'football-outline';
    if (s.includes('basketball')) return 'basketball-outline';
    if (s.includes('fitness') || s.includes('gym')) return 'barbell-outline';
    return 'ribbon-outline';
  };

  return (
    <View className="flex-1 bg-[#EEF3F9]">
      {/* Dark Navy Header + Compact Coach Card */}
      <View style={{ backgroundColor: '#0B1E3D', paddingTop: insets.top + 6, paddingBottom: 16 }} className="px-4">
        <View className="flex-row items-center justify-between mb-3">
          <TouchableOpacity onPress={() => router.back()} className="p-2 -ml-2">
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Typography variant="h2" color="white" weight="bold" className="font-outfit-bold text-[18px]">
            Book a Session
          </Typography>
          <View style={{ width: 36 }} />
        </View>

        <View className="rounded-2xl p-3 flex-row items-center relative overflow-hidden" style={{ backgroundColor: '#122B54' }}>
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: -10,
              bottom: -15,
              width: 80,
              height: 80,
              borderRadius: 40,
              backgroundColor: 'rgba(255, 81, 0, 0.28)',
            }}
          />
          <View className="w-14 h-14 rounded-2xl bg-white/15 items-center justify-center mr-3 overflow-hidden">
            {coach?.avatar ? (
              <Image source={{ uri: coach.avatar }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <Typography variant="subtitle1" color="white" weight="bold" className="font-outfit-bold text-[18px]">
                {coachInitials}
              </Typography>
            )}
          </View>

          <View className="flex-1 mr-2">
            <View className="flex-row items-center">
              <Typography variant="subtitle1" color="white" weight="bold" className="font-outfit-bold text-[16px] mr-1" numberOfLines={1}>
                {coachName}
              </Typography>
              <Ionicons name="checkmark-circle" size={15} color="#FF6B00" />
            </View>
            <Typography variant="caption" color="white" className="font-outfit text-[11px] text-white/80">
              {coachSport} Coach
            </Typography>
            <View className="flex-row items-center bg-white/15 self-start px-2 py-0.5 rounded-full mt-1">
              <Ionicons name="star" size={10} color="#FACC15" />
              <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold text-[10px] ml-1">
                {rating} {reviews > 0 ? `(${reviews} Reviews)` : '• No reviews'}
              </Typography>
            </View>
          </View>

          <View className="border-l border-white/15 pl-3 items-start justify-center">
            <View className="flex-row items-center mb-1">
              <Ionicons name="trophy-outline" size={13} color="#FF7A00" />
              <Typography variant="caption" color="white" weight="semibold" className="font-outfit-semibold text-[11px] ml-1">
                {experience} Exp
              </Typography>
            </View>
            <View className="flex-row items-center">
              <Ionicons name="people-outline" size={13} color="#FF7A00" />
              <Typography variant="caption" color="white" className="font-outfit text-[10px] text-white/85 ml-1">
                {sessionsOrTrained} Sessions
              </Typography>
            </View>
          </View>
        </View>
      </View>

      {isLoadingCoach ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="#FF5100" />
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} className="flex-1 px-4 pt-3.5" contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 100, 120) }}>
          {/* 1. Select Player */}
          <View className="bg-white rounded-2xl p-3.5 mb-3 shadow-sm border border-gray-100">
            <View className="flex-row items-center justify-between mb-2.5">
              <View className="flex-row items-center">
                <Ionicons name="people-outline" size={17} color="#0F2C59" />
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px] ml-1.5">
                  Select Player
                </Typography>
              </View>
              {user?.role === 'parent' && (
                <View className={`px-2 py-0.5 rounded-full ${attendeeCount > 1 ? 'bg-[#FFF0E6]' : 'bg-gray-100'}`}>
                  <Typography
                    variant="caption"
                    weight="bold"
                    className="font-outfit-bold text-[10px]"
                    style={{ color: attendeeCount > 1 ? '#FF5100' : '#64748B' }}
                  >
                    {attendeeCount > 1 ? `${attendeeCount} Selected • Group` : 'Multi-select for Group'}
                  </Typography>
                </View>
              )}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View className="flex-row gap-2.5">
                {playersList.map((player) => {
                  const isSel = activeSelectedIds.includes(player.id);
                  return (
                    <TouchableOpacity
                      key={player.id}
                      onPress={() => handleTogglePlayer(player.id)}
                      activeOpacity={0.8}
                      className={`flex-row items-center px-3 py-2.5 rounded-xl border ${
                        isSel ? 'border-[#FF5100] bg-[#FFF8F4]' : 'border-gray-200 bg-white'
                      }`}
                    >
                      <View className="w-8 h-8 rounded-full bg-blue-100 items-center justify-center mr-2.5">
                        <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px]">
                          {player.name.charAt(0).toUpperCase()}
                        </Typography>
                      </View>
                      <View className="mr-3">
                        <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[13px]">
                          {player.name}
                        </Typography>
                        <Typography variant="caption" color="muted" className="font-outfit text-[10px]">
                          {player.age}
                        </Typography>
                      </View>
                      <View
                        className={`w-5 h-5 rounded-full items-center justify-center ${
                          isSel ? 'bg-[#FF5100]' : 'border border-gray-300'
                        }`}
                      >
                        {isSel && <Ionicons name="checkmark" size={12} color="#FFFFFF" />}
                      </View>
                    </TouchableOpacity>
                  );
                })}

                {user?.role === 'parent' && (
                  <TouchableOpacity
                    onPress={() => router.push('/(parent)/family/add-child')}
                    activeOpacity={0.8}
                    className="flex-row items-center px-3.5 py-2.5 rounded-xl border border-dashed border-gray-300 bg-[#F8FAFC]"
                  >
                    <View className="w-7 h-7 rounded-full bg-[#FFF0E6] items-center justify-center mr-2">
                      <Ionicons name="add" size={16} color="#FF5100" />
                    </View>
                    <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px]">
                      Add Player
                    </Typography>
                  </TouchableOpacity>
                )}
              </View>
            </ScrollView>
            {selectedPlayers.some((p: any) => p.isSelf && p.isIncomplete) && (
              <TouchableOpacity
                onPress={() => router.push((user?.role === 'parent' ? '/(parent)/profile/edit' : '/(individual)/profile/edit') as any)}
                activeOpacity={0.8}
                className="mt-2.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 flex-row items-center justify-between"
              >
                <View className="flex-row items-center flex-1 mr-2">
                  <Ionicons name="alert-circle-outline" size={16} color="#B45309" />
                  <Typography variant="caption" className="font-outfit text-[11px] text-amber-800 ml-1.5 flex-1">
                    Complete your profile name to book for yourself.
                  </Typography>
                </View>
                <Typography variant="caption" weight="bold" className="font-outfit-bold text-[11px] text-[#FF5100]">
                  Complete
                </Typography>
              </TouchableOpacity>
            )}
          </View>

          {/* 2. Choose Sport (only shown if sport was not already chosen from Sports / Coach Profile) */}
          {!paramSport && sportsList.length > 1 && (
            <View className="bg-white rounded-2xl p-3.5 mb-3 shadow-sm border border-gray-100">
              <View className="flex-row items-center mb-2.5">
                <Ionicons name="tennisball-outline" size={17} color="#0F2C59" />
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px] ml-1.5">
                  Choose Sport
                </Typography>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View className="flex-row gap-2.5">
                  {sportsList.map((sp) => {
                    const isSel = coachSport === sp;
                    return (
                      <TouchableOpacity
                        key={sp}
                        onPress={() => setSelectedSport(sp)}
                        activeOpacity={0.8}
                        className={`flex-row items-center px-3.5 py-2 rounded-xl border ${
                          isSel ? 'border-[#FF5100] bg-[#FFF8F4]' : 'border-gray-200 bg-white'
                        }`}
                      >
                        <Ionicons name={getSportIcon(sp)} size={15} color={isSel ? '#FF5100' : '#0F2C59'} />
                        <Typography
                          variant="caption"
                          weight="bold"
                          className="font-outfit-bold text-[12px] mx-2"
                          style={{ color: isSel ? '#FF5100' : '#0F2C59' }}
                        >
                          {sp}
                        </Typography>
                        <View
                          className={`w-4 h-4 rounded-full items-center justify-center ${
                            isSel ? 'bg-[#FF5100]' : 'border border-gray-300'
                          }`}
                        >
                          {isSel && <Ionicons name="checkmark" size={10} color="#FFFFFF" />}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>
            </View>
          )}

          {/* 3. Select Community Venue (Outside Venue = Coming Soon) */}
          <View className="bg-white rounded-2xl p-3.5 mb-3 shadow-sm border border-gray-100">
            <View className="flex-row items-center justify-between mb-2.5">
              <View className="flex-row items-center">
                <Ionicons name="business-outline" size={17} color="#0F2C59" />
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px] ml-1.5">
                  Community Venue
                </Typography>
              </View>
              <TouchableOpacity onPress={() => openCommunityForm()}>
                <Typography variant="caption" weight="bold" className="font-outfit-bold text-[12px]" style={{ color: '#FF5100' }}>
                  + Add Community
                </Typography>
              </TouchableOpacity>
            </View>

            {/* Venue Type Selector */}
            <View className="flex-row gap-2 mb-3">
              <View className="flex-1 py-2 px-3 rounded-xl bg-[#FFF8F4] border border-[#FF5100] flex-row items-center justify-center">
                <Ionicons name="checkmark-circle" size={14} color="#FF5100" />
                <Typography variant="caption" weight="bold" className="font-outfit-bold text-[11px] ml-1.5" style={{ color: '#FF5100' }}>
                  Community Venue
                </Typography>
              </View>
              <View className="flex-1 py-2 px-3 rounded-xl bg-gray-100 border border-gray-200 flex-row items-center justify-center opacity-70">
                <Typography variant="caption" color="muted" weight="semibold" className="font-outfit-semibold text-[11px]">
                  Outside Venue
                </Typography>
                <View className="bg-gray-200 px-1.5 py-0.5 rounded ml-1.5">
                  <Typography variant="caption" className="text-gray-600 font-outfit-bold text-[8px]">
                    Coming Soon
                  </Typography>
                </View>
              </View>
            </View>

            {communities.length === 0 ? (
              <TouchableOpacity
                onPress={() => openCommunityForm()}
                className="bg-[#FFF8F4] border border-dashed border-[#FF5100] rounded-xl p-3.5 items-center"
              >
                <Ionicons name="add-circle-outline" size={22} color="#FF5100" />
                <Typography variant="caption" weight="bold" className="font-outfit-bold text-[13px] mt-1" style={{ color: '#FF5100' }}>
                  Enter Your Community Details
                </Typography>
                <Typography variant="caption" color="muted" align="center" className="font-outfit text-[10px] mt-0.5">
                  Save and reuse your apartment, gated community, or society location
                </Typography>
              </TouchableOpacity>
            ) : (
              <View className="gap-2">
                {communities.map((comm) => {
                  const isSel = selectedCommunityId === comm.id;
                  return (
                    <TouchableOpacity
                      key={comm.id}
                      onPress={() => setSelectedCommunityId(comm.id)}
                      activeOpacity={0.85}
                      className={`flex-row items-center p-3 rounded-xl border ${
                        isSel ? 'border-[#FF5100] bg-[#FFF8F4]' : 'border-gray-200 bg-[#F8FAFC]'
                      }`}
                    >
                      <Ionicons
                        name={isSel ? 'radio-button-on' : 'radio-button-off'}
                        size={18}
                        color={isSel ? '#FF5100' : '#9CA3AF'}
                      />
                      <View className="flex-1 mx-2.5">
                        <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[13px]" numberOfLines={1}>
                          {comm.name}{comm.blockTower ? ` · ${comm.blockTower}` : ''}
                        </Typography>
                        <Typography variant="caption" color="muted" className="font-outfit text-[11px]" numberOfLines={1}>
                          {comm.address}, {comm.city}
                        </Typography>
                      </View>
                      <TouchableOpacity
                        onPress={() => openCommunityForm(comm)}
                        className="p-1.5 rounded-lg bg-white border border-gray-200"
                      >
                        <Ionicons name="create-outline" size={14} color="#0F2C59" />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {isCommunityOutOfRange && (
              <View className="mt-2.5 p-3 rounded-xl bg-red-50 border border-red-200 flex-row items-start">
                <Ionicons name="alert-circle" size={16} color="#DC2626" style={{ marginTop: 1 }} />
                <Typography variant="caption" className="text-red-700 font-outfit-semibold text-[11px] ml-2 flex-1">
                  This Coach is unavailable at the selected community location. Please select another Coach.
                </Typography>
              </View>
            )}

            <Typography variant="caption" color="muted" className="font-outfit text-[10px] mt-2.5">
              Arenova provides coaching only. Courts and facility access remain the customer's responsibility.
            </Typography>
          </View>

          {/* 4. Select Date */}
          <View className="bg-white rounded-2xl p-3.5 mb-3 shadow-sm border border-gray-100">
            <View className="flex-row items-center mb-2.5">
              <Ionicons name="calendar-outline" size={17} color="#0F2C59" />
              <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px] ml-1.5">
                Select Date
              </Typography>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View className="flex-row gap-2">
                {dateStrip.map((d) => {
                  const isSel = selectedDate === d.iso;
                  const matchingV3Day = Array.isArray(v3RollingDays)
                    ? v3RollingDays.find((vd: any) => (vd?.date || vd?.localDate) === d.iso)
                    : null;
                  const hasOpenSlots = Boolean(matchingV3Day && Array.isArray(matchingV3Day.slots) && matchingV3Day.slots.length > 0);
                  return (
                    <TouchableOpacity
                      key={d.iso}
                      onPress={() => {
                        setSelectedDate(d.iso);
                        setSelectedSlotId(null);
                      }}
                      activeOpacity={0.8}
                      className={`px-3.5 py-2 rounded-xl border items-center min-w-[64px] ${
                        isSel ? 'border-[#FF5100] bg-[#FFF8F4]' : 'border-gray-200 bg-white'
                      }`}
                    >
                      <Typography
                        variant="caption"
                        weight="bold"
                        className="font-outfit-bold text-[11px]"
                        style={{ color: isSel ? '#FF5100' : '#0F2C59' }}
                      >
                        {d.dayName}
                      </Typography>
                      <Typography
                        variant="caption"
                        className="font-outfit text-[11px] mt-0.5"
                        style={{ color: isSel ? '#FF5100' : '#64748B' }}
                      >
                        {d.label}
                      </Typography>
                      {hasOpenSlots && (
                        <View className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1" />
                      )}
                    </TouchableOpacity>
                  );
                })}

                <TouchableOpacity
                  onPress={() => setCalendarModalVisible(true)}
                  activeOpacity={0.8}
                  className="px-3 py-2 rounded-xl border border-gray-200 bg-[#F8FAFC] items-center justify-center min-w-[68px]"
                >
                  <Ionicons name="calendar-outline" size={15} color="#0F2C59" />
                  <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold text-[10px] mt-0.5">
                    More Dates
                  </Typography>
                </TouchableOpacity>
              </View>
            </ScrollView>

            {v3AvailabilityError ? (
              <View className="mt-2.5 p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex-row items-center">
                <Ionicons name="information-circle-outline" size={15} color="#D97706" />
                <Typography variant="caption" className="text-amber-800 text-[11px] ml-2 flex-1">
                  {v3AvailabilityError}
                </Typography>
              </View>
            ) : null}
          </View>

          {/* 5. Select Time Slot */}
          <View className="bg-white rounded-2xl p-3.5 mb-3 shadow-sm border border-gray-100">
            <View className="flex-row items-center mb-2.5">
              <Ionicons name="time-outline" size={17} color="#0F2C59" />
              <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px] ml-1.5">
                Select Time Slot
              </Typography>
            </View>

            {isLoadingSlots ? (
              <View className="py-5 items-center">
                <ActivityIndicator color="#FF5100" />
              </View>
            ) : availableSlots.length === 0 ? (
              <View className="py-5 items-center bg-[#F8FAFC] rounded-xl border border-gray-100 px-4">
                <Ionicons name="calendar-clear-outline" size={26} color="#9CA3AF" />
                <Typography variant="caption" color="muted" align="center" className="font-outfit mt-1.5">
                  No available slots for this date. Try another date above.
                </Typography>
              </View>
            ) : (
              <View className="flex-row flex-wrap gap-2">
                {availableSlots.map((slot: any) => {
                  const sid = slot._id || slot.id || '';
                  const isSel = selectedSlotId === sid;
                  const timeLabel = `${formatSlotTime(slot.startTime)} – ${formatSlotTime(slot.endTime)}`;
                  const slotCap = Number(slot.capacity || 1);
                  const slotPriceVal = Number(
                    slot.pricePerPerson ?? slot.price ?? (slot.pricePaise ? slot.pricePaise / 100 : undefined) ?? (slotCap > 1 && coachGroupPrice > 0 ? coachGroupPrice : coachIndividualPrice) ?? 0
                  );
                  return (
                    <TouchableOpacity
                      key={sid}
                      onPress={() => setSelectedSlotId(sid)}
                      activeOpacity={0.8}
                      style={{ width: '48.5%' }}
                      className={`px-3 py-2.5 rounded-xl border flex-row items-center justify-between ${
                        isSel ? 'border-[#FF5100] bg-[#FFF8F4]' : 'border-gray-200 bg-white'
                      }`}
                    >
                      <View className="flex-1 mr-1">
                        <Typography
                          variant="caption"
                          weight="bold"
                          className="font-outfit-bold text-[11px]"
                          style={{ color: isSel ? '#FF5100' : '#0F2C59' }}
                          numberOfLines={1}
                        >
                          {timeLabel}
                        </Typography>
                        <Typography variant="caption" color="muted" className="font-outfit text-[10px] mt-0.5" numberOfLines={1}>
                          {slotCap > 1 ? 'Group' : '1-on-1'}{slotPriceVal > 0 ? ` • ₹${slotPriceVal}` : ''}
                        </Typography>
                      </View>
                      {isSel && (
                        <View className="w-4 h-4 rounded-full bg-[#FF5100] items-center justify-center ml-1">
                          <Ionicons name="checkmark" size={10} color="#FFFFFF" />
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>

          {/* 6. Session Summary & Coaching Fee */}
          <View className="bg-white rounded-2xl p-3.5 mb-3 shadow-sm border border-gray-100">
            <View className="flex-row items-center mb-2.5">
              <Ionicons name="document-text-outline" size={17} color="#0F2C59" />
              <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px] ml-1.5">
                Session Summary
              </Typography>
            </View>

            <View className="bg-[#FFF8F4] rounded-xl p-3 border border-orange-100 flex-row items-center justify-between mb-3">
              <View className="flex-1 flex-row items-center pr-2 border-r border-orange-200/70">
                <Ionicons name="calendar" size={16} color="#FF5100" />
                <View className="ml-2 flex-1">
                  <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[11px]" numberOfLines={1}>
                    {formatReadableDate(selectedDate)}
                  </Typography>
                  <Typography variant="caption" color="muted" className="font-outfit text-[10px]" numberOfLines={1}>
                    {selectedSlot ? `${formatSlotTime(selectedSlot.startTime)} – ${formatSlotTime(selectedSlot.endTime)}` : 'Select a time slot'}
                  </Typography>
                </View>
              </View>
              <View className="flex-1 flex-row items-center pl-2.5">
                <Ionicons name="location" size={16} color="#FF5100" />
                <View className="ml-2 flex-1">
                  <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[11px]" numberOfLines={1}>
                    {(selectedSlot as any)?.locationName || (selectedSlot as any)?.location || coachLocation || 'Training Location'}
                  </Typography>
                  <Typography variant="caption" color="muted" className="font-outfit text-[10px]" numberOfLines={1}>
                    {coachSport} Session
                  </Typography>
                </View>
              </View>
            </View>

            <View className="flex-row items-center justify-between pt-1">
              <View className="flex-row items-center">
                <Ionicons name="school-outline" size={17} color="#0F2C59" />
                <View className="ml-1.5">
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px]">
                    Coaching Fee
                  </Typography>
                  {isGroupBooking && attendeeCount > 1 && unitFee > 0 ? (
                    <Typography variant="caption" color="muted" className="font-outfit text-[10px]">
                      ₹{unitFee} × {attendeeCount} players (Group)
                    </Typography>
                  ) : (coachIndividualPrice > 0 || coachGroupPrice > 0) ? (
                    <Typography variant="caption" color="muted" className="font-outfit text-[10px]">
                      {coachIndividualPrice > 0 ? `1-on-1: ₹${coachIndividualPrice}` : ''}
                      {coachIndividualPrice > 0 && coachGroupPrice > 0 ? ' • ' : ''}
                      {coachGroupPrice > 0 ? `Group: ₹${coachGroupPrice}/player` : ''}
                    </Typography>
                  ) : null}
                </View>
              </View>
              <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold text-[16px]">
                {displayFee > 0 ? (
                  <>
                    ₹{displayFee} <Typography variant="caption" color="muted" className="font-outfit text-[12px]">{isGroupBooking && attendeeCount > 1 ? 'total' : '/ session'}</Typography>
                  </>
                ) : (
                  <Typography variant="caption" color="muted" className="font-outfit text-[12px]">Select a slot</Typography>
                )}
              </Typography>
            </View>
          </View>
        </ScrollView>
      )}

      {/* Sticky Bottom CTA */}
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          width: '100%',
          backgroundColor: '#FFFFFF',
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom + 14, 24),
          borderTopWidth: 1,
          borderTopColor: '#F3F4F6',
          zIndex: 20,
        }}
      >
        <TouchableOpacity
          onPress={handleContinueToCheckout}
          activeOpacity={0.88}
          className={`rounded-full py-3.5 flex-row items-center justify-center shadow-md ${
            selectedSlotId ? 'bg-[#FF5100]' : 'bg-gray-300'
          }`}
        >
          <Typography variant="subtitle1" color="white" weight="bold" className="font-outfit-bold text-[16px] mr-1.5">
            Continue to Checkout
          </Typography>
          <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* Calendar Modal for More Dates */}
      <Modal
        visible={calendarModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCalendarModalVisible(false)}
      >
        <View className="flex-1 bg-black/50 justify-end">
          <View className="bg-white rounded-t-3xl p-5" style={{ paddingBottom: Math.max(insets.bottom + 16, 24) }}>
            <View className="flex-row items-center justify-between mb-3">
              <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold">
                Choose Date
              </Typography>
              <TouchableOpacity onPress={() => setCalendarModalVisible(false)} className="p-1.5 bg-gray-100 rounded-full">
                <Ionicons name="close" size={20} color="#0F2C59" />
              </TouchableOpacity>
            </View>
            <Calendar
              minDate={today}
              onDayPress={(day: any) => {
                setSelectedDate(day.dateString);
                setSelectedSlotId(null);
                setCalendarModalVisible(false);
              }}
              markedDates={{
                [selectedDate]: { selected: true, selectedColor: '#FF5100' }
              }}
              theme={{
                selectedDayBackgroundColor: '#FF5100',
                todayTextColor: '#FF5100',
                arrowColor: '#FF5100',
              }}
            />
          </View>
        </View>
      </Modal>

      {/* Create / Edit Community Modal */}
      <Modal
        visible={venueModalVisible}
        transparent
        statusBarTranslucent
        presentationStyle="overFullScreen"
        animationType="fade"
        onRequestClose={() => setVenueModalVisible(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 44, 89, 0.55)',
            justifyContent: 'center',
            paddingHorizontal: 16,
            paddingTop: Math.max(insets.top, 20),
            paddingBottom: Math.max(insets.bottom, 20),
          }}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={{ width: '100%', maxHeight: '90%' }}
          >
            <View
              style={{
                backgroundColor: '#FFFFFF',
                borderRadius: 24,
                padding: 20,
                maxHeight: '100%',
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 8 },
                shadowOpacity: 0.2,
                shadowRadius: 16,
                elevation: 10,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold">
                  {editingCommunityId ? 'Edit Community' : 'Add Community Venue'}
                </Typography>
                <TouchableOpacity
                  onPress={() => setVenueModalVisible(false)}
                  style={{ padding: 6, backgroundColor: '#F3F4F6', borderRadius: 9999 }}
                >
                  <Ionicons name="close" size={20} color="#0F2C59" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: 8 }}
              >
                <TouchableOpacity
                  onPress={handleUseCurrentGpsForCommunity}
                  disabled={isLocatingComm}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: '#FFF8F4',
                    borderWidth: 1,
                    borderColor: '#FF5100',
                    borderRadius: 12,
                    paddingVertical: 10,
                    paddingHorizontal: 16,
                    marginBottom: 14,
                  }}
                >
                  {isLocatingComm ? (
                    <ActivityIndicator size="small" color="#FF5100" />
                  ) : (
                    <>
                      <Ionicons name="navigate" size={16} color="#FF5100" />
                      <Typography variant="caption" weight="bold" className="font-outfit-bold text-[12px] ml-1.5" style={{ color: '#FF5100' }}>
                        {commLat !== null && commLng !== null ? `GPS Pinned (${commLat.toFixed(4)}, ${commLng.toFixed(4)})` : 'Use Current GPS Location *'}
                      </Typography>
                    </>
                  )}
                </TouchableOpacity>

                <Typography variant="caption" color="secondary" weight="semibold" style={{ marginBottom: 4 }}>
                  Community Name *
                </Typography>
                <TextInput
                  value={commName}
                  onChangeText={setCommName}
                  style={{
                    borderWidth: 1,
                    borderColor: '#E5E7EB',
                    borderRadius: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    marginBottom: 10,
                    fontSize: 13,
                    color: '#0B1E3D',
                    backgroundColor: '#FFFFFF',
                  }}
                />

                <Typography variant="caption" color="secondary" weight="semibold" style={{ marginBottom: 4 }}>
                  Address *
                </Typography>
                <TextInput
                  value={commAddress}
                  onChangeText={setCommAddress}
                  style={{
                    borderWidth: 1,
                    borderColor: '#E5E7EB',
                    borderRadius: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    marginBottom: 10,
                    fontSize: 13,
                    color: '#0B1E3D',
                    backgroundColor: '#FFFFFF',
                  }}
                />

                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Typography variant="caption" color="secondary" weight="semibold" style={{ marginBottom: 4 }}>
                      City *
                    </Typography>
                    <TextInput
                      value={commCity}
                      onChangeText={setCommCity}
                      style={{
                        borderWidth: 1,
                        borderColor: '#E5E7EB',
                        borderRadius: 12,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        fontSize: 13,
                        color: '#0B1E3D',
                        backgroundColor: '#FFFFFF',
                      }}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Typography variant="caption" color="secondary" weight="semibold" style={{ marginBottom: 4 }}>
                      Contact Number *
                    </Typography>
                    <TextInput
                      value={commContact}
                      onChangeText={setCommContact}
                      keyboardType="phone-pad"
                      style={{
                        borderWidth: 1,
                        borderColor: '#E5E7EB',
                        borderRadius: 12,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        fontSize: 13,
                        color: '#0B1E3D',
                        backgroundColor: '#FFFFFF',
                      }}
                    />
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Typography variant="caption" color="muted" weight="semibold" style={{ marginBottom: 4 }}>
                      Block / Tower (Optional)
                    </Typography>
                    <TextInput
                      value={commBlockTower}
                      onChangeText={setCommBlockTower}
                      style={{
                        borderWidth: 1,
                        borderColor: '#E5E7EB',
                        borderRadius: 12,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        fontSize: 13,
                        color: '#0B1E3D',
                        backgroundColor: '#FFFFFF',
                      }}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Typography variant="caption" color="muted" weight="semibold" style={{ marginBottom: 4 }}>
                      Landmark (Optional)
                    </Typography>
                    <TextInput
                      value={commLandmark}
                      onChangeText={setCommLandmark}
                      style={{
                        borderWidth: 1,
                        borderColor: '#E5E7EB',
                        borderRadius: 12,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        fontSize: 13,
                        color: '#0B1E3D',
                        backgroundColor: '#FFFFFF',
                      }}
                    />
                  </View>
                </View>

                <Typography variant="caption" color="muted" weight="semibold" style={{ marginBottom: 4 }}>
                  Facility Instructions (Optional)
                </Typography>
                <TextInput
                  value={commInstructions}
                  onChangeText={setCommInstructions}
                  style={{
                    borderWidth: 1,
                    borderColor: '#E5E7EB',
                    borderRadius: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    marginBottom: 16,
                    fontSize: 13,
                    color: '#0B1E3D',
                    backgroundColor: '#FFFFFF',
                  }}
                />

                <TouchableOpacity
                  onPress={handleSaveCommunity}
                  style={{
                    backgroundColor: '#FF5100',
                    borderRadius: 9999,
                    paddingVertical: 14,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Typography variant="subtitle1" color="white" weight="bold" className="font-outfit-bold">
                    {editingCommunityId ? 'Save Changes' : 'Save & Select Community'}
                  </Typography>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}
