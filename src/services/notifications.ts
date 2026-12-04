import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { api } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerForPushNotificationsAsync(): Promise<string | null> {
  let token: string | null = null;

  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#FF5100',
      });
    } catch (_) {}
  }

  if (Device.isDevice) {
    try {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        return null;
      }

      try {
        const pushTokenData = await Notifications.getDevicePushTokenAsync();
        token = pushTokenData?.data ? String(pushTokenData.data) : null;
      } catch {
        try {
          const expoPushToken = await Notifications.getExpoPushTokenAsync();
          token = expoPushToken?.data ? String(expoPushToken.data) : null;
        } catch (_) {}
      }
    } catch (e) {
      console.warn('[Push] Error requesting push permissions:', e);
    }
  }

  return token;
}

export async function syncFcmTokenWithBackend(): Promise<void> {
  try {
    const fcmToken = await registerForPushNotificationsAsync();
    if (fcmToken) {
      await api.put('/auth/fcm-token', { fcmToken });
      console.log('[Push] Registered FCM token with backend');
    }
  } catch (err: any) {
    console.warn('[Push] Could not register FCM token:', err?.response?.status || err.message);
  }
}
