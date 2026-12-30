import React, { useState } from 'react';
import { View, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Modal, TextInput, Linking, KeyboardAvoidingView, Platform, TouchableWithoutFeedback, Keyboard } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, ConfirmModal } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useAuthStore } from '@/store';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { SessionOtpVerificationModal } from '@/components/shared/SessionOtpVerificationModal';
import { getQuickLocationCoordinates } from '@/utils/communityHelpers';
import { getFriendlyApiErrorMessage } from '@/utils/apiErrors';
import { 
  resolveSessionTime, 
  resolveSessionDate, 
  resolveSessionSport, 
  resolveSessionTitle, 
  resolveSessionLocation, 
  resolveStudentName,
  getSessionTimingInfo,
  isSessionActuallyStarted,
  isSessionTimeOver,
  markSessionAsLocallyCompleted
} from '@/utils/sessionFormatter';

export default function SessionSummaryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { 
    id, 
    status, 
    studentName, 
    date, 
    time, 
    location,
    coachId,
    slotId,
    childId,
    childIds,
    attendeeCount,
    price,
    coachName,
    coachSport,
    sessionTitle
  } = useLocalSearchParams<{
    id?: string;
    status?: string;
    studentName?: string;
    date?: string;
    time?: string;
    location?: string;
    coachId?: string;
    slotId?: string;
    childId?: string;
    childIds?: string;
    attendeeCount?: string;
    price?: string;
    coachName?: string;
    coachSport?: string;
    sessionTitle?: string;
  }>();

  const isCheckoutMode = !!slotId;
  const { user } = useAuthStore();
  const isCoach = user?.role === 'coach';

  const [showOtpVerifyModal, setShowOtpVerifyModal] = useState(false);
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [disputeType, setDisputeType] = useState<'COACH_ABSENCE' | 'EARLY_DEPARTURE' | 'OTHER'>('COACH_ABSENCE');
  const [disputeReason, setDisputeReason] = useState('');

  const [showCoachCancelModal, setShowCoachCancelModal] = useState(false);
  const [coachCancelReason, setCoachCancelReason] = useState('');

  const [showNoPlayersModal, setShowNoPlayersModal] = useState(false);
  const [noPlayersReason, setNoPlayersReason] = useState('Attended at the court, but no players arrived.');
  const [isDownloadingInvoice, setIsDownloadingInvoice] = useState(false);

  const queryClient = useQueryClient();

  const handleDownloadInvoice = async (explicitInvoiceId?: string) => {
    setIsDownloadingInvoice(true);
    try {
      if (id) {
        try {
          const v3InvStatus = await api.get(`/v3/bookings/${id}/invoice`);
          const v3StatusData = v3InvStatus.data?.data || v3InvStatus.data;
          if (v3StatusData?.status === 'PREPARING') {
            Alert.alert('Preparing Invoice', 'Your invoice is being prepared and will be ready shortly.');
            setIsDownloadingInvoice(false);
            return;
          }
          const directStatusUrl = v3StatusData?.downloadUrl || v3StatusData?.url || v3StatusData?.pdfUrl;
          if (directStatusUrl) {
            await Linking.openURL(directStatusUrl);
            setIsDownloadingInvoice(false);
            return;
          }
          if (v3StatusData?.status === 'DOCUMENT_READY' || v3StatusData?.downloadReady) {
            const v3Dl = await api.get(`/v3/bookings/${id}/invoice/download`);
            const redirectedUrl =
              v3Dl?.request?.responseURL && !String(v3Dl.request.responseURL).includes('/invoice/download')
                ? String(v3Dl.request.responseURL)
                : '';
            const v3Url = v3Dl.data?.data?.downloadUrl || v3Dl.data?.downloadUrl || v3Dl.data?.data?.url || v3Dl.data?.url || redirectedUrl;
            if (v3Url) {
              await Linking.openURL(v3Url);
              setIsDownloadingInvoice(false);
              return;
            }
          }
        } catch (errV3Inv: any) {
          if (errV3Inv?.response?.status === 409 || errV3Inv?.response?.data?.code === 'DIRECT_INVOICE_PREPARING') {
            Alert.alert('Preparing Invoice', 'Your invoice is being prepared and will be ready shortly.');
            setIsDownloadingInvoice(false);
            return;
          }
        }
      }
      let invoiceId = explicitInvoiceId || existingBooking?.invoiceId || existingBooking?.invoice?._id || existingBooking?.invoice?.id;
      let matchedInvoice: any = null;

      if (!invoiceId) {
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

        matchedInvoice = combined.find((inv: any) =>
          String(inv.v4BookingId?._id || inv.v4BookingId || '') === String(id) ||
          String(inv.bookingId?._id || inv.bookingId || '') === String(id) ||
          String(inv.booking?._id || inv.booking || '') === String(id) ||
          String(inv.relatedId || '') === String(id) ||
          (existingBooking?.slot?._id && String(inv.slotId?._id || inv.slotId || '') === String(existingBooking.slot._id)) ||
          (existingBooking?.paymentOrderId && String(inv.paymentOrderId || '') === String(existingBooking.paymentOrderId)) ||
          (existingBooking?.paymentTransactionId && String(inv.paymentTransactionId || '') === String(existingBooking.paymentTransactionId))
        );

        if (matchedInvoice) {
          invoiceId = matchedInvoice._id || matchedInvoice.id;
        }
      }

      if (!invoiceId) {
        Alert.alert('Preparing Invoice', 'Your invoice is being prepared and will be ready shortly.');
        setIsDownloadingInvoice(false);
        return;
      }

      if (matchedInvoice && matchedInvoice.downloadReady === false) {
        Alert.alert('Preparing Invoice', 'Your invoice PDF is still being generated. Please try again in a moment.');
        setIsDownloadingInvoice(false);
        return;
      }

      const downloadRes = await api.get(`/invoices/${invoiceId}/download`);
      const downloadData = downloadRes.data?.data || downloadRes.data;
      const pdfUrl = downloadData?.downloadUrl || downloadData?.url || downloadData?.pdfUrl;

      if (pdfUrl) {
        await Linking.openURL(pdfUrl);
      } else {
        Alert.alert('Notice', 'Invoice document will be ready shortly.');
      }
      setIsDownloadingInvoice(false);
    } catch (err: any) {
      setIsDownloadingInvoice(false);
      Alert.alert('Invoice', getFriendlyApiErrorMessage(err, 'Invoice will be ready shortly.'));
    }
  };

  const { data: bookingDetailResponse, isLoading: isLoadingBooking, refetch: refetchBooking } = useQuery({
    queryKey: ['bookingDetail', id, isCoach],
    queryFn: async () => {
      if (!id || isCheckoutMode) return null;
      if (!isCoach) {
        try {
          const v3Res = await api.get(`/v3/bookings/${id}`);
          if (v3Res.data) return v3Res.data;
        } catch (_) {}
      } else {
        try {
          const coachV3Res = await api.get(`/coach-app/v3/sessions/${id}`);
          if (coachV3Res.data) return coachV3Res.data;
        } catch (_) {}
      }
      try {
        const res = await api.get(`/bookings/${id}`);
        return res.data;
      } catch (err) {
        try {
          const res2 = await api.get(`/coach-app/slots/${id}`);
          return res2.data;
        } catch {
          try {
            const res3 = await api.get(`/coach-app/sessions/${id}`);
            return res3.data;
          } catch {
            return null;
          }
        }
      }
    },
    enabled: !!id && !isCheckoutMode
  });

  const existingBooking = bookingDetailResponse?.data || bookingDetailResponse;
  const rawStatusVal = status || existingBooking?.status || (isCheckoutMode ? 'checkout' : 'requested');
  const statusParam = rawStatusVal.toString().toLowerCase().trim();

  const isPaid = existingBooking?.paymentStatus === 'paid' || statusParam === 'confirmed' || statusParam === 'completed' || String(existingBooking?.status || '').toLowerCase() === 'completed';
  const isDisputed = existingBooking?.isDisputed || existingBooking?.financialHold || existingBooking?.settlementState === 'HELD';

  const formatDateStr = (dStr?: string) => {
    if (!dStr) return '';
    const d = new Date(dStr);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    }
    return dStr;
  };

  const coachUser = isCoach ? user : existingBooking?.coach;

  const { data: fallbackCoachDetail } = useQuery({
    queryKey: ['bookingCoachFallback', existingBooking?.coachId],
    queryFn: async () => {
      const cid = String(existingBooking?.coachId || '');
      if (!cid) return null;
      try {
        const r = await api.get(`/v3/coaches/${cid}`);
        return r.data?.data || r.data;
      } catch {
        try {
          const r2 = await api.get(`/coaches/${cid}`);
          return r2.data?.data || r2.data;
        } catch {
          return null;
        }
      }
    },
    enabled: !isCoach && Boolean(existingBooking?.coachId) && !existingBooking?.coachName && !existingBooking?.coach?.name && !coachName,
  });

  const formatIstTime = (iso?: string) => {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(new Date(iso));
    } catch {
      return '';
    }
  };

  const v3CommunityObj = existingBooking?.community;
  const v3CommunityLabel = v3CommunityObj
    ? [v3CommunityObj.name, v3CommunityObj.blockTower, v3CommunityObj.address, v3CommunityObj.city].filter(Boolean).join(', ')
    : '';

  const resolvedDate = date && date !== 'Scheduled Date' 
    ? resolveSessionDate(date) 
    : resolveSessionDate(
        existingBooking?.localDate ||
        existingBooking?.startAt ||
        existingBooking?.slot?.date || 
        existingBooking?.date || 
        existingBooking?.slotDate || 
        existingBooking?.startDate || 
        existingBooking?.bookingDate || 
        existingBooking?.createdAt
      );

  const v3FormattedRange = (existingBooking?.startAt && existingBooking?.endAt)
    ? `${formatIstTime(existingBooking.startAt)} - ${formatIstTime(existingBooking.endAt)}`
    : '';

  const resolvedTime = time && time !== 'Scheduled Time' && time !== 'Time TBD' && !time.includes('07:00 AM - 08:00 AM')
    ? resolveSessionTime({ time })
    : (v3FormattedRange || resolveSessionTime(existingBooking));

  const resolvedLocation = location && location !== 'Assigned Training Court' && location !== 'Arena Sports Complex' && !location.includes('Central Sports Complex')
    ? location
    : (v3CommunityLabel || resolveSessionLocation(existingBooking, coachUser));

  const resolvedStudentName = studentName && studentName !== 'Attendee' && studentName !== 'Student'
    ? studentName
    : (existingBooking?.participantName || existingBooking?.studentName || resolveStudentName(existingBooking));

  const resolvedSport = coachSport && coachSport !== 'Sports Coaching' && coachSport !== 'Sports' && coachSport !== 'Coaching Session'
    ? coachSport
    : resolveSessionSport(existingBooking, coachUser);

  const resolvedSessionTitle = sessionTitle && sessionTitle !== 'Coaching Session' && sessionTitle !== 'Sports Coaching'
    ? sessionTitle
    : resolveSessionTitle(existingBooking, coachUser);

  const resolvedCoachName = 
    existingBooking?.coachName ||
    existingBooking?.currentCoach?.name ||
    existingBooking?.currentCoachName ||
    coachName || 
    existingBooking?.coach?.name || 
    fallbackCoachDetail?.name ||
    (typeof existingBooking?.coach === 'string' ? existingBooking?.coach : null) || 
    (coachUser?.name ? coachUser.name : 'Coach');

  const v3PaiseTotal = existingBooking?.priceBreakdown?.totalPayablePaise ?? existingBooking?.amountPaise;
  const resolvedPrice = 
    (price && Number(price) > 0 ? price : null) ||
    (typeof v3PaiseTotal === 'number' && v3PaiseTotal > 0 ? String(Math.round(v3PaiseTotal / 100)) : null) ||
    existingBooking?.amountInr || 
    existingBooking?.amount || 
    existingBooking?.credits || 
    existingBooking?.slot?.pricePerPerson || 
    existingBooking?.slot?.price || 
    existingBooking?.price ||
    '0';

  const { data: sessionCodeResponse } = useQuery({
    queryKey: ['bookingSessionCode', id],
    queryFn: async () => {
      try {
        const resV3 = await api.get(`/v3/bookings/${id}/session-code`);
        if (resV3.data?.data || resV3.data?.code) return resV3.data?.data || resV3.data;
      } catch (_) {}
      try {
        const res = await api.get(`/v2/bookings/${id}/session-code`);
        return res.data?.data || res.data;
      } catch {
        return null;
      }
    },
    enabled: !isCoach && !isCheckoutMode && !!id,
  });

  const parentAttendanceOtp = String(
    sessionCodeResponse?.code ??
    sessionCodeResponse?.sessionCode ??
    existingBooking?.attendanceOtp ??
    ''
  );

  const endSessionMutation = useMutation({
    mutationFn: async () => {
      const coords = await getQuickLocationCoordinates();
      if (!coords || !coords.latitude || !coords.longitude || (coords.latitude === 0 && coords.longitude === 0)) {
        throw new Error('Fresh GPS location is required to complete this session. Please enable precise location and try again.');
      }
      if (id) markSessionAsLocallyCompleted(id);
      try {
        const resV2 = await api.post(`/coach-app/v2/sessions/${id}/complete`, {
          lat: coords.latitude,
          lng: coords.longitude,
          reason: 'Session complete',
        });
        return resV2.data;
      } catch (errV2: any) {
        if (errV2?.response?.status === 404) {
          try {
            const res = await api.put(`/coach-app/sessions/${id}/end`);
            return res.data;
          } catch (err: any) {
            if (err?.response?.status === 404) {
              try {
                const fallbackRes = await api.put(`/coaches/my/sessions/${id}/status`, { status: 'completed' });
                return fallbackRes.data;
              } catch {
                const fallbackRes2 = await api.put(`/bookings/${id}/status`, { status: 'completed' });
                return fallbackRes2.data;
              }
            }
            throw err;
          }
        }
        throw errV2;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
      queryClient.invalidateQueries({ queryKey: ['segmentedSessions'] });
      queryClient.invalidateQueries({ queryKey: ['bookingDetail', id] });
      queryClient.invalidateQueries({ queryKey: ['walletSummary'] });
      Alert.alert('Session Completed', 'Session ended successfully!');
    },
    onError: (err: any) => {
      Alert.alert('Cannot End Session', getFriendlyApiErrorMessage(err, 'Could not end session. Please try again.'));
    }
  });

  const { data: swapOfferData, refetch: refetchSwapOffer } = useQuery({
    queryKey: ['bookingSwapOffer', id],
    queryFn: async () => {
      try {
        const res = await api.get(`/v2/bookings/${id}/swap`);
        return res.data?.data || res.data;
      } catch {
        return null;
      }
    },
    enabled: !isCoach && !isCheckoutMode && !!id,
  });

  const { data: sessionRefundData } = useQuery({
    queryKey: ['bookingRefundStatus', id, existingBooking?.refundRequestId],
    queryFn: async () => {
      try {
        try {
          const v3Res = await api.get(`/v3/bookings/${id}/refund`);
          const v3Data = v3Res.data?.data || v3Res.data;
          if (v3Data && typeof v3Data === 'object') {
            if (String(v3Data.status || '').toUpperCase() === 'NONE') return null;
            return v3Data;
          }
        } catch (errV3: any) {
          if (errV3?.response?.status && errV3.response.status !== 404) {
            // ignore non-404 and fall through if no refund yet
          }
        }
        if (existingBooking?.refundRequestId) {
          try {
            const v2Res = await api.get(`/v2/refunds/${existingBooking.refundRequestId}`);
            return v2Res.data?.data || v2Res.data;
          } catch {
            const res = await api.get(`/refunds/${existingBooking.refundRequestId}`);
            return res.data?.data || res.data;
          }
        }
        const resList = await api.get('/refunds/my', {
          params: { sourceType: 'SESSION', page: 1, limit: 20 },
        });
        const list = resList.data?.data || resList.data || [];
        if (Array.isArray(list)) {
          return list.find((r: any) => String(r.sourceId || r.bookingId || '') === String(id)) || null;
        }
        return null;
      } catch {
        return null;
      }
    },
    enabled: !isCoach && !isCheckoutMode && !!id,
  });

  const swapDecisionMutation = useMutation({
    mutationFn: async ({ swapCaseId, decision }: { swapCaseId: string; decision: 'ACCEPT' | 'DECLINE' }) => {
      try {
        const resV3 = await api.post(`/v3/bookings/${id}/replacement`, {
          accept: decision === 'ACCEPT',
        });
        return resV3.data;
      } catch (errV3: any) {
        if (errV3?.response?.status === 404) {
          const res = await api.post(`/v2/bookings/${id}/swap/decision`, { swapCaseId, decision });
          return res.data;
        }
        throw errV3;
      }
    },
    onSuccess: (_, vars) => {
      refetchSwapOffer();
      refetchBooking();
      queryClient.invalidateQueries({ queryKey: ['bookingSessionCode', id] });
      queryClient.invalidateQueries({ queryKey: ['playerBookings'] });
      queryClient.invalidateQueries({ queryKey: ['parentBookings'] });
      Alert.alert(
        vars.decision === 'ACCEPT' ? 'Replacement Accepted' : 'Replacement Declined',
        vars.decision === 'ACCEPT'
          ? 'Your booking has been moved to the replacement coach.'
          : 'You declined the replacement. Eligible refund processing has been initiated.'
      );
    },
    onError: (err: any) => {
      Alert.alert('Swap Notice', getFriendlyApiErrorMessage(err, 'Unable to submit swap decision.'));
    }
  });

  const coachCancelMutation = useMutation({
    mutationFn: async (reason: string) => {
      const idempotencyKey = `coach_cancel_${id}_${Date.now()}`;
      try {
        const resV2 = await api.post(`/coach-app/v2/sessions/${id}/cancel`, {
          reason,
          idempotencyKey,
          expectedRevision: existingBooking?.revision ?? 1,
        });
        return resV2.data;
      } catch (errV2: any) {
        if (errV2?.response?.status === 404) {
          const res = await api.post(`/coach-app/sessions/${id}/cancel`, { reason });
          return res.data;
        }
        throw errV2;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
      queryClient.invalidateQueries({ queryKey: ['segmentedSessions'] });
      queryClient.invalidateQueries({ queryKey: ['bookingDetail', id] });
      setShowCoachCancelModal(false);
      Alert.alert('Group Cancelled', 'The scheduled group was cancelled and eligible refunds were queued.');
      router.back();
    },
    onError: (err: any) => {
      Alert.alert('Cancellation Error', getFriendlyApiErrorMessage(err, 'Failed to cancel group session'));
    }
  });

  const coachNoPlayersMutation = useMutation({
    mutationFn: async (reason: string) => {
      const res = await api.post(`/coach-app/sessions/${id}/attendance-report`, { reason });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
      queryClient.invalidateQueries({ queryKey: ['bookingDetail', id] });
      setShowNoPlayersModal(false);
      Alert.alert('Report Submitted', 'Attendance report sent for Super Admin review.');
    },
    onError: (err: any) => {
      Alert.alert('Report Error', err?.response?.data?.message || 'Failed to submit report. Can only report after scheduled end time.');
    }
  });

  const disputeMutation = useMutation({
    mutationFn: async ({ type, reason }: { type: string; reason: string }) => {
      try {
        const mappedKind = type === 'COACH_NO_SHOW' ? 'COACH_NO_SHOW' : 'DISPUTE';
        const resV3 = await api.post(`/v3/bookings/${id}/review-case`, {
          kind: mappedKind,
          reason,
        });
        return resV3.data;
      } catch (errV3: any) {
        if (errV3?.response?.status !== 404) {
          throw errV3;
        }
      }
      try {
        const resV2 = await api.post(`/v2/bookings/${id}/dispute`, { reason, type });
        return resV2.data;
      } catch (errV2: any) {
        if (errV2?.response?.status === 404) {
          const res = await api.post(`/bookings/${id}/dispute`, { type, reason });
          return res.data;
        }
        throw errV2;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playerBookings'] });
      queryClient.invalidateQueries({ queryKey: ['parentBookings'] });
      queryClient.invalidateQueries({ queryKey: ['bookingDetail', id] });
      setShowDisputeModal(false);
      setDisputeReason('');
      Alert.alert('Report Submitted', 'Your dispute has been logged and is under Super Admin review.');
      refetchBooking();
    },
    onError: (err: any) => {
      Alert.alert('Dispute Submission Error', getFriendlyApiErrorMessage(err, 'Could not submit dispute report.'));
    }
  });

  const cancelUnpaidBookingMutation = useMutation({
    mutationFn: async (cancellationNote: string) => {
      try {
        const resV3 = await api.post(`/v3/bookings/${id}/cancel`, { reason: cancellationNote });
        return resV3.data;
      } catch (errV3: any) {
        if (errV3?.response?.status !== 404) {
          throw errV3;
        }
      }
      try {
        const resV2 = await api.post(`/v2/bookings/${id}/cancel`, { reason: cancellationNote });
        return resV2.data;
      } catch (errV2: any) {
        if (errV2?.response?.status === 404) {
          const res = await api.put(`/bookings/${id}/cancel`, { cancellationNote });
          return res.data;
        }
        throw errV2;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playerBookings'] });
      queryClient.invalidateQueries({ queryKey: ['parentBookings'] });
      Alert.alert('Booking Cancelled', 'Your request has been cancelled.');
      router.back();
    },
    onError: (err: any) => {
      Alert.alert('Error', getFriendlyApiErrorMessage(err, 'Failed to cancel booking'));
    }
  });

  return (
    <SafeAreaView className="flex-1 bg-[#EEF3F9]">
      <View className="px-4 py-4 flex-row justify-between items-center bg-white border-b border-gray-100">
        <TouchableOpacity onPress={() => router.back()} className="p-2 -ml-2">
          <Ionicons name="arrow-back" size={24} color="#0F2C59" />
        </TouchableOpacity>
        <Typography variant="h2" color="secondary" weight="bold">
          {isCoach ? 'Session Management' : 'Session Details'}
        </Typography>
        <TouchableOpacity onPress={() => refetchBooking()} className="p-2 -mr-2">
          <Ionicons name="refresh" size={20} color="#0F2C59" />
        </TouchableOpacity>
      </View>

      <ScrollView className="flex-1 px-4 py-4" showsVerticalScrollIndicator={false}>
        {isLoadingBooking ? (
          <View className="py-20 justify-center items-center">
            <ActivityIndicator size="large" color="#FF5100" />
          </View>
        ) : (
          <>
            {!isCheckoutMode && (
              <View className="flex-row flex-wrap gap-2 mb-4">
                {(() => {
                  const effectiveSessionObj = existingBooking || {
                    id,
                    date,
                    time,
                    startTime: time,
                    status: statusParam
                  };
                  const isActuallyStarted = isSessionActuallyStarted(effectiveSessionObj);
                  const isTimeOver = isSessionTimeOver(effectiveSessionObj);

                  let dispStatus = statusParam.toUpperCase();
                  let badgeBg = 'bg-orange-100';

                  if (isTimeOver || statusParam === 'completed') {
                    dispStatus = 'COMPLETED';
                    badgeBg = 'bg-emerald-100';
                  } else if (statusParam === 'cancelled') {
                    dispStatus = 'CANCELLED';
                    badgeBg = 'bg-red-100';
                  } else if (isActuallyStarted) {
                    dispStatus = 'ONGOING';
                    badgeBg = 'bg-red-100 border border-red-200';
                  } else if (statusParam === 'confirmed' || statusParam === 'accepted' || statusParam === 'upcoming' || statusParam === 'ongoing') {
                    dispStatus = 'CONFIRMED (PENDING OTP)';
                    badgeBg = 'bg-green-100';
                  }

                  return (
                    <View className={`px-3 py-1.5 rounded-full ${badgeBg}`}>
                      <Typography variant="caption" weight="bold" className="font-outfit-bold text-xs text-gray-800">
                        Status: {dispStatus}
                      </Typography>
                    </View>
                  );
                })()}

                {existingBooking?.paymentStatus && (
                  <View className={`px-3 py-1.5 rounded-full ${existingBooking.paymentStatus === 'paid' ? 'bg-blue-100' : 'bg-gray-200'}`}>
                    <Typography variant="caption" weight="bold" className="font-outfit-bold text-xs text-blue-900">
                      Payment: {existingBooking.paymentStatus.toUpperCase()}
                    </Typography>
                  </View>
                )}

                {existingBooking?.attendanceStatus && (
                  <View className={`px-3 py-1.5 rounded-full ${existingBooking.attendanceStatus === 'VERIFIED' ? 'bg-green-100' : 'bg-amber-100'}`}>
                    <Typography variant="caption" weight="bold" className="font-outfit-bold text-xs text-amber-900">
                      Attendance: {existingBooking.attendanceStatus === 'REVIEW_REQUIRED' ? 'Review Needed' : existingBooking.attendanceStatus}
                    </Typography>
                  </View>
                )}

                {isDisputed && (
                  <View className="px-3 py-1.5 rounded-full bg-amber-500">
                    <Typography variant="caption" weight="bold" className="font-outfit-bold text-xs text-white">
                      Under Super Admin Review
                    </Typography>
                  </View>
                )}
              </View>
            )}

            {!isCoach && !isCheckoutMode && parentAttendanceOtp && !['completed', 'cancelled', 'refunded', 'no_show'].includes(String(existingBooking?.status || status || '').toLowerCase()) && !isSessionTimeOver(existingBooking || { date: resolvedDate, time: resolvedTime }) ? (
              <View className="bg-white rounded-2xl p-5 mb-4 shadow-sm border-l-4 border-[#FF5100]">
                <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold mb-1">
                  Private Attendance OTP
                </Typography>
                <Typography variant="caption" color="muted" className="font-outfit mb-3">
                  Share this code with your coach at the session.
                </Typography>
                <View className="bg-[#FFF2EB] rounded-xl py-3.5 items-center border border-[#FFD4C2] border-dashed">
                  <Typography variant="h1" color="primary" weight="bold" className="font-outfit-bold text-3xl tracking-widest">
                    {parentAttendanceOtp}
                  </Typography>
                </View>
              </View>
            ) : null}

            <View className="bg-white rounded-2xl p-5 mb-4 shadow-sm border border-gray-50">
              <View className="flex-row items-center border-b border-gray-100 pb-4 mb-4">
                <View className="w-14 h-14 rounded-full bg-[#F5E6D3] mr-4 items-center justify-center">
                  <Typography variant="subtitle1" color="primary" weight="bold" className="font-outfit-bold">
                    {isCoach 
                      ? ((resolvedSport || 'SC').substring(0, 2).toUpperCase())
                      : ((resolvedCoachName || 'Coach').substring(0, 2).toUpperCase())}
                  </Typography>
                </View>
                <View className="flex-1">
                  <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold">
                    {isCoach 
                      ? (resolvedSessionTitle || `${resolvedSport} Coaching`)
                      : resolvedCoachName}
                  </Typography>
                  <Typography variant="body2" color="primary" weight="medium" className="mb-0.5 font-outfit-medium">
                    {isCoach ? resolvedSport : (resolvedSessionTitle || resolvedSport)}
                  </Typography>
                  <Typography variant="caption" color="text" className="font-outfit text-gray-500">
                    {resolvedLocation}{existingBooking?.courtName ? ` · ${existingBooking.courtName}` : ''}
                  </Typography>
                </View>
              </View>

              <View className="bg-blue-50/60 rounded-xl p-3 mb-3 flex-row items-start justify-between border border-blue-100">
                <View className="flex-row items-center mr-2">
                  <Ionicons name="person-circle-outline" size={20} color="#3B82F6" className="mr-2" />
                  <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold">
                    {Number(existingBooking?.participantCount || 0) > 1
                      ? `${isCoach ? 'Players' : 'Attendees'} (${existingBooking.participantCount}):`
                      : (isCoach ? 'Student / Player:' : 'Attendee:')}
                  </Typography>
                </View>
                <Typography variant="body2" color="primary" weight="bold" className="font-outfit-bold flex-1 text-right">
                  {resolvedStudentName}
                </Typography>
              </View>

              <View className="flex-row items-center mb-2">
                <Ionicons name="calendar-outline" size={16} color="#0F2C59" className="mr-3" />
                <Typography variant="body2" color="text" weight="medium" className="ml-1 font-outfit">
                  {resolvedDate}
                </Typography>
              </View>
              <View className="flex-row items-center">
                <Ionicons name="time-outline" size={16} color="#0F2C59" className="mr-3" />
                <Typography variant="body2" color="text" weight="medium" className="ml-1 font-outfit">
                  {resolvedTime}
                </Typography>
              </View>
            </View>

            <View className="bg-white rounded-2xl p-5 mb-4 shadow-sm border border-gray-50">
              {existingBooking?.priceBreakdown ? (
                <>
                  <View className="flex-row justify-between items-center mb-2">
                    <View className="flex-1 mr-2">
                      <Typography variant="body1" color="text" className="font-outfit">
                        Coaching Session Fee
                      </Typography>
                      {existingBooking?.groupPricePerPersonPaise && Number(existingBooking?.participantCount || 0) > 1 ? (
                        <Typography variant="caption" color="muted" className="font-outfit text-[11px]">
                          ₹{(existingBooking.groupPricePerPersonPaise / 100).toFixed(2)} per person × {existingBooking.participantCount}
                        </Typography>
                      ) : null}
                    </View>
                    <Typography variant="body1" color="secondary" weight="semibold" className="font-outfit-semibold">
                      ₹{(Number(existingBooking.priceBreakdown.coachingPaise || 0) / 100).toFixed(2)}
                    </Typography>
                  </View>
                  <View className="flex-row justify-between items-center mb-2">
                    <Typography variant="body2" color="muted" className="font-outfit">Convenience Fee</Typography>
                    <Typography variant="body2" color="secondary" weight="semibold" className="font-outfit-semibold">
                      ₹{(Number(existingBooking.priceBreakdown.convenienceFeePaise || 0) / 100).toFixed(2)}
                    </Typography>
                  </View>
                  <View className="flex-row justify-between items-center mb-3">
                    <Typography variant="body2" color="muted" className="font-outfit">GST on Convenience Fee</Typography>
                    <Typography variant="body2" color="secondary" weight="semibold" className="font-outfit-semibold">
                      ₹{(Number(existingBooking.priceBreakdown.platformGstPaise || 0) / 100).toFixed(2)}
                    </Typography>
                  </View>
                  <View className="flex-row justify-between items-center pt-3 border-t border-gray-100">
                    <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold">
                      Total Amount
                    </Typography>
                    <Typography variant="subtitle1" color="primary" weight="bold" className="font-outfit-bold">
                      ₹{(Number(existingBooking.priceBreakdown.totalPayablePaise ?? existingBooking.amountPaise ?? 0) / 100).toFixed(2)}
                    </Typography>
                  </View>
                </>
              ) : (
                <>
                  <View className="flex-row justify-between items-center mb-3">
                    <Typography variant="body1" color="text" className="font-outfit">
                      Coaching Session Fee
                    </Typography>
                    <Typography variant="body1" color="secondary" weight="semibold" className="font-outfit-semibold">
                      ₹{resolvedPrice}
                    </Typography>
                  </View>
                  <View className="flex-row justify-between items-center pt-3 border-t border-gray-100">
                    <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold">
                      Total Amount
                    </Typography>
                    <Typography variant="subtitle1" color="primary" weight="bold" className="font-outfit-bold">
                      ₹{resolvedPrice}
                    </Typography>
                  </View>
                </>
              )}
            </View>

            {!isCoach && swapOfferData && (() => {
              const offer = swapOfferData?.offer ?? (swapOfferData?.swapCaseId || swapOfferData?._id || swapOfferData?.id ? swapOfferData : null);
              if (!offer || (!offer.swapCaseId && !offer._id && !offer.id)) return null;
              const swapStatus = String(offer.decision || offer.decisionStatus || offer.status || 'PENDING').toUpperCase();
              const isPendingSwap = ['PENDING', 'OFFERED', 'SWAP_PENDING', 'AWAITING_DECISION'].includes(swapStatus);
              const isUnavailable = swapStatus === 'UNAVAILABLE' || Boolean(offer.invalidatedAt);
              const deadlineVal = offer.deadlineAt || offer.expiresAt;
              const expiresAtMs = deadlineVal ? new Date(deadlineVal).getTime() : null;
              const isExpired = swapStatus === 'EXPIRED' || Boolean(expiresAtMs && !Number.isNaN(expiresAtMs) && expiresAtMs < Date.now());
              const canDecide = offer.canDecide !== false && isPendingSwap && !isExpired && !isUnavailable;
              if (!isPendingSwap && !isExpired && !isUnavailable) return null;
              const swapCaseId = String(offer.swapCaseId || offer._id || offer.id);
              const replacementName =
                offer.replacementCoach?.name ||
                offer.replacementCoachName ||
                offer.coachName ||
                'Assigned Replacement Coach';

              return (
                <View className="bg-white rounded-2xl p-4 mb-4 shadow-sm border border-orange-200">
                  <View className="flex-row items-center justify-between mb-2">
                    <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold">
                      Replacement Coach Offer
                    </Typography>
                    <View className={`px-2.5 py-1 rounded-full ${isExpired || isUnavailable ? 'bg-gray-100' : 'bg-orange-50'}`}>
                      <Typography
                        variant="caption"
                        weight="bold"
                        className={`font-outfit-bold ${isExpired || isUnavailable ? 'text-gray-500' : 'text-[#FF5100]'}`}
                      >
                        {isUnavailable ? 'Unavailable' : isExpired ? 'Expired' : canDecide ? 'Action Needed' : 'Pending'}
                      </Typography>
                    </View>
                  </View>
                  <Typography variant="body2" color="secondary" className="font-outfit mb-3">
                    {isUnavailable
                      ? 'This replacement offer is no longer available. Please refresh your booking status.'
                      : isExpired
                        ? 'This replacement coach offer has expired. Refund status will update automatically.'
                        : `${replacementName} has been reserved as your replacement coach for this session.`}
                  </Typography>
                  {isUnavailable && (
                    <TouchableOpacity
                      onPress={() => {
                        refetchSwapOffer();
                        refetchBooking();
                      }}
                      className="py-2.5 rounded-xl border border-gray-300 items-center justify-center bg-white"
                    >
                      <Typography variant="body2" color="secondary" weight="bold" className="font-outfit-bold">
                        Refresh Booking
                      </Typography>
                    </TouchableOpacity>
                  )}
                  {canDecide && (
                    <View className="flex-row gap-3">
                      <TouchableOpacity
                        disabled={swapDecisionMutation.isPending}
                        onPress={() => swapDecisionMutation.mutate({ swapCaseId, decision: 'DECLINE' })}
                        className="flex-1 py-2.5 rounded-xl border border-gray-300 items-center justify-center bg-white"
                      >
                        <Typography variant="body2" color="secondary" weight="bold" className="font-outfit-bold">
                          Decline
                        </Typography>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={swapDecisionMutation.isPending}
                        onPress={() => swapDecisionMutation.mutate({ swapCaseId, decision: 'ACCEPT' })}
                        className="flex-1 py-2.5 rounded-xl items-center justify-center bg-[#FF5100]"
                      >
                        <Typography variant="body2" className="text-white font-outfit-bold" weight="bold">
                          {swapDecisionMutation.isPending ? 'Submitting...' : 'Accept'}
                        </Typography>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })()}

            {!isCoach && (() => {
              const refundInfo = swapOfferData?.refund || sessionRefundData;
              const bookingStatusUpper = String(existingBooking?.status || '').toUpperCase();
              const paymentStatusUpper = String(existingBooking?.paymentStatus || '').toUpperCase();
              const refundInfoStatus = String(refundInfo?.status || '').toUpperCase();
              const hasActiveRefundObj = Boolean(refundInfo && refundInfoStatus && refundInfoStatus !== 'NONE');
              const hasRefundState = hasActiveRefundObj || bookingStatusUpper === 'REFUND_PENDING' || bookingStatusUpper === 'REFUNDED' || paymentStatusUpper === 'REFUNDED';
              if (!hasRefundState) return null;

              const rawStatus = String(refundInfo?.status || (bookingStatusUpper === 'REFUNDED' || paymentStatusUpper === 'REFUNDED' ? 'COMPLETED' : 'PROCESSING')).toUpperCase();
              const statusLabelMap: Record<string, string> = {
                REQUESTED: 'Waiting for review',
                APPROVED: 'Approved; waiting for processing',
                PROCESSING: 'Refund processing',
                COMPLETED: 'Refund processed',
                FAILED: 'Refund needs attention',
                REJECTED: 'Refund rejected',
              };
              const statusLabel = statusLabelMap[rawStatus] || 'Refund processing';
              const isCompleted = rawStatus === 'COMPLETED';
              const needsAttention = Boolean(refundInfo?.reviewRequired) || String(refundInfo?.walletStatus || '').toUpperCase() === 'MANUAL_REVIEW' || rawStatus === 'FAILED';
              const amountInr =
                typeof refundInfo?.amountPaise === 'number'
                  ? (refundInfo.amountPaise / 100).toFixed(refundInfo.amountPaise % 100 === 0 ? 0 : 2)
                  : refundInfo?.amount ?? resolvedPrice;

              return (
                <View className="bg-white rounded-2xl p-4 mb-4 shadow-sm border border-gray-100">
                  <View className="flex-row items-center justify-between mb-1.5">
                    <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold">
                      Refund Status
                    </Typography>
                    <View className="flex-row items-center gap-1.5">
                      {needsAttention && (
                        <View className="px-2 py-1 rounded-full bg-orange-50">
                          <Typography variant="caption" weight="bold" className="font-outfit-bold text-[#FF5100]">
                            Attention Needed
                          </Typography>
                        </View>
                      )}
                      <View className={`px-2.5 py-1 rounded-full ${isCompleted ? 'bg-green-50' : rawStatus === 'FAILED' || rawStatus === 'REJECTED' ? 'bg-red-50' : 'bg-blue-50'}`}>
                        <Typography
                          variant="caption"
                          weight="bold"
                          className={`font-outfit-bold ${isCompleted ? 'text-green-700' : rawStatus === 'FAILED' || rawStatus === 'REJECTED' ? 'text-red-600' : 'text-[#0F2C59]'}`}
                        >
                          {statusLabel}
                        </Typography>
                      </View>
                    </View>
                  </View>
                  <Typography variant="body2" color="secondary" className="font-outfit">
                    {isCompleted
                      ? `₹${amountInr} has been refunded to your original payment method.`
                      : rawStatus === 'FAILED'
                        ? `₹${amountInr} refund needs staff attention. Please do not pay again.`
                        : `₹${amountInr} — ${statusLabel}. Funds return to the original payment method.`}
                  </Typography>
                  {isCompleted && refundInfo?.providerRefundId ? (
                    <Typography variant="caption" color="muted" className="font-outfit mt-1.5">
                      Reference: {String(refundInfo.providerRefundId)}
                    </Typography>
                  ) : null}
                  {refundInfo?.invoiceId ? (
                    <TouchableOpacity
                      onPress={() => handleDownloadInvoice(String(refundInfo.invoiceId))}
                      className="mt-2.5 self-start flex-row items-center bg-[#FFF0E6] px-3 py-1.5 rounded-full"
                    >
                      <Ionicons name="document-text-outline" size={14} color="#FF5100" />
                      <Typography variant="caption" weight="bold" className="font-outfit-bold text-[11px] ml-1.5" style={{ color: '#FF5100' }}>
                        View Original Invoice
                      </Typography>
                    </TouchableOpacity>
                  ) : null}
                </View>
              );
            })()}

            {!isCoach && isPaid && (
              <View className="bg-white rounded-2xl p-4 mb-4 shadow-sm border border-gray-100 flex-row justify-between items-center">
                <View className="flex-row items-center flex-1 mr-3">
                  <View className="w-10 h-10 rounded-xl bg-orange-50 items-center justify-center mr-3 border border-orange-100">
                    <Ionicons name="document-text-outline" size={20} color="#FF5100" />
                  </View>
                  <View className="flex-1">
                    <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-sm">
                      Tax Invoice
                    </Typography>
                    <Typography variant="caption" color="muted" className="font-outfit text-[11px]">
                      Session booking receipt
                    </Typography>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => handleDownloadInvoice()}
                  disabled={isDownloadingInvoice}
                  className="px-4 py-2 bg-primary rounded-xl flex-row items-center active:opacity-80"
                >
                  {isDownloadingInvoice ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="download-outline" size={16} color="#FFFFFF" className="mr-1" />
                      <Typography variant="caption" weight="bold" className="text-white font-outfit-bold">
                        Download
                      </Typography>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
      </ScrollView>

      <SessionOtpVerificationModal
        visible={showOtpVerifyModal}
        session={{
          id: id,
          studentName: resolvedStudentName,
          sport: resolvedSport,
          date: resolvedDate,
          time: resolvedTime,
          type: 'group'
        }}
        onClose={() => setShowOtpVerifyModal(false)}
        onSuccess={() => {
          setShowOtpVerifyModal(false);
          refetchBooking();
          queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
          queryClient.invalidateQueries({ queryKey: ['segmentedSessions'] });
          queryClient.invalidateQueries({ queryKey: ['coachDashboard'] });
          queryClient.invalidateQueries({ queryKey: ['bookingDetail', id] });
          router.setParams({ status: 'ongoing' });
          Alert.alert('Session Started', 'Attendance verified! Session is now active.');
        }}
      />

      <Modal visible={showDisputeModal} transparent animationType="slide" onRequestClose={() => setShowDisputeModal(false)}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View className="flex-1 bg-black/60 justify-end">
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <View className="bg-white rounded-t-3xl p-6">
                <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold mb-2">
                  Report Session Issue
                </Typography>
                <Typography variant="caption" color="muted" className="font-outfit mb-4">
                  Submit your report for review by Super Admin.
                </Typography>

                <Typography variant="caption" weight="bold" color="secondary" className="mb-2 font-outfit-bold">
                  Issue Type
                </Typography>
                <View className="flex-row gap-2 mb-4">
                  {(['COACH_ABSENCE', 'EARLY_DEPARTURE', 'OTHER'] as const).map(t => (
                    <TouchableOpacity
                      key={t}
                      onPress={() => setDisputeType(t)}
                      className={`flex-1 py-2 rounded-xl items-center border ${disputeType === t ? 'bg-[#FFECE2] border-[#FF5100]' : 'bg-gray-50 border-gray-200'}`}
                    >
                      <Typography variant="caption" weight="bold" color={disputeType === t ? 'primary' : 'muted'} className="text-[10px] font-outfit-bold">
                        {t === 'COACH_ABSENCE' ? 'Coach Absent' : t === 'EARLY_DEPARTURE' ? 'Left Early' : 'Other'}
                      </Typography>
                    </TouchableOpacity>
                  ))}
                </View>

                <Typography variant="caption" weight="bold" color="secondary" className="mb-2 font-outfit-bold">
                  Reason / Explanation (Required)
                </Typography>
                <TextInput
                  className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm min-h-[90px] mb-5 font-outfit"
                  placeholder="Explain what happened during the session..."
                  multiline
                  maxLength={2000}
                  value={disputeReason}
                  onChangeText={setDisputeReason}
                />

                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <Button title="Cancel" variant="outline" onPress={() => setShowDisputeModal(false)} />
                  </View>
                  <View className="flex-1">
                    <Button 
                      title="Submit Report" 
                      disabled={!disputeReason.trim() || disputeMutation.isPending}
                      isLoading={disputeMutation.isPending}
                      onPress={() => disputeMutation.mutate({ type: disputeType, reason: disputeReason.trim() })}
                    />
                  </View>
                </View>
              </View>
            </KeyboardAvoidingView>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <Modal visible={showCoachCancelModal} transparent animationType="slide" onRequestClose={() => setShowCoachCancelModal(false)}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View className="flex-1 bg-black/60 justify-end">
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <View className="bg-white rounded-t-3xl p-6">
                <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold mb-2">
                  Cancel Entire Group Session
                </Typography>
                <Typography variant="caption" color="muted" className="font-outfit mb-4">
                  This cancels the scheduled group and queues full refunds for eligible paid participants.
                </Typography>

                <Typography variant="caption" weight="bold" color="secondary" className="mb-2 font-outfit-bold">
                  Reason for Cancellation
                </Typography>
                <TextInput
                  className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm min-h-[80px] mb-5 font-outfit"
                  placeholder="e.g. Court unavailable or emergency..."
                  multiline
                  value={coachCancelReason}
                  onChangeText={setCoachCancelReason}
                />

                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <Button title="Keep Session" variant="outline" onPress={() => setShowCoachCancelModal(false)} />
                  </View>
                  <View className="flex-1">
                    <Button 
                      title="Confirm Cancel" 
                      variant="primary"
                      disabled={!coachCancelReason.trim() || coachCancelMutation.isPending}
                      isLoading={coachCancelMutation.isPending}
                      onPress={() => coachCancelMutation.mutate(coachCancelReason.trim())}
                    />
                  </View>
                </View>
              </View>
            </KeyboardAvoidingView>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <Modal visible={showNoPlayersModal} transparent animationType="slide" onRequestClose={() => setShowNoPlayersModal(false)}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View className="flex-1 bg-black/60 justify-end">
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <View className="bg-white rounded-t-3xl p-6">
                <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold mb-2">
                  Report No Players Arrived
                </Typography>
                <Typography variant="caption" color="muted" className="font-outfit mb-4">
                  Submit this attendance report after scheduled end time if no players arrived and no OTP was provided.
                </Typography>

                <TextInput
                  className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm min-h-[80px] mb-5 font-outfit"
                  placeholder="Note regarding player absence..."
                  value={noPlayersReason}
                  onChangeText={setNoPlayersReason}
                />

                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <Button title="Back" variant="outline" onPress={() => setShowNoPlayersModal(false)} />
                  </View>
                  <View className="flex-1">
                    <Button 
                      title="Submit Report" 
                      disabled={!noPlayersReason.trim() || coachNoPlayersMutation.isPending}
                      isLoading={coachNoPlayersMutation.isPending}
                      onPress={() => coachNoPlayersMutation.mutate(noPlayersReason.trim())}
                    />
                  </View>
                </View>
              </View>
            </KeyboardAvoidingView>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <View className="p-4 bg-white border-t border-gray-100" style={{ paddingBottom: Math.max(insets.bottom + 16, 28) }}>
        {isCoach ? (
          (isSessionTimeOver(existingBooking || { date, time, startTime: time }) || statusParam === 'completed') ? (
            <View className="bg-emerald-50 border border-emerald-200 py-3.5 px-4 rounded-xl items-center flex-row justify-center">
              <Ionicons name="checkmark-circle" size={20} color="#047857" className="mr-2" />
              <Typography variant="subtitle2" className="text-emerald-800 font-bold font-outfit-bold">
                Session Completed
              </Typography>
            </View>
          ) : isSessionActuallyStarted(existingBooking || { id, status: statusParam }) ? (
            <Button 
              title="End / Complete Session" 
              onPress={() => endSessionMutation.mutate()}
              isLoading={endSessionMutation.isPending}
              variant="primary"
            />
          ) : (statusParam === 'confirmed' || statusParam === 'accepted' || statusParam === 'upcoming' || statusParam === 'ongoing') ? (
            <View className="gap-2">
              <Button 
                title="Verify OTP & Start Session" 
                onPress={() => setShowOtpVerifyModal(true)}
                variant="primary"
              />
              <View className="flex-row gap-2 mt-1">
                <View className="flex-1">
                  <Button 
                    title="Cancel Group" 
                    variant="outline"
                    onPress={() => setShowCoachCancelModal(true)}
                  />
                </View>
                <View className="flex-1">
                  <Button 
                    title="No Players" 
                    variant="outline"
                    onPress={() => setShowNoPlayersModal(true)}
                  />
                </View>
              </View>
            </View>
          ) : statusParam === 'cancelled' ? (
            <View className="bg-red-50 border border-red-200 py-3.5 px-4 rounded-xl items-center flex-row justify-center">
              <Ionicons name="close-circle" size={20} color="#B91C1C" className="mr-2" />
              <Typography variant="subtitle2" className="text-red-800 font-bold font-outfit-bold">
                Session Cancelled
              </Typography>
            </View>
          ) : null
        ) : isCheckoutMode ? (
          <Button 
            title={`Proceed To Pay (₹${resolvedPrice})`}
            onPress={() => router.push({
              pathname: '/payment',
              params: {
                slotId,
                childId: childId || '',
                childIds: childIds || '',
                attendeeCount: attendeeCount || '1',
                coachId: coachId || '',
                studentName: resolvedStudentName,
                date: resolvedDate,
                time: resolvedTime,
                price: resolvedPrice.toString(),
                totalAmount: resolvedPrice.toString(),
                coachName: resolvedCoachName || 'Coach',
                coachSport: resolvedSport
              }
            })}
          />
        ) : isPaid ? (
          <View className="gap-2.5">
            {(statusParam === 'completed' || String(existingBooking?.status || '').toLowerCase() === 'completed') && (
              <TouchableOpacity
                onPress={() => router.push({
                  pathname: '/review-player',
                  params: {
                    bookingId: id,
                    coachId: existingBooking?.coach?._id || existingBooking?.coachId || existingBooking?.coach?.id || coachId,
                    coachName: resolvedCoachName,
                    dateDisplay: resolvedDate,
                    sport: resolvedSport,
                    type: 'coach'
                  }
                })}
                className="w-full py-3.5 bg-amber-500 rounded-xl flex-row items-center justify-center shadow-xs active:opacity-80"
              >
                <Ionicons name="star" size={17} color="#FFFFFF" className="mr-2" />
                <Typography variant="subtitle2" className="text-white font-bold font-outfit-bold text-sm">
                  Rate & Review Coach
                </Typography>
              </TouchableOpacity>
            )}

            {!isDisputed ? (
              <Button 
                title="Report Session Issue" 
                variant="outline"
                onPress={() => setShowDisputeModal(true)}
              />
            ) : (
              <View className="bg-amber-50 border border-amber-300 py-3 px-4 rounded-xl items-center flex-row justify-center">
                <Ionicons name="shield-checkmark-outline" size={18} color="#B45309" className="mr-2" />
                <Typography variant="caption" className="text-amber-800 font-bold font-outfit-bold">
                  Under Super Admin Review
                </Typography>
              </View>
            )}
          </View>
        ) : (statusParam === 'requested' || statusParam === 'pending') ? (
          <Button 
            title="Cancel Booking Request" 
            variant="outline"
            onPress={() => cancelUnpaidBookingMutation.mutate('User cancelled unpaid request')}
            isLoading={cancelUnpaidBookingMutation.isPending}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}
