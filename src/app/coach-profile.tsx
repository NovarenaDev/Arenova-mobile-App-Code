import { Button, Typography } from '@/components/ui';
import { api } from '@/services/api';
import { showThemedModal, useAuthStore } from '@/store';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, Share, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

interface CoachProfile {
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
  reviews?: any;
  reviewsCount?: number;
  totalRatings?: number;
  experience?: number | string;
  exp?: string;
  bio?: string;
  description?: string;
  city?: string;
  location?: any;
  address?: any;
  venues?: any[];
  locations?: any[];
  specialties?: string[];
  certifications?: string[];
  languages?: string[];
  ageGroups?: string[];
  availability?: any[];
  pricePerSession?: number;
  individualPrice?: number;
  groupPricePerPerson?: number;
  fee?: number;
  requestedIndividualPrice?: number;
  requestedGroupPricePerPerson?: number;
  studentsTrained?: number;
  playersTrained?: number;
  completedSessions?: number;
  totalSessions?: number;
  isVerified?: boolean;
  kyc?: string;
}

export default function PublicCoachProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuthStore();
  const { id, coachId, sport: paramSport } = useLocalSearchParams<{ id?: string; coachId?: string; sport?: string }>();
  const targetCoachId = id || coachId;

  const [activeTab, setActiveTab] = useState<'about' | 'reviews' | 'pricing'>('about');
  const [isFavorite, setIsFavorite] = useState(false);
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const [selectedSport, setSelectedSport] = useState<string>(paramSport || '');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (paramSport) setSelectedSport(paramSport);
  }, [paramSport]);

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
      } catch (_) { }
    })();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (user?.role === 'coach') {
      showThemedModal({
        title: 'Coach Notice',
        message: 'Coach profile booking view is designed for students and parents. Coaches can view and edit their own profile in the Profile tab.',
        variant: 'primary',
        iconName: 'information-circle-outline',
        confirmText: 'Back to Dashboard'
      });
      router.replace('/(coach)/(coach-tabs)/coach-dashboard');
    }
  }, [user, router]);

  const { data: coachResponse, isLoading } = useQuery({
    queryKey: ['coachProfile', targetCoachId],
    queryFn: async () => {
      if (!targetCoachId) return null;
      const res = await api.get(`/coaches/${targetCoachId}`);
      return res.data;
    },
    enabled: !!targetCoachId
  });

  const { data: reviewsResponse, isLoading: isLoadingReviews } = useQuery({
    queryKey: ['coachReviews', targetCoachId],
    queryFn: async () => {
      if (!targetCoachId) return [];
      try {
        const res = await api.get(`/coaches/${targetCoachId}/reviews`);
        const raw = res.data?.data || res.data?.reviews || res.data || [];
        return Array.isArray(raw) ? raw : [];
      } catch {
        return [];
      }
    },
    enabled: !!targetCoachId
  });

  const coach: CoachProfile | null = coachResponse?.data || null;
  const derivedSport = (() => {
    const p: any = (coach as any)?.profile || {};
    if (Array.isArray(coach?.sports) && coach.sports.length > 0) return coach.sports[0];
    if (Array.isArray(p.sports) && p.sports.length > 0) return p.sports[0];
    return coach?.sport || p.sport || '';
  })();

  const { data: realVenuesData = [] } = useQuery({
    queryKey: ['coachProfileVenues', targetCoachId, derivedSport, coords?.lat, coords?.lng],
    queryFn: async () => {
      if (coords && targetCoachId) {
        try {
          const res = await api.get(`/v2/coaches/${targetCoachId}/venues`, {
            params: {
              lat: coords.lat,
              lng: coords.lng,
              ...(derivedSport ? { sport: derivedSport } : {}),
              offset: 0,
              limit: 20,
            }
          });
          const list = res.data?.data?.venues || res.data?.data || [];
          if (Array.isArray(list) && list.length > 0) return list;
        } catch (_) { }
      }
      if (coords && derivedSport) {
        try {
          const res = await api.get('/v2/venues', {
            params: { sport: derivedSport, type: 'COMMUNITIES', lat: coords.lat, lng: coords.lng }
          });
          const list = res.data?.data?.venues || res.data?.data || res.data || [];
          if (Array.isArray(list) && list.length > 0) return list;
        } catch (_) { }
      }
      try {
        const res = await api.get('/venues');
        const list = res.data?.data?.venues || res.data?.data || res.data || [];
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    enabled: !!coach,
  });

  const venuesList: any[] = useMemo(() => {
    if (!coach) return [];
    const coachVenues = Array.isArray(coach.venues) && coach.venues.length > 0
      ? coach.venues
      : (Array.isArray(coach.locations) && coach.locations.length > 0 ? coach.locations : []);
    const apiVenues = Array.isArray(realVenuesData) ? realVenuesData : [];
    const combined = [...coachVenues, ...apiVenues];
    const seen = new Set<string>();
    return combined.filter((v: any) => {
      const key = String(v._id || v.id || v.name || '').toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [coach, realVenuesData]);

  useEffect(() => {
    if (!selectedVenueId && venuesList.length > 0) {
      const firstId = String(venuesList[0]._id || venuesList[0].id || venuesList[0].name || '0');
      setSelectedVenueId(firstId);
    }
  }, [venuesList, selectedVenueId]);

  const selectedVenue = useMemo(() => {
    if (venuesList.length === 0) return null;
    return (
      venuesList.find((v: any, i: number) => String(v._id || v.id || v.name || i) === selectedVenueId) ||
      venuesList[0]
    );
  }, [venuesList, selectedVenueId]);

  if (isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#EEF3F9' }} edges={['top']}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#FF5100" />
        </View>
      </SafeAreaView>
    );
  }

  if (!coach) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#EEF3F9' }} edges={['top']}>
        <View style={{ paddingHorizontal: 16, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', backgroundColor: '#0B1E3D' }}>
          <TouchableOpacity onPress={() => router.back()} style={{ padding: 8, marginLeft: -8 }}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Typography variant="h2" color="white" weight="bold" className="font-outfit-bold ml-4">
            Profile Not Found
          </Typography>
        </View>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 }}>
          <Typography variant="subtitle1" color="secondary" className="mb-4 text-center font-outfit-semibold">
            We couldn't retrieve this coach's profile details.
          </Typography>
          <Button title="Go Back" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  const prof: any = (coach as any).profile || {};
  const stats: any = (coach as any).stats || {};
  const coachName = coach.name || `${coach.firstName || ''} ${coach.lastName || ''}`.trim() || 'Coach';
  const coachInitials = coachName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
  const sportsList: string[] = Array.isArray(coach.sports) && coach.sports.length > 0
    ? coach.sports
    : (Array.isArray(prof.sports) && prof.sports.length > 0 ? prof.sports : [coach.sport || prof.sport || 'Sports']);
  const coachSport = (selectedSport && sportsList.some(s => s.toLowerCase() === selectedSport.toLowerCase()))
    ? (sportsList.find(s => s.toLowerCase() === selectedSport.toLowerCase()) || selectedSport)
    : (selectedSport || sportsList[0]);

  const numericRating = Number(coach.rating ?? coach.averageRating ?? prof.rating ?? prof.averageRating ?? stats.rating ?? 0);
  const ratingDisplay = numericRating > 0 ? numericRating.toFixed(1) : 'New';
  const reviewsList = Array.isArray(reviewsResponse) && reviewsResponse.length > 0
    ? reviewsResponse
    : (Array.isArray(coach.reviews) ? coach.reviews : []);
  const reviewsCount = Number(
    coach.reviewsCount ?? coach.totalRatings ?? prof.reviewsCount ?? prof.totalRatings ?? stats.reviewsCount ?? (typeof coach.reviews === 'number' ? coach.reviews : reviewsList.length) ?? 0
  );

  const experienceNum = Number(coach.experience ?? prof.experience ?? stats.experience ?? 0);
  const experienceDisplay = coach.exp || prof.exp || (experienceNum > 0 ? `${experienceNum} Yrs` : '0 Yrs');
  const sessionsOrStudents = Number(
    coach.studentsTrained ?? coach.playersTrained ?? coach.completedSessions ?? coach.totalSessions ??
    prof.studentsTrained ?? prof.playersTrained ?? prof.completedSessions ?? prof.totalSessions ??
    stats.studentsTrained ?? stats.completedSessions ?? stats.totalSessions ?? 0
  );

  const rawAddr = coach.address || prof.address || coach.location || prof.location || (coach as any).baseLocation || prof.baseLocation;
  const parsedAddr = (() => {
    if (!rawAddr) return {};
    if (typeof rawAddr === 'string') {
      try { return JSON.parse(rawAddr); } catch { return { city: rawAddr }; }
    }
    return rawAddr;
  })();

  const city = coach.city || prof.city || parsedAddr.city || parsedAddr.name || (typeof coach.location === 'string' ? coach.location : '') || 'Location not specified';
  const bio = coach.bio || coach.description || prof.bio || prof.description || `Verified ${coachSport} coach on Arenova.`;

  const certifications: string[] = Array.isArray(coach.certifications || prof.certifications) ? (coach.certifications || prof.certifications).filter(Boolean) : [];
  const coachingStyles: string[] = Array.isArray(coach.specialties || prof.specialties) ? (coach.specialties || prof.specialties).filter(Boolean) : [];
  const ageGroups: string[] = Array.isArray(coach.ageGroups || prof.ageGroups) ? (coach.ageGroups || prof.ageGroups).filter(Boolean) : [];
  const languages: string[] = Array.isArray(coach.languages || prof.languages) ? (coach.languages || prof.languages).filter(Boolean) : [];

  const navigateToSelectDate = (venueOverride?: any) => {
    const v = venueOverride || selectedVenue;
    const vId = v ? String(v._id || v.id || '') : '';
    const vName = v ? (v.name || v.venueName || '') : '';
    const vCity = v ? (v.city || v.address || '') : (city !== 'Location not specified' ? city : '');
    router.push({
      pathname: '/select-date',
      params: {
        coachId: targetCoachId,
        sport: coachSport,
        venueId: vId,
        venueName: vName,
        venueCity: vCity,
        venueAddress: v?.address || vCity,
        lat: coords ? String(coords.lat) : undefined,
        lng: coords ? String(coords.lng) : undefined,
      }
    });
  };

  const rawAvailabilityList = Array.isArray(coach.availability || prof.availability) ? (coach.availability || prof.availability) : [];
  const availabilityList = rawAvailabilityList.filter((a: any) => {
    if (!a?.sport) return true;
    return String(a.sport).toLowerCase() === String(coachSport).toLowerCase();
  });
  const individualPrice = Number(
    coach.individualPrice ?? coach.pricePerSession ?? coach.fee ?? coach.requestedIndividualPrice ??
    prof.individualPrice ?? prof.pricePerSession ?? prof.fee ?? prof.requestedIndividualPrice ?? 0
  );
  const groupPrice = Number(
    coach.groupPricePerPerson ?? coach.requestedGroupPricePerPerson ??
    prof.groupPricePerPerson ?? prof.requestedGroupPricePerPerson ?? 0
  );

  const handleShare = async () => {
    try {
      await Share.share({
        message: `Check out Coach ${coachName} (${coachSport}) on Arenova!`,
      });
    } catch (_) { }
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
      {/* Dark Navy Header */}
      <View
        style={{ backgroundColor: '#0B1E3D', paddingTop: insets.top + 8, paddingBottom: 16 }}
        className="px-5"
      >
        <View className="flex-row items-center justify-between mb-3">
          <TouchableOpacity onPress={() => router.back()} className="p-2 -ml-2">
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <View className="items-center">
            <Typography variant="h2" color="white" weight="bold" className="font-outfit-bold text-[18px]">
              Coach Profile
            </Typography>
          </View>
          <View className="flex-row items-center">
            <TouchableOpacity onPress={handleShare} className="p-1.5 mr-1">
              <Ionicons name="share-social-outline" size={21} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setIsFavorite(!isFavorite)} className="p-1.5">
              <Ionicons name={isFavorite ? "heart" : "heart-outline"} size={22} color={isFavorite ? "#FF5100" : "#FFFFFF"} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Hero Coach Card */}
        <View
          className="rounded-[20px] p-4 flex-row items-center relative overflow-hidden"
          style={{ backgroundColor: '#122B54' }}
        >
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: -15,
              bottom: -20,
              width: 110,
              height: 110,
              borderRadius: 55,
              backgroundColor: 'rgba(255, 81, 0, 0.30)',
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              right: 10,
              top: 10,
              opacity: 0.08,
            }}
          >
            <Ionicons name={getSportIcon(coachSport)} size={82} color="#FFFFFF" />
          </View>

          <View className="w-24 h-24 rounded-3xl bg-white/15 border border-white/25 items-center justify-center mr-4 overflow-hidden">
            {coach.avatar ? (
              <Image source={{ uri: coach.avatar }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <Typography variant="h1" color="white" weight="bold" className="font-outfit-bold text-[30px]">
                {coachInitials}
              </Typography>
            )}
          </View>

          <View className="flex-1">
            <View className="flex-row items-center">
              <Typography variant="h2" color="white" weight="bold" className="font-outfit-bold text-[23px] mr-1.5" numberOfLines={1}>
                {coachName}
              </Typography>
              <Ionicons name="checkmark-circle" size={20} color="#FF6B00" />
            </View>
            <Typography variant="body2" color="white" className="font-outfit text-[15px] text-white/90 mb-2">
              {coachSport} Coach
            </Typography>
            <View className="flex-row items-center bg-white/15 self-start px-3 py-1.5 rounded-full mb-2">
              <Ionicons name="star" size={14} color="#FACC15" />
              <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold text-[13px] ml-1.5">
                {ratingDisplay} {reviewsCount > 0 ? `(${reviewsCount} Reviews)` : '• No reviews yet'}
              </Typography>
            </View>
            <View className="flex-row items-center">
              <Ionicons name="location-outline" size={14} color="rgba(255,255,255,0.85)" />
              <Typography variant="caption" color="white" className="font-outfit text-[13px] text-white/90 ml-1.5" numberOfLines={1}>
                {city}
              </Typography>
            </View>
          </View>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} className="flex-1 px-4 pt-4" contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 100, 120) }}>
        {/* 4-Column Stats Bar */}
        <View className="bg-white rounded-2xl py-3.5 px-2 mb-4 shadow-sm border border-gray-100 flex-row items-center">
          <View className="flex-1 items-center border-r border-gray-100 px-1">
            <Ionicons name="trophy-outline" size={18} color="#FF5100" />
            <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[13px] mt-1">
              {experienceDisplay}
            </Typography>
            <Typography variant="caption" color="muted" className="font-outfit text-[10px]">
              Experience
            </Typography>
          </View>
          <View className="flex-1 items-center border-r border-gray-100 px-1">
            <Ionicons name="people-outline" size={18} color="#FF5100" />
            <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[13px] mt-1">
              {sessionsOrStudents}
            </Typography>
            <Typography variant="caption" color="muted" className="font-outfit text-[10px]" numberOfLines={1}>
              Sessions
            </Typography>
          </View>
          <View className="flex-1 items-center border-r border-gray-100 px-1">
            <Ionicons name="star-outline" size={18} color="#FF5100" />
            <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[13px] mt-1">
              {numericRating > 0 ? numericRating.toFixed(1) : '0.0'}
            </Typography>
            <Typography variant="caption" color="muted" className="font-outfit text-[10px]">
              Rating
            </Typography>
          </View>
          <View className="flex-1 items-center px-1">
            <Ionicons name="ribbon-outline" size={18} color="#FF5100" />
            <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[13px] mt-1">
              {sportsList.length}
            </Typography>
            <Typography variant="caption" color="muted" className="font-outfit text-[10px]" numberOfLines={1}>
              {sportsList.length === 1 ? 'Sport' : 'Sports'}
            </Typography>
          </View>
        </View>

        {/* Sports Specialization */}
        <View className="bg-white rounded-2xl p-3.5 mb-4 shadow-sm border border-gray-100 flex-row items-center">
          <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px] mr-3">
            Sports Specialization
          </Typography>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View className="flex-row gap-2">
              {sportsList.map((sp, i) => (
                <View
                  key={i}
                  className="flex-row items-center px-3 py-1.5 rounded-full border bg-[#EEF3F9] border-gray-200"
                >
                  <Ionicons name={getSportIcon(sp)} size={13} color="#0F2C59" />
                  <Typography
                    variant="caption"
                    weight="semibold"
                    className="font-outfit-semibold text-[11px] ml-1.5"
                    style={{ color: '#0F2C59' }}
                  >
                    {sp}
                  </Typography>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>

        {/* Tabs Card */}
        <View className="bg-white rounded-2xl mb-4 shadow-sm border border-gray-100 overflow-hidden">
          <View className="flex-row border-b border-gray-100">
            <TouchableOpacity
              onPress={() => setActiveTab('about')}
              className="flex-1 py-3.5 items-center relative"
            >
              <Typography
                variant="caption"
                weight="bold"
                className="font-outfit-bold text-[13px]"
                style={{ color: activeTab === 'about' ? '#0F2C59' : '#64748B' }}
              >
                About
              </Typography>
              {activeTab === 'about' && (
                <View className="absolute bottom-0 left-4 right-4 h-[2.5px] bg-[#FF5100] rounded-full" />
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setActiveTab('reviews')}
              className="flex-1 py-3.5 items-center relative"
            >
              <Typography
                variant="caption"
                weight="bold"
                className="font-outfit-bold text-[13px]"
                style={{ color: activeTab === 'reviews' ? '#0F2C59' : '#64748B' }}
              >
                Reviews ({reviewsCount})
              </Typography>
              {activeTab === 'reviews' && (
                <View className="absolute bottom-0 left-4 right-4 h-[2.5px] bg-[#FF5100] rounded-full" />
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setActiveTab('pricing')}
              className="flex-1 py-3.5 items-center relative"
            >
              <Typography
                variant="caption"
                weight="bold"
                className="font-outfit-bold text-[13px]"
                style={{ color: activeTab === 'pricing' ? '#0F2C59' : '#64748B' }}
              >
                Sessions & Pricing
              </Typography>
              {activeTab === 'pricing' && (
                <View className="absolute bottom-0 left-4 right-4 h-[2.5px] bg-[#FF5100] rounded-full" />
              )}
            </TouchableOpacity>
          </View>

          {activeTab === 'about' && (
            <View className="p-4">
              <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[15px] mb-1.5">
                About Me
              </Typography>
              <Typography variant="body2" color="text" className="font-outfit text-[13px] text-gray-600 leading-5 mb-3">
                {bio}
              </Typography>

              {(certifications.length > 0 || coachingStyles.length > 0) && (
                <View className="flex-row gap-3 mb-3">
                  {certifications.length > 0 && (
                    <View className="flex-1 bg-[#F8FAFC] rounded-xl p-3 border border-gray-100">
                      <View className="flex-row items-center mb-2">
                        <Ionicons name="school-outline" size={15} color="#FF5100" />
                        <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px] ml-1.5">
                          Certifications
                        </Typography>
                      </View>
                      {certifications.map((cert, idx) => (
                        <View key={idx} className="flex-row items-start mb-1.5">
                          <Ionicons name="checkmark" size={13} color="#FF5100" style={{ marginTop: 2 }} />
                          <Typography variant="caption" color="text" className="font-outfit text-[11px] text-gray-600 ml-1.5 flex-1">
                            {cert}
                          </Typography>
                        </View>
                      ))}
                    </View>
                  )}

                  {coachingStyles.length > 0 && (
                    <View className="flex-1 bg-[#F8FAFC] rounded-xl p-3 border border-gray-100">
                      <View className="flex-row items-center mb-2">
                        <Ionicons name="disc-outline" size={15} color="#FF5100" />
                        <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px] ml-1.5">
                          Specialties
                        </Typography>
                      </View>
                      {coachingStyles.map((style, idx) => (
                        <View key={idx} className="flex-row items-center mb-1.5">
                          <Ionicons name="checkmark-circle" size={13} color="#10B981" />
                          <Typography variant="caption" color="text" className="font-outfit text-[11px] text-gray-600 ml-1.5 flex-1">
                            {style}
                          </Typography>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              )}

              {(ageGroups.length > 0 || languages.length > 0) && (
                <View className="flex-row gap-3">
                  {ageGroups.length > 0 && (
                    <View className="flex-1 bg-[#F8FAFC] rounded-xl p-3 border border-gray-100">
                      <View className="flex-row items-center mb-2">
                        <Ionicons name="people-outline" size={14} color="#FF5100" />
                        <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px] ml-1.5">
                          Age Groups
                        </Typography>
                      </View>
                      <View className="flex-row flex-wrap gap-1.5">
                        {ageGroups.map((ag, idx) => (
                          <View key={idx} className="bg-blue-50 px-2 py-1 rounded-full border border-blue-100">
                            <Typography variant="caption" color="secondary" className="font-outfit text-[10px]">
                              {ag}
                            </Typography>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}

                  {languages.length > 0 && (
                    <View className="flex-1 bg-[#F8FAFC] rounded-xl p-3 border border-gray-100">
                      <View className="flex-row items-center mb-2">
                        <Ionicons name="chatbubble-outline" size={14} color="#FF5100" />
                        <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px] ml-1.5">
                          Languages
                        </Typography>
                      </View>
                      <View className="flex-row flex-wrap gap-1.5">
                        {languages.map((lang, idx) => (
                          <View key={idx} className="bg-blue-50 px-2 py-1 rounded-full border border-blue-100">
                            <Typography variant="caption" color="secondary" className="font-outfit text-[10px]">
                              {lang}
                            </Typography>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                </View>
              )}
            </View>
          )}

          {activeTab === 'reviews' && (
            <View className="p-4">
              <View className="flex-row items-center justify-between bg-[#FFF0E6] p-3.5 rounded-xl mb-3">
                <View>
                  <Typography variant="h2" weight="bold" className="font-outfit-bold text-[22px]" style={{ color: '#FF5100' }}>
                    {numericRating > 0 ? `${numericRating.toFixed(1)} / 5.0` : 'No Ratings Yet'}
                  </Typography>
                  <Typography variant="caption" color="secondary" className="font-outfit text-[11px]">
                    {reviewsCount > 0 ? `Based on ${reviewsCount} verified reviews` : 'Be the first to review after a session'}
                  </Typography>
                </View>
                <View className="flex-row">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Ionicons
                      key={s}
                      name="star"
                      size={16}
                      color={s <= Math.round(numericRating) ? '#FACC15' : '#E5E7EB'}
                      className="mx-0.5"
                    />
                  ))}
                </View>
              </View>

              {isLoadingReviews ? (
                <ActivityIndicator color="#FF5100" className="my-4" />
              ) : reviewsList.length === 0 ? (
                <Typography variant="caption" color="muted" className="font-outfit text-[12px] text-center py-3">
                  No written reviews submitted yet for {coachName}.
                </Typography>
              ) : (
                <View className="gap-2.5">
                  {reviewsList.map((rev: any, idx: number) => {
                    const author = rev.user?.name || rev.reviewerName || rev.author || 'Verified Player';
                    const revRating = Number(rev.rating || 5);
                    const comment = rev.comment || rev.review || rev.feedback || '';
                    return (
                      <View key={rev._id || rev.id || idx} className="bg-[#F8FAFC] p-3 rounded-xl border border-gray-100">
                        <View className="flex-row items-center justify-between mb-1">
                          <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px]">
                            {author}
                          </Typography>
                          <View className="flex-row items-center">
                            <Ionicons name="star" size={12} color="#FACC15" />
                            <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[11px] ml-1">
                              {revRating.toFixed(1)}
                            </Typography>
                          </View>
                        </View>
                        {comment ? (
                          <Typography variant="caption" color="text" className="font-outfit text-[12px] text-gray-600 leading-4">
                            {comment}
                          </Typography>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {activeTab === 'pricing' && (
            <View className="p-4 gap-3">
              <View className="flex-row items-center justify-between bg-[#F8FAFC] p-3.5 rounded-xl border border-gray-100">
                <View className="flex-1 mr-2">
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                    1-on-1 Individual Session
                  </Typography>
                  <Typography variant="caption" color="muted" className="font-outfit text-[11px]">
                    Personalized coaching & skill assessment
                  </Typography>
                </View>
                <Typography variant="subtitle1" weight="bold" className="font-outfit-bold" style={{ color: '#FF5100' }}>
                  {individualPrice > 0 ? `₹${individualPrice} / session` : 'Per slot'}
                </Typography>
              </View>
              {groupPrice > 0 && (
                <View className="flex-row items-center justify-between bg-[#F8FAFC] p-3.5 rounded-xl border border-gray-100">
                  <View className="flex-1 mr-2">
                    <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                      Group Batch Session
                    </Typography>
                    <Typography variant="caption" color="muted" className="font-outfit text-[11px]">
                      Per player in group training
                    </Typography>
                  </View>
                  <Typography variant="subtitle1" weight="bold" className="font-outfit-bold" style={{ color: '#FF5100' }}>
                    ₹{groupPrice} / player
                  </Typography>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Coaching Venues Card */}
        <View className="bg-white rounded-2xl p-4 mb-4 shadow-sm border border-gray-100">
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-row items-center">
              <Ionicons name="location-outline" size={18} color="#FF5100" />
              <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[15px] ml-1.5">
                Coaching Venues
              </Typography>
            </View>
            <TouchableOpacity
              onPress={() => navigateToSelectDate()}
              className="flex-row items-center"
            >
              <Typography variant="caption" weight="bold" className="font-outfit-bold text-[12px] mr-0.5" style={{ color: '#FF5100' }}>
                Book Slot
              </Typography>
              <Ionicons name="chevron-forward" size={14} color="#FF5100" />
            </TouchableOpacity>
          </View>

          {venuesList.length === 0 ? (
            <View className="bg-[#FFF8F4] rounded-xl p-3.5 border border-orange-100">
              <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold text-[12px]">
                No venues loaded yet. Tap "Book a Session" to select a verified venue for your session.
              </Typography>
            </View>
          ) : (
            venuesList.slice(0, 5).map((v: any, idx: number) => {
              const vKey = String(v._id || v.id || v.name || idx);
              const vName = v.name || v.venueName || 'Coaching Venue';
              const vCity = v.address || v.city || city;
              const vImg = v.imageUrl || v.image || 'https://images.unsplash.com/photo-1517649763962-0c623266010b?w=400&auto=format&fit=crop&q=80';
              const isSelected = selectedVenueId === vKey;
              return (
                <TouchableOpacity
                  key={vKey}
                  onPress={() => {
                    setSelectedVenueId(vKey);
                    navigateToSelectDate(v);
                  }}
                  activeOpacity={0.85}
                  className={`flex-row items-center rounded-xl p-2.5 border ${isSelected ? 'bg-[#FFF8F4] border-[#FF5100]' : 'bg-[#F8FAFC] border-gray-100'
                    } ${idx > 0 ? 'mt-2' : ''}`}
                >
                  <Image
                    source={{ uri: vImg }}
                    className="w-24 h-16 rounded-xl mr-3 bg-[#0B1E3D]"
                    resizeMode="cover"
                  />
                  <View className="flex-1">
                    <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px]" numberOfLines={1}>
                      {vName}
                    </Typography>
                    <View className="flex-row items-center mt-0.5">
                      <Ionicons name="location-sharp" size={12} color="#FF5100" />
                      <Typography variant="caption" color="muted" className="font-outfit text-[11px] ml-1" numberOfLines={1}>
                        {vCity}{typeof v.distanceKm === 'number' ? ` (~${v.distanceKm.toFixed(1)} km)` : ''}
                      </Typography>
                    </View>
                    {v.verified !== false && (
                      <View className="flex-row items-center bg-emerald-100 px-2 py-0.5 rounded-full self-start mt-1.5">
                        <Ionicons name="shield-checkmark" size={10} color="#059669" />
                        <Typography variant="caption" className="text-emerald-800 font-outfit-bold text-[10px] ml-1">
                          Verified Venue
                        </Typography>
                      </View>
                    )}
                  </View>
                  <Ionicons name={isSelected ? 'checkmark-circle' : 'chevron-forward'} size={18} color={isSelected ? '#FF5100' : '#0F2C59'} />
                </TouchableOpacity>
              );
            })
          )}
        </View>

        {/* Availability Card */}
        <View className="bg-white rounded-2xl p-4 mb-4 shadow-sm border border-gray-100">
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-row items-center">
              <Ionicons name="calendar-outline" size={18} color="#FF5100" />
              <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[15px] ml-1.5">
                Availability
              </Typography>
            </View>
            <TouchableOpacity
              onPress={() => navigateToSelectDate()}
              className="flex-row items-center"
            >
              <Typography variant="caption" weight="bold" className="font-outfit-bold text-[12px] mr-0.5" style={{ color: '#FF5100' }}>
                View Schedule
              </Typography>
              <Ionicons name="chevron-forward" size={14} color="#FF5100" />
            </TouchableOpacity>
          </View>

          {sportsList.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3">
              <View className="flex-row gap-2">
                {sportsList.map((sp) => {
                  const isSel = coachSport.toLowerCase() === sp.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={sp}
                      onPress={() => setSelectedSport(sp)}
                      className={`px-3 py-1.5 rounded-xl border ${
                        isSel ? 'border-[#FF5100] bg-[#FFF8F4]' : 'border-gray-200 bg-white'
                      }`}
                    >
                      <Typography
                        variant="caption"
                        weight="bold"
                        className="font-outfit-bold text-[11px]"
                        style={{ color: isSel ? '#FF5100' : '#0F2C59' }}
                      >
                        {sp}
                      </Typography>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          )}

          {availabilityList.length === 0 ? (
            <TouchableOpacity
              onPress={() => navigateToSelectDate()}
              className="bg-[#F8FAFC] rounded-xl p-3 border border-gray-100 items-center"
            >
              <Typography variant="caption" color="muted" className="font-outfit text-[12px]">
                Tap "View Schedule" to check live available dates and slots
              </Typography>
            </TouchableOpacity>
          ) : (
            <View className="flex-row flex-wrap gap-2">
              {availabilityList.slice(0, 4).map((slot: any, idx: number) => (
                <View key={idx} style={{ width: '48.5%' }} className="bg-[#F8FAFC] rounded-xl p-2.5 border border-gray-100 flex-row items-center">
                  <View className="w-2 h-2 rounded-full bg-emerald-500 mr-2" />
                  <View className="flex-1">
                    <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[11px]" numberOfLines={1}>
                      {slot.day || 'Available'}
                    </Typography>
                    <Typography variant="caption" color="muted" className="font-outfit text-[10px]" numberOfLines={1}>
                      {slot.startTime} – {slot.endTime}
                    </Typography>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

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
          onPress={() => navigateToSelectDate()}
          activeOpacity={0.88}
          className="bg-[#FF5100] rounded-full py-3.5 flex-row items-center justify-center shadow-md"
        >
          <Ionicons name="calendar-outline" size={19} color="#FFFFFF" />
          <Typography variant="subtitle1" color="white" weight="bold" className="font-outfit-bold text-[16px] ml-2">
            Book a Session
          </Typography>
        </TouchableOpacity>
      </View>
    </View>
  );
}
