import '../../global.css';

import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { LogBox } from 'react-native';
import { configureReanimatedLogger, ReanimatedLogLevel } from 'react-native-reanimated';

try {
  configureReanimatedLogger({
    level: ReanimatedLogLevel.warn,
    strict: false,
  });
} catch (e) {
}

LogBox.ignoreLogs([
  '[Reanimated] Reading from `value` during component render',
  '[Reanimated] Writing to `value` during component render',
  'ImageBackground is deprecated',
]);
import { 
  useFonts, 
  Outfit_400Regular, 
  Outfit_500Medium, 
  Outfit_600SemiBold, 
  Outfit_700Bold 
} from '@expo-google-fonts/outfit';

import { useAuthStore } from '@/store';
import { api } from '@/services/api';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/services/queryClient';
import { SafeAreaProvider } from 'react-native-safe-area-context';

SplashScreen.preventAutoHideAsync().catch(() => {});

import { ThemedModalRoot } from '@/components/ui/ThemedModal';
import { setupModernAlerts } from '@/utils/alertBridge';
import { syncFcmTokenWithBackend } from '@/services/notifications';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { resolveNotificationRoute } from '@/utils/navigation';

setupModernAlerts();

export default function RootLayout() {
  const { hydrateAuth, isLoading, token } = useAuthStore();

  const [fontsLoaded, fontError] = useFonts({
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
  });

  useEffect(() => {
    hydrateAuth();
    const timer = setTimeout(() => {
      useAuthStore.setState({ isLoading: false });
      SplashScreen.hideAsync().catch(() => {});
    }, 3000);
    return () => clearTimeout(timer);
  }, [hydrateAuth]);

  useEffect(() => {
    if (token) {
      syncFcmTokenWithBackend().catch(() => {});
    }
    const sub = Notifications.addNotificationReceivedListener(() => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notificationsCount'] });
    });
    const tapSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data: any = response?.notification?.request?.content?.data || {};
      const nav = data?.screen ? { screen: String(data.screen), params: { id: data.id ? String(data.id) : '' } } : null;
      const role = useAuthStore.getState().user?.role;
      const target = resolveNotificationRoute(nav, role);
      if (data?.notificationId) {
        api.put(`/notifications/${data.notificationId}/read`).catch(() => {});
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        queryClient.invalidateQueries({ queryKey: ['notificationsCount'] });
      }
      if (target) {
        router.push(target as any);
      }
    });
    return () => {
      sub.remove();
      tapSub.remove();
    };
  }, [token]);

  useEffect(() => {
    if ((fontsLoaded || fontError) && !isLoading) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError, isLoading]);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <Stack screenOptions={{ headerShown: false }} />
        <ThemedModalRoot />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
