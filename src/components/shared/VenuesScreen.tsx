import React, { useState, useEffect, useMemo } from 'react';
import { View, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Image, Modal, Linking } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button } from '@/components/ui';
import { useRouter } from 'expo-router';
import { safeGoBack } from '@/utils/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore } from '@/store';
import * as Location from 'expo-location';
import { NotificationBellButton } from '@/components/shared/NotificationBellButton';
import { getVenuePrimaryImage } from '@/utils/venueImages';

const DEFAULT_VENUE_IMAGES = [
  'https://images.unsplash.com/photo-1517649763962-0c623266010b?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=800&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1546519638-68e109498ffc?w=800&auto=format&fit=crop&q=80'
];

const SPORTS_FILTERS = ['All', 'Badminton', 'Tennis', 'Pickleball', 'Football', 'Swimming', 'Fitness'];
const AVAILABILITY_FILTERS = ['Any Time', 'Morning (6AM–12PM)', 'Afternoon (12PM–5PM)', 'Evening (5PM–10PM)'];

export default function VenuesScreen({ isTab = false }: { isTab?: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuthStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSport, setSelectedSport] = useState('All');
  const [selectedAvailability, setSelectedAvailability] = useState('Any Time');
  const [coachingType, setCoachingType] = useState<'COMMUNITIES' | 'OTHERS'>('COMMUNITIES');
  const [showFavouritesOnly, setShowFavouritesOnly] = useState(false);
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [favouriteIds, setFavouriteIds] = useState<Record<string, boolean>>({});
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationDenied, setLocationDenied] = useState(false);
  const [cityLabel, setCityLabel] = useState('Nearby Venues');

  const isCoach = user?.role === 'coach';
  const coachSport = (user?.sports && user.sports[0]) || 'Badminton';
  const firstName = (user?.name || 'Player').split(' ')[0];

  const requestAndFetchLocation = async (openSettingsIfDenied = false) => {
    try {
      const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true);
      if (!servicesEnabled) {
        setLocationDenied(true);
        if (openSettingsIfDenied) {
          Linking.openSettings().catch(() => {});
        }
        return;
      }
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationDenied(true);
        if (openSettingsIfDenied) {
          Linking.openSettings().catch(() => {});
        }
        return;
      }
      setLocationDenied(false);
      const applyCoords = async (latitude: number, longitude: number) => {
        setCoords({ lat: latitude, lng: longitude });
        try {
          const rev = await Location.reverseGeocodeAsync({ latitude, longitude });
          if (rev?.[0]) {
            const city = (rev[0].city || rev[0].region || '').trim();
            const areaRaw = (rev[0].district || rev[0].subregion || '').trim();
            const isSame = !areaRaw || !city || areaRaw.toLowerCase() === city.toLowerCase() || city.toLowerCase().includes(areaRaw.toLowerCase());
            if (!isSame) {
              setCityLabel(`${areaRaw}, ${city}`);
            } else if (city || areaRaw) {
              setCityLabel(city || areaRaw);
            }
          }
        } catch (_) {}
      };
      const lastKnown = await Location.getLastKnownPositionAsync().catch(() => null);
      if (lastKnown?.coords) {
        applyCoords(lastKnown.coords.latitude, lastKnown.coords.longitude);
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      if (pos?.coords) {
        applyCoords(pos.coords.latitude, pos.coords.longitude);
      }
    } catch (_) {
      setLocationDenied(true);
    }
  };

  useEffect(() => {
    if (isCoach) return;
    requestAndFetchLocation(false);
  }, [isCoach]);

  const { data: activeSportsApi = [] } = useQuery({
    queryKey: ['activeSportsList'],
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

  const sportsFilterOptions = useMemo(() => {
    if (Array.isArray(activeSportsApi) && activeSportsApi.length > 0) {
      return ['All', ...activeSportsApi];
    }
    return SPORTS_FILTERS;
  }, [activeSportsApi]);

  const { data: venuesData, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['activeVenues', isCoach, coachSport, selectedSport, coachingType, coords?.lat, coords?.lng],
    queryFn: async () => {
      if (isCoach) {
        try {
          const res = await api.get(`/coach-app/v2/eligible-venues?sport=${encodeURIComponent(coachSport)}&type=${coachingType}`);
          return res.data?.data || res.data;
        } catch {
          const res = await api.get('/venues');
          return res.data?.data || res.data;
        }
      }

      if (coords) {
        try {
          if (selectedSport === 'All') {
            const usp = new URLSearchParams();
            usp.append('lat', String(coords.lat));
            usp.append('lng', String(coords.lng));
            usp.append('mode', 'advanced');
            usp.append('types', coachingType);
            usp.append('page', '1');
            usp.append('limit', '20');
            const advRes = await api.get(`/v2/venues?${usp.toString()}`);
            const advList = advRes.data?.data?.venues || advRes.data?.data;
            if (Array.isArray(advList) && advList.length > 0) {
              return advList;
            }
            // Fallback to standard /v2/venues query if advanced mode returns empty
            const stdRes = await api.get('/v2/venues', {
              params: { type: coachingType, lat: coords.lat, lng: coords.lng },
            });
            const stdList = stdRes.data?.data?.venues || stdRes.data?.data || stdRes.data?.venues || stdRes.data;
            if (Array.isArray(stdList) && stdList.length > 0) {
              return stdList;
            }
          } else {
            const res = await api.get('/v2/venues', {
              params: {
                type: coachingType,
                lat: coords.lat,
                lng: coords.lng,
                sport: selectedSport,
              },
            });
            const list = res.data?.data?.venues || res.data?.data || res.data?.venues || res.data;
            if (Array.isArray(list) && list.length > 0) {
              return list;
            }
          }
        } catch (_) {}
      }

      try {
        const res = await api.get('/venues');
        const list = res.data?.data?.venues || res.data?.data || res.data;
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    }
  });

  const { data: bannersList = [] } = useQuery({
    queryKey: ['venuesBanners', isCoach],
    queryFn: async () => {
      try {
        const res = await api.get(isCoach ? '/coach-app/banners' : '/users/banners');
        const list = res.data?.data || res.data?.banners || res.data || [];
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    staleTime: 1000 * 60 * 5,
  });

  const rawVenues = useMemo(
    () => (Array.isArray(venuesData) ? venuesData : (venuesData?.venues || venuesData?.data || [])),
    [venuesData]
  );

  const toggleFavourite = (venueId: string) => {
    setFavouriteIds((prev) => ({ ...prev, [venueId]: !prev[venueId] }));
  };

  const filteredVenues = useMemo(() => {
    const filtered = rawVenues.filter((v: any, idx: number) => {
      const vId = String(v._id || v.id || v.venueId || idx);
      if (showFavouritesOnly && !favouriteIds[vId]) return false;

      const query = searchQuery.toLowerCase();
      const nameMatch = (v.name || '').toLowerCase().includes(query);
      const locationMatch = (v.location || v.city || v.address || '').toString().toLowerCase().includes(query);
      const sportList: string[] = Array.isArray(v.sports) ? v.sports : (v.sport ? [v.sport] : []);
      const sportMatch =
        selectedSport === 'All' ||
        sportList.length === 0 ||
        sportList.some((s: string) => s.toLowerCase() === selectedSport.toLowerCase());

      return (nameMatch || locationMatch) && sportMatch;
    });

    return [...filtered].sort((a: any, b: any) => {
      const distA = typeof a.distanceKm === 'number' ? a.distanceKm : (typeof a.distanceMeters === 'number' ? a.distanceMeters / 1000 : Number.POSITIVE_INFINITY);
      const distB = typeof b.distanceKm === 'number' ? b.distanceKm : (typeof b.distanceMeters === 'number' ? b.distanceMeters / 1000 : Number.POSITIVE_INFINITY);
      return distA - distB;
    });
  }, [rawVenues, searchQuery, selectedSport, showFavouritesOnly, favouriteIds]);

  const openVenueDetails = (venue: any, idx: number) => {
    const vId = venue._id || venue.id || venue.venueId || idx.toString();
    const defaultSport =
      selectedSport !== 'All'
        ? selectedSport
        : (Array.isArray(venue.sports) && venue.sports[0] ? venue.sports[0] : venue.sport || 'Badminton');
    router.push({
      pathname: '/venue-details',
      params: {
        id: vId,
        sport: defaultSport,
        type: coachingType,
        lat: coords ? String(coords.lat) : undefined,
        lng: coords ? String(coords.lng) : undefined,
      }
    });
  };

  return (
    <SafeAreaView className="flex-1 bg-[#EEF3F9]" edges={['top']}>
      {/* Top Header matching Reference Layout in Arenova Navy */}
      <View className="px-4 pt-3 pb-3.5 bg-[#0B1E3D] flex-row justify-between items-center shadow-sm">
        {!isTab ? (
          <TouchableOpacity
            onPress={() => safeGoBack('/')}
            className="p-2 -ml-2 mr-1"
          >
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        ) : (
          <View className="w-10 h-10 rounded-full bg-white/15 items-center justify-center mr-2.5 border border-white/20">
            <Ionicons name="person" size={18} color="#FFFFFF" />
          </View>
        )}

        <View className="flex-1 mr-2">
          <Typography variant="subtitle1" color="white" weight="bold" className="font-outfit-bold text-[17px]">
            {isCoach ? 'Eligible Venues' : `Hey ${firstName}!`}
          </Typography>
          <View className="flex-row items-center mt-0.5">
            <Ionicons name="location-sharp" size={12} color="#FF5100" />
            <Typography variant="caption" color="light" className="opacity-85 font-outfit text-[12px] ml-1" numberOfLines={1}>
              {isCoach ? 'Within 5 km of your approved base' : (coords ? cityLabel : 'Explore coaching arenas')}
            </Typography>
          </View>
        </View>

        <View className="flex-row items-center gap-2">
          <TouchableOpacity onPress={() => refetch()} className="w-9 h-9 bg-white/10 rounded-full items-center justify-center">
            <Ionicons name="refresh" size={18} color="#FF5100" />
          </TouchableOpacity>
          {!isCoach && (
            <NotificationBellButton
              size={18}
              className="w-9 h-9 bg-white/10 rounded-full items-center justify-center relative"
            />
          )}
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 40, 72) }}
      >
        {/* Search & Filter Controls */}
        <View className="px-4 pt-4 bg-white pb-2 border-b border-gray-100">
          <View className="flex-row items-center bg-[#F4F6FA] rounded-full px-4 py-2.5 border border-gray-200 mb-3">
            <Ionicons name="search" size={18} color="#64748B" />
            <TextInput
              placeholder="Search By Venues"
              placeholderTextColor="#94A3B8"
              value={searchQuery}
              onChangeText={setSearchQuery}
              className="flex-1 font-outfit text-[#0B1E3D] text-[14px] ml-2.5 p-0"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color="#94A3B8" />
              </TouchableOpacity>
            )}
          </View>

          {!isCoach && bannersList.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3">
              <View className="flex-row gap-3">
                {bannersList.map((banner: any, bIdx: number) => {
                  const bImg = banner.imageUrl || banner.image;
                  const bTitle = banner.title || 'Book Your Next Session';
                  const bSub = banner.subtitle || banner.description || 'Verified coaching arenas near you';
                  return (
                    <TouchableOpacity
                      key={banner._id || banner.id || String(bIdx)}
                      activeOpacity={0.9}
                      onPress={() => {
                        if (banner.venueId) {
                          router.push({ pathname: '/venue-details', params: { id: banner.venueId } });
                        }
                      }}
                      className="w-80 h-32 rounded-2xl bg-[#0B1E3D] overflow-hidden flex-row items-center p-3.5 border border-gray-100 shadow-sm"
                    >
                      <View className="flex-1 pr-3">
                        <Typography variant="subtitle1" color="white" weight="bold" className="font-outfit-bold text-[15px] leading-5" numberOfLines={2}>
                          {bTitle}
                        </Typography>
                        <Typography variant="caption" color="light" className="font-outfit text-[11px] opacity-80 mt-1" numberOfLines={2}>
                          {bSub}
                        </Typography>
                        <View className="mt-2.5 self-start bg-[#FF5100] px-3 py-1 rounded-full">
                          <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold text-[10px]">
                            Book Now
                          </Typography>
                        </View>
                      </View>
                      {bImg ? (
                        <Image source={{ uri: bImg }} className="w-28 h-24 rounded-xl bg-white/10" resizeMode="cover" />
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          )}

          {!isCoach && (
            <>
              <View className="flex-row items-center gap-2 mb-3">
                <TouchableOpacity
                  onPress={() => setShowFilterModal(true)}
                  className="w-10 h-9 rounded-xl border border-gray-200 bg-white items-center justify-center"
                >
                  <Ionicons name="options-outline" size={18} color="#0F2C59" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setShowFilterModal(true)}
                  className={`flex-1 h-9 rounded-xl border px-3 flex-row items-center justify-between ${
                    selectedSport !== 'All' || selectedAvailability !== 'Any Time'
                      ? 'border-[#FF5100] bg-[#FFF8F4]'
                      : 'border-gray-200 bg-white'
                  }`}
                >
                  <Typography
                    variant="caption"
                    weight="semibold"
                    className="font-outfit-semibold text-[12px]"
                    style={{ color: selectedSport !== 'All' || selectedAvailability !== 'Any Time' ? '#FF5100' : '#0F2C59' }}
                    numberOfLines={1}
                  >
                    {selectedSport === 'All' && selectedAvailability === 'Any Time'
                      ? 'Sport & Availability'
                      : `${selectedSport === 'All' ? 'All Sports' : selectedSport} • ${selectedAvailability.split(' ')[0]}`}
                  </Typography>
                  <Ionicons name="chevron-down" size={15} color="#0F2C59" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setShowFavouritesOnly((prev) => !prev)}
                  className={`h-9 rounded-xl border px-3.5 flex-row items-center justify-center ${
                    showFavouritesOnly ? 'border-[#FF5100] bg-[#FFF0E6]' : 'border-gray-200 bg-white'
                  }`}
                >
                  <Ionicons
                    name={showFavouritesOnly ? 'heart' : 'heart-outline'}
                    size={15}
                    color={showFavouritesOnly ? '#FF5100' : '#0F2C59'}
                  />
                  <Typography
                    variant="caption"
                    weight="semibold"
                    className="font-outfit-semibold text-[12px] ml-1.5"
                    style={{ color: showFavouritesOnly ? '#FF5100' : '#0F2C59' }}
                  >
                    Favourites
                  </Typography>
                </TouchableOpacity>
              </View>

              {/* Underline Sub-Tabs matching Reference Layout */}
              <View className="flex-row border-t border-gray-100 pt-1">
                <TouchableOpacity
                  onPress={() => setCoachingType('COMMUNITIES')}
                  className={`flex-1 py-2.5 items-center border-b-2 ${
                    coachingType === 'COMMUNITIES' ? 'border-[#FF5100]' : 'border-transparent'
                  }`}
                >
                  <Typography
                    variant="body2"
                    weight="bold"
                    className="font-outfit-bold text-[13px]"
                    style={{ color: coachingType === 'COMMUNITIES' ? '#FF5100' : '#64748B' }}
                  >
                    {`Group Venues (${coachingType === 'COMMUNITIES' ? filteredVenues.length : '•'})`}
                  </Typography>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setCoachingType('OTHERS')}
                  className={`flex-1 py-2.5 items-center border-b-2 ${
                    coachingType === 'OTHERS' ? 'border-[#FF5100]' : 'border-transparent'
                  }`}
                >
                  <Typography
                    variant="body2"
                    weight="bold"
                    className="font-outfit-bold text-[13px]"
                    style={{ color: coachingType === 'OTHERS' ? '#FF5100' : '#64748B' }}
                  >
                    {`1-on-1 Coaching (${coachingType === 'OTHERS' ? filteredVenues.length : '•'})`}
                  </Typography>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>

        {/* Venues Feed */}
        <View className="px-4 pt-4">
          {isLoading || isRefetching ? (
            <View className="py-16 items-center justify-center">
              <ActivityIndicator size="large" color="#FF5100" />
              <Typography variant="body2" color="muted" className="mt-2 font-outfit">
                Finding nearby arenas...
              </Typography>
            </View>
          ) : filteredVenues.length === 0 ? (
            <View className="bg-white rounded-3xl p-6 items-center border border-gray-100 shadow-sm my-4">
              <View className="w-16 h-16 rounded-full bg-[#FFF5F0] items-center justify-center mb-3">
                <Ionicons name="location-outline" size={32} color="#FF5100" />
              </View>
              <Typography variant="h3" color="secondary" weight="bold" align="center" className="mb-1.5 font-outfit-bold">
                {!coords && !isCoach ? 'Turn On Location (GPS)' : 'No Venues Found'}
              </Typography>
              <Typography variant="body2" color="muted" align="center" className="mb-5 font-outfit leading-5 px-2">
                {showFavouritesOnly
                  ? 'You have not saved any favourite venues yet.'
                  : !coords && !isCoach
                    ? 'Enable your device GPS so we can find coaching venues within 5 km of your live location.'
                    : coords
                      ? 'No verified coaching venues were found within 5 km for this sport and format.'
                      : 'No active sports venues matched your search.'}
              </Typography>
              <Button
                title={
                  showFavouritesOnly
                    ? 'Show All Venues'
                    : !coords && !isCoach
                      ? (locationDenied ? 'Enable Location in Settings' : 'Enable Live Location')
                      : 'Refresh Venues'
                }
                onPress={() => {
                  if (showFavouritesOnly) {
                    setShowFavouritesOnly(false);
                  } else if (!coords && !isCoach) {
                    requestAndFetchLocation(true);
                  } else {
                    refetch();
                  }
                }}
                fullWidth={false}
                className="px-6"
              />
            </View>
          ) : (
            filteredVenues.map((venue: any, idx: number) => {
              const vId = String(venue._id || venue.id || venue.venueId || idx);
              const name = venue.name || 'Sports Arena';
              const addressText = venue.address || venue.city || (typeof venue.location === 'string' ? venue.location : '') || 'Sports Complex';
              const distanceKm = typeof venue.distanceKm === 'number' ? ` (~${venue.distanceKm.toFixed(1)} Km)` : '';
              const defaultPaise = venue.coaching?.defaultPricePaise ?? venue.defaultPricePaise;
              const priceLabel = defaultPaise
                ? `INR ${Math.round(defaultPaise / 100)} Onwards`
                : (venue.pricePerHour !== undefined ? `INR ${venue.pricePerHour} Onwards` : 'View Slots');
              const numericRating = Number(venue.rating ?? 0);
              const ratingLabel = numericRating > 0 ? numericRating.toFixed(1) : 'Verified';
              const image = getVenuePrimaryImage(venue, idx);
              const sportList: string[] = Array.isArray(venue.sports) ? venue.sports : (venue.sport ? [venue.sport] : []);
              const isFav = Boolean(favouriteIds[vId]);

              return (
                <TouchableOpacity
                  key={vId}
                  onPress={() => openVenueDetails(venue, idx)}
                  activeOpacity={0.9}
                  className="bg-white rounded-3xl mb-4 border border-gray-100 shadow-sm overflow-hidden"
                >
                  <View className="h-44 bg-[#0B1E3D] relative">
                    <Image source={{ uri: image }} className="w-full h-full" resizeMode="cover" />

                    {/* Top Left: Bookable badge */}
                    <View className="absolute top-3 left-3 bg-[#0B1E3D]/80 px-3 py-1 rounded-lg">
                      <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold text-[11px]">
                        Bookable
                      </Typography>
                    </View>

                    {/* Top Right: Favourite Heart */}
                    <TouchableOpacity
                      onPress={() => toggleFavourite(vId)}
                      className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[#0B1E3D]/60 items-center justify-center"
                    >
                      <Ionicons name={isFav ? 'heart' : 'heart-outline'} size={17} color={isFav ? '#FF5100' : '#FFFFFF'} />
                    </TouchableOpacity>

                    {/* Bottom Overlay: Sports + Type Badge */}
                    <View className="absolute bottom-3 left-3 right-3 flex-row items-center justify-between">
                      <View className="flex-row items-center bg-[#0B1E3D]/75 px-2.5 py-1 rounded-lg">
                        <Ionicons name="tennisball-outline" size={13} color="#FFFFFF" />
                        <Typography variant="caption" color="white" weight="medium" className="font-outfit text-[11px] ml-1.5">
                          {sportList.length > 0 ? sportList[0] : 'Multi-Sport'}
                          {sportList.length > 1 ? ` +${sportList.length - 1} more` : ''}
                        </Typography>
                      </View>
                      <View className="bg-[#0B1E3D]/80 border border-white/25 px-2.5 py-1 rounded-md">
                        <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold text-[10px] tracking-wider">
                          {coachingType === 'COMMUNITIES' ? 'GROUP' : '1-ON-1'}
                        </Typography>
                      </View>
                    </View>
                  </View>

                  <View className="p-4">
                    <View className="flex-row items-start justify-between gap-2">
                      <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold text-[16px] flex-1" numberOfLines={1}>
                        {name}
                      </Typography>
                      <View className="bg-[#FFF0E6] px-2.5 py-0.5 rounded-md flex-row items-center">
                        <Ionicons name={numericRating > 0 ? 'star' : 'shield-checkmark'} size={12} color="#FF5100" />
                        <Typography variant="caption" weight="bold" className="font-outfit-bold text-[11px] ml-1" style={{ color: '#FF5100' }}>
                          {ratingLabel}
                        </Typography>
                      </View>
                    </View>

                    <Typography variant="body2" color="muted" className="font-outfit text-[12px] mt-1 mb-3" numberOfLines={1}>
                      {addressText}{distanceKm}
                    </Typography>

                    <View className="flex-row items-center justify-between pt-3 border-t border-gray-100">
                      <View className="flex-row items-center">
                        <View className="w-5 h-5 rounded-full bg-[#FFF0E6] items-center justify-center mr-1.5">
                          <Ionicons name="flash" size={11} color="#FF5100" />
                        </View>
                        <Typography variant="caption" color="secondary" weight="medium" className="font-outfit text-[12px]">
                          Instant Confirmation
                        </Typography>
                      </View>

                      <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-[13px]" style={{ color: '#0B1E3D' }}>
                        {priceLabel}
                      </Typography>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* Sport & Availability Filter Modal */}
      <Modal visible={showFilterModal} transparent animationType="slide" onRequestClose={() => setShowFilterModal(false)}>
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setShowFilterModal(false)}
          className="flex-1 bg-black/45 justify-end"
        >
          <TouchableOpacity activeOpacity={1} className="bg-white rounded-t-3xl p-5" style={{ paddingBottom: Math.max(insets.bottom + 16, 24) }}>
            <View className="flex-row items-center justify-between mb-4">
              <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold">
                Sport & Availability
              </Typography>
              <TouchableOpacity
                onPress={() => {
                  setSelectedSport('All');
                  setSelectedAvailability('Any Time');
                }}
              >
                <Typography variant="caption" weight="bold" className="font-outfit-bold" style={{ color: '#FF5100' }}>
                  Reset
                </Typography>
              </TouchableOpacity>
            </View>

            <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold mb-2">
              Select Sport
            </Typography>
            <View className="flex-row flex-wrap gap-2 mb-4">
              {sportsFilterOptions.map((sp) => {
                const isSel = selectedSport === sp;
                return (
                  <TouchableOpacity
                    key={sp}
                    onPress={() => setSelectedSport(sp)}
                    className={`px-3.5 py-2 rounded-full border ${
                      isSel ? 'bg-[#FF5100] border-[#FF5100]' : 'bg-[#F8FAFC] border-gray-200'
                    }`}
                  >
                    <Typography variant="caption" weight="bold" className={`font-outfit-bold text-[12px] ${isSel ? 'text-white' : 'text-[#0F2C59]'}`}>
                      {sp}
                    </Typography>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold mb-2">
              Preferred Time
            </Typography>
            <View className="flex-row flex-wrap gap-2 mb-5">
              {AVAILABILITY_FILTERS.map((slotOpt) => {
                const isSel = selectedAvailability === slotOpt;
                return (
                  <TouchableOpacity
                    key={slotOpt}
                    onPress={() => setSelectedAvailability(slotOpt)}
                    className={`px-3.5 py-2 rounded-xl border ${
                      isSel ? 'bg-[#FFF0E6] border-[#FF5100]' : 'bg-[#F8FAFC] border-gray-200'
                    }`}
                  >
                    <Typography variant="caption" weight="bold" className="font-outfit-bold text-[12px]" style={{ color: isSel ? '#FF5100' : '#0F2C59' }}>
                      {slotOpt}
                    </Typography>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Button title="Apply Filters" onPress={() => setShowFilterModal(false)} />
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}
