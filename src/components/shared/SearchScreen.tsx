import React, { useState, useEffect, useMemo } from 'react';
import { View, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Image, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, TextInput } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore, showThemedModal } from '@/store';
import { formatMinimalCoachLocation } from '@/utils/locationFormat';
import { appendParticipantQueryParams } from '@/utils/participantParams';
import * as Location from 'expo-location';

interface CoachItem {
  _id: string;
  id?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  avatar?: string;
  sports?: string[];
  sport?: string;
  rating?: number | string;
  averageRating?: number | string;
  reviews?: number | string;
  reviewsCount?: number;
  totalRatings?: number;
  experience?: number | string;
  exp?: string;
  skills?: string;
  specialties?: string[];
  city?: string;
  location?: any;
  address?: any;
  individualPrice?: number;
  pricePerSession?: number;
  fee?: number;
  requestedIndividualPrice?: number;
}

export default function FindCoachScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { sport } = useLocalSearchParams<{ sport?: string }>();
  const [activeFilter, setActiveFilter] = useState(sport || 'All');
  const [searchQuery, setSearchQuery] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [areaLabel, setAreaLabel] = useState<string>('Detecting location...');
  const [gpsDenied, setGpsDenied] = useState(false);
  const [selectedParticipantId, setSelectedParticipantId] = useState<string>('self');
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>(['self']);
  const toggleParticipantFilter = (pid: string) => {
    setSelectedParticipantIds((prev) => {
      const exists = prev.includes(pid);
      const next = exists
        ? (prev.length > 1 ? prev.filter((x) => x !== pid) : prev)
        : [...prev, pid];
      setSelectedParticipantId(next[0] || 'self');
      return next;
    });
  };
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedStartTime, setSelectedStartTime] = useState<string>('');

  const fetchGpsLocation = async (promptIfDenied = false) => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setGpsDenied(true);
        setAreaLabel('Location permission needed');
        if (promptIfDenied) {
          Alert.alert(
            'Location Needed',
            'Please allow location access to find coaches within 5 km.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => Linking.openSettings() },
            ]
          );
        }
        return;
      }
      setGpsDenied(false);
      const pos =
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null)) ||
        (await Location.getLastKnownPositionAsync().catch(() => null));
      if (pos?.coords) {
        const nextCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCoords(nextCoords);
        const rev = await Location.reverseGeocodeAsync({
          latitude: nextCoords.lat,
          longitude: nextCoords.lng,
        }).catch(() => []);
        if (rev?.[0]) {
          const r = rev[0];
          const city = (r.city || r.region || '').trim();
          const candidates = [r.district, r.subregion, r.street, r.name]
            .map((v) => (typeof v === 'string' ? v.trim() : ''))
            .filter((v) => v.length > 1 && !/^\d+[/-]?\d*$/.test(v) && v.toLowerCase() !== city.toLowerCase());
          const area = candidates[0] || '';
          setAreaLabel(area && city ? `${area}, ${city}` : (city || area || 'Current Location'));
        } else {
          setAreaLabel('Current Location');
        }
      } else {
        setAreaLabel('Tap to retry GPS');
      }
    } catch {
      setAreaLabel('Tap to retry GPS');
    }
  };

  useEffect(() => {
    fetchGpsLocation(false);
  }, []);

  const { data: childrenList = [] } = useQuery({
    queryKey: ['searchParentChildren'],
    queryFn: async () => {
      try {
        const res = await api.get('/users/me/children');
        const list = res.data?.data || res.data || [];
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    enabled: user?.role === 'parent',
  });

  const dateFilterOptions = useMemo(() => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return Array.from({ length: 7 }, (_, idx) => {
      const d = new Date();
      d.setDate(d.getDate() + idx);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        iso,
        label: idx === 0 ? 'Today' : `${days[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]}`,
      };
    });
  }, []);

  const timeFilterOptions = useMemo(() => {
    const items: Array<{ value: string; label: string }> = [];
    for (let h = 6; h <= 21; h++) {
      for (const m of [0, 30]) {
        if (h === 21 && m === 30) continue;
        const value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        const ampm = h >= 12 ? 'PM' : 'AM';
        const dispH = h % 12 || 12;
        items.push({ value, label: `${dispH}:${String(m).padStart(2, '0')} ${ampm}` });
      }
    }
    return items;
  }, []);

  useEffect(() => {
    if (user?.role === 'coach') {
      showThemedModal({
        title: 'Athlete & Parent Feature',
        message: 'Searching and booking coaches is designed for athletes and parents. Coaches can view their assigned students and schedules from the Coach Dashboard.',
        variant: 'primary',
        iconName: 'information-circle-outline',
        confirmText: 'Back to Dashboard'
      });
      router.replace('/(coach)/(coach-tabs)/coach-dashboard');
    }
  }, [user, router]);

  React.useEffect(() => {
    if (sport) {
      setActiveFilter(sport);
    }
  }, [sport]);

  const { data: activeSportsApi = [] } = useQuery({
    queryKey: ['searchActiveSports'],
    queryFn: async () => {
      try {
        const res = await api.get('/sports');
        const list = res.data?.data || res.data || [];
        return Array.isArray(list) ? list.map((s: any) => (typeof s === 'string' ? s : s?.name)).filter(Boolean) : [];
      } catch {
        return [];
      }
    },
    staleTime: 1000 * 60 * 10,
  });

  const filters = React.useMemo(() => {
    const base = ['All', 'Badminton', 'Tennis', 'Football', 'Swimming', 'Yoga', 'Fitness'];
    const merged = Array.isArray(activeSportsApi) && activeSportsApi.length > 0
      ? ['All', ...activeSportsApi]
      : base;
    if (sport && !merged.some((f) => f.toLowerCase() === sport.toLowerCase())) {
      merged.push(sport);
    }
    return merged;
  }, [activeSportsApi, sport]);

  const { data: allCoachesMeta = [] } = useQuery({
    queryKey: ['coachesLocationMeta'],
    queryFn: async () => {
      try {
        const res = await api.get('/coaches');
        const list = res.data?.data || res.data?.coaches || res.data || [];
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    staleTime: 1000 * 60 * 10,
  });

  const coachMetaById = useMemo(() => {
    const map: Record<string, any> = {};
    for (const c of allCoachesMeta) {
      const cid = String(c?._id || c?.id || '');
      if (cid) map[cid] = c;
    }
    return map;
  }, [allCoachesMeta]);

  const [nearbyFallbackUsed, setNearbyFallbackUsed] = useState(false);

  const { data: coachesResponse, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['coaches', activeFilter, searchQuery, coords?.lat, coords?.lng, selectedParticipantIds.join(','), selectedDate, selectedStartTime, activeSportsApi.length],
    queryFn: async () => {
      setNearbyFallbackUsed(false);
      if (coords) {
        try {
          const sportsToQuery = activeFilter !== 'All'
            ? [activeFilter]
            : (activeSportsApi.length > 0 ? activeSportsApi : ['Badminton', 'Tennis', 'Cricket', 'Football', 'Pickleball']);

          const results = await Promise.allSettled(
            sportsToQuery.map((sp) => {
              const qs = new URLSearchParams({
                lat: String(coords.lat),
                lng: String(coords.lng),
                sport: sp,
                offset: '0',
                limit: '20',
              });
              if (selectedDate) {
                qs.set('date', selectedDate);
                if (selectedStartTime) {
                  qs.set('startTime', selectedStartTime);
                }
              }
              if (user?.role === 'parent') {
                appendParticipantQueryParams(qs, selectedParticipantIds, user?.id);
              }
              return api.get(`/v3/coaches?${qs.toString()}`);
            })
          );

          const mergedV3: any[] = [];
          const seenIds = new Set<string>();
          let anyV3Succeeded = false;

          for (const res of results) {
            if (res.status === 'fulfilled') {
              anyV3Succeeded = true;
              const list = res.value.data?.data?.coaches || res.value.data?.coaches || [];
              if (Array.isArray(list)) {
                for (const c of list) {
                  const cid = String(c?.id || c?._id || '');
                  if (cid && !seenIds.has(cid)) {
                    seenIds.add(cid);
                    mergedV3.push({ ...c, _fromV3: true });
                  }
                }
              }
            }
          }

          if (mergedV3.length > 0) {
            return { data: mergedV3 };
          }
          // If user explicitly filtered by date/time, empty result is valid
          if (anyV3Succeeded && selectedDate) {
            return { data: [] };
          }
        } catch (_) {}

        try {
          const v2Params: any = {
            lat: coords.lat,
            lng: coords.lng,
            offset: 0,
            limit: 50,
          };
          if (activeFilter !== 'All') {
            v2Params.sport = activeFilter;
          }
          if (searchQuery.trim().length > 0) {
            v2Params.search = searchQuery.trim().slice(0, 100);
          }
          const v2Res = await api.get('/v2/coaches', { params: v2Params });
          const v2List = v2Res.data?.data?.coaches;
          if (Array.isArray(v2List) && v2List.length > 0) {
            return { data: v2List };
          }
        } catch (_) {}
      }

      const params: any = {};
      if (activeFilter !== 'All') {
        params.sport = activeFilter;
      }
      const res = await api.get('/coaches', { params });
      if (coords && !selectedDate) {
        setNearbyFallbackUsed(true);
      }
      return res.data;
    }
  });

  const coaches: CoachItem[] = Array.isArray(coachesResponse?.data)
    ? coachesResponse.data
    : (Array.isArray(coachesResponse?.data?.coaches) ? coachesResponse.data.coaches : []);

  const filteredCoaches = coaches.filter(coach => {
    const prof = (coach as any).profile || {};
    const coachName = coach.name || `${coach.firstName || ''} ${coach.lastName || ''}`.trim() || 'Coach';
    const coachSportsArr: string[] = [
      ...(Array.isArray(coach.sports) ? coach.sports : []),
      ...(Array.isArray(prof.sports) ? prof.sports : []),
      ...(coach.sport ? [coach.sport] : []),
      ...(prof.sport ? [prof.sport] : []),
    ].filter(Boolean);
    const coachSport = coachSportsArr[0] || '';
    const specialtiesStr = coach.specialties ? coach.specialties.join(', ') : '';
    const skillsStr = coach.skills || specialtiesStr || 'Specialized Coaching';

    const matchesSportFilter =
      activeFilter === 'All' ||
      coachSportsArr.some((s) => s.toLowerCase() === activeFilter.toLowerCase()) ||
      (Array.isArray(coach.specialties) && coach.specialties.some((sp) => sp.toLowerCase().includes(activeFilter.toLowerCase())));

    if (!matchesSportFilter) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;

    return (
      coachName.toLowerCase().includes(q) ||
      coachSportsArr.some((s) => s.toLowerCase().includes(q)) ||
      coachSport.toLowerCase().includes(q) ||
      skillsStr.toLowerCase().includes(q)
    );
  });

  return (
    <SafeAreaView className="flex-1 bg-[#EEF3F9]" edges={['top']}>
      <View className="px-4 py-4 flex-row justify-between items-center bg-white border-b border-gray-100 shadow-sm z-10">
        <TouchableOpacity 
          onPress={() => {
            try {
              router.back();
            } catch (e) {
              router.replace('/');
            }
          }} 
          className="p-2 -ml-2"
        >
          <Ionicons name="arrow-back" size={24} color="#0F2C59" />
        </TouchableOpacity>
        <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold">
          Find Coach
        </Typography>
        <TouchableOpacity onPress={() => refetch()} className="p-2 -mr-2">
          <Ionicons name="refresh" size={22} color="#FF5100" />
        </TouchableOpacity>
      </View>

      <View className="px-4 py-3 bg-white border-b border-gray-100 shadow-sm z-10">
        <TouchableOpacity
          onPress={() => fetchGpsLocation(gpsDenied)}
          activeOpacity={0.8}
          className="flex-row items-center justify-between bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl px-3.5 py-2 mb-3"
        >
          <View className="flex-row items-center flex-1 mr-2">
            <View className="w-6 h-6 rounded-full bg-white items-center justify-center mr-2">
              <Ionicons name="location-sharp" size={14} color="#FF5100" />
            </View>
            <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold text-xs flex-1" numberOfLines={1}>
              {areaLabel}
            </Typography>
          </View>
          <View className="bg-[#0F2C59] px-2.5 py-1 rounded-full">
            <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold text-[10px]">
              {gpsDenied ? 'Enable GPS' : 'Refresh GPS'}
            </Typography>
          </View>
        </TouchableOpacity>

        <TextInput 
          placeholder="Search coaches or sports" 
          value={searchQuery}
          onChangeText={setSearchQuery}
          leftIcon={<Ionicons name="search" size={18} color="#9CA3AF" />}
        />
        
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-3">
          {filters.map(filter => (
            <TouchableOpacity 
              key={filter}
              className={`px-4 py-1.5 rounded-full mr-2 border ${
                activeFilter.toLowerCase() === filter.toLowerCase() 
                  ? 'bg-[#0F2C59] border-[#0F2C59]' 
                  : 'bg-[#F8FAFC] border-gray-200'
              }`}
              onPress={() => setActiveFilter(filter)}
            >
              <Typography variant="body2" color={activeFilter.toLowerCase() === filter.toLowerCase() ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold text-xs">
                {filter}
              </Typography>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View className="mt-2.5 pt-2.5 border-t border-gray-100">
            {user?.role === 'parent' && (
              <View className="mb-2.5">
                <View className="flex-row items-center justify-between mb-1.5">
                  <Typography variant="caption" color="muted" weight="bold" className="text-[10px] uppercase">
                    Booking For
                  </Typography>
                  <Typography variant="caption" color="muted" className="text-[10px]">
                    {selectedParticipantIds.length >= 2 ? `${selectedParticipantIds.length} Selected • Group` : 'Multi-select for Group'}
                  </Typography>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <TouchableOpacity
                    onPress={() => toggleParticipantFilter('self')}
                    className={`px-3 py-1 rounded-full mr-2 border ${selectedParticipantIds.includes('self') ? 'bg-[#FF5100] border-[#FF5100]' : 'bg-gray-50 border-gray-200'}`}
                  >
                    <Typography variant="caption" weight="bold" className={selectedParticipantIds.includes('self') ? 'text-white text-[11px]' : 'text-gray-700 text-[11px]'}>
                      Myself
                    </Typography>
                  </TouchableOpacity>
                  {childrenList.map((child: any) => {
                    const cid = String(child._id || child.id);
                    const isSel = selectedParticipantIds.includes(cid);
                    return (
                      <TouchableOpacity
                        key={cid}
                        onPress={() => toggleParticipantFilter(cid)}
                        className={`px-3 py-1 rounded-full mr-2 border ${isSel ? 'bg-[#FF5100] border-[#FF5100]' : 'bg-gray-50 border-gray-200'}`}
                      >
                        <Typography variant="caption" weight="bold" className={isSel ? 'text-white text-[11px]' : 'text-gray-700 text-[11px]'}>
                          {child.name || 'Child'}
                        </Typography>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            <Typography variant="caption" color="muted" weight="bold" className="text-[10px] uppercase mb-1.5">
              Preferred Date &amp; Time
            </Typography>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <TouchableOpacity
                onPress={() => { setSelectedDate(''); setSelectedStartTime(''); }}
                className={`px-3 py-1 rounded-full mr-2 border ${!selectedDate ? 'bg-emerald-600 border-emerald-600' : 'bg-gray-50 border-gray-200'}`}
              >
                <Typography variant="caption" weight="bold" className={!selectedDate ? 'text-white text-[11px]' : 'text-gray-700 text-[11px]'}>
                  Any Date
                </Typography>
              </TouchableOpacity>
              {dateFilterOptions.map((d) => {
                const isSel = selectedDate === d.iso;
                return (
                  <TouchableOpacity
                    key={d.iso}
                    onPress={() => {
                      setSelectedDate(d.iso);
                      if (!isSel) setSelectedStartTime('');
                    }}
                    className={`px-3 py-1 rounded-full mr-2 border ${isSel ? 'bg-emerald-600 border-emerald-600' : 'bg-gray-50 border-gray-200'}`}
                  >
                    <Typography variant="caption" weight="bold" className={isSel ? 'text-white text-[11px]' : 'text-gray-700 text-[11px]'}>
                      {d.label}
                    </Typography>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {selectedDate ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-2">
                <TouchableOpacity
                  onPress={() => setSelectedStartTime('')}
                  className={`px-3 py-1 rounded-full mr-2 border ${!selectedStartTime ? 'bg-[#0F2C59] border-[#0F2C59]' : 'bg-gray-50 border-gray-200'}`}
                >
                  <Typography variant="caption" weight="bold" className={!selectedStartTime ? 'text-white text-[11px]' : 'text-gray-700 text-[11px]'}>
                    Any Time
                  </Typography>
                </TouchableOpacity>
                {timeFilterOptions.map((t) => {
                  const isSel = selectedStartTime === t.value;
                  return (
                    <TouchableOpacity
                      key={t.value}
                      onPress={() => setSelectedStartTime(t.value)}
                      className={`px-3 py-1 rounded-full mr-2 border ${isSel ? 'bg-[#0F2C59] border-[#0F2C59]' : 'bg-gray-50 border-gray-200'}`}
                    >
                      <Typography variant="caption" weight="bold" className={isSel ? 'text-white text-[11px]' : 'text-gray-700 text-[11px]'}>
                        {t.label}
                      </Typography>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}
        </View>
      </View>

      {isLoading || isRefetching ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="#FF5100" />
        </View>
      ) : filteredCoaches.length === 0 ? (
        <View className="bg-white rounded-2xl p-8 items-center border border-gray-100 shadow-sm m-4">
          <Ionicons name="people-outline" size={48} color="#9CA3AF" className="mb-3" />
          <Typography variant="body2" color="muted" className="text-center font-outfit">
            No coaches found matching your search.
          </Typography>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} className="flex-1 px-4 pt-4 pb-8">
          {nearbyFallbackUsed && (
            <View className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-2xl px-4 py-3 mb-3 flex-row items-center shadow-xs">
              <View className="w-8 h-8 rounded-full bg-[#DBEAFE] items-center justify-center mr-3">
                <Ionicons name="compass-outline" size={18} color="#1D4ED8" />
              </View>
              <View className="flex-1">
                <Typography variant="caption" weight="bold" className="text-[#1E3A8A] text-xs">
                  Showing All Active Coaches
                </Typography>
                <Typography variant="caption" className="text-[#3B82F6] text-[11px] mt-0.5">
                  No coaches with open slots matched within 5 km of {areaLabel}.
                </Typography>
              </View>
            </View>
          )}
          {filteredCoaches.map((coach: any) => {
            const prof = coach.profile || {};
            const stats = coach.stats || {};
            const coachId = coach._id || coach.id || '';
            const coachName = coach.name || `${coach.firstName || ''} ${coach.lastName || ''}`.trim() || 'Coach';
            const coachInitials = coachName.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase();
            const coachSportsAll: string[] = [
              ...(Array.isArray(coach.sports) ? coach.sports : []),
              ...(Array.isArray(prof.sports) ? prof.sports : []),
              ...(coach.sport ? [coach.sport] : []),
              ...(prof.sport ? [prof.sport] : []),
            ].filter(Boolean);
            const matchedFilterSport = activeFilter !== 'All'
              ? coachSportsAll.find((s) => s.toLowerCase() === activeFilter.toLowerCase())
              : null;
            const coachSport = matchedFilterSport || coachSportsAll[0] || 'Sports';
            const specialtiesList = coach.specialties || prof.specialties;
            const specialtiesStr = Array.isArray(specialtiesList) ? specialtiesList.join(', ') : '';
            const skillsStr = coach.skills || prof.skills || specialtiesStr || '';
            const numericRating = Number(coach.rating ?? coach.averageRating ?? prof.rating ?? prof.averageRating ?? stats.rating ?? 0);
            const ratingDisplay = numericRating > 0 ? numericRating.toFixed(1) : 'New';
            const reviewsCount = Number(coach.reviewsCount ?? coach.totalRatings ?? prof.reviewsCount ?? prof.totalRatings ?? coach.reviews ?? 0);
            const expNum = Number(coach.experience ?? prof.experience ?? stats.experience ?? 0);
            const experienceDisplay = coach.exp || prof.exp || (expNum > 0 ? `${expNum} Yrs Exp` : 'Coach');
            const metaCoach = coachMetaById[String(coachId)] || {};
            const mergedLocCoach = { ...metaCoach, ...coach };
            const resolvedCoachLoc = formatMinimalCoachLocation(mergedLocCoach);
            const isResolvedAreaLabel =
              Boolean(areaLabel) &&
              !areaLabel.includes('Detecting') &&
              !areaLabel.includes('permission') &&
              !areaLabel.includes('retry') &&
              areaLabel !== 'Current Location';
            const city = (resolvedCoachLoc && resolvedCoachLoc.includes(','))
              ? resolvedCoachLoc
              : (coach._fromV3 && isResolvedAreaLabel && areaLabel.includes(',')
                  ? areaLabel
                  : (resolvedCoachLoc || (isResolvedAreaLabel ? areaLabel : '')));
            const isGroupSearch = user?.role === 'parent' && selectedParticipantIds.length >= 2;
            const groupPrice = Number(
              (typeof coach.groupPricePerPersonPaise === 'number' ? Math.round(coach.groupPricePerPersonPaise / 100) : undefined) ??
              coach.groupPricePerPerson ?? prof.groupPricePerPerson ?? 0
            );
            const price = isGroupSearch && groupPrice > 0
              ? groupPrice
              : Number(
                  (typeof coach.pricePaise === 'number' ? Math.round(coach.pricePaise / 100) : undefined) ??
                  coach.individualPrice ?? coach.pricePerSession ?? coach.fee ?? coach.requestedIndividualPrice ??
                  prof.individualPrice ?? prof.pricePerSession ?? prof.fee ?? prof.requestedIndividualPrice ?? 0
                );
            const finStatus = String(coach.financialEligibilityStatus || prof.financialEligibilityStatus || '').toUpperCase();
            const isNotLiveYet = (Boolean(finStatus) && finStatus !== 'ELIGIBLE_LIVE') || (Boolean(coords) && !coach._fromV3);

            return (
              <TouchableOpacity 
                key={coachId}
                onPress={() => {
                  if (isNotLiveYet) {
                    showThemedModal({
                      title: 'Coach Not Live Yet',
                      message: 'This coach is not yet approved for online bookings. Please select another coach.',
                      variant: 'warning',
                      iconName: 'time-outline',
                      confirmText: 'OK',
                    });
                    return;
                  }
                  router.push({
                    pathname: '/coach-profile',
                    params: {
                      id: coachId,
                      sport: activeFilter !== 'All' ? activeFilter : undefined,
                      lat: coords ? String(coords.lat) : undefined,
                      lng: coords ? String(coords.lng) : undefined,
                      date: selectedDate || undefined,
                      startTime: selectedStartTime || undefined,
                      participantId: (user?.role === 'parent' && selectedParticipantIds.length === 1 && selectedParticipantIds[0] !== 'self') ? selectedParticipantIds[0] : undefined,
                      participantIds: (user?.role === 'parent' && selectedParticipantIds.length >= 2) ? selectedParticipantIds.join(',') : undefined,
                    }
                  });
                }}
                activeOpacity={isNotLiveYet ? 0.95 : 0.8}
                style={isNotLiveYet ? { opacity: 0.55, backgroundColor: '#F8FAFC' } : undefined}
                className="bg-white rounded-2xl p-4 mb-4 shadow-sm border border-gray-100 flex-row"
              >
                <View className="w-20 h-20 rounded-xl bg-[#F5E6D3] mr-4 items-center justify-center shadow-sm overflow-hidden">
                  {coach.avatar ? (
                    <Image source={{ uri: coach.avatar }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  ) : (
                    <Typography variant="h3" color="primary" weight="bold" className="font-outfit-bold">
                      {coachInitials}
                    </Typography>
                  )}
                </View>
                <View className="flex-1">
                  <View className="flex-row justify-between items-start mb-1">
                    <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold flex-1 mr-2" numberOfLines={1}>
                      {coachName}
                    </Typography>
                    <View className="flex-row items-center">
                      <Ionicons name="star" size={14} color="#FFD700" className="mr-1" />
                      <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold">
                        {ratingDisplay}{reviewsCount > 0 ? ` (${reviewsCount})` : ''}
                      </Typography>
                    </View>
                  </View>
                  
                  <Typography variant="body2" color="primary" weight="bold" className="mb-1 font-outfit-bold">
                    {coachSport}
                  </Typography>

                  {skillsStr ? (
                    <Typography variant="caption" color="muted" className="mb-2 leading-4 font-outfit" numberOfLines={1}>
                      {skillsStr}
                    </Typography>
                  ) : null}

                  {city ? (
                    <View className="flex-row items-center mb-2">
                      <Ionicons name="location-outline" size={12} color="#64748B" />
                      <Typography variant="caption" color="muted" className="font-outfit ml-1 text-[11px]" numberOfLines={1}>
                        {city}
                      </Typography>
                    </View>
                  ) : null}
                  
                  <View className="flex-row justify-between items-center mt-auto">
                    <Typography variant="caption" color="muted" className="font-outfit">
                      {experienceDisplay}
                    </Typography>
                    {isNotLiveYet ? (
                      <View className="bg-gray-200 px-2.5 py-0.5 rounded-md">
                        <Typography variant="caption" color="muted" weight="bold" className="font-outfit-bold text-[10px]">
                          Not Live Yet
                        </Typography>
                      </View>
                    ) : price > 0 ? (
                      <View className="bg-orange-100 px-2.5 py-0.5 rounded-md">
                        <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold text-[11px]">
                          ₹{price} / {isGroupSearch ? 'person' : 'session'}
                        </Typography>
                      </View>
                    ) : (
                      <View className="bg-orange-100 px-2 py-0.5 rounded-md">
                        <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold text-[10px]">View Slots</Typography>
                      </View>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
