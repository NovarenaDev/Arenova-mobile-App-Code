import React, { useEffect, useState } from 'react';
import { View, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Linking } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useAuthStore, showThemedModal } from '@/store';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { getFriendlyApiErrorMessage } from '@/utils/apiErrors';

export default function BookingConfirmedScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  useEffect(() => {
    if (user?.role === 'coach') {
      showThemedModal({
        title: 'Athlete & Parent Feature',
        message: 'Booking confirmations are for athlete and parent bookings. Coaches can view upcoming sessions directly in the Schedule tab.',
        variant: 'primary',
        iconName: 'information-circle-outline',
        confirmText: 'Back to Dashboard'
      });
      router.replace('/(coach)/(coach-tabs)/coach-dashboard');
    }
  }, [user, router]);

  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ['playerBookings'] });
    queryClient.invalidateQueries({ queryKey: ['parentBookings'] });
    queryClient.invalidateQueries({ queryKey: ['myBookings'] });
    queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
    queryClient.invalidateQueries({ queryKey: ['segmentedSessions'] });
  }, [queryClient]);
  const { 
    bookingId,
    attendanceOtp,
    coachName, 
    studentName, 
    sport, 
    date, 
    time, 
    location,
    venueName,
    courtName,
    amount, 
    txnId,
    sessionTitle
  } = useLocalSearchParams<{
    bookingId?: string;
    attendanceOtp?: string;
    coachName?: string;
    studentName?: string;
    sport?: string;
    date?: string;
    time?: string;
    location?: string;
    venueName?: string;
    courtName?: string;
    amount?: string;
    txnId?: string;
    sessionTitle?: string;
  }>();

  const [isDownloadingInvoice, setIsDownloadingInvoice] = useState(false);

  const handleDownloadInvoice = async () => {
    setIsDownloadingInvoice(true);
    try {
      const extractInvList = (res: any): any[] => {
        const d = res?.data;
        if (!d) return [];
        if (Array.isArray(d)) return d;
        if (Array.isArray(d.data)) return d.data;
        if (Array.isArray(d.invoices)) return d.invoices;
        if (Array.isArray(d.data?.invoices)) return d.data.invoices;
        return [];
      };

      const [v4InvRes, legacyInvRes, allInvRes] = await Promise.all([
        api.get('/invoices/my', { params: { type: 'v4_coaching_booking', limit: 50 } }).catch(() => null),
        api.get('/invoices/my', { params: { type: 'session_booking', limit: 50 } }).catch(() => null),
        api.get('/invoices/my', { params: { limit: 50 } }).catch(() => null),
      ]);
      const combined = [
        ...extractInvList(v4InvRes),
        ...extractInvList(legacyInvRes),
        ...extractInvList(allInvRes),
      ];
      const matched = combined.find((inv: any) =>
        (bookingId && (
          String(inv.v4BookingId?._id || inv.v4BookingId || '') === String(bookingId) ||
          String(inv.bookingId?._id || inv.bookingId || '') === String(bookingId) ||
          String(inv.booking?._id || inv.booking || '') === String(bookingId) ||
          String(inv.relatedId || '') === String(bookingId)
        )) ||
        (txnId && String(inv.paymentTransactionId || '') === String(txnId))
      ) || combined[0];

      const invoiceId = matched?._id || matched?.id;
      if (!invoiceId) {
        Alert.alert('Preparing Invoice', 'Your transaction invoice is being generated and will be available in Booking Details shortly.');
        setIsDownloadingInvoice(false);
        return;
      }
      if (matched?.downloadReady === false) {
        Alert.alert('Preparing Invoice', 'Your invoice PDF is still being generated. Please try again in a moment.');
        setIsDownloadingInvoice(false);
        return;
      }

      const downloadRes = await api.get(`/invoices/${invoiceId}/download`);
      const downloadData = downloadRes?.data?.data || downloadRes?.data;
      const pdfUrl = downloadData?.downloadUrl || downloadData?.url || downloadData?.pdfUrl;
      if (!pdfUrl) {
        Alert.alert('Preparing Invoice', 'Invoice download link is not ready yet. Please check Booking Details in a moment.');
        setIsDownloadingInvoice(false);
        return;
      }
      await Linking.openURL(pdfUrl);
    } catch (err: any) {
      Alert.alert('Invoice Unavailable', getFriendlyApiErrorMessage(err, 'Could not download invoice right now.'));
    } finally {
      setIsDownloadingInvoice(false);
    }
  };

  const displayCoachName = coachName || 'Coach';
  const displayStudentName = studentName || (user?.role === 'parent' ? 'Child' : user?.name || 'Player');
  const displaySport = sessionTitle || sport || 'Sports';
  const displayDate = date || 'Confirmed Date';
  const displayTime = time || 'Scheduled Slot';
  const displayLocation = venueName || location || 'Training Venue';
  const displayAmount = amount || '0';
  const displayTxnId = txnId || ("TXN" + Math.random().toString(36).substring(2, 10).toUpperCase());

  return (
    <SafeAreaView className="flex-1 bg-white">
      <ScrollView showsVerticalScrollIndicator={false} className="flex-1 px-4 pt-12" contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom + 40, 60) }}>
        
        <View className="items-center mb-10">
          <View className="w-24 h-24 rounded-full items-center justify-center mb-6 relative" style={{ backgroundColor: '#4B9C73' }}>
            <Ionicons name="checkmark" size={48} color="white" />
            <View className="absolute -top-1 -right-1 w-2 h-2 rounded-full opacity-30" style={{ backgroundColor: '#4B9C73' }} />
            <View className="absolute top-2 -left-3 w-1.5 h-1.5 rounded-full opacity-30" style={{ backgroundColor: '#4B9C73' }} />
            <View className="absolute -bottom-2 right-2 w-2 h-2 rounded-full opacity-30" style={{ backgroundColor: '#4B9C73' }} />
          </View>
          <Typography variant="h1" color="secondary" weight="bold" className="mb-2 font-outfit-bold">
            Booking Confirmed!
          </Typography>
          <Typography variant="body2" color="muted" className="font-outfit">
            Your Session Has Been Successfully Booked.
          </Typography>
        </View>

        <View className="bg-white rounded-2xl p-5 mb-4 shadow-sm border border-gray-100">
          <View className="flex-row items-center border-b border-gray-100 pb-4 mb-4">
            <View className="w-12 h-12 rounded-full mr-4 items-center justify-center" style={{ backgroundColor: '#F5E6D3' }}>
              <Typography variant="subtitle2" color="primary" weight="bold" className="font-outfit-bold">
                {displayCoachName.substring(0, 2).toUpperCase()}
              </Typography>
            </View>
            <View>
              <Typography variant="caption" color="text" className="mb-0.5 opacity-80 font-outfit">
                Coach
              </Typography>
              <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold">
                {displayCoachName}
              </Typography>
            </View>
          </View>

          <View className="flex-row items-center border-b border-gray-100 pb-4 mb-4">
            <View className="w-12 h-12 rounded-full mr-4 items-center justify-center bg-blue-50">
              <Ionicons name="person" size={20} color="#3B82F6" />
            </View>
            <View>
              <Typography variant="caption" color="text" className="mb-0.5 opacity-80 font-outfit">
                Attendee
              </Typography>
              <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold">
                {displayStudentName}
              </Typography>
            </View>
          </View>

          <View className="flex-row justify-between mb-4">
            <View className="flex-1 border-r border-gray-100 pr-2">
              <Typography variant="caption" color="text" className="mb-1 opacity-80 font-outfit">
                Sport
              </Typography>
              <Typography variant="body2" color="text" weight="bold" className="font-outfit-bold">
                {displaySport}
              </Typography>
            </View>
            <View className="flex-1 pl-4 flex-row items-start">
              <Ionicons name="calendar-outline" size={16} color="#9CA3AF" className="mr-2 mt-0.5" />
              <View>
                <Typography variant="caption" color="text" className="mb-1 opacity-80 font-outfit">
                  Date
                </Typography>
                <Typography variant="body2" color="text" weight="bold" className="font-outfit-bold">
                  {displayDate}
                </Typography>
              </View>
            </View>
          </View>

          <View className="flex-row justify-between">
            <View className="flex-1 border-r border-gray-100 pr-2 flex-row items-start">
              <Ionicons name="time-outline" size={16} color="#9CA3AF" className="mr-2 mt-0.5" />
              <View>
                <Typography variant="caption" color="text" className="mb-1 opacity-80 font-outfit">
                  Time
                </Typography>
                <Typography variant="body2" color="text" weight="bold" className="font-outfit-bold">
                  {displayTime}
                </Typography>
              </View>
            </View>
            <View className="flex-1 pl-4 flex-row items-start">
              <Ionicons name="location-outline" size={16} color="#9CA3AF" className="mr-2 mt-0.5" />
              <View>
                <Typography variant="caption" color="text" className="mb-1 opacity-80 font-outfit">
                  Venue{courtName ? ' & Court' : ''}
                </Typography>
                <Typography variant="body2" color="text" weight="bold" className="font-outfit-bold">
                  {courtName ? `${displayLocation} • ${courtName}` : displayLocation}
                </Typography>
              </View>
            </View>
          </View>
        </View>

        {attendanceOtp ? (
          <View className="bg-[#FFF2EB] rounded-2xl p-5 mb-4 border border-[#FFD4C2] items-center">
            <Typography variant="caption" color="primary" weight="bold" className="uppercase tracking-wider mb-1">
              Attendance Code
            </Typography>
            <Typography variant="h1" color="primary" weight="bold" className="text-3xl tracking-widest my-1">
              {attendanceOtp}
            </Typography>
            <Typography variant="caption" color="muted" align="center" className="mt-1">
              Share this code with your coach at the session.
            </Typography>
          </View>
        ) : null}

        <View className="bg-white rounded-2xl p-5 mb-8 shadow-sm border border-gray-100">
          <View className="flex-row items-center mb-6">
            <Ionicons name="checkmark-circle-outline" size={20} color="#4B9C73" className="mr-2" />
            <Typography variant="subtitle1" color="text" weight="bold" className="font-outfit-bold">
              Payment Successful
            </Typography>
          </View>

          <View className="flex-row justify-between mb-4">
            <View>
              <Typography variant="caption" color="text" className="mb-1 opacity-80 font-outfit">
                Paid Amount
              </Typography>
              <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold">
                ₹{displayAmount}
              </Typography>
            </View>
            <View className="items-end">
              <Typography variant="caption" color="text" className="mb-1 opacity-80 font-outfit">
                Payment Method
              </Typography>
              <Typography variant="body2" color="text" weight="bold" className="font-outfit-bold">
                Online (UPI/Card)
              </Typography>
            </View>
          </View>

          <View className="items-end">
            <Typography variant="caption" color="text" className="mb-0.5 opacity-80 font-outfit">
              Transaction ID
            </Typography>
            <Typography variant="caption" color="text" weight="bold" className="font-outfit-bold">
              {displayTxnId}
            </Typography>
          </View>
        </View>

        <View className="space-y-4 pb-10">
          {bookingId ? (
            <TouchableOpacity
              onPress={handleDownloadInvoice}
              disabled={isDownloadingInvoice}
              className="w-full h-14 bg-[#FFF8F4] rounded-full items-center justify-center border border-[#FF5100] mb-3 flex-row"
            >
              {isDownloadingInvoice ? (
                <ActivityIndicator size="small" color="#FF5100" />
              ) : (
                <>
                  <Ionicons name="document-text-outline" size={18} color="#FF5100" />
                  <Typography variant="subtitle1" weight="bold" className="font-outfit-bold ml-2" style={{ color: '#FF5100' }}>
                    Download Transaction Invoice
                  </Typography>
                </>
              )}
            </TouchableOpacity>
          ) : null}
          {bookingId ? (
            <View className="mb-3">
              <Button 
                title="View Booking Details" 
                onPress={() => router.push({
                  pathname: '/session-summary',
                  params: {
                    id: bookingId,
                    status: 'confirmed',
                    coachName: coachName || '',
                    studentName: studentName || '',
                    coachSport: sport || '',
                    sessionTitle: sessionTitle || '',
                    date: date || '',
                    time: time || '',
                    location: location || '',
                    price: amount || '',
                  }
                })}
              />
            </View>
          ) : null}
          {user?.role === 'parent' && (
            <View className="mb-3">
              <Button 
                title="Book Another Session" 
                variant="outline"
                onPress={() => router.push('/(parent)/family-tree')}
              />
            </View>
          )}
          <TouchableOpacity 
            className="w-full h-14 bg-[#F5E6D3] rounded-full items-center justify-center border border-[#EBA86A]"
            onPress={() => router.push(user?.role === 'parent' ? '/(parent)/(parent-tabs)/parent-dashboard' : '/(individual)/(individual-tabs)/individual-dashboard')}
          >
            <Typography variant="subtitle1" color="secondary" weight="bold">
              Back To Home
            </Typography>
          </TouchableOpacity>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}
