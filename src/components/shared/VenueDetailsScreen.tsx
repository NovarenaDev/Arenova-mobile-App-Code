import React, { useEffect, useState, useMemo, useRef } from 'react';
import { View, ScrollView, TouchableOpacity, ActivityIndicator, Image, Alert, Linking, Share, Platform } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore, showThemedModal } from '@/store';
import * as Location from 'expo-location';

const UNAVAILABLE_REASON_MAP: Record<string, string> = {
  NO_ELIGIBLE_COACH: 'No eligible coach nearby',
  INDIVIDUAL_RESERVED: 'Reserved for 1-on-1 coaching',
  CUTOFF_PASSED: 'Booking closed (within 1 hour of start)',
  FULL: 'Session is full',
  CLOSED: 'Venue closed',
};

export default function VenueDetailsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, children: storeChildren } = useAuthStore();
  const { id, sport: paramSport, type: paramType, lat: paramLat, lng: paramLng } = useLocalSearchParams<{
    id: string;
    sport?: string;
    type?: string;
    lat?: string;
    lng?: string;
  }>();

  const [selectedSport, setSelectedSport] = useState(paramSport || '');
  const [coachingType, setCoachingType] = useState<'COMMUNITIES' | 'OTHERS'>(
    paramType === 'OTHERS' ? 'OTHERS' : 'COMMUNITIES'
  );
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    paramLat && paramLng ? { lat: Number(paramLat), lng: Number(paramLng) } : null
  );
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedOccurrenceId, setSelectedOccurrenceId] = useState<string | null>(null);
  const [selectedCoachId, setSelectedCoachId] = useState<string | null>(null);
  const [selectedParticipantId, setSelectedParticipantId] = useState<string | null>(null);
  const [isFavourite, setIsFavourite] = useState(false);
  const [step, setStep] = useState<'overview' | 'slots'>('overview');
  const [slotsSectionY, setSlotsSectionY] = useState(0);
  const scrollViewRef = useRef<any>(null);

  useEffect(() => {
    if (user?.role === 'coach') {
      showThemedModal({
        title: 'Athlete & Parent Feature',
        message: 'Venue booking is designed for athletes and parents. Coaches can view their allocated training grounds in their schedule.',
        variant: 'primary',
        iconName: 'information-circle-outline',
        confirmText: 'Back to Dashboard'
      });
      router.replace('/(coach)/(coach-tabs)/coach-dashboard');
    }
  }, [user, router]);

  useEffect(() => {
    if (coords) return;
    let mounted = true;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          if (mounted && pos?.coords) {
            setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          }
        }
      } catch (_) {}
    })();
    return () => { mounted = false; };
  }, [coords]);

  const { data: venueResponse, isLoading, error } = useQuery({
    queryKey: ['venueDetail', id],
    queryFn: async () => {
      if (!id) return null;
      const res = await api.get(`/venues/${id}`);
      return res.data?.data || res.data;
    },
    enabled: !!id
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

  const venue = venueResponse;
  const activeSport = selectedSport || (Array.isArray(venue?.sports) && venue.sports[0]) || 'Badminton';

  useEffect(() => {
    if (!selectedSport && Array.isArray(venue?.sports) && venue.sports.length > 0) {
      setSelectedSport(venue.sports[0]);
    }
  }, [venue?.sports, selectedSport]);

  const participants = useMemo(() => {
    if (user?.role === 'parent') {
      const apiChildren = Array.isArray(childrenResponse) ? childrenResponse : [];
      const list = apiChildren.length > 0 ? apiChildren : (storeChildren || []);
      return list.map((c: any) => ({
        id: c._id || c.id,
        name: c.name || 'Child',
        sub: c.age ? `Age ${c.age}` : 'Child',
      }));
    }
    return [{
      id: user?.id || 'self',
      name: user?.name || 'Myself',
      sub: 'Player',
    }];
  }, [user, childrenResponse, storeChildren]);

  useEffect(() => {
    if (!selectedParticipantId && participants.length > 0) {
      setSelectedParticipantId(participants[0].id);
    }
  }, [participants, selectedParticipantId]);

  const dateRange = useMemo(() => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i);
      return {
        iso: d.toISOString().split('T')[0],
        day: days[d.getDay()],
        label: `${months[d.getMonth()]} ${d.getDate()}`,
      };
    });
  }, []);

  const fromDate = dateRange[0]?.iso;
  const toDate = dateRange[dateRange.length - 1]?.iso;

  const { data: datesData } = useQuery({
    queryKey: ['venueAvailableDates', id, fromDate, toDate, activeSport, coachingType, coords?.lat, coords?.lng],
    queryFn: async () => {
      if (!id || !coords) return null;
      try {
        const res = await api.get(`/v2/venues/${id}/dates`, {
          params: {
            from: fromDate,
            to: toDate,
            sport: activeSport,
            type: coachingType,
            lat: coords.lat,
            lng: coords.lng,
          }
        });
        return res.data?.data || res.data;
      } catch {
        return null;
      }
    },
    enabled: !!id && !!coords && !!activeSport,
  });

  const { data: slotsData, isLoading: isLoadingSlots } = useQuery({
    queryKey: ['venueSlotsV2', id, selectedDate, activeSport, coachingType, coords?.lat, coords?.lng],
    queryFn: async () => {
      if (!id || !coords || !selectedDate) return null;
      try {
        const res = await api.get(`/v2/venues/${id}/slots`, {
          params: {
            date: selectedDate,
            sport: activeSport,
            type: coachingType,
            lat: coords.lat,
            lng: coords.lng,
            includeUnavailable: true,
          }
        });
        return res.data?.data || res.data;
      } catch {
        return null;
      }
    },
    enabled: !!id && !!coords && !!selectedDate && !!activeSport,
  });

  const { data: nearbyVenuesResponse } = useQuery({
    queryKey: ['nearbyVenuesForSlotFallback', activeSport, coachingType, coords?.lat, coords?.lng],
    queryFn: async () => {
      if (!coords) return [];
      try {
        const res = await api.get('/v2/venues', {
          params: { sport: activeSport, type: coachingType, lat: coords.lat, lng: coords.lng }
        });
        const list = res.data?.data?.venues || res.data?.data || res.data || [];
        return Array.isArray(list) ? list.filter((v: any) => String(v.id || v._id) !== String(id)) : [];
      } catch {
        return [];
      }
    },
    enabled: step === 'slots' && !!coords && !!activeSport,
  });

  const nearbyOpenVenues: any[] = Array.isArray(nearbyVenuesResponse) ? nearbyVenuesResponse : [];

  const slotsList: any[] = Array.isArray(slotsData?.slots)
    ? slotsData.slots
    : (Array.isArray(slotsData) ? slotsData : []);

  const datesMap = useMemo(() => {
    const map: Record<string, any> = {};
    const list = Array.isArray(datesData?.dates) ? datesData.dates : (Array.isArray(datesData) ? datesData : []);
    list.forEach((d: any) => {
      if (d?.date) map[d.date] = d;
    });
    return map;
  }, [datesData]);

  const selectedSlot = slotsList.find((s: any) => (s.occurrenceId || s._id || s.id) === selectedOccurrenceId);
  const slotCoaches: any[] = Array.isArray(selectedSlot?.coaches) ? selectedSlot.coaches : [];

  useEffect(() => {
    if (!selectedSlot) {
      setSelectedCoachId(null);
      return;
    }
    if (selectedSlot.assignedCoachId || selectedSlot.coachId) {
      setSelectedCoachId(selectedSlot.assignedCoachId || selectedSlot.coachId);
    } else if (slotCoaches.length > 0) {
      setSelectedCoachId(slotCoaches[0]._id || slotCoaches[0].id || slotCoaches[0].coachId);
    }
  }, [selectedOccurrenceId]);

  const formatIsoTime = (isoOrTime: string) => {
    if (!isoOrTime) return '';
    if (isoOrTime.includes('T')) {
      const dt = new Date(isoOrTime);
      if (!isNaN(dt.getTime())) {
        return dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      }
    }
    return isoOrTime;
  };

  const handleBookOccurrence = () => {
    if (!selectedSlot) {
      Alert.alert('Select a Slot', 'Please select an available session slot.');
      return;
    }
    const occId = selectedSlot.occurrenceId || selectedSlot._id || selectedSlot.id;
    const cId = selectedCoachId || selectedSlot.assignedCoachId || selectedSlot.coachId || slotCoaches[0]?._id || slotCoaches[0]?.id;
    if (!cId) {
      Alert.alert('Select Coach', 'Please select an eligible coach for this session.');
      return;
    }
    const participant = participants.find(p => p.id === selectedParticipantId) || participants[0];
    if (!participant?.id) {
      Alert.alert('Select Participant', 'Please select or add a player/child.');
      return;
    }

    const chosenCoach = slotCoaches.find((c: any) => (c._id || c.id || c.coachId) === cId);
    const priceVal = selectedSlot.pricePaise
      ? Math.round(selectedSlot.pricePaise / 100)
      : Number(selectedSlot.price ?? venue?.pricePerHour ?? 0);
    const timeLabel = `${formatIsoTime(selectedSlot.startAt || selectedSlot.startTime)} – ${formatIsoTime(selectedSlot.endAt || selectedSlot.endTime)}`;

    router.push({
      pathname: '/payment',
      params: {
        occurrenceId: occId,
        coachId: cId,
        participantId: participant.id,
        studentName: participant.name,
        lat: coords ? String(coords.lat) : '',
        lng: coords ? String(coords.lng) : '',
        date: selectedDate,
        time: timeLabel,
        price: String(priceVal),
        totalAmount: String(priceVal),
        coachName: chosenCoach?.name || selectedSlot.coachName || 'Assigned Coach',
        coachSport: activeSport,
        location: `${venue?.name || 'Venue'}, ${venue?.city || ''}`,
        venueName: venue?.name || 'Venue',
        venueCity: venue?.city || venue?.address || '',
        sessionType: coachingType === 'COMMUNITIES' ? 'group' : 'individual',
      }
    });
  };

  const image = venue?.imageUrl || venue?.image || 'https://images.unsplash.com/photo-1517649763962-0c623266010b?w=800&auto=format&fit=crop&q=80';

  const venueLatLng = useMemo(() => {
    const pt = venue?.coaching?.point?.coordinates || venue?.point?.coordinates;
    if (Array.isArray(pt) && pt.length >= 2) {
      return { lat: Number(pt[1]), lng: Number(pt[0]) };
    }
    if (typeof venue?.latitude === 'number' && typeof venue?.longitude === 'number') {
      return { lat: venue.latitude, lng: venue.longitude };
    }
    return null;
  }, [venue]);

  const hoursSummary = useMemo(() => {
    const hrs = venue?.coaching?.hours || venue?.hours;
    if (Array.isArray(hrs) && hrs.length > 0 && hrs[0]?.open && hrs[0]?.close) {
      return `Open ${hrs[0].open} – ${hrs[0].close}`;
    }
    return 'Verified Coaching Venue';
  }, [venue]);

  const activeMonthLabel = useMemo(() => {
    const dt = new Date(`${selectedDate}T00:00:00`);
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    return isNaN(dt.getTime()) ? 'MONTH' : months[dt.getMonth()];
  }, [selectedDate]);

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-[#EEF3F9] justify-center items-center">
        <ActivityIndicator size="large" color="#FF5100" />
        <Typography variant="body2" color="muted" className="mt-2 font-outfit">
          Loading venue details...
        </Typography>
      </SafeAreaView>
    );
  }

  if (error || !venue) {
    return (
      <SafeAreaView className="flex-1 bg-[#EEF3F9] justify-center items-center px-6">
        <Ionicons name="alert-circle-outline" size={48} color="#EF4444" className="mb-2" />
        <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold mb-2">
          Venue Not Found
        </Typography>
        <Typography variant="body2" color="muted" align="center" className="font-outfit mb-6">
          Unable to load venue information.
        </Typography>
        <Button title="Go Back" onPress={() => { try { router.back(); } catch { router.replace('/'); } }} fullWidth={false} className="px-6" />
      </SafeAreaView>
    );
  }

  const venueRate = venue.coaching?.defaultPricePaise
    ? Math.round(venue.coaching.defaultPricePaise / 100)
    : venue.pricePerHour;

  const handleOpenMap = () => {
    const label = encodeURIComponent(venue.name || 'Venue');
    if (venueLatLng) {
      const url = Platform.select({
        ios: `maps:0,0?q=${label}@${venueLatLng.lat},${venueLatLng.lng}`,
        android: `geo:${venueLatLng.lat},${venueLatLng.lng}?q=${venueLatLng.lat},${venueLatLng.lng}(${label})`,
        default: `https://www.google.com/maps/search/?api=1&query=${venueLatLng.lat},${venueLatLng.lng}`,
      });
      if (url) Linking.openURL(url).catch(() => {});
      return;
    }
    const addr = encodeURIComponent(venue.address || venue.city || venue.name || '');
    if (addr) {
      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${addr}`).catch(() => {});
    }
  };

  const handleShareVenue = async () => {
    try {
      await Share.share({
        message: `Check out ${venue.name || 'this coaching venue'} on Arenova! ${venue.address || venue.city || ''}`,
      });
    } catch (_) {}
  };

  if (step === 'slots') {
    return (
      <SafeAreaView className="flex-1 bg-[#EEF3F9]" edges={['top', 'bottom']}>
        {/* Select Slots Header (Screenshot 3) */}
        <View className="px-4 py-3 bg-white border-b border-gray-100 flex-row items-center justify-between">
          <TouchableOpacity
            onPress={() => setStep('overview')}
            className="w-10 h-10 rounded-full border border-gray-200 bg-white items-center justify-center"
          >
            <Ionicons name="chevron-back" size={20} color="#0B1E3D" />
          </TouchableOpacity>
          <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold text-[14px] tracking-wider flex-1 text-center mx-2" numberOfLines={1}>
            {(venue.name || 'VENUE').toUpperCase()}
          </Typography>
          <View className="w-10" />
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          className="flex-1"
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 110, 125) }}
        >
          <View className="px-4 pt-4">
            <View className="flex-row items-center justify-between mb-3">
              <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold text-[22px]">
                Select Slots
              </Typography>
              <View className="px-3.5 py-1.5 rounded-xl border border-gray-200 bg-white">
                <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px]">
                  {activeSport}
                </Typography>
              </View>
            </View>

            {/* Month + Circular Date Strip */}
            <View className="bg-white rounded-2xl p-4 mb-3.5 border border-gray-100 shadow-sm">
              <View className="flex-row items-center">
                <View className="bg-[#FFF0E6] px-2.5 py-4 rounded-xl items-center justify-center mr-3">
                  <Typography variant="caption" weight="bold" className="font-outfit-bold text-[11px]" style={{ color: '#FF5100' }}>
                    {activeMonthLabel}
                  </Typography>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-1">
                  <View className="flex-row gap-3">
                    {dateRange.map((d, index) => {
                      const isSel = selectedDate === d.iso;
                      const meta = datesMap[d.iso];
                      const availCount = meta ? Number((meta.availableSlots ?? meta.available ?? 0) + (meta.joinableSlots ?? meta.joinable ?? 0)) : null;
                      const dayNum = d.iso.split('-')[2];

                      return (
                        <TouchableOpacity
                          key={d.iso}
                          onPress={() => { setSelectedDate(d.iso); setSelectedOccurrenceId(null); }}
                          className="items-center min-w-[46px]"
                        >
                          <Typography
                            variant="caption"
                            weight={isSel ? 'bold' : 'medium'}
                            className="font-outfit text-[11px] mb-1.5"
                            style={{ color: isSel ? '#0B1E3D' : '#64748B' }}
                          >
                            {index === 0 ? 'Today' : d.day}
                          </Typography>
                          <View
                            className={`w-10 h-10 rounded-full items-center justify-center ${
                              isSel ? 'bg-[#FF5100]' : 'bg-[#F8FAFC] border border-gray-200'
                            }`}
                          >
                            <Typography
                              variant="body2"
                              weight="bold"
                              className="font-outfit-bold text-[14px]"
                              style={{ color: isSel ? '#FFFFFF' : '#0B1E3D' }}
                            >
                              {Number(dayNum)}
                            </Typography>
                          </View>
                          {availCount !== null && availCount > 0 && (
                            <View className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1" />
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            </View>

            {/* Time & Slot Selector */}
            <View className="bg-white rounded-2xl p-4 mb-3.5 border border-gray-100 shadow-sm">
              <View className="flex-row items-center justify-between mb-3 pb-3 border-b border-gray-100">
                <View className="bg-[#FFF8F4] px-3 py-2 rounded-xl flex-1 mr-2">
                  <Typography variant="caption" weight="bold" className="font-outfit-bold text-[10px] tracking-wider" style={{ color: '#FF5100' }}>
                    TIME
                  </Typography>
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[13px] mt-0.5">
                    {selectedSlot
                      ? `${formatIsoTime(selectedSlot.startAt || selectedSlot.startTime)} – ${formatIsoTime(selectedSlot.endAt || selectedSlot.endTime)}`
                      : 'Select an available time'}
                  </Typography>
                </View>

                <View className="flex-row bg-[#EEF3F9] rounded-xl p-1">
                  <TouchableOpacity
                    onPress={() => { setCoachingType('COMMUNITIES'); setSelectedOccurrenceId(null); }}
                    className={`px-3 py-1.5 rounded-lg ${coachingType === 'COMMUNITIES' ? 'bg-[#0B1E3D]' : ''}`}
                  >
                    <Typography variant="caption" weight="bold" className={`font-outfit-bold text-[11px] ${coachingType === 'COMMUNITIES' ? 'text-white' : 'text-gray-600'}`}>
                      Group
                    </Typography>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => { setCoachingType('OTHERS'); setSelectedOccurrenceId(null); }}
                    className={`px-3 py-1.5 rounded-lg ${coachingType === 'OTHERS' ? 'bg-[#0B1E3D]' : ''}`}
                  >
                    <Typography variant="caption" weight="bold" className={`font-outfit-bold text-[11px] ${coachingType === 'OTHERS' ? 'text-white' : 'text-gray-600'}`}>
                      1-on-1
                    </Typography>
                  </TouchableOpacity>
                </View>
              </View>

              {isLoadingSlots ? (
                <ActivityIndicator color="#FF5100" className="my-5" />
              ) : slotsList.length === 0 ? (
                <View className="bg-[#F8FAFC] rounded-xl p-4 items-center border border-gray-100">
                  <Typography variant="caption" color="muted" align="center" className="font-outfit">
                    No open slots available for {activeSport} on this date.
                  </Typography>
                  <TouchableOpacity onPress={() => router.push({ pathname: '/search', params: { sport: activeSport } })} className="mt-2.5">
                    <Typography variant="caption" weight="bold" className="font-outfit-bold" style={{ color: '#FF5100' }}>
                      Browse Coaches Directly →
                    </Typography>
                  </TouchableOpacity>
                </View>
              ) : (
                <View className="gap-2.5">
                  {slotsList.map((slot: any, idx: number) => {
                    const occId = slot.occurrenceId || slot._id || slot.id || String(idx);
                    const availState = String(slot.availability || 'AVAILABLE').toUpperCase();
                    const isDisabled = availState === 'UNAVAILABLE' || availState === 'BLOCKED' || availState === 'FULL' || !!slot.unavailableReason || !!slot.reason;
                    const isSel = selectedOccurrenceId === occId;
                    const priceNum = slot.pricePaise ? Math.round(slot.pricePaise / 100) : Number(slot.price ?? venueRate ?? 0);
                    const reasonText = UNAVAILABLE_REASON_MAP[slot.reason || slot.unavailableReason || ''] || slot.reason || slot.unavailableReason || 'Unavailable';

                    return (
                      <TouchableOpacity
                        key={occId}
                        disabled={isDisabled}
                        onPress={() => setSelectedOccurrenceId(occId)}
                        className={`p-3.5 rounded-xl border flex-row items-center justify-between ${
                          isDisabled
                            ? 'bg-gray-100 border-gray-200 opacity-60'
                            : isSel
                            ? 'bg-[#FFF8F4] border-[#FF5100]'
                            : 'bg-white border-gray-200'
                        }`}
                      >
                        <View className="flex-row items-center flex-1 mr-2">
                          <View className={`w-2.5 h-2.5 rounded-full mr-3 ${isDisabled ? 'bg-gray-400' : isSel ? 'bg-[#FF5100]' : 'bg-emerald-500'}`} />
                          <View className="flex-1">
                            <Typography variant="caption" weight="bold" className="font-outfit-bold text-[14px]" style={{ color: isDisabled ? '#6B7280' : '#0B1E3D' }}>
                              {formatIsoTime(slot.startAt || slot.startTime)} – {formatIsoTime(slot.endAt || slot.endTime)}
                            </Typography>
                            <Typography variant="caption" className="font-outfit text-[11px] text-gray-500 mt-0.5">
                              {isDisabled ? reasonText : (availState === 'JOINABLE' ? 'Joinable Group Session' : 'Available')}
                            </Typography>
                          </View>
                        </View>
                        <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-[14px]" style={{ color: isDisabled ? '#9CA3AF' : '#FF5100' }}>
                          {priceNum > 0 ? `₹${priceNum}` : ''}
                        </Typography>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {selectedSlot && slotCoaches.length > 0 && String(selectedSlot.availability || '').toUpperCase() !== 'JOINABLE' && (
                <View className="mt-4 pt-3 border-t border-gray-100">
                  <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold mb-2">
                    Choose Coach
                  </Typography>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View className="flex-row gap-2">
                      {slotCoaches.map((c: any) => {
                        const cid = c._id || c.id || c.coachId;
                        const isSel = selectedCoachId === cid;
                        return (
                          <TouchableOpacity
                            key={cid}
                            onPress={() => setSelectedCoachId(cid)}
                            className={`px-3 py-2 rounded-xl border flex-row items-center ${
                              isSel ? 'border-[#FF5100] bg-[#FFF8F4]' : 'border-gray-200 bg-white'
                            }`}
                          >
                            <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold mr-1.5">
                              {c.name || 'Coach'}
                            </Typography>
                            <Ionicons name={isSel ? 'checkmark-circle' : 'ellipse-outline'} size={15} color={isSel ? '#FF5100' : '#9CA3AF'} />
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </ScrollView>
                </View>
              )}
            </View>

            {/* Participant Picker */}
            <View className="bg-white rounded-2xl p-4 mb-3.5 border border-gray-100 shadow-sm">
              <View className="flex-row items-center justify-between mb-2.5">
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                  Select Participant
                </Typography>
                {user?.role === 'parent' && (
                  <TouchableOpacity onPress={() => router.push('/(parent)/family/add-child')}>
                    <Typography variant="caption" weight="bold" className="font-outfit-bold" style={{ color: '#FF5100' }}>
                      + Add Child
                    </Typography>
                  </TouchableOpacity>
                )}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View className="flex-row gap-2">
                  {participants.map((p) => {
                    const isSel = selectedParticipantId === p.id;
                    return (
                      <TouchableOpacity
                        key={p.id}
                        onPress={() => setSelectedParticipantId(p.id)}
                        className={`px-3.5 py-2 rounded-xl border flex-row items-center ${
                          isSel ? 'border-[#FF5100] bg-[#FFF8F4]' : 'border-gray-200 bg-white'
                        }`}
                      >
                        <View className="mr-2">
                          <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold">{p.name}</Typography>
                          <Typography variant="caption" color="muted" className="font-outfit text-[10px]">{p.sub}</Typography>
                        </View>
                        <Ionicons name={isSel ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={isSel ? '#FF5100' : '#9CA3AF'} />
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>
            </View>

            {/* Venues Nearby With Open Slots (Screenshot 3) */}
            {nearbyOpenVenues.length > 0 && (
              <View className="bg-white rounded-2xl p-4 mb-3.5 border border-gray-100 shadow-sm">
                <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px] tracking-wider mb-3">
                  VENUES NEARBY WITH OPEN SLOTS
                </Typography>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View className="flex-row gap-3">
                    {nearbyOpenVenues.slice(0, 5).map((nv: any, nIdx: number) => {
                      const nvId = String(nv.id || nv._id || nIdx);
                      const nvImg = nv.imageUrl || nv.image || 'https://images.unsplash.com/photo-1517649763962-0c623266010b?w=600&auto=format&fit=crop&q=80';
                      return (
                        <TouchableOpacity
                          key={nvId}
                          onPress={() => router.replace({
                            pathname: '/venue-details',
                            params: {
                              id: nvId,
                              sport: activeSport,
                              type: coachingType,
                              lat: coords ? String(coords.lat) : undefined,
                              lng: coords ? String(coords.lng) : undefined,
                            }
                          })}
                          className="w-40 rounded-2xl border border-gray-100 overflow-hidden bg-[#F8FAFC]"
                        >
                          <Image source={{ uri: nvImg }} className="w-full h-24 bg-[#0B1E3D]" resizeMode="cover" />
                          <View className="p-2.5">
                            <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px]" numberOfLines={1}>
                              {nv.name || 'Coaching Venue'}
                            </Typography>
                            <Typography variant="caption" color="muted" className="font-outfit text-[10px] mt-0.5" numberOfLines={1}>
                              {typeof nv.distanceKm === 'number' ? `${nv.distanceKm.toFixed(1)} km away` : (nv.city || 'Nearby')}
                            </Typography>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            )}
          </View>
        </ScrollView>

        <View
          className="absolute bottom-0 left-0 right-0 bg-white border-t border-gray-200 px-5 pt-3 flex-row items-center justify-between shadow-2xl z-20"
          style={{ paddingBottom: Math.max(insets.bottom + 12, 18) }}
        >
          <View>
            <Typography variant="caption" color="muted" className="font-outfit">
              {selectedSlot ? 'Total Rate' : 'Starting From'}
            </Typography>
            <Typography variant="h3" color="primary" weight="bold" className="font-outfit-bold">
              {selectedSlot?.pricePaise
                ? `₹${Math.round(selectedSlot.pricePaise / 100)}`
                : venueRate !== undefined ? `₹${venueRate}` : 'Select slot'}
            </Typography>
          </View>

          <Button
            title="Continue to Payment"
            onPress={handleBookOccurrence}
            disabled={!selectedSlot}
            fullWidth={false}
            className="px-6"
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-[#EEF3F9]" edges={['bottom']}>
      <ScrollView
        ref={scrollViewRef}
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 100, 120) }}
      >
        {/* Hero Image with Floating Back, Favourite & Share Buttons (Screenshot 5) */}
        <View className="h-60 bg-[#0B1E3D] relative">
          <Image source={{ uri: image }} className="w-full h-full" resizeMode="cover" />
          <TouchableOpacity
            onPress={() => {
              try { router.back(); } catch { router.replace('/'); }
            }}
            style={{ top: Math.max(insets.top + 8, 16) }}
            className="absolute left-4 w-10 h-10 rounded-full bg-white/95 items-center justify-center shadow-md"
          >
            <Ionicons name="chevron-back" size={22} color="#0B1E3D" />
          </TouchableOpacity>

          <View
            style={{ top: Math.max(insets.top + 8, 16) }}
            className="absolute right-4 flex-row gap-2.5"
          >
            <TouchableOpacity
              onPress={() => setIsFavourite((prev) => !prev)}
              className="w-10 h-10 rounded-full bg-white/95 items-center justify-center shadow-md"
            >
              <Ionicons name={isFavourite ? 'heart' : 'heart-outline'} size={20} color={isFavourite ? '#FF5100' : '#0B1E3D'} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleShareVenue}
              className="w-10 h-10 rounded-full bg-white/95 items-center justify-center shadow-md"
            >
              <Ionicons name="share-social-outline" size={20} color="#0B1E3D" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Venue Overview Card (Screenshot 5) */}
        <View className="bg-white px-4 pt-5 pb-4 border-b border-gray-100">
          <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold text-[22px] mb-2">
            {venue.name}
          </Typography>

          <View className="flex-row items-center mb-2">
            <Ionicons name="time-outline" size={16} color="#0F2C59" />
            <Typography variant="body2" color="secondary" weight="medium" className="font-outfit text-[13px] ml-2">
              {hoursSummary}
            </Typography>
          </View>

          <Typography variant="body2" color="muted" className="font-outfit text-[13px] leading-5 mb-3">
            {venue.address || venue.location || venue.city || 'Sports Location'}
          </Typography>

          <View className="flex-row items-center justify-between">
            <TouchableOpacity
              onPress={handleOpenMap}
              className="flex-row items-center border border-gray-200 bg-[#F8FAFC] px-3.5 py-2 rounded-xl"
            >
              <Ionicons name="map-outline" size={16} color="#FF5100" />
              <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px] ml-1.5">
                Show in Map
              </Typography>
            </TouchableOpacity>

            <View className="flex-row items-center bg-[#FFF8F4] border border-orange-100 px-3 py-1.5 rounded-xl">
              <Ionicons name="star" size={14} color="#FACC15" />
              <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px] ml-1">
                {Number(venue.rating || 0) > 0 ? Number(venue.rating).toFixed(1) : 'Verified'}
              </Typography>
            </View>
          </View>
        </View>

        <View className="px-4 pt-4">
          {/* Available Sports & Coaching Format */}
          <View className="bg-white rounded-2xl p-4 mb-3.5 border border-gray-100 shadow-sm">
            <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold mb-2.5">
              Available Sports
            </Typography>
            {Array.isArray(venue.sports) && venue.sports.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3.5">
                <View className="flex-row gap-2">
                  {venue.sports.map((sp: string) => {
                    const isSel = activeSport === sp;
                    return (
                      <TouchableOpacity
                        key={sp}
                        onPress={() => { setSelectedSport(sp); setSelectedOccurrenceId(null); }}
                        className={`px-4 py-2 rounded-xl border ${
                          isSel ? 'bg-[#FFF0E6] border-[#FF5100]' : 'bg-[#F8FAFC] border-gray-200'
                        }`}
                      >
                        <Typography variant="caption" weight="bold" className="font-outfit-bold text-[12px]" style={{ color: isSel ? '#FF5100' : '#0F2C59' }}>
                          {sp}
                        </Typography>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>
            )}

            <Typography variant="caption" color="muted" weight="semibold" className="font-outfit-semibold mb-2">
              Coaching Format
            </Typography>
            <View className="flex-row bg-[#EEF3F9] rounded-full p-1">
              <TouchableOpacity
                onPress={() => { setCoachingType('COMMUNITIES'); setSelectedOccurrenceId(null); }}
                className={`flex-1 py-2 rounded-full items-center ${coachingType === 'COMMUNITIES' ? 'bg-[#0B1E3D]' : ''}`}
              >
                <Typography variant="caption" weight="bold" className={`font-outfit-bold ${coachingType === 'COMMUNITIES' ? 'text-white' : 'text-gray-600'}`}>
                  Group / Community
                </Typography>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => { setCoachingType('OTHERS'); setSelectedOccurrenceId(null); }}
                className={`flex-1 py-2 rounded-full items-center ${coachingType === 'OTHERS' ? 'bg-[#0B1E3D]' : ''}`}
              >
                <Typography variant="caption" weight="bold" className={`font-outfit-bold ${coachingType === 'OTHERS' ? 'text-white' : 'text-gray-600'}`}>
                  1-on-1 Coaching
                </Typography>
              </TouchableOpacity>
            </View>
          </View>

          {/* Participant Picker */}
          <View className="bg-white rounded-2xl p-4 mb-3.5 border border-gray-100 shadow-sm">
            <View className="flex-row items-center justify-between mb-2.5">
              <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                Select Participant
              </Typography>
              {user?.role === 'parent' && (
                <TouchableOpacity onPress={() => router.push('/(parent)/family/add-child')}>
                  <Typography variant="caption" weight="bold" className="font-outfit-bold" style={{ color: '#FF5100' }}>
                    + Add Child
                  </Typography>
                </TouchableOpacity>
              )}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View className="flex-row gap-2">
                {participants.map((p) => {
                  const isSel = selectedParticipantId === p.id;
                  return (
                    <TouchableOpacity
                      key={p.id}
                      onPress={() => setSelectedParticipantId(p.id)}
                      className={`px-3.5 py-2 rounded-xl border flex-row items-center ${
                        isSel ? 'border-[#FF5100] bg-[#FFF8F4]' : 'border-gray-200 bg-white'
                      }`}
                    >
                      <View className="mr-2">
                        <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold">{p.name}</Typography>
                        <Typography variant="caption" color="muted" className="font-outfit text-[10px]">{p.sub}</Typography>
                      </View>
                      <Ionicons name={isSel ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={isSel ? '#FF5100' : '#9CA3AF'} />
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </View>

          {/* Select Slots Calendar Strip (Screenshot 3) */}
          <View
            onLayout={(e) => setSlotsSectionY(e.nativeEvent.layout.y)}
            className="bg-white rounded-2xl p-4 mb-3.5 border border-gray-100 shadow-sm"
          >
            <View className="flex-row items-center justify-between mb-3">
              <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold text-[17px]">
                Select Slots
              </Typography>
              <View className="px-3 py-1 rounded-lg border border-gray-200 bg-[#F8FAFC]">
                <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold text-[11px]">
                  {activeSport}
                </Typography>
              </View>
            </View>

            <View className="flex-row items-center">
              <View className="bg-[#FFF0E6] px-2 py-4 rounded-xl items-center justify-center mr-2.5">
                <Typography variant="caption" weight="bold" className="font-outfit-bold text-[11px]" style={{ color: '#FF5100' }}>
                  {activeMonthLabel}
                </Typography>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-1">
                <View className="flex-row gap-2.5">
                  {dateRange.map((d, index) => {
                    const isSel = selectedDate === d.iso;
                    const meta = datesMap[d.iso];
                    const availCount = meta ? Number((meta.availableSlots ?? meta.available ?? 0) + (meta.joinableSlots ?? meta.joinable ?? 0)) : null;
                    const dayNum = d.iso.split('-')[2];

                    return (
                      <TouchableOpacity
                        key={d.iso}
                        onPress={() => { setSelectedDate(d.iso); setSelectedOccurrenceId(null); }}
                        className="items-center min-w-[46px]"
                      >
                        <Typography
                          variant="caption"
                          weight={isSel ? 'bold' : 'medium'}
                          className="font-outfit text-[11px] mb-1.5"
                          style={{ color: isSel ? '#0B1E3D' : '#64748B' }}
                        >
                          {index === 0 ? 'Today' : d.day}
                        </Typography>
                        <View
                          className={`w-10 h-10 rounded-full items-center justify-center ${
                            isSel ? 'bg-[#FF5100]' : 'bg-[#F8FAFC] border border-gray-200'
                          }`}
                        >
                          <Typography
                            variant="body2"
                            weight="bold"
                            className="font-outfit-bold text-[14px]"
                            style={{ color: isSel ? '#FFFFFF' : '#0B1E3D' }}
                          >
                            {Number(dayNum)}
                          </Typography>
                        </View>
                        {availCount !== null && availCount > 0 && (
                          <View className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1" />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>
            </View>
          </View>

          {/* Time & Slot Timeline Picker (Screenshot 3) */}
          <View className="bg-white rounded-2xl p-4 mb-3.5 border border-gray-100 shadow-sm">
            <View className="flex-row items-center justify-between mb-3 pb-3 border-b border-gray-100">
              <View className="bg-[#FFF8F4] px-3 py-2 rounded-xl flex-1 mr-2">
                <Typography variant="caption" weight="bold" className="font-outfit-bold text-[10px] tracking-wider" style={{ color: '#FF5100' }}>
                  TIME
                </Typography>
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[13px] mt-0.5">
                  {selectedSlot
                    ? `${formatIsoTime(selectedSlot.startAt || selectedSlot.startTime)} – ${formatIsoTime(selectedSlot.endAt || selectedSlot.endTime)}`
                    : 'Choose an open slot below'}
                </Typography>
              </View>
              <View className="px-3 py-2 rounded-xl border border-gray-200 bg-[#F8FAFC] items-center">
                <Typography variant="caption" color="muted" className="font-outfit text-[10px]">
                  Session
                </Typography>
                <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px]">
                  {coachingType === 'COMMUNITIES' ? 'Group' : '1-on-1'}
                </Typography>
              </View>
            </View>

            {isLoadingSlots ? (
              <ActivityIndicator color="#FF5100" className="my-5" />
            ) : slotsList.length === 0 ? (
              <View className="bg-[#F8FAFC] rounded-xl p-4 items-center border border-gray-100">
                <Typography variant="caption" color="muted" align="center" className="font-outfit">
                  No scheduled slots found for this date and format.
                </Typography>
                <TouchableOpacity onPress={() => router.push({ pathname: '/search', params: { sport: activeSport } })} className="mt-2.5">
                  <Typography variant="caption" weight="bold" className="font-outfit-bold" style={{ color: '#FF5100' }}>
                    Browse Coaches Directly →
                  </Typography>
                </TouchableOpacity>
              </View>
            ) : (
              <View className="gap-2.5">
                {slotsList.map((slot: any, idx: number) => {
                  const occId = slot.occurrenceId || slot._id || slot.id || String(idx);
                  const availState = String(slot.availability || 'AVAILABLE').toUpperCase();
                  const isDisabled = availState === 'UNAVAILABLE' || availState === 'BLOCKED' || availState === 'FULL' || !!slot.unavailableReason || !!slot.reason;
                  const isSel = selectedOccurrenceId === occId;
                  const priceNum = slot.pricePaise ? Math.round(slot.pricePaise / 100) : Number(slot.price ?? venueRate ?? 0);
                  const reasonText = UNAVAILABLE_REASON_MAP[slot.reason || slot.unavailableReason || ''] || slot.reason || slot.unavailableReason || 'Unavailable';

                  return (
                    <TouchableOpacity
                      key={occId}
                      disabled={isDisabled}
                      onPress={() => setSelectedOccurrenceId(occId)}
                      className={`p-3.5 rounded-xl border flex-row items-center justify-between ${
                        isDisabled
                          ? 'bg-gray-100 border-gray-200 opacity-60'
                          : isSel
                          ? 'bg-[#FFF8F4] border-[#FF5100]'
                          : 'bg-white border-gray-200'
                      }`}
                    >
                      <View className="flex-row items-center flex-1 mr-2">
                        <View className={`w-2.5 h-2.5 rounded-full mr-3 ${isDisabled ? 'bg-gray-400' : isSel ? 'bg-[#FF5100]' : 'bg-emerald-500'}`} />
                        <View className="flex-1">
                          <Typography variant="caption" weight="bold" className="font-outfit-bold text-[14px]" style={{ color: isDisabled ? '#6B7280' : '#0B1E3D' }}>
                            {formatIsoTime(slot.startAt || slot.startTime)} – {formatIsoTime(slot.endAt || slot.endTime)}
                          </Typography>
                          <Typography variant="caption" className="font-outfit text-[11px] text-gray-500 mt-0.5">
                            {isDisabled ? reasonText : (availState === 'JOINABLE' ? 'Joinable Group Session' : 'Available')}
                          </Typography>
                        </View>
                      </View>
                      <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-[14px]" style={{ color: isDisabled ? '#9CA3AF' : '#FF5100' }}>
                        {priceNum > 0 ? `₹${priceNum}` : ''}
                      </Typography>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {selectedSlot && slotCoaches.length > 0 && String(selectedSlot.availability || '').toUpperCase() !== 'JOINABLE' && (
              <View className="mt-4 pt-3 border-t border-gray-100">
                <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold mb-2">
                  Choose Coach
                </Typography>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View className="flex-row gap-2">
                    {slotCoaches.map((c: any) => {
                      const cid = c._id || c.id || c.coachId;
                      const isSel = selectedCoachId === cid;
                      return (
                        <TouchableOpacity
                          key={cid}
                          onPress={() => setSelectedCoachId(cid)}
                          className={`px-3 py-2 rounded-xl border flex-row items-center ${
                            isSel ? 'border-[#FF5100] bg-[#FFF8F4]' : 'border-gray-200 bg-white'
                          }`}
                        >
                          <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold mr-1.5">
                            {c.name || 'Coach'}
                          </Typography>
                          <Ionicons name={isSel ? 'checkmark-circle' : 'ellipse-outline'} size={15} color={isSel ? '#FF5100' : '#9CA3AF'} />
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Bottom Sticky CTA (Screenshot 5 & 3) */}
      <View
        className="absolute bottom-0 left-0 right-0 bg-white border-t border-gray-200 px-5 pt-3 flex-row items-center justify-between shadow-2xl z-20"
        style={{ paddingBottom: Math.max(insets.bottom + 12, 18) }}
      >
        <View>
          <Typography variant="caption" color="muted" className="font-outfit">
            {selectedSlot ? 'Total Rate' : 'Starting From'}
          </Typography>
          <Typography variant="h3" color="primary" weight="bold" className="font-outfit-bold">
            {selectedSlot?.pricePaise
              ? `₹${Math.round(selectedSlot.pricePaise / 100)}`
              : venueRate !== undefined ? `₹${venueRate}` : 'Select slot'}
          </Typography>
        </View>

        <Button
          title="Book Now!"
          onPress={() => setStep('slots')}
          fullWidth={false}
          className="px-8"
        />
      </View>
    </SafeAreaView>
  );
}
