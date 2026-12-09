import React, { useState, useMemo, useEffect } from 'react';
import { View, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Modal, Image } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Typography } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Calendar } from 'react-native-calendars';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore, showThemedModal } from '@/store';
import { resolveSessionSport, resolveSessionTitle } from '@/utils/sessionFormatter';
import * as Location from 'expo-location';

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
  const { coachId, sport: paramSport, lat: paramLat, lng: paramLng, venueId: paramVenueId, venueName: paramVenueName, venueCity: paramVenueCity, venueAddress: paramVenueAddress } = useLocalSearchParams<{
    coachId?: string;
    sport?: string;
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

  const today = new Date().toISOString().split('T')[0];
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [selectedCourtId, setSelectedCourtId] = useState<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [selectedSport, setSelectedSport] = useState<string>(paramSport || '');
  const [calendarModalVisible, setCalendarModalVisible] = useState(false);
  const [venueModalVisible, setVenueModalVisible] = useState(false);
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

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status === 'granted') {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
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
  const coachLocation = (
    (typeof coach?.location === 'string' && coach.location.trim()) ||
    coach?.baseLocation?.address ||
    coach?.baseLocation?.city ||
    coach?.location?.address ||
    coach?.location?.city ||
    coach?.locations?.[0]?.address ||
    coach?.locations?.[0]?.city ||
    coach?.locations?.[0]?.name ||
    coach?.address?.city ||
    (typeof coach?.address === 'string' && coach.address.trim()) ||
    coach?.city ||
    coach?.profile?.location ||
    coach?.profile?.city ||
    paramVenueAddress ||
    paramVenueCity ||
    paramVenueName ||
    ''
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
    if (user?.role === 'parent') {
      const apiChildren = Array.isArray(childrenResponse) ? childrenResponse : [];
      const list = apiChildren.length > 0 ? apiChildren : (storeChildren || []);
      return list.map((c: any) => ({
        id: c._id || c.id,
        name: c.name || 'Child',
        age: c.age ? `Age: ${c.age} Years` : (c.sport || 'Player'),
        isChild: true,
      }));
    }
    return [{
      id: user?.id || 'self',
      name: user?.name || 'Myself',
      age: 'Player Account',
      isChild: false,
    }];
  }, [user, childrenResponse, storeChildren]);

  useEffect(() => {
    if (!selectedPlayerId && playersList.length > 0) {
      setSelectedPlayerId(playersList[0].id);
    }
    if (selectedPlayerIds.length === 0 && playersList.length > 0) {
      setSelectedPlayerIds([playersList[0].id]);
    }
  }, [playersList, selectedPlayerId]);

  const dateStrip = useMemo(() => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return Array.from({ length: 5 }, (_, idx) => {
      const d = new Date();
      d.setDate(d.getDate() + idx);
      const iso = d.toISOString().split('T')[0];
      return {
        iso,
        dayName: days[d.getDay()],
        label: `${months[d.getMonth()]} ${d.getDate()}`,
      };
    });
  }, []);

  const { data: slotsResponse, isLoading: isLoadingSlots } = useQuery({
    queryKey: ['coachSlots', coachId, activeVenue?.id, selectedDate, coachSport, selectedPlayerId, coords?.lat, coords?.lng],
    queryFn: async () => {
      if (!coachId || !selectedDate) return null;
      if (activeVenue?.id && coachSport) {
        try {
          const v2Params: any = {
            ...(coords ? { lat: coords?.lat, lng: coords?.lng } : {}),
            sport: coachSport,
            date: selectedDate,
            coachId,
            includeUnavailable: true,
          };
          if (selectedPlayerId && selectedPlayerId !== 'self') {
            v2Params.participantId = selectedPlayerId;
          }
          const v2Res = await api.get(`/v2/venues/${activeVenue.id}/slots`, { params: v2Params });
          const v2Slots = v2Res.data?.data?.slots;
          if (Array.isArray(v2Slots) && v2Slots.length > 0) {
            const seen = new Set<string>();
            const deduped = v2Slots.filter((s: any, idx: number) => {
              const key = `${s.occurrenceId || s._id || s.id || idx}_${s.startAt || s.startTime || ''}_${s.endAt || s.endTime || ''}`;
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            });
            return {
              data: deduped.map((s: any) => {
                const courtsArr = Array.isArray(s.courts) ? s.courts : [];
                const bookableCourt = courtsArr.find((c: any) => c.bookable === true) || null;
                const isAvail = courtsArr.length > 0 ? Boolean(bookableCourt) : (s.bookable !== false);
                return {
                  ...s,
                  _id: bookableCourt?.occurrenceId || s.occurrenceId || s._id || s.id,
                  id: bookableCourt?.occurrenceId || s.occurrenceId || s.id || s._id,
                  occurrenceId: bookableCourt?.occurrenceId || s.occurrenceId,
                  courtId: bookableCourt?.courtId || '',
                  courtName: bookableCourt?.courtName || '',
                  startTime: s.startAt || s.startTime,
                  endTime: s.endAt || s.endTime,
                  price: typeof s.pricePaise === 'number' ? Math.round(s.pricePaise / 100) : s.price,
                  capacity: s.sessionType === 'GROUP' ? 10 : 1,
                  status: isAvail ? 'available' : 'unavailable',
                };
              }),
            };
          }
        } catch (_) {}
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

  if (slots.length === 0 && coach?.availability && Array.isArray(coach.availability)) {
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

  const activeSelectedIds = isGroupSlot && user?.role === 'parent'
    ? (selectedPlayerIds.length > 0 ? selectedPlayerIds : (selectedPlayerId ? [selectedPlayerId] : []))
    : (selectedPlayerId ? [selectedPlayerId] : (playersList[0]?.id ? [playersList[0].id] : []));

  const selectedPlayers = playersList.filter(p => activeSelectedIds.includes(p.id));
  const selectedPlayer = selectedPlayers[0] || playersList[0];
  const attendeeCount = Math.max(selectedPlayers.length, 1);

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
  const unitFee = Number(slotDerivedPrice ?? (isGroupSlot && coachGroupPrice > 0 ? coachGroupPrice : coachIndividualPrice) ?? 0);
  const displayFee = isGroupSlot ? unitFee * attendeeCount : unitFee;

  const handleTogglePlayer = (playerId: string) => {
    setSelectedPlayerId(playerId);
    if (isGroupSlot && user?.role === 'parent') {
      setSelectedPlayerIds(prev => {
        if (prev.includes(playerId)) {
          return prev.length > 1 ? prev.filter(id => id !== playerId) : prev;
        }
        return [...prev, playerId];
      });
    } else {
      setSelectedPlayerIds([playerId]);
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
    if (!selectedDate) {
      Alert.alert('Select Date', 'Please select a date.');
      return;
    }
    if (!selectedSlotId || !selectedSlot) {
      Alert.alert('Select Time Slot', 'Please select an available time slot.');
      return;
    }
    const resolvedSport = resolveSessionSport(selectedSlot, coach) || coachSport;
    const finalTotal = displayFee;
    const timeFormatted = `${formatSlotTime(selectedSlot.startTime)} - ${formatSlotTime(selectedSlot.endTime)}`;
    const sessionTitle = resolveSessionTitle(selectedSlot, coach) || `${resolvedSport} Coaching`;
    const childIdsParam = selectedPlayers.filter(p => p.isChild).map(p => p.id).join(',');
    const studentNamesParam = selectedPlayers.map(p => p.name).join(', ') || user?.name || 'Player';
    const fullLocation = venueName
      ? (resolvedVenueCity && resolvedVenueCity !== venueName ? `${venueName}, ${resolvedVenueCity}` : venueName)
      : (coachLocation || resolvedVenueCity || 'Training Location');

    const slotCourts: any[] = Array.isArray((selectedSlot as any).courts) ? (selectedSlot as any).courts : [];
    const chosenCourt =
      slotCourts.find((c: any) => String(c.courtId) === String(selectedCourtId)) ||
      slotCourts.find((c: any) => c.bookable === true) ||
      null;
    if (slotCourts.length > 0 && (!chosenCourt || chosenCourt.bookable !== true)) {
      Alert.alert('Select a Court', 'Please select an available court for this session.');
      return;
    }

    const occId = chosenCourt?.occurrenceId || (selectedSlot as any).occurrenceId || '';
    const courtIdVal = chosenCourt?.courtId ? String(chosenCourt.courtId) : ((selectedSlot as any).courtId || '');
    const courtNameVal = chosenCourt?.courtName || (selectedSlot as any).courtName || '';
    const participantIdVal = selectedPlayer?.id || user?.id || '';

    router.push({
      pathname: '/payment',
      params: {
        coachId: coachId || '',
        slotId: selectedSlotId,
        occurrenceId: occId,
        courtId: courtIdVal,
        courtName: courtNameVal,
        participantId: participantIdVal,
        lat: coords ? String(coords.lat) : '',
        lng: coords ? String(coords.lng) : '',
        venueId: activeVenue?.id || '',
        venueConfirmed: 'true',
        childId: selectedPlayer?.isChild ? selectedPlayer.id : '',
        childIds: childIdsParam,
        attendeeCount: String(attendeeCount),
        unitPrice: String(unitFee),
        sessionType: isGroupSlot ? 'group' : 'individual',
        studentName: studentNamesParam,
        date: selectedDate,
        time: timeFormatted,
        price: String(unitFee),
        totalAmount: String(finalTotal),
        coachName,
        coachSport: resolvedSport,
        sessionTitle,
        location: fullLocation,
        venueName: venueName || fullLocation,
        venueCity: resolvedVenueCity || coachLocation || '',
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
            <View className="flex-row items-center mb-2.5">
              <Ionicons name="people-outline" size={17} color="#0F2C59" />
              <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px] ml-1.5">
                Select Player
              </Typography>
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

          {/* 3. Select Venue */}
          <View className="bg-white rounded-2xl p-3.5 mb-3 shadow-sm border border-gray-100">
            <View className="flex-row items-center justify-between mb-2.5">
              <View className="flex-row items-center">
                <Ionicons name="location-outline" size={17} color="#0F2C59" />
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px] ml-1.5">
                  Coaching Venue
                </Typography>
              </View>
              <TouchableOpacity onPress={() => setVenueModalVisible(true)}>
                <Typography variant="caption" weight="bold" className="font-outfit-bold text-[12px]" style={{ color: '#FF5100' }}>
                  {activeVenue ? 'Change Venue' : 'Choose Venue'}
                </Typography>
              </TouchableOpacity>
            </View>

            {activeVenue ? (
              <>
                <TouchableOpacity
                  onPress={() => setVenueModalVisible(true)}
                  activeOpacity={0.85}
                  className="flex-row items-center bg-[#F8FAFC] rounded-xl p-2.5 border border-gray-100"
                >
                  <Image
                    source={{ uri: activeVenue.image || 'https://images.unsplash.com/photo-1517649763962-0c623266010b?w=400&auto=format&fit=crop&q=80' }}
                    className="w-24 h-16 rounded-xl mr-3 bg-[#0B1E3D]"
                    resizeMode="cover"
                  />
                  <View className="flex-1">
                    <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px]" numberOfLines={1}>
                      {venueName}
                    </Typography>
                    <View className="flex-row items-center mt-0.5">
                      <Ionicons name="location-sharp" size={12} color="#FF5100" />
                      <Typography variant="caption" color="muted" className="font-outfit text-[11px] ml-1" numberOfLines={1}>
                        {resolvedVenueCity || 'Verified Sports Facility'}
                      </Typography>
                    </View>
                    <View className="flex-row items-center bg-emerald-100 px-2 py-0.5 rounded-full self-start mt-1.5">
                      <Ionicons name="shield-checkmark" size={10} color="#059669" />
                      <Typography variant="caption" className="text-emerald-800 font-outfit-bold text-[10px] ml-1">
                        Coach Travels Here
                      </Typography>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#0F2C59" />
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity
                onPress={() => setVenueModalVisible(true)}
                className="bg-[#FFF8F4] border border-orange-200 rounded-xl p-3.5 items-center"
              >
                <Typography variant="caption" weight="bold" className="font-outfit-bold text-[13px]" style={{ color: '#FF5100' }}>
                  + Select a Venue
                </Typography>
              </TouchableOpacity>
            )}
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

            {selectedSlot && Array.isArray((selectedSlot as any).courts) && (selectedSlot as any).courts.length > 0 && (
              <View className="mt-4 pt-3 border-t border-slate-100">
                <Typography variant="caption" weight="semibold" className="text-slate-700 font-outfit-semibold mb-2">
                  Choose Court
                </Typography>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {(selectedSlot as any).courts.map((c: any) => {
                    const cId = String(c.courtId || '');
                    const isCourtBookable = c.bookable === true;
                    const activeCourtId =
                      selectedCourtId ||
                      ((selectedSlot as any).courts.find((x: any) => x.bookable === true)?.courtId
                        ? String((selectedSlot as any).courts.find((x: any) => x.bookable === true).courtId)
                        : '');
                    const isCourtSelected = activeCourtId === cId && isCourtBookable;
                    return (
                      <TouchableOpacity
                        key={cId}
                        disabled={!isCourtBookable}
                        onPress={() => setSelectedCourtId(cId)}
                        activeOpacity={0.8}
                        className={`px-3.5 py-2.5 rounded-xl border ${
                          !isCourtBookable
                            ? 'bg-slate-50 border-slate-200 opacity-55'
                            : isCourtSelected
                              ? 'bg-[#FFF4ED] border-[#FF5100]'
                              : 'bg-white border-slate-200'
                        }`}
                      >
                        <Typography
                          variant="caption"
                          weight="bold"
                          className={`font-outfit-bold text-[12px] ${
                            !isCourtBookable ? 'text-slate-400' : isCourtSelected ? 'text-[#FF5100]' : 'text-[#0F2C59]'
                          }`}
                        >
                          {c.courtName || 'Court'}
                        </Typography>
                        <Typography
                          variant="caption"
                          className="text-[10px] font-outfit text-slate-500 mt-0.5"
                        >
                          {isCourtBookable ? 'Available' : (c.reason || 'Unavailable')}
                        </Typography>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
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
                  {isGroupSlot && attendeeCount > 1 && unitFee > 0 ? (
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
                    ₹{displayFee} <Typography variant="caption" color="muted" className="font-outfit text-[12px]">{isGroupSlot && attendeeCount > 1 ? 'total' : '/ session'}</Typography>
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

      {/* Venue Picker Modal */}
      <Modal
        visible={venueModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setVenueModalVisible(false)}
      >
        <View className="flex-1 bg-black/50 justify-end">
          <View className="bg-white rounded-t-3xl p-5 max-h-[75%]" style={{ paddingBottom: Math.max(insets.bottom + 16, 24) }}>
            <View className="flex-row items-center justify-between mb-3">
              <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold">
                Choose Coaching Venue
              </Typography>
              <TouchableOpacity onPress={() => setVenueModalVisible(false)} className="p-1.5 bg-gray-100 rounded-full">
                <Ionicons name="close" size={20} color="#0F2C59" />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {availableVenues.length === 0 ? (
                <Typography variant="body2" color="muted" className="py-6 text-center font-outfit">
                  No verified venues available right now.
                </Typography>
              ) : (
                availableVenues.map((v) => {
                  const isSel = activeVenue?.id === v.id;
                  return (
                    <TouchableOpacity
                      key={v.id}
                      onPress={() => {
                        setSelectedVenueState(v);
                        setVenueModalVisible(false);
                      }}
                      className={`flex-row items-center p-3 rounded-2xl border mb-2.5 ${
                        isSel ? 'border-[#FF5100] bg-[#FFF8F4]' : 'border-gray-200 bg-[#F8FAFC]'
                      }`}
                    >
                      <Image
                        source={{ uri: v.image || 'https://images.unsplash.com/photo-1517649763962-0c623266010b?w=400&auto=format&fit=crop&q=80' }}
                        className="w-16 h-12 rounded-xl mr-3 bg-[#0B1E3D]"
                        resizeMode="cover"
                      />
                      <View className="flex-1 mr-2">
                        <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px]" numberOfLines={1}>
                          {v.name}
                        </Typography>
                        <Typography variant="caption" color="muted" className="font-outfit text-[11px]" numberOfLines={1}>
                          {v.city}
                        </Typography>
                      </View>
                      <Ionicons name={isSel ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={isSel ? '#FF5100' : '#9CA3AF'} />
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
