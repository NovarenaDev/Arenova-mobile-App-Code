import React, { useEffect } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, View, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/store';

export default function CoachTabLayout() {
  const router = useRouter();
  const { user, token, isLoading } = useAuthStore();
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === 'android' ? Math.max(insets.bottom, 16) : Math.max(insets.bottom, 12);
  const barHeight = 64 + bottomPadding;

  useEffect(() => {
    if (isLoading) return;
    if (!token || !user) {
      router.replace('/(auth)/login');
      return;
    }
    if (user.role !== 'coach') {
      const target = user.role === 'parent' 
        ? '/(parent)/(parent-tabs)/parent-dashboard' 
        : '/(individual)/(individual-tabs)/individual-dashboard';
      router.replace(target as any);
    }
  }, [user, token, isLoading, router]);

  return (
    <Tabs 
      screenOptions={{ 
        headerShown: false, 
        tabBarActiveTintColor: '#FF5100',
        tabBarInactiveTintColor: '#9CA3AF',
        tabBarActiveBackgroundColor: '#FFF0E6',
        tabBarItemStyle: {
          borderRadius: 12,
          marginHorizontal: 6,
          marginVertical: 2,
        },
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: '#F3F4F6',
          borderTopWidth: 1,
          height: 58 + bottomPadding,
          paddingBottom: bottomPadding,
          paddingTop: 6,
          elevation: 8,
          shadowColor: '#0F2C59',
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: 0.06,
          shadowRadius: 12,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginBottom: 4,
        },
      }}
    >
      <Tabs.Screen 
        name="coach-dashboard" 
        options={{ 
          title: 'Home',
          tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? "home" : "home-outline"} size={22} color={typeof color === 'string' ? color : undefined} />
        }} 
      />
      <Tabs.Screen 
        name="schedule" 
        options={{ 
          title: 'Availability',
          tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? "time" : "time-outline"} size={22} color={typeof color === 'string' ? color : undefined} />
        }} 
      />
      <Tabs.Screen 
        name="activity" 
        options={{ 
          title: 'Activity',
          tabBarIcon: ({ color }) => <Ionicons name="list-outline" size={22} color={typeof color === 'string' ? color : undefined} />
        }} 
      />
      <Tabs.Screen 
        name="profile" 
        options={{ 
          title: 'Profile',
          tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? "person" : "person-outline"} size={22} color={typeof color === 'string' ? color : undefined} />
        }} 
      />
    </Tabs>
  );
}
