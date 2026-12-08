import React, { useEffect } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/store';

export default function IndividualTabLayout() {
  const router = useRouter();
  const { user, token, isLoading } = useAuthStore();
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === 'android' ? Math.max(insets.bottom, 16) : Math.max(insets.bottom, 12);
  const barHeight = 58 + bottomPadding;

  useEffect(() => {
    if (isLoading) return;
    if (!token || !user) {
      router.replace('/(auth)/login');
      return;
    }
    if (user.role === 'coach') {
      router.replace('/(coach)/(coach-tabs)/coach-dashboard');
    } else if (user.role === 'parent') {
      router.replace('/(parent)/(parent-tabs)/parent-dashboard');
    }
  }, [user, token, isLoading, router]);

  return (
    <Tabs 
      screenOptions={{ 
        headerShown: false, 
        tabBarActiveTintColor: '#FF5100',
        tabBarInactiveTintColor: '#9CA3AF',
        tabBarActiveBackgroundColor: '#FFF0E6',
        tabBarAllowFontScaling: false,
        tabBarItemStyle: {
          borderRadius: 12,
          marginHorizontal: 1,
          marginVertical: 3,
          paddingHorizontal: 0,
        },
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: '#F3F4F6',
          borderTopWidth: 1,
          height: barHeight,
          paddingBottom: bottomPadding,
          paddingTop: 6,
          paddingHorizontal: 4,
          elevation: 8,
          shadowColor: '#0F2C59',
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: 0.06,
          shadowRadius: 12,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '600',
          marginBottom: 2,
        },
      }}
    >
      <Tabs.Screen 
        name="individual-dashboard" 
        options={{ 
          title: 'Home',
          tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? 'home' : 'home-outline'} size={20} color={typeof color === 'string' ? color : undefined} />
        }} 
      />
      <Tabs.Screen 
        name="venues" 
        options={{ 
          href: null,
          title: 'Venues',
          tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? 'location' : 'location-outline'} size={20} color={typeof color === 'string' ? color : undefined} />
        }} 
      />
      <Tabs.Screen 
        name="activity" 
        options={{ 
          title: 'Bookings',
          tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? 'calendar' : 'calendar-outline'} size={20} color={typeof color === 'string' ? color : undefined} />
        }} 
      />
      <Tabs.Screen 
        name="tournaments" 
        options={{ 
          title: 'Tournaments',
          tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? 'trophy' : 'trophy-outline'} size={20} color={typeof color === 'string' ? color : undefined} />
        }} 
      />
      <Tabs.Screen 
        name="profile"
        options={{ 
          title: 'Profile',
          tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? 'person' : 'person-outline'} size={20} color={typeof color === 'string' ? color : undefined} />
        }} 
      />
    </Tabs>
  );
}
