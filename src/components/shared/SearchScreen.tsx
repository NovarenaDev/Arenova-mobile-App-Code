import React, { useState, useEffect } from 'react';
import { View, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, TextInput } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore, showThemedModal } from '@/store';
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

  useEffect(() => {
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

  const { data: coachesResponse, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['coaches', activeFilter, searchQuery, coords?.lat, coords?.lng],
    queryFn: async () => {
      if (coords) {
        try {
          const v3Params: any = {
            lat: coords.lat,
            lng: coords.lng,
            offset: 0,
            limit: 20,
          };
          if (activeFilter !== 'All') {
            v3Params.sport = activeFilter;
          }
          const v3Res = await api.get('/v3/coaches', { params: v3Params });
          const v3List = v3Res.data?.data?.coaches;
          if (Array.isArray(v3List)) {
            return { data: v3List };
          }
        } catch (errV3: any) {
          if (errV3?.response?.status && errV3.response.status !== 404) {
            // Fall through to legacy/v2 only on 404 or empty
          }
        }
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

      <View className="px-4 py-4 bg-white border-b border-gray-100 shadow-sm z-10">
        <TextInput 
          placeholder="Search for coaches, skills, or sports" 
          value={searchQuery}
          onChangeText={setSearchQuery}
          leftIcon={<Ionicons name="search" size={20} color="#9CA3AF" />}
        />
        
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-4">
          {filters.map(filter => (
            <TouchableOpacity 
              key={filter}
              className={`px-4 py-2 rounded-full mr-2 border ${
                activeFilter.toLowerCase() === filter.toLowerCase() 
                  ? 'bg-secondary border-secondary' 
                  : 'bg-transparent border-gray-300'
              }`}
              onPress={() => setActiveFilter(filter)}
            >
              <Typography variant="body2" color={activeFilter.toLowerCase() === filter.toLowerCase() ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold">
                {filter}
              </Typography>
            </TouchableOpacity>
          ))}
        </ScrollView>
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
            const rawAddr = coach.address || prof.address || coach.location || prof.location;
            const parsedCity = typeof rawAddr === 'string'
              ? (() => { try { return JSON.parse(rawAddr)?.city || rawAddr; } catch { return rawAddr; } })()
              : (rawAddr?.city || rawAddr?.name || '');
            const city = coach.city || prof.city || parsedCity || '';
            const price = Number(
              (typeof coach.pricePaise === 'number' ? Math.round(coach.pricePaise / 100) : undefined) ??
              coach.individualPrice ?? coach.pricePerSession ?? coach.fee ?? coach.requestedIndividualPrice ??
              prof.individualPrice ?? prof.pricePerSession ?? prof.fee ?? prof.requestedIndividualPrice ?? 0
            );

            return (
              <TouchableOpacity 
                key={coachId}
                onPress={() => router.push({
                  pathname: '/coach-profile',
                  params: {
                    id: coachId,
                    sport: activeFilter !== 'All' ? activeFilter : undefined,
                    lat: coords ? String(coords.lat) : undefined,
                    lng: coords ? String(coords.lng) : undefined,
                  }
                })}
                activeOpacity={0.8}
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
                    {price > 0 ? (
                      <View className="bg-orange-100 px-2.5 py-0.5 rounded-md">
                        <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold text-[11px]">
                          ₹{price} / session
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
