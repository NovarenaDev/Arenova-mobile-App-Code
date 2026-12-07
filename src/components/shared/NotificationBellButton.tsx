import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore } from '@/store';

export function NotificationBellButton({
  color = '#FFFFFF',
  size = 23,
  className = 'p-1.5 mr-2 relative',
}: {
  color?: string;
  size?: number;
  className?: string;
}) {
  const router = useRouter();
  const { token } = useAuthStore();

  const { data: unreadCount = 0 } = useQuery({
    queryKey: ['notificationsCount'],
    queryFn: async () => {
      try {
        const res = await api.get('/notifications', { params: { page: 1, limit: 1 } });
        return Number(res.data?.unreadCount ?? res.data?.data?.unreadCount ?? 0);
      } catch {
        return 0;
      }
    },
    enabled: !!token,
    staleTime: 30 * 1000,
  });

  return (
    <TouchableOpacity className={className} onPress={() => router.push('/notifications')}>
      <Ionicons name="notifications-outline" size={size} color={color} />
      {unreadCount > 0 && (
        <View className="w-2.5 h-2.5 rounded-full bg-[#FF5100] border border-[#0B1E3D] absolute top-1 right-1" />
      )}
    </TouchableOpacity>
  );
}
