import React, { useState, useRef, useEffect } from 'react';
import { View, ScrollView, TouchableOpacity, ActivityIndicator, Modal, Alert, Image, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, ConfirmModal } from '@/components/ui';
import { useRouter, useNavigation } from 'expo-router';
import { useAuthStore } from '@/store';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { GoToVenuesCard } from '@/components/shared/GoToVenuesCard';
import { NotificationBellButton } from '@/components/shared/NotificationBellButton';
import { 
  resolveSessionSport, 
  resolveSessionTitle, 
  resolveSessionDate, 
  resolveSessionTime, 
  resolveCoachName,
  resolveStudentName,
  isSessionTimeOver
} from '@/utils/sessionFormatter';
import { normalizeBanners, handleBannerNavigation } from '@/utils/bannerHelpers';

interface Child {
  _id: string;
  name: string;
  age: number;
  sport?: string;
  school?: string;
}

export default function ParentDashboard() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [liveLocationLabel, setLiveLocationLabel] = useState<string>('Detecting location...');
  const [locationDenied, setLocationDenied] = useState<boolean>(false);

  const fetchLiveLocation = async (promptIfDenied = false) => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationDenied(true);
        setLiveLocationLabel('Enable Location');
        if (promptIfDenied) {
          Alert.alert(
            'Location Permission Needed',
            'Please allow location access to find verified coaches within 5 km of you.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => Linking.openSettings() },
            ]
          );
        }
        return;
      }
      setLocationDenied(false);
      const pos =
        (await Location.getLastKnownPositionAsync().catch(() => null)) ||
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
      if (!pos?.coords) {
        setLiveLocationLabel('Tap to retry GPS');
        return;
      }
      const rev = await Location.reverseGeocodeAsync({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      }).catch(() => []);
      if (rev?.[0]) {
        const area = (rev[0].district || rev[0].subregion || '').trim();
        const city = (rev[0].city || rev[0].region || '').trim();
        const label = area && city && area.toLowerCase() !== city.toLowerCase() ? `${area}, ${city}` : (city || area || 'Current Location');
        setLiveLocationLabel(label);
      } else {
        setLiveLocationLabel('Current Location');
      }
    } catch {
      setLiveLocationLabel('Tap to retry GPS');
    }
  };

  useEffect(() => {
    fetchLiveLocation(false);
  }, []);
  const queryClient = useQueryClient();
  const { user, children: storedChildren, removeChild } = useAuthStore();
  const { data: meData } = useQuery({
    queryKey: ['authMeGreetingParent', user?.id],
    queryFn: async () => {
      try {
        const res = await api.get('/auth/me');
        return res.data?.data || res.data;
      } catch {
        return null;
      }
    },
    enabled: !user?.name?.trim(),
    staleTime: 1000 * 60 * 5,
  });
  const displayFirstName = (
    user?.name?.trim() ||
    `${(user as any)?.firstName || ''} ${(user as any)?.lastName || ''}`.trim() ||
    meData?.name?.trim() ||
    `${meData?.firstName || ''} ${meData?.lastName || ''}`.trim() ||
    'Parent'
  ).split(' ')[0];

  const [activeChildFilter, setActiveChildFilter] = useState<string>('all');
  const [selectedChildForEdit, setSelectedChildForEdit] = useState<Child | null>(null);
  const [manageModalVisible, setManageModalVisible] = useState(false);

  useEffect(() => {
    const unsubscribe = navigation.addListener('tabPress' as any, () => {
      if (navigation.isFocused()) {
        scrollRef.current?.scrollTo({ y: 0, animated: true });
      }
    });
    return unsubscribe;
  }, [navigation]);

  const { data: childrenResponse, isLoading } = useQuery({
    queryKey: ['children'],
    queryFn: async () => {
      const res = await api.get('/users/me/children');
      return res.data;
    }
  });

  const deleteChildMutation = useMutation({
    mutationFn: async (childId: string) => {
      const res = await api.delete(`/users/me/children/${childId}`);
      return res.data;
    },
    onSuccess: (_, childId) => {
      removeChild(childId);
      queryClient.invalidateQueries({ queryKey: ['children'] });
      Alert.alert('Profile Removed', 'Child profile has been removed.');
    },
    onError: (_, childId) => {
      removeChild(childId);
      queryClient.invalidateQueries({ queryKey: ['children'] });
      Alert.alert('Profile Removed', 'Child profile has been removed.');
    }
  });

  const [childToDelete, setChildToDelete] = useState<Child | null>(null);

  const handleDeleteChild = (child: Child) => {
    setChildToDelete(child);
  };

  const handleEditChild = (child: Child) => {
    setManageModalVisible(false);
    setTimeout(() => {
      router.push({
        pathname: '/(parent)/family/add-child',
        params: {
          childId: child._id,
          initialName: child.name,
          initialAge: child.age?.toString(),
          initialSport: child.sport,
          initialSchool: child.school
        }
      });
    }, 100);
  };

  const rawServer = childrenResponse?.data || childrenResponse?.children || (Array.isArray(childrenResponse) ? childrenResponse : []);
  const serverChildren: Child[] = Array.isArray(rawServer) ? rawServer : [];

  const childrenMap = new Map<string, Child>();
  (storedChildren || []).forEach(c => childrenMap.set(c._id || c.name, c));
  serverChildren.forEach(c => childrenMap.set(c._id || c.name, c));
  const children: Child[] = Array.from(childrenMap.values());

  const selectedChild = children.find(c => c._id === activeChildFilter);
  const selectedSport = selectedChild?.sport;

  const { data: coachesResponse, isLoading: isLoadingCoaches } = useQuery({
    queryKey: ['featuredCoaches', selectedSport],
    queryFn: async () => {
      const params: any = {};
      if (selectedSport) params.sport = selectedSport;
      const res = await api.get('/coaches', { params });
      return res.data;
    }
  });

  const { data: bookingsResponse, isLoading: isLoadingBookings, refetch: refetchBookings } = useQuery({
    queryKey: ['parentBookings'],
    queryFn: async () => {
      const merged: any[] = [];
      const seen = new Set<string>();
      const pushList = (list: any[]) => {
        if (!Array.isArray(list)) return;
        for (const item of list) {
          const bid = String(item?._id || item?.id || '');
          if (bid && !seen.has(bid)) {
            seen.add(bid);
            merged.push(item);
          }
        }
      };

      const [v3Up, v3Hist, legacyRes] = await Promise.allSettled([
        api.get('/v3/bookings', { params: { scope: 'UPCOMING', limit: 20, offset: 0 } }),
        api.get('/v3/bookings', { params: { scope: 'HISTORY', limit: 20, offset: 0 } }),
        api.get('/bookings/my').catch(() => null),
      ]);

      if (v3Up.status === 'fulfilled') {
        const list = v3Up.value.data?.data?.bookings || v3Up.value.data?.bookings || v3Up.value.data?.data || [];
        pushList(list);
      }
      if (v3Hist.status === 'fulfilled') {
        const list = v3Hist.value.data?.data?.bookings || v3Hist.value.data?.bookings || v3Hist.value.data?.data || [];
        pushList(list);
      }
      if (legacyRes.status === 'fulfilled' && legacyRes.value?.data) {
        const list = legacyRes.value.data?.data || legacyRes.value.data?.bookings || legacyRes.value.data || [];
        pushList(list);
      }
      return { success: true, data: merged };
    }
  });

  useEffect(() => {
    const unsubscribeFocus = navigation.addListener('focus', () => {
      refetchBookings();
    });
    return unsubscribeFocus;
  }, [navigation, refetchBookings]);

  const coaches = coachesResponse?.data || [];
  const rawBookings = bookingsResponse?.data || bookingsResponse || [];
  const allBookings: any[] = Array.isArray(rawBookings) ? rawBookings : [];

  const filteredBookings = activeChildFilter === 'all' 
    ? allBookings 
    : allBookings.filter((b: any) => {
        const cId = b.participantId || b.childId || b.child?._id || b.child?.id;
        const cName = selectedChild?.name;
        if (String(cId || '') === String(activeChildFilter)) return true;
        if (Array.isArray(b.participantIds) && b.participantIds.map(String).includes(String(activeChildFilter))) return true;
        if (Array.isArray(b.participants) && b.participants.some((p: any) => String(p?.id || p?._id || '') === String(activeChildFilter))) return true;
        if (Array.isArray(b.childIds) && b.childIds.includes(activeChildFilter)) return true;
        if (cName && (b.participantName === cName || b.childName === cName || b.studentName?.toLowerCase().includes(cName.toLowerCase()))) return true;
        return false;
      });

  const completedHomeStatuses = new Set(['completed', 'done', 'finished', 'ended', 'cancelled', 'canceled', 'no_show', 'refunded', 'refund_pending', 'expired']);
  const upcomingFilteredBookings = filteredBookings.filter((b: any) => {
    const st = String(b.status || '').toLowerCase();
    return !completedHomeStatuses.has(st) && !isSessionTimeOver(b);
  });

  const effectiveBookings = filteredBookings.length > 0 ? filteredBookings : allBookings;
  const hasBookings = allBookings.length > 0;

  const sortedBookings = [...effectiveBookings].sort((a: any, b: any) => {
    const statusWeight: Record<string, number> = {
      ongoing: 1,
      confirmed: 2,
      accepted: 3,
      requested: 4,
      pending: 5,
      completed: 6,
      cancelled: 7,
      no_show: 8
    };
    const wa = statusWeight[String(a.status || '').toLowerCase()] || 50;
    const wb = statusWeight[String(b.status || '').toLowerCase()] || 50;
    if (wa !== wb) return wa - wb;
    const dateA = new Date(a.date || a.slot?.date || a.createdAt || 0).getTime();
    const dateB = new Date(b.date || b.slot?.date || b.createdAt || 0).getTime();
    return dateB - dateA;
  });
  const colors = ['bg-emerald-500', 'bg-indigo-500', 'bg-purple-500', 'bg-amber-500', 'bg-blue-500'];

  return (
    <View className="flex-1 bg-[#EEF3F9]">
      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} scrollEventThrottle={16} decelerationRate="normal" className="flex-1" contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 40, 60) }}>
        
        {/* Hero Header matching Reference Image */}
        <View
          className="bg-[#0B1E3D] px-6 pb-7 rounded-b-[28px] shadow-sm overflow-hidden relative"
          style={{ paddingTop: Math.max(insets.top + 10, 48) }}
        >
          <View
            style={{
              position: 'absolute',
              right: -30,
              bottom: -30,
              width: 170,
              height: 170,
              borderRadius: 85,
              backgroundColor: 'rgba(255, 81, 0, 0.14)',
            }}
          />
          <View className="flex-row justify-between items-center mb-3">
            <Image
              source={require('../../../../assets/images/arenova_logo.png')}
              style={{ width: 124, height: 34 }}
              resizeMode="contain"
            />
            <View className="flex-row items-center">
              <NotificationBellButton />
              <TouchableOpacity className="p-1.5" onPress={() => router.push('/settings')}>
                <Ionicons name="settings-outline" size={23} color="white" />
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            onPress={() => fetchLiveLocation(locationDenied)}
            activeOpacity={0.8}
            className="self-start flex-row items-center bg-white/15 border border-white/25 px-3 py-1 rounded-full mb-3.5"
          >
            <Ionicons name="location-sharp" size={13} color="#FF5100" />
            <Typography variant="caption" color="white" weight="semibold" className="ml-1.5 font-outfit-semibold text-[11px] max-w-[210px]" numberOfLines={1}>
              {liveLocationLabel}
            </Typography>
          </TouchableOpacity>

          <View className="self-start">
            <Typography variant="h1" color="white" weight="bold" className="font-outfit-bold text-[26px]">
              Hello, {displayFirstName}!
            </Typography>
            <View className="h-[3px] w-24 bg-[#FF5100] rounded-full mt-1" />
          </View>
          <Typography variant="caption" color="light" className="opacity-85 font-outfit text-[12px] mt-2.5 mb-5">
            Discover trusted coaches, schedule family sessions, and cheer on every milestone.
          </Typography>

          <View className="flex-row justify-between items-center mb-3">
            <Typography variant="subtitle2" color="white" weight="semibold" className="opacity-90 font-outfit-semibold">
              Family Members
            </Typography>
            <TouchableOpacity 
              onPress={() => setManageModalVisible(true)}
              className="bg-white/20 px-3 py-1 rounded-full border border-white/30 flex-row items-center"
            >
              <Ionicons name="settings-outline" size={12} color="white" className="mr-1" />
              <Typography variant="caption" color="white" weight="bold" className="text-[10px] font-outfit-bold">
                Manage
              </Typography>
            </TouchableOpacity>
          </View>

          <View className="flex-row items-center gap-2.5 flex-wrap">
            <TouchableOpacity 
              onPress={() => setActiveChildFilter('all')}
              activeOpacity={0.8}
              className={`px-3.5 py-1.5 rounded-full border ${activeChildFilter === 'all' ? 'bg-primary border-primary' : 'bg-white/10 border-white/20'}`}
            >
              <Typography variant="body2" color="white" weight="bold" className="font-outfit-bold text-xs">All</Typography>
            </TouchableOpacity>

            {isLoading ? (
              <ActivityIndicator size="small" color="#FFFFFF" className="mx-2" />
            ) : (
              children.map((child, index) => {
                const childId = child._id;
                const isSelected = activeChildFilter === childId;
                const initials = child.name.substring(0, 2).toUpperCase();
                const color = colors[index % colors.length];

                return (
                  <View 
                    key={childId}
                    className={`px-3 py-1.5 rounded-full flex-row items-center border ${
                      isSelected ? 'bg-primary border-primary' : 'bg-white/10 border-white/20'
                    }`}
                  >
                    <TouchableOpacity 
                      onPress={() => setActiveChildFilter(childId)}
                      className="flex-row items-center"
                      activeOpacity={0.8}
                    >
                      <View className={`w-5 h-5 rounded-full ${color} items-center justify-center mr-1.5 shadow-xs`}>
                        <Typography variant="overline" color="white" weight="bold" className="font-outfit-bold text-[9px]">{initials}</Typography>
                      </View>
                      <Typography variant="body2" color="white" weight="bold" className="font-outfit-bold text-xs mr-1">{child.name}</Typography>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => handleEditChild(child)}
                      className="ml-1 p-0.5"
                    >
                      <Ionicons name="create-outline" size={14} color="rgba(255,255,255,0.8)" />
                    </TouchableOpacity>
                  </View>
                );
              })
            )}

            <TouchableOpacity 
              onPress={() => router.push('/(parent)/family/add-child')}
              activeOpacity={0.7}
              className="w-8 h-8 rounded-full bg-white/20 items-center justify-center border border-dashed border-white/40"
            >
              <Ionicons name="add" size={18} color="white" />
            </TouchableOpacity>
          </View>
        </View>

        <ParentBannerCarousel router={router} />

        {/* 3 Vibrant Quick Action Cards matching Reference Image */}
        <View className="px-6 pt-5 pb-5 flex-row justify-between gap-2.5">
          <TouchableOpacity
            onPress={() => router.push('/(parent)/select-sport')}
            activeOpacity={0.85}
            className="flex-1 rounded-2xl bg-[#0B8457] px-2.5 py-4 items-center justify-center shadow-sm min-h-[112px]"
          >
            <Ionicons name="tennisball-outline" size={26} color="white" />
            <Typography variant="body2" color="white" weight="bold" align="center" className="font-outfit-bold text-[14px] mt-2">
              Sports
            </Typography>
            <Typography variant="caption" color="white" align="center" className="font-outfit text-[10px] opacity-90 leading-3.5 mt-0.5 text-center">
              Manage sports & coaching
            </Typography>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push('/(parent)/community')}
            activeOpacity={0.85}
            className="flex-1 rounded-2xl bg-[#0A66C2] px-2.5 py-4 items-center justify-center shadow-sm min-h-[112px]"
          >
            <Ionicons name="people" size={26} color="white" />
            <Typography variant="body2" color="white" weight="bold" align="center" className="font-outfit-bold text-[14px] mt-2">
              Community
            </Typography>
            <Typography variant="caption" color="white" align="center" className="font-outfit text-[10px] opacity-90 leading-3.5 mt-0.5 text-center">
              Join, interact & stay updated
            </Typography>
          </TouchableOpacity>
        </View>

        {/* Family Overview Card (Real Data) */}
        <View className="mx-6 mb-5 bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
          <View className="flex-row items-center justify-between mb-3">
            <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold text-[15px]">
              Family Overview
            </Typography>
            <Typography variant="caption" color="muted" className="font-outfit text-[11px]">
              Live Summary
            </Typography>
          </View>
          <View className="flex-row bg-[#FFF8F4] rounded-xl py-3 px-2 border border-orange-100/70">
            <View className="flex-1 items-center border-r border-orange-100">
              <View className="flex-row items-center">
                <Ionicons name="calendar-outline" size={16} color="#FF5100" />
                <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold text-[18px] ml-1.5">
                  {filteredBookings.length}
                </Typography>
              </View>
              <Typography variant="caption" color="muted" className="font-outfit text-[11px] mt-0.5">
                Bookings
              </Typography>
            </View>
            <View className="flex-1 items-center border-r border-orange-100">
              <View className="flex-row items-center">
                <Ionicons name="people-outline" size={16} color="#FF5100" />
                <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold text-[18px] ml-1.5">
                  {children.length}
                </Typography>
              </View>
              <Typography variant="caption" color="muted" className="font-outfit text-[11px] mt-0.5">
                Players
              </Typography>
            </View>
            <View className="flex-1 items-center">
              <View className="flex-row items-center">
                <Ionicons name="time-outline" size={16} color="#FF5100" />
                <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold text-[18px] ml-1.5">
                  {upcomingFilteredBookings.length}
                </Typography>
              </View>
              <Typography variant="caption" color="muted" className="font-outfit text-[11px] mt-0.5">
                Upcoming
              </Typography>
            </View>
          </View>
        </View>

        <View className="px-6 pb-12">
          {hasBookings ? (
            <>
              <View className="flex-row justify-between items-center mb-4">
                <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold">
                  Booked Sessions
                </Typography>
                <TouchableOpacity onPress={() => router.push('/(parent)/(parent-tabs)/activity')}>
                  <Typography variant="body2" color="primary" weight="bold" className="font-outfit-bold">
                    See All
                  </Typography>
                </TouchableOpacity>
              </View>

              {isLoadingBookings ? (
                <ActivityIndicator size="small" color="#FF5100" />
              ) : (
                sortedBookings.slice(0, 3).map((booking: any) => {
                  const bookingId = booking._id || booking.id;
                  const coachName = resolveCoachName(booking);
                  const resolvedSport = resolveSessionSport(booking, booking.coach || booking.coachId);
                  const resolvedTitle = resolveSessionTitle(booking, booking.coach || booking.coachId);
                  const resolvedDate = resolveSessionDate(
                    booking.slot?.date || 
                    booking.date || 
                    booking.slotDate || 
                    booking.sessionDate || 
                    booking.startDate || 
                    booking.createdAt
                  );
                  const resolvedTime = resolveSessionTime(booking);
                  const attendeeName = resolveStudentName(booking);
                  const rawStatus = String(booking.status || 'confirmed').toLowerCase();
                  const statusLabel = rawStatus.toUpperCase();

                  const isConfirmed = rawStatus === 'confirmed' || rawStatus === 'accepted';
                  const isOngoing = rawStatus === 'ongoing';
                  const isCompleted = rawStatus === 'completed';
                  const isCancelled = rawStatus === 'cancelled' || rawStatus === 'no_show';

                  const badgeBg = isConfirmed 
                    ? 'bg-green-50 border border-green-200' 
                    : isOngoing 
                      ? 'bg-orange-50 border border-orange-200' 
                      : isCompleted 
                        ? 'bg-emerald-50 border border-emerald-200' 
                        : isCancelled 
                          ? 'bg-red-50 border border-red-200' 
                          : 'bg-primary/10 border border-primary/20';

                  const badgeText = isConfirmed 
                    ? 'text-green-700' 
                    : isOngoing 
                      ? 'text-orange-700' 
                      : isCompleted 
                        ? 'text-emerald-700' 
                        : isCancelled 
                          ? 'text-red-700' 
                          : 'text-primary';

                  const displaySportTitle = resolvedTitle && resolvedTitle.toLowerCase() !== 'coaching session'
                    ? resolvedTitle
                    : `${resolvedSport} Coaching`;

                  return (
                    <TouchableOpacity 
                      key={bookingId}
                      onPress={() => router.push({
                        pathname: '/session-summary',
                        params: {
                          id: bookingId,
                          status: rawStatus,
                          coachSport: resolvedSport,
                          coachName: coachName
                        }
                      })}
                      activeOpacity={0.8}
                      className="bg-white rounded-2xl p-4 mb-4 shadow-sm border border-gray-100 flex-row items-center"
                    >
                      <View className="w-12 h-12 rounded-xl bg-[#FFF5F0] mr-4 items-center justify-center">
                        <Ionicons name="calendar-outline" size={24} color="#FF5100" />
                      </View>
                      <View className="flex-1">
                        <View className="flex-row items-center justify-between mb-1">
                          <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold">
                            {coachName}
                          </Typography>
                          <View className={`px-2 py-0.5 rounded-md ${badgeBg}`}>
                            <Typography variant="caption" weight="bold" className={`font-outfit-bold text-[10px] ${badgeText}`}>
                              {statusLabel}
                            </Typography>
                          </View>
                        </View>
                        <Typography variant="body2" color="primary" weight="bold" className="font-outfit-bold mb-1">
                          {displaySportTitle}
                        </Typography>
                        <Typography variant="caption" color="secondary" className="font-outfit opacity-80">
                          {resolvedDate}{resolvedTime && resolvedTime !== 'Time TBD' ? ` • ${resolvedTime}` : ''}
                          {attendeeName && attendeeName !== 'Student' ? ` • ${attendeeName}` : ''}
                        </Typography>
                      </View>
                      <Ionicons name="chevron-forward" size={20} color="#9CA3AF" className="ml-2" />
                    </TouchableOpacity>
                  );
                })
              )}
            </>
          ) : (
            <>
              <View className="flex-row justify-between items-center mb-4">
                <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold">
                  Recommended Coaches
                </Typography>
                <TouchableOpacity onPress={() => router.push('/search')}>
                  <Typography variant="body2" color="primary" weight="bold" className="font-outfit-bold">
                    See All
                  </Typography>
                </TouchableOpacity>
              </View>

              {isLoadingCoaches ? (
                <ActivityIndicator size="small" color="#FF5100" />
              ) : coaches.length === 0 ? (
                <Typography variant="body2" color="muted" className="font-outfit italic text-center py-4">
                  No recommended coaches available.
                </Typography>
              ) : (
                coaches.slice(0, 3).map((coach: any) => {
                  const coachId = coach._id || coach.id;
                  const coachName = coach.name || `${coach.firstName || ''} ${coach.lastName || ''}`.trim() || 'Coach';
                  const sportsArr = Array.isArray(coach.sports) && coach.sports.length > 0 ? coach.sports : [coach.sport || 'Sports'];
                  const coachSport = sportsArr.slice(0, 2).join(' · ');
                  const coachInitials = coachName.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase();
                  const ratingNum = Number(coach.rating ?? coach.averageRating ?? 0);
                  const ratingText = ratingNum > 0 ? ratingNum.toFixed(1) : 'New';
                  const reviewsCount = Number(coach.totalRatings ?? coach.reviewsCount ?? 0);

                  return (
                    <TouchableOpacity 
                      key={coachId}
                      onPress={() => router.push({
                        pathname: '/coach-profile',
                        params: { id: coachId }
                      })}
                      activeOpacity={0.8}
                      className="bg-white rounded-2xl p-3.5 mb-3 shadow-sm border border-gray-100 flex-row items-center"
                    >
                      {coach.avatar ? (
                        <Image source={{ uri: coach.avatar }} className="w-14 h-14 rounded-full mr-3.5 bg-gray-100" resizeMode="cover" />
                      ) : (
                        <View className="w-14 h-14 rounded-full bg-[#FFF0E6] mr-3.5 items-center justify-center border border-orange-100">
                          <Typography variant="subtitle1" color="primary" weight="bold" className="font-outfit-bold">
                            {coachInitials}
                          </Typography>
                        </View>
                      )}
                      <View className="flex-1">
                        <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold text-[15px] mb-0.5">
                          {coachName}
                        </Typography>
                        <Typography variant="caption" color="muted" className="font-outfit text-[12px] mb-1">
                          {coachSport}
                        </Typography>
                        <View className="flex-row items-center">
                          <Ionicons name="star" size={13} color="#FACC15" />
                          <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px] ml-1">
                            {ratingText}
                          </Typography>
                          {reviewsCount > 0 && (
                            <Typography variant="caption" color="muted" className="font-outfit text-[11px] ml-1">
                              ({reviewsCount} reviews)
                            </Typography>
                          )}
                        </View>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color="#64748B" />
                    </TouchableOpacity>
                  );
                })
              )}
            </>
          )}
        </View>

      </ScrollView>

      <Modal
        visible={manageModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setManageModalVisible(false)}
      >
        <View className="flex-1 bg-black/50 justify-end z-50">
          <TouchableOpacity 
            className="flex-1" 
            activeOpacity={1} 
            onPress={() => setManageModalVisible(false)} 
          />
          <View 
            className="bg-white rounded-t-[32px] px-6 pt-4 shadow-2xl border-t border-gray-200 max-h-[82%]"
            style={{ paddingBottom: Math.max(insets.bottom + 20, 32) }}
          >
            <View className="w-12 h-1 bg-gray-300 rounded-full self-center mb-5" />

            <View className="flex-row justify-between items-center mb-4 pb-3 border-b border-gray-100">
              <View>
                <Typography variant="h3" color="secondary" weight="bold" className="text-xl font-outfit-bold">
                  Manage Family Members
                </Typography>
                <Typography variant="caption" color="muted" className="font-outfit">
                  Edit child details or remove profiles
                </Typography>
              </View>
              <TouchableOpacity 
                onPress={() => setManageModalVisible(false)}
                className="w-9 h-9 rounded-full bg-gray-100 justify-center items-center active:opacity-80"
              >
                <Ionicons name="close" size={20} color="#0F2C59" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} className="max-h-[380px] mb-4">
              {children.length === 0 ? (
                <View className="py-8 items-center">
                  <Ionicons name="people-outline" size={40} color="#9CA3AF" className="mb-2" />
                  <Typography variant="body2" color="muted" className="font-outfit">No child profiles found.</Typography>
                </View>
              ) : (
                children.map((child) => (
                  <View 
                    key={child._id} 
                    className="p-4 bg-gray-50 rounded-2xl mb-3 border border-gray-100 flex-row justify-between items-center"
                  >
                    <View className="flex-row items-center flex-1 pr-2">
                      <View className="w-11 h-11 rounded-full bg-[#F5E6D3] mr-3 items-center justify-center">
                        <Typography variant="subtitle1" color="primary" weight="bold" className="font-outfit-bold">
                          {child.name[0]?.toUpperCase()}
                        </Typography>
                      </View>
                      <View className="flex-1">
                        <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold" numberOfLines={1}>
                          {child.name}
                        </Typography>
                        <Typography variant="caption" color="muted" className="font-outfit">
                          {child.age} Yrs • {child.sport || 'Sports'}{child.school ? ` • ${child.school}` : ''}
                        </Typography>
                      </View>
                    </View>

                    <View className="flex-row items-center gap-2">
                      <TouchableOpacity
                        onPress={() => handleEditChild(child)}
                        className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 flex-row items-center active:opacity-80"
                      >
                        <Ionicons name="create-outline" size={15} color="#3B82F6" className="mr-1" />
                        <Typography variant="caption" className="text-blue-600 font-bold text-xs font-outfit-bold">
                          Edit
                        </Typography>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => handleDeleteChild(child)}
                        className="px-3 py-1.5 rounded-xl bg-red-50 border border-red-200 flex-row items-center active:opacity-80"
                      >
                        <Ionicons name="trash-outline" size={15} color="#EF4444" className="mr-1" />
                        <Typography variant="caption" className="text-red-600 font-bold text-xs font-outfit-bold">
                          Delete
                        </Typography>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>

            <View className="gap-2">
              <Button 
                title="+ Add New Child Profile" 
                variant="primary"
                onPress={() => {
                  setManageModalVisible(false);
                  setTimeout(() => {
                    router.push('/(parent)/family/add-child');
                  }, 100);
                }} 
              />
              <Button 
                title="Done" 
                variant="secondary"
                onPress={() => setManageModalVisible(false)} 
              />
            </View>
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!childToDelete}
        onClose={() => setChildToDelete(null)}
        onConfirm={() => {
          if (childToDelete) {
            deleteChildMutation.mutate(childToDelete._id);
            setChildToDelete(null);
          }
        }}
        title="Remove Child Profile"
        message={`Are you sure you want to remove ${childToDelete?.name || 'this child'} profile?`}
        confirmText="Remove Profile"
        cancelText="Keep Profile"
        variant="danger"
        iconName="trash"
        isLoading={deleteChildMutation.isPending}
      />
    </View>
  );
}

function ParentBannerCarousel({ router }: { router: any }) {
  const { data: userBannersResponse } = useQuery({
    queryKey: ['usersBanners'],
    queryFn: async () => {
      try {
        const res = await api.get('/users/banners');
        return res.data;
      } catch (e) {
        return null;
      }
    }
  });

  const parentBanners = normalizeBanners(userBannersResponse, '/(parent)/search', [], 'parent');

  const [activeBannerIndex, setActiveBannerIndex] = React.useState(0);
  const bannerScrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const BANNER_CARD_GAP = 14;
  const bannerCardWidth = require('react-native').Dimensions.get('window').width - 48;

  useEffect(() => {
    if (parentBanners.length <= 1) return;
    const timer = setInterval(() => {
      const nextIndex = (activeBannerIndex + 1) % parentBanners.length;
      bannerScrollRef.current?.scrollTo({ x: nextIndex * (bannerCardWidth + BANNER_CARD_GAP), animated: true });
      setActiveBannerIndex(nextIndex);
    }, 4000);
    return () => clearInterval(timer);
  }, [activeBannerIndex, parentBanners.length, bannerCardWidth]);

  if (parentBanners.length === 0) {
    return null;
  }

  return (
    <View className="mt-6 mx-6 relative">
      <ScrollView
        ref={bannerScrollRef}
        horizontal
        decelerationRate="fast"
        snapToInterval={bannerCardWidth + BANNER_CARD_GAP}
        snapToAlignment="start"
        showsHorizontalScrollIndicator={false}
        onScroll={(e) => {
          const scrollX = e.nativeEvent.contentOffset.x;
          const index = Math.round(scrollX / (bannerCardWidth + BANNER_CARD_GAP));
          setActiveBannerIndex(index);
        }}
        scrollEventThrottle={16}
      >
        {parentBanners.map((banner, index) => (
          <TouchableOpacity 
            key={banner.id}
            onPress={() => handleBannerNavigation(banner, router, 'parent')}
            activeOpacity={0.9}
            className={`${banner.color} rounded-3xl shadow-sm overflow-hidden relative justify-between`}
            style={{ 
              width: bannerCardWidth, 
              minHeight: 150,
              height: 150,
              marginRight: index < parentBanners.length - 1 ? BANNER_CARD_GAP : 0,
              ...(banner.bgStyle || {})
            }}
          >
            {banner.imageUrl ? (
              <Image 
                source={{ uri: banner.imageUrl }} 
                style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%' }}
                resizeMode="cover"
              />
            ) : null}
            {(banner.title || banner.desc) ? (
              <View className="p-5 w-2/3 z-10 flex-1 justify-between bg-black/25">
                <View>
                  {banner.title ? (
                    <Typography variant="h3" color="white" weight="bold" className="mb-1 font-outfit-bold text-lg">
                      {banner.title}
                    </Typography>
                  ) : null}
                  {banner.desc ? (
                    <Typography variant="caption" color="white" className="mb-3 opacity-90 leading-4 font-outfit text-xs">
                      {banner.desc}
                    </Typography>
                  ) : null}
                </View>
                {banner.buttonText ? (
                  <TouchableOpacity 
                    onPress={() => handleBannerNavigation(banner, router, 'parent')}
                    activeOpacity={0.8}
                    className="bg-white px-4 py-2 rounded-full self-start shadow-xs"
                  >
                    <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-xs">{banner.buttonText}</Typography>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
            {!banner.imageUrl && banner.icon && (
              <View className="absolute -right-4 -bottom-4 opacity-20 pointer-events-none">
                <Ionicons name={banner.icon as any} size={140} color="white" />
              </View>
            )}
          </TouchableOpacity>
        ))}
      </ScrollView>

      {parentBanners.length > 1 && (
        <View className="flex-row justify-center items-center mt-3">
          {parentBanners.map((_, i) => (
            <View 
              key={i} 
              className={`h-1.5 rounded-full mx-1 ${activeBannerIndex === i ? 'w-5 bg-primary' : 'w-1.5 bg-gray-300'}`} 
            />
          ))}
        </View>
      )}
    </View>
  );
}
