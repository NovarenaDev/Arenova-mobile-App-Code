import React, { useEffect, useState } from 'react';
import { View, ScrollView, TouchableOpacity, Image } from 'react-native';
import { Typography } from '@/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import * as Location from 'expo-location';
import { getVenuePrimaryImage } from '@/utils/venueImages';

const FALLBACK_IMAGES = [
  'https://images.unsplash.com/photo-1517649763962-0c623266010b?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=600&auto=format&fit=crop&q=80',
];

export function GoToVenuesCard({ onSeeAllPress }: { onSeeAllPress: () => void }) {
  const router = useRouter();
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);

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

  const { data: venuesList = [] } = useQuery({
    queryKey: ['goToVenues', coords?.lat, coords?.lng],
    queryFn: async () => {
      if (coords) {
        try {
          const res = await api.get('/v2/venues', {
            params: { type: 'COMMUNITIES', lat: coords.lat, lng: coords.lng },
          });
          const list = res.data?.data?.venues || res.data?.data || res.data;
          if (Array.isArray(list) && list.length > 0) return list;
        } catch (_) {}
      }
      try {
        const res = await api.get('/venues');
        const list = res.data?.data?.venues || res.data?.data || res.data;
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    staleTime: 1000 * 60 * 5,
  });

  if (!Array.isArray(venuesList) || venuesList.length === 0) return null;

  return (
    <View className="mx-6 mb-5 bg-white rounded-3xl p-4 border border-gray-100 shadow-sm">
      <View className="flex-row items-center justify-between mb-3">
        <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px] tracking-wider">
          YOUR GO-TO VENUES
        </Typography>
        <TouchableOpacity onPress={onSeeAllPress} className="flex-row items-center">
          <Typography variant="caption" weight="bold" className="font-outfit-bold text-[12px]" style={{ color: '#FF5100' }}>
            Explore All
          </Typography>
          <Ionicons name="chevron-forward" size={13} color="#FF5100" />
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View className="flex-row gap-3">
          {venuesList.slice(0, 6).map((venue: any, idx: number) => {
            const vId = String(venue._id || venue.id || venue.venueId || idx);
            const image = getVenuePrimaryImage(venue, idx);
            const sport = Array.isArray(venue.sports) && venue.sports[0] ? venue.sports[0] : (venue.sport || 'Badminton');
            const distLabel = typeof venue.distanceKm === 'number' ? `${venue.distanceKm.toFixed(1)} km` : null;

            return (
              <TouchableOpacity
                key={vId}
                activeOpacity={0.85}
                onPress={() => router.push({
                  pathname: '/venue-details',
                  params: {
                    id: vId,
                    sport,
                    type: 'COMMUNITIES',
                    lat: coords ? String(coords.lat) : undefined,
                    lng: coords ? String(coords.lng) : undefined,
                  }
                })}
                className="w-28"
              >
                <View className="w-28 h-24 rounded-2xl overflow-hidden bg-[#0B1E3D] relative mb-1.5">
                  <Image source={{ uri: image }} className="w-full h-full" resizeMode="cover" />
                  <View className="absolute bottom-1.5 left-1.5 bg-white/95 px-2 py-0.5 rounded-full">
                    <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[9px]">
                      {distLabel || 'Nearby'}
                    </Typography>
                  </View>
                </View>
                <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold text-[12px] leading-4" numberOfLines={2}>
                  {venue.name || 'Coaching Venue'}
                </Typography>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}
