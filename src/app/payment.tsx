import React, { useState, useRef } from 'react';
import { View, ScrollView, TouchableOpacity, Modal, ActivityIndicator, AppState } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, TextInput } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { api, RAZORPAY_KEY_ID } from '@/services/api';
import { queryClient } from '@/services/queryClient';
import { useAuthStore, showThemedModal } from '@/store';
import { getFriendlyApiErrorMessage } from '@/utils/apiErrors';
import { inferIndianStateCode } from '@/utils/customerCommunities';
import { calculateDistanceKm } from '@/utils/customerCommunities';

export default function PaymentScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuthStore();
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'standard' | 'upi_id' | 'qr'>('standard');
  const [upiId, setUpiId] = useState('');
  const [upiError, setUpiError] = useState<string | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState(true);
  const [idempotencyKey] = useState(() => `ord_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);
  const [holdInfo, setHoldInfo] = useState<{ holdId?: string; orderId?: string; status?: string; expiresAt?: string } | null>(null);
  const [holdSecondsLeft, setHoldSecondsLeft] = useState<number | null>(null);
  const payInFlightRef = useRef(false);

  const recoverOrderAttempt = async (orderOrHoldId: string) => {
    try {
      const res = await api.get(`/v2/bookings/orders/${encodeURIComponent(orderOrHoldId)}`);
      const orderData = res.data?.data || res.data;
      if (!orderData) return null;
      setHoldInfo((prev) => ({
        ...prev,
        holdId: orderData.holdId || prev?.holdId,
        orderId: orderData.orderId || prev?.orderId,
        status: orderData.status || prev?.status,
        expiresAt: orderData.expiresAt || prev?.expiresAt,
      }));
      if (orderData.status === 'CONFIRMED' && orderData.bookingId) {
        setIsRazorpayModalVisible(false);
        router.push({
          pathname: '/booking-confirmed',
          params: {
            bookingId: orderData.bookingId,
            coachName: coachName || 'Coach',
            studentName: studentName || 'Attendee',
            sport: coachSport || 'Sports',
            sessionTitle: sessionTitle || `${coachSport || 'Sports'} Coaching`,
            date: date || 'Scheduled Date',
            time: time || 'Time TBD',
            location: location || '',
            venueName: venueName || '',
            courtName: courtName || '',
            amount: computedTotal.toString(),
          }
        });
        return orderData;
      }
      if (orderData.status === 'RECONCILIATION_REQUIRED') {
        setIsRazorpayModalVisible(false);
        showThemedModal({
          title: 'Payment Under Review',
          message: `Your payment is being reconciled automatically. Reference: ${orderData.orderId || orderOrHoldId}`,
          variant: 'warning',
          iconName: 'time-outline',
          confirmText: 'OK'
        });
      }
      return orderData;
    } catch {
      return null;
    }
  };

  React.useEffect(() => {
    if (user?.role === 'coach') {
      router.replace('/(coach)/(coach-tabs)/coach-dashboard');
    }
  }, [user, router]);

  const [isRazorpayModalVisible, setIsRazorpayModalVisible] = useState(false);
  const [razorpayOrder, setRazorpayOrder] = useState<{
    orderId: string;
    amount: number;
    keyId: string;
    currency?: string;
  } | null>(null);

  const { 
    slotId, 
    occurrenceId,
    courtId,
    courtName,
    participantId,
    lat,
    lng,
    childId, 
    childIds,
    includeSelf,
    attendeeCount,
    coachId, 
    studentName, 
    date, 
    time, 
    price, 
    coachName, 
    coachSport,
    sessionTitle,
    location,
    totalAmount,
    venueId,
    venueConfirmed,
    venueName,
    venueCity,
    coachExperience,
    coachRating,
    coachReviews,
    unitPrice,
    sessionType,
    savedCommunityId,
    rawStartTime,
    coachBaseLat,
    coachBaseLng,
    communityName,
    communityAddress,
    communityCity,
    communityContact,
    communityBlockTower,
    communityLandmark,
    communityInstructions,
  } = useLocalSearchParams<{ 
    slotId?: string; 
    occurrenceId?: string;
    courtId?: string;
    courtName?: string;
    venueId?: string;
    venueConfirmed?: string;
    participantId?: string;
    lat?: string;
    lng?: string;
    savedCommunityId?: string;
    rawStartTime?: string;
    coachBaseLat?: string;
    coachBaseLng?: string;
    communityName?: string;
    communityAddress?: string;
    communityCity?: string;
    communityContact?: string;
    communityBlockTower?: string;
    communityLandmark?: string;
    communityInstructions?: string;
    childId?: string; 
    childIds?: string;
    includeSelf?: string;
    attendeeCount?: string;
    coachId?: string;
    studentName?: string;
    date?: string;
    time?: string;
    price?: string;
    coachName?: string;
    coachSport?: string;
    sessionTitle?: string;
    location?: string;
    totalAmount?: string;
    venueName?: string;
    venueCity?: string;
    coachExperience?: string;
    coachRating?: string;
    coachReviews?: string;
    unitPrice?: string;
    sessionType?: string;
  }>();

  const [isVenueConfirmed, setIsVenueConfirmed] = useState(true);
  const hasValidVenue = true;

  const [v3Quote, setV3Quote] = useState<{
    quoteToken: string;
    coachingPaise: number;
    convenienceFeePaise: number;
    platformGstPaise: number;
    totalPayablePaise: number;
    quoteExpiresAt?: string;
  } | null>(null);
  const [v3Quotes, setV3Quotes] = useState<Array<{
    participantId?: string;
    quoteToken: string;
    coachingPaise: number;
    convenienceFeePaise: number;
    platformGstPaise: number;
    totalPayablePaise: number;
    quoteExpiresAt?: string;
  }>>([]);
  const activeQuoteIdxRef = React.useRef<number>(0);
  const confirmedBookingIdsRef = React.useRef<string[]>([]);
  const [directCheckoutUnavailableMsg, setDirectCheckoutUnavailableMsg] = useState<string | null>(null);

  const targetParticipants = React.useMemo(() => {
    const list: Array<{ participantId?: string; label: string }> = [];
    if (includeSelf === 'true') {
      list.push({ label: 'Myself' });
    }
    const childList = childIds ? childIds.split(',').filter(Boolean) : [];
    for (const cid of childList) {
      list.push({ participantId: cid, label: 'Child' });
    }
    if (list.length === 0) {
      list.push({ participantId: childId || undefined, label: studentName || 'Player' });
    }
    return list;
  }, [includeSelf, childIds, childId, studentName]);

  const initialPinMatch = String(location || '').match(/\b\d{6}\b/);
  const [billingAddr, setBillingAddr] = useState<string>(String(location || venueName || '12 Main Road').trim());
  const [billingCity, setBillingCity] = useState<string>(String(venueCity || 'Hyderabad').trim());
  const [billingStateCode, setBillingStateCode] = useState<string>(inferIndianStateCode(venueCity || location));
  const [billingPin, setBillingPin] = useState<string>(initialPinMatch ? initialPinMatch[0] : '500001');

  React.useEffect(() => {
    if (!savedCommunityId || savedCommunityId.startsWith('comm_') || !coachId || !rawStartTime || occurrenceId || !lat || !lng) {
      return;
    }
    if (!billingAddr.trim() || !billingCity.trim() || !/^\d{2}$/.test(billingStateCode.trim()) || !/^\d{6}$/.test(billingPin.trim())) {
      return;
    }
    let mounted = true;
    (async () => {
      try {
        const quoteResults = await Promise.all(
          targetParticipants.map(async (tp) => {
            const res = await api.post('/v3/bookings/quote', {
              coachId,
              savedCommunityId,
              ...(tp.participantId ? { participantId: tp.participantId } : {}),
              sport: coachSport || 'Badminton',
              date,
              startTime: rawStartTime,
              lat: Number(lat),
              lng: Number(lng),
              billingPurpose: 'PERSONAL',
              billingAddress: {
                address: billingAddr.trim(),
                city: billingCity.trim(),
                stateCode: billingStateCode.trim(),
                postalCode: billingPin.trim(),
              },
            });
            const d = res.data?.data || res.data;
            const pb = d?.priceBreakdown || d || {};
            if (!d?.quoteToken) throw new Error('Quote token missing');
            return {
              participantId: tp.participantId,
              quoteToken: d.quoteToken,
              coachingPaise: Number(pb.coachingPaise ?? d.coachingPaise ?? 0),
              convenienceFeePaise: Number(pb.convenienceFeePaise ?? d.convenienceFeePaise ?? 0),
              platformGstPaise: Number(pb.platformGstPaise ?? d.platformGstPaise ?? 0),
              totalPayablePaise: Number(pb.totalPayablePaise ?? d.totalPayablePaise ?? d.amountPaise ?? 0),
              quoteExpiresAt: d.quoteExpiresAt,
            };
          })
        );
        if (mounted && quoteResults.length > 0) {
          setV3Quotes(quoteResults);
          setV3Quote({
            quoteToken: quoteResults[0].quoteToken,
            coachingPaise: quoteResults.reduce((s, q) => s + q.coachingPaise, 0),
            convenienceFeePaise: quoteResults.reduce((s, q) => s + q.convenienceFeePaise, 0),
            platformGstPaise: quoteResults.reduce((s, q) => s + q.platformGstPaise, 0),
            totalPayablePaise: quoteResults.reduce((s, q) => s + q.totalPayablePaise, 0),
            quoteExpiresAt: quoteResults[0].quoteExpiresAt,
          });
          setDirectCheckoutUnavailableMsg(null);
        }
      } catch (err: any) {
        if (!mounted) return;
        const status = err?.response?.status;
        const code = err?.response?.data?.code || err?.response?.data?.errorCode || '';
        if (status === 503 || code === 'DIRECT_CHECKOUT_SANDBOX_ONLY' || code === 'DIRECT_SERVICING_DISABLED') {
          setDirectCheckoutUnavailableMsg("Online coaching payments aren't available yet.");
        } else if (code === 'DIRECT_LIVE_INTAKE_RESTRICTED' || code === 'DIRECT_FACILITY_LOCATION_INVALID' || code === 'DIRECT_COMMUNITY_OUTSIDE_RADIUS' || code === 'COACHING_SLOT_UNAVAILABLE') {
          setDirectCheckoutUnavailableMsg(getFriendlyApiErrorMessage(err, 'Unable to prepare quote for this selection.'));
        }
      }
    })();
    return () => { mounted = false; };
  }, [savedCommunityId, coachId, rawStartTime, occurrenceId, lat, lng, targetParticipants, coachSport, date, billingAddr, billingCity, billingStateCode, billingPin]);

  React.useEffect(() => {
    if (!occurrenceId || (!holdInfo?.orderId && !holdInfo?.holdId)) return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const lookupId = holdInfo.orderId || holdInfo.holdId;
        if (lookupId) {
          recoverOrderAttempt(lookupId).catch(() => {});
        }
      }
    });
    return () => sub.remove();
  }, [occurrenceId, holdInfo?.orderId, holdInfo?.holdId]);

  React.useEffect(() => {
    if (!holdInfo?.expiresAt) {
      setHoldSecondsLeft(null);
      return;
    }
    const updateTimer = () => {
      const diff = Math.max(0, Math.floor((new Date(holdInfo.expiresAt!).getTime() - Date.now()) / 1000));
      setHoldSecondsLeft(diff);
    };
    updateTimer();
    const t = setInterval(updateTimer, 1000);
    return () => clearInterval(t);
  }, [holdInfo?.expiresAt]);

  const parsedAttendees = Math.max(Number(attendeeCount || 1), 1);
  const parsedUnitPrice = Number(unitPrice || price || 0);
  const sessionFee = Number(totalAmount || (parsedUnitPrice * parsedAttendees) || 0);
  const computedTotal = v3Quote?.totalPayablePaise
    ? Math.round(v3Quote.totalPayablePaise / 100)
    : sessionFee;

  const handlePayment = async () => {
    if (payInFlightRef.current) return;
    if (lat && lng && coachBaseLat && coachBaseLng) {
      const distKm = calculateDistanceKm(
        Number(coachBaseLat),
        Number(coachBaseLng),
        Number(lat),
        Number(lng)
      );
      if (!Number.isNaN(distKm) && distKm > 5) {
        showThemedModal({
          title: 'Coach Unavailable',
          message: 'This Coach is unavailable at the selected community location. Please select another Coach.',
          variant: 'danger',
          iconName: 'location-outline',
          confirmText: 'OK'
        });
        return;
      }
    }
    if (!slotId && !occurrenceId) {
      showThemedModal({
        title: 'Slot Error',
        message: 'Invalid slot information. Please re-select your slot to continue.',
        variant: 'danger',
        iconName: 'alert-circle-outline',
        confirmText: 'Go Back'
      });
      return;
    }

    if (selectedPaymentMethod === 'upi_id') {
      const cleanUpi = upiId.trim();
      if (!cleanUpi) {
        setUpiError('Please enter your UPI ID');
        return;
      }
      if (!cleanUpi.includes('@') || cleanUpi.indexOf('@') === 0 || cleanUpi.indexOf('@') === cleanUpi.length - 1) {
        setUpiError('Please enter a valid UPI ID (e.g. name@okhdfcbank or 9876543210@paytm)');
        return;
      }
      if (/\s/.test(cleanUpi)) {
        setUpiError('UPI ID cannot contain spaces');
        return;
      }
    }

    payInFlightRef.current = true;
    setIsProcessing(true);

    try {
      // If an unexpired Razorpay order was already created for this exact attempt (e.g. user cancelled and tapped Pay again), reopen it
      if (razorpayOrder?.orderId && (!holdInfo?.expiresAt || new Date(holdInfo.expiresAt).getTime() > Date.now())) {
        setIsRazorpayModalVisible(true);
        setIsProcessing(false);
        payInFlightRef.current = false;
        return;
      }

      if (v3Quotes.length > 0 && savedCommunityId && coachId && rawStartTime) {
        activeQuoteIdxRef.current = 0;
        confirmedBookingIdsRef.current = [];
        const currentQ = v3Quotes[0];
        const v3OrderRes = await api.post('/v3/bookings/orders', {
          coachId,
          savedCommunityId,
          ...(currentQ.participantId ? { participantId: currentQ.participantId } : {}),
          sport: coachSport || 'Badminton',
          date,
          startTime: rawStartTime,
          lat: Number(lat),
          lng: Number(lng),
          billingPurpose: 'PERSONAL',
          billingAddress: {
            address: billingAddr.trim(),
            city: billingCity.trim(),
            stateCode: billingStateCode.trim(),
            postalCode: billingPin.trim(),
          },
          quoteToken: currentQ.quoteToken,
          facilityConfirmed: true,
          idempotencyKey: v3Quotes.length > 1 ? `${idempotencyKey}_p0` : idempotencyKey,
        });
        const v3Data = v3OrderRes.data?.data || v3OrderRes.data;
        setHoldInfo({
          holdId: v3Data.reservationId || v3Data.holdId,
          orderId: v3Data.orderId,
          status: v3Data.status,
          expiresAt: v3Data.expiresAt,
        });
        if (v3Data.status === 'CONFIRMED' && v3Data.bookingId) {
          confirmedBookingIdsRef.current.push(v3Data.bookingId);
          setIsProcessing(false);
          payInFlightRef.current = false;
          router.push({
            pathname: '/booking-confirmed',
            params: {
              bookingId: v3Data.bookingId,
              coachName: coachName || 'Coach',
              studentName: studentName || 'Attendee',
              sport: coachSport || 'Sports',
              sessionTitle: sessionTitle || `${coachSport || 'Sports'} Coaching`,
              date: date || 'Scheduled Date',
              time: time || 'Time TBD',
              location: location || '',
              venueName: venueName || '',
              amount: String(v3Data.amountPaise ? Math.round(v3Data.amountPaise / 100) : computedTotal),
            }
          });
          return;
        }
        setRazorpayOrder({
          orderId: v3Data.orderId,
          amount: v3Data.amountPaise || currentQ.totalPayablePaise,
          keyId: v3Data.gatewayKeyId || RAZORPAY_KEY_ID,
          currency: v3Data.currency || 'INR',
        });
        setIsRazorpayModalVisible(true);
        setIsProcessing(false);
        payInFlightRef.current = false;
        return;
      }

      if (occurrenceId) {
        if (holdInfo?.orderId) {
          try {
            const checkRes = await api.get(`/v2/bookings/orders/${holdInfo.orderId}`);
            const checkData = checkRes.data?.data || checkRes.data;
            if (checkData?.status === 'CONFIRMED' && checkData?.bookingId) {
              setIsProcessing(false);
              router.push({
                pathname: '/booking-confirmed',
                params: {
                  bookingId: checkData.bookingId,
                  coachName: coachName || 'Coach',
                  studentName: studentName || 'Attendee',
                  sport: coachSport || 'Sports',
                  sessionTitle: sessionTitle || `${coachSport || 'Sports'} Coaching`,
                  date: date || 'Scheduled Date',
                  time: time || 'Time TBD',
                  location: location || '',
                  venueName: venueName || '',
                  courtName: courtName || '',
                  amount: computedTotal.toString(),
                }
              });
              return;
            }
          } catch (_) {}
        }

        const v2OrderPayload: any = {
          occurrenceId,
          ...(courtId ? { courtId } : {}),
          coachId: coachId || '',
          participantId: participantId || childId || user?.id || '',
          idempotencyKey,
        };
        if (lat && lng) {
          v2OrderPayload.lat = Number(lat);
          v2OrderPayload.lng = Number(lng);
        }

        const orderRes = await api.post('/v2/bookings/orders', v2OrderPayload);
        const orderData = orderRes.data?.data || orderRes.data;
        setHoldInfo({
          holdId: orderData.holdId,
          orderId: orderData.orderId,
          status: orderData.status,
          expiresAt: orderData.expiresAt,
        });

        if (orderData?.payable === false) {
          setIsProcessing(false);
          if (orderData?.bookingId) {
            router.push({
              pathname: '/booking-confirmed',
              params: {
                bookingId: orderData.bookingId,
                coachName: coachName || 'Coach',
                studentName: studentName || 'Attendee',
                sport: coachSport || 'Sports',
                sessionTitle: sessionTitle || `${coachSport || 'Sports'} Coaching`,
                date: date || 'Scheduled Date',
                time: time || 'Time TBD',
                location: location || '',
                venueName: venueName || '',
                courtName: courtName || '',
                amount: computedTotal.toString(),
              }
            });
          } else {
            showThemedModal({
              title: 'Reservation Status',
              message: orderData?.message || 'This reservation is currently pending confirmation.',
              variant: 'primary',
              iconName: 'time-outline',
              confirmText: 'OK'
            });
          }
          return;
        }

        setRazorpayOrder({
          orderId: orderData.orderId,
          amount: orderData.amountPaise || Math.round(computedTotal * 100),
          keyId: orderData.gatewayKeyId || RAZORPAY_KEY_ID,
          currency: orderData.currency || 'INR',
        });
        setIsRazorpayModalVisible(true);
        setIsProcessing(false);
        payInFlightRef.current = false;
        return;
      }
      // If we reach here without a v3 quoteToken (e.g. quote failed or servicing is disabled),
      // try obtaining a fresh Direct Coaching v3 quote rather than calling the retired /bookings/create-order route.
      if (directCheckoutUnavailableMsg) {
        setIsProcessing(false);
        payInFlightRef.current = false;
        showThemedModal({
          title: 'Online Payment Unavailable',
          message: directCheckoutUnavailableMsg,
          variant: 'warning',
          iconName: 'information-circle-outline',
          confirmText: 'OK',
        });
        return;
      }

      if (!savedCommunityId || savedCommunityId.startsWith('comm_') || !coachId || !rawStartTime || !lat || !lng) {
        setIsProcessing(false);
        payInFlightRef.current = false;
        showThemedModal({
          title: 'Booking Details Incomplete',
          message: 'Please select a saved community venue and valid time slot before proceeding to payment.',
          variant: 'warning',
          iconName: 'alert-circle-outline',
          confirmText: 'OK',
        });
        return;
      }

      if (!billingAddr.trim() || !billingCity.trim() || !/^\d{2}$/.test(billingStateCode.trim()) || !/^\d{6}$/.test(billingPin.trim())) {
        setIsProcessing(false);
        payInFlightRef.current = false;
        showThemedModal({
          title: 'Billing Address Required',
          message: 'Please enter a valid billing address, city, 2-digit state code, and 6-digit PIN code.',
          variant: 'warning',
          iconName: 'alert-circle-outline',
          confirmText: 'OK',
        });
        return;
      }

      const freshQuoteRes = await api.post('/v3/bookings/quote', {
        coachId,
        savedCommunityId,
        ...(childId ? { participantId: childId } : {}),
        sport: coachSport || 'Badminton',
        date,
        startTime: rawStartTime,
        lat: Number(lat),
        lng: Number(lng),
        billingPurpose: 'PERSONAL',
        billingAddress: {
          address: billingAddr.trim(),
          city: billingCity.trim(),
          stateCode: billingStateCode.trim(),
          postalCode: billingPin.trim(),
        },
      });
      const fq = freshQuoteRes.data?.data || freshQuoteRes.data;
      const fqPb = fq?.priceBreakdown || fq || {};
      if (!fq?.quoteToken) {
        throw new Error('Unable to prepare booking quote. Please try again.');
      }
      setV3Quote({
        quoteToken: fq.quoteToken,
        coachingPaise: Number(fqPb.coachingPaise ?? fq.coachingPaise ?? 0),
        convenienceFeePaise: Number(fqPb.convenienceFeePaise ?? fq.convenienceFeePaise ?? 0),
        platformGstPaise: Number(fqPb.platformGstPaise ?? fq.platformGstPaise ?? 0),
        totalPayablePaise: Number(fqPb.totalPayablePaise ?? fq.totalPayablePaise ?? fq.amountPaise ?? 0),
        quoteExpiresAt: fq.quoteExpiresAt,
      });

      const v3OrderRes = await api.post('/v3/bookings/orders', {
        coachId,
        savedCommunityId,
        ...(childId ? { participantId: childId } : {}),
        sport: coachSport || 'Badminton',
        date,
        startTime: rawStartTime,
        lat: Number(lat),
        lng: Number(lng),
        billingPurpose: 'PERSONAL',
        billingAddress: {
          address: billingAddr.trim(),
          city: billingCity.trim(),
          stateCode: billingStateCode.trim(),
          postalCode: billingPin.trim(),
        },
        quoteToken: fq.quoteToken,
        facilityConfirmed: true,
        idempotencyKey,
      });
      const orderData = v3OrderRes.data?.data || v3OrderRes.data;
      setHoldInfo({
        holdId: orderData.reservationId || orderData.holdId,
        orderId: orderData.orderId,
        status: orderData.status,
        expiresAt: orderData.expiresAt,
      });
      if (orderData.status === 'CONFIRMED' && orderData.bookingId) {
        setIsProcessing(false);
        payInFlightRef.current = false;
        router.push({
          pathname: '/booking-confirmed',
          params: {
            bookingId: orderData.bookingId,
            coachName: coachName || 'Coach',
            studentName: studentName || 'Attendee',
            sport: coachSport || 'Sports',
            sessionTitle: sessionTitle || `${coachSport || 'Sports'} Coaching`,
            date: date || 'Scheduled Date',
            time: time || 'Time TBD',
            location: location || '',
            venueName: venueName || '',
            amount: String(orderData.amountPaise ? Math.round(orderData.amountPaise / 100) : computedTotal),
          }
        });
        return;
      }

      const orderId = orderData.orderId || orderData.id || `order_${Date.now()}`;
      const amountPaise = orderData.amountPaise || fqPb.totalPayablePaise || Math.round(computedTotal * 100);
      const keyId = orderData.gatewayKeyId || orderData.keyId || RAZORPAY_KEY_ID;
      const currency = orderData.currency || 'INR';

      setRazorpayOrder({
        orderId,
        amount: amountPaise,
        keyId,
        currency
      });
      setIsRazorpayModalVisible(true);
      setIsProcessing(false);
      payInFlightRef.current = false;
    } catch (err: any) {
      payInFlightRef.current = false;
      setIsProcessing(false);
      const requestId = err?.response?.headers?.['x-request-id'] || err?.response?.headers?.['X-Request-ID'];
      console.warn('Payment order initialization failed:', {
        status: err?.response?.status,
        code: err?.response?.data?.code,
        requestId,
      });
      const serverMsg = getFriendlyApiErrorMessage(err, 'Could not initialize payment order. Please try again.');
      showThemedModal({
        title: 'Payment Order Error',
        message: serverMsg,
        variant: 'danger',
        iconName: 'alert-circle-outline',
        confirmText: 'Try Again'
      });
    }
  };

  const handleRazorpayMessage = async (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);

      if (data.status === 'success') {
        setIsRazorpayModalVisible(false);
        setIsProcessing(true);

        if (v3Quote?.quoteToken) {
          const v3VerifyRes = await api.post('/v3/bookings/verify-payment', {
            razorpay_order_id: data.razorpay_order_id || razorpayOrder?.orderId,
            razorpay_payment_id: data.razorpay_payment_id,
            razorpay_signature: data.razorpay_signature,
          });
          const v3Data = v3VerifyRes.data?.data || v3VerifyRes.data;
          const resolvedBookingId = v3Data?.bookingId || v3Data?._id || v3Data?.id || '';
          if (resolvedBookingId) {
            confirmedBookingIdsRef.current.push(resolvedBookingId);
          }

          const nextIdx = activeQuoteIdxRef.current + 1;
          if (nextIdx < v3Quotes.length) {
            activeQuoteIdxRef.current = nextIdx;
            const nextQ = v3Quotes[nextIdx];
            const nextOrderRes = await api.post('/v3/bookings/orders', {
              coachId,
              savedCommunityId,
              ...(nextQ.participantId ? { participantId: nextQ.participantId } : {}),
              sport: coachSport || 'Badminton',
              date,
              startTime: rawStartTime,
              lat: Number(lat),
              lng: Number(lng),
              billingPurpose: 'PERSONAL',
              billingAddress: {
                address: billingAddr.trim(),
                city: billingCity.trim(),
                stateCode: billingStateCode.trim(),
                postalCode: billingPin.trim(),
              },
              quoteToken: nextQ.quoteToken,
              facilityConfirmed: true,
              idempotencyKey: `${idempotencyKey}_p${nextIdx}`,
            });
            const nextOrderData = nextOrderRes.data?.data || nextOrderRes.data;
            setHoldInfo({
              holdId: nextOrderData.reservationId || nextOrderData.holdId,
              orderId: nextOrderData.orderId,
              status: nextOrderData.status,
              expiresAt: nextOrderData.expiresAt,
            });
            setRazorpayOrder({
              orderId: nextOrderData.orderId,
              amount: nextOrderData.amountPaise || nextQ.totalPayablePaise,
              keyId: nextOrderData.gatewayKeyId || RAZORPAY_KEY_ID,
              currency: nextOrderData.currency || 'INR',
            });
            setIsProcessing(false);
            setIsRazorpayModalVisible(true);
            payInFlightRef.current = false;
            return;
          }

          queryClient.invalidateQueries({ queryKey: ['myBookings'] });
          queryClient.invalidateQueries({ queryKey: ['playerBookings'] });
          queryClient.invalidateQueries({ queryKey: ['parentBookings'] });
          queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
          setIsProcessing(false);
          payInFlightRef.current = false;
          router.push({
            pathname: '/booking-confirmed',
            params: {
              bookingId: confirmedBookingIdsRef.current[0] || resolvedBookingId,
              coachName: coachName || 'Coach',
              studentName: studentName || 'Attendee',
              sport: coachSport || 'Sports',
              sessionTitle: sessionTitle || `${coachSport || 'Sports'} Coaching`,
              date: date || 'Scheduled Date',
              time: time || 'Time TBD',
              location: location || '',
              venueName: venueName || '',
              amount: computedTotal.toString(),
              txnId: data.razorpay_payment_id,
            }
          });
          return;
        }

        if (occurrenceId) {
          const v2VerifyRes = await api.post('/v2/bookings/verify-payment', {
            razorpay_order_id: data.razorpay_order_id || razorpayOrder?.orderId,
            razorpay_payment_id: data.razorpay_payment_id,
            razorpay_signature: data.razorpay_signature,
          });
          let v2Data = v2VerifyRes.data?.data || v2VerifyRes.data;
          let resolvedBookingId = v2Data?.bookingId || v2Data?._id || v2Data?.id || '';

          if (!resolvedBookingId && (razorpayOrder?.orderId || holdInfo?.orderId)) {
            try {
              const recRes = await api.get(`/v2/bookings/orders/${razorpayOrder?.orderId || holdInfo?.orderId}`);
              const recData = recRes.data?.data || recRes.data;
              resolvedBookingId = recData?.bookingId || recData?._id || '';
            } catch (_) {}
          }

          queryClient.invalidateQueries({ queryKey: ['myBookings'] });
          queryClient.invalidateQueries({ queryKey: ['playerBookings'] });
          queryClient.invalidateQueries({ queryKey: ['parentBookings'] });
          queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
          queryClient.invalidateQueries({ queryKey: ['venueSlotsV2'] });
          setIsProcessing(false);

          router.push({
            pathname: '/booking-confirmed',
            params: {
              bookingId: resolvedBookingId,
              coachName: coachName || 'Coach',
              studentName: studentName || 'Attendee',
              sport: coachSport || 'Sports',
              sessionTitle: sessionTitle || `${coachSport || 'Sports'} Coaching`,
              date: date || 'Scheduled Date',
              time: time || 'Time TBD',
              location: location || '',
              venueName: venueName || '',
              courtName: courtName || '',
              amount: computedTotal.toString(),
              txnId: data.razorpay_payment_id
            }
          });
          return;
        }

        const verifyPayload: any = {
          slotId: slotId,
          paymentOrderId: data.razorpay_order_id || razorpayOrder?.orderId,
          paymentTransactionId: data.razorpay_payment_id,
          paymentSignature: data.razorpay_signature,
          amount: computedTotal
        };
        if (childId) {
          verifyPayload.childId = childId;
        }
        if (childIds) {
          verifyPayload.childIds = childIds.split(',').filter(Boolean);
        }
        if (studentName) {
          verifyPayload.studentName = studentName;
        }

        const verifyRes = await api.post('/bookings/verify-payment', verifyPayload);
        const bookingData = verifyRes.data?.data || verifyRes.data;
        const bookingId = bookingData?._id || bookingData?.id || '';
        const attendanceOtp = bookingData?.attendanceOtp ? String(bookingData.attendanceOtp) : '';

        queryClient.invalidateQueries({ queryKey: ['myBookings'] });
        queryClient.invalidateQueries({ queryKey: ['playerBookings'] });
        queryClient.invalidateQueries({ queryKey: ['parentBookings'] });
        queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
        queryClient.invalidateQueries({ queryKey: ['slots'] });

        setIsProcessing(false);
        router.push({
          pathname: '/booking-confirmed',
          params: {
            bookingId,
            attendanceOtp,
            coachName: coachName || 'Coach',
            studentName: studentName || 'Attendee',
            sport: coachSport || 'Sports',
            sessionTitle: sessionTitle || `${coachSport || 'Sports'} Coaching`,
            date: date || 'Scheduled Date',
            time: time || 'Time TBD',
            location: location || '',
            venueName: venueName || '',
            courtName: courtName || '',
            amount: computedTotal.toString(),
            txnId: data.razorpay_payment_id
          }
        });
      } else if (data.status === 'cancelled') {
        payInFlightRef.current = false;
        setIsProcessing(false);
        setIsRazorpayModalVisible(false);
        const remainingSec = holdInfo?.expiresAt
          ? Math.max(0, Math.ceil((new Date(holdInfo.expiresAt).getTime() - Date.now()) / 1000))
          : null;
        const holdWaitLabel = remainingSec && remainingSec > 0
          ? (remainingSec >= 60
              ? `${Math.floor(remainingSec / 60)}m ${remainingSec % 60}s`
              : `${remainingSec}s`)
          : 'up to 5 minutes';
        showThemedModal({
          title: 'Payment Cancelled',
          message: `You cancelled the payment. No amount was charged. Your slot is held for ${holdWaitLabel} — tap Pay Now to resume this attempt, or wait for the hold to release before changing details.`,
          variant: 'warning',
          iconName: 'card-outline',
          confirmText: 'Understood'
        });
      } else if (data.status === 'failed') {
        payInFlightRef.current = false;
        setIsProcessing(false);
        setIsRazorpayModalVisible(false);
        const errorDesc = data.error?.description || 'Transaction failed. Please try a different payment method.';
        showThemedModal({
          title: 'Payment Failed',
          message: errorDesc,
          variant: 'danger',
          iconName: 'alert-circle-outline',
          confirmText: 'Try Again'
        });
      }
    } catch (err: any) {
      payInFlightRef.current = false;
      setIsRazorpayModalVisible(false);
      setIsProcessing(false);
      const errorMsg = getFriendlyApiErrorMessage(err, 'An error occurred during payment processing.');
      showThemedModal({
        title: 'Payment Error',
        message: errorMsg,
        variant: 'danger',
        iconName: 'alert-circle-outline',
        confirmText: 'OK'
      });
    }
  };

  const getRazorpayHtml = () => {
    if (!razorpayOrder) return '';
    const cleanUpi = upiId.trim();

    if (selectedPaymentMethod === 'qr' || selectedPaymentMethod === 'upi_id') {
      const isQr = selectedPaymentMethod === 'qr';
      return `
        <!DOCTYPE html>
        <html>
        <head>
          <meta name="viewport" content="width=750, initial-scale=0.52, maximum-scale=2.0, user-scalable=yes" />
          <script>
            (function() {
              try {
                var w = 1024;
                var h = 768;
                Object.defineProperty(window.screen, 'width', { get: function() { return w; } });
                Object.defineProperty(window.screen, 'availWidth', { get: function() { return w; } });
                Object.defineProperty(window.screen, 'height', { get: function() { return h; } });
                Object.defineProperty(window.screen, 'availHeight', { get: function() { return h; } });
                Object.defineProperty(window, 'innerWidth', { get: function() { return w; } });
                Object.defineProperty(window, 'outerWidth', { get: function() { return w; } });
                Object.defineProperty(window, 'innerHeight', { get: function() { return h; } });
                Object.defineProperty(window, 'outerHeight', { get: function() { return h; } });
                Object.defineProperty(navigator, 'userAgent', { get: function() { return 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'; } });
                Object.defineProperty(navigator, 'platform', { get: function() { return 'MacIntel'; } });
                Object.defineProperty(navigator, 'maxTouchPoints', { get: function() { return 0; } });
              } catch(e) {}
            })();
          </script>
          <style>
            html, body {
              margin: 0;
              padding: 0;
              width: 100%;
              height: 100%;
              background-color: #0F2C59;
              display: flex;
              justify-content: center;
              align-items: center;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
              overflow: auto;
              -webkit-overflow-scrolling: touch;
            }
            .loader-container {
              text-align: center;
              color: #ffffff;
              padding: 24px;
            }
            .spinner {
              border: 4px solid rgba(255, 255, 255, 0.2);
              width: 44px;
              height: 44px;
              border-radius: 50%;
              border-left-color: #FF5100;
              animation: spin 1s linear infinite;
              margin: 0 auto 16px auto;
            }
            @keyframes spin {
              0% { transform: rotate(0deg); }
              100% { transform: rotate(360deg); }
            }
            iframe.razorpay-checkout-frame {
              max-width: 100vw !important;
              max-height: 100vh !important;
            }
          </style>
          <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
        </head>
        <body>
          <div class="loader-container">
            <div class="spinner"></div>
            <h3 style="margin: 0 0 8px 0; font-size: 18px;">
              ${isQr ? 'Generating Dynamic UPI QR Code...' : 'Sending UPI Payment Request...'}
            </h3>
            <p style="margin: 0; font-size: 13px; opacity: 0.85;">
              ${isQr ? 'Scan with Google Pay, PhonePe, Paytm or BHIM on your other phone' : `Collect request sent to ${cleanUpi}. Please approve in your UPI app.`}
            </p>
          </div>
          <script>
            var options = {
              "key": ${JSON.stringify(razorpayOrder.keyId)},
              "amount": ${razorpayOrder.amount},
              "currency": "INR",
              "name": "Arenova Sports",
              "description": "Coaching Session Booking",
              "order_id": ${JSON.stringify(razorpayOrder.orderId)},
              "handler": function (response){
                window.ReactNativeWebView.postMessage(JSON.stringify({
                  status: 'success',
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_signature: response.razorpay_signature
                }));
              },
              "modal": {
                "ondismiss": function(){
                  window.ReactNativeWebView.postMessage(JSON.stringify({ status: 'cancelled' }));
                }
              },
              "prefill": {
                "name": ${JSON.stringify(user?.name || studentName || 'Customer')},
                "email": ${JSON.stringify(user?.email || '')},
                "contact": ${JSON.stringify(user?.phone || '')},
                ${!isQr && cleanUpi ? `"method": "upi", "vpa": ${JSON.stringify(cleanUpi)}` : ''}
              },
              "theme": {
                "color": "#FF5100"
              },
              "config": {
                "display": {
                  "blocks": {
                    ${isQr ? `
                    "upi_qr": {
                      "name": "Scan UPI QR Code",
                      "instruments": [
                        {
                          "method": "upi",
                          "flows": ["qr"]
                        }
                      ]
                    },
                    "upi_collect": {
                      "name": "Or Enter UPI ID",
                      "instruments": [
                        {
                          "method": "upi",
                          "flows": ["collect"]
                        }
                      ]
                    }
                    ` : `
                    "upi_collect": {
                      "name": "UPI Payment Request",
                      "instruments": [
                        {
                          "method": "upi",
                          "flows": ["collect"]
                        }
                      ]
                    },
                    "upi_qr": {
                      "name": "Or Scan QR Code",
                      "instruments": [
                        {
                          "method": "upi",
                          "flows": ["qr"]
                        }
                      ]
                    }
                    `}
                  },
                  "sequence": ${isQr ? '["block.upi_qr", "block.upi_collect"]' : '["block.upi_collect", "block.upi_qr"]'},
                  "preferences": {
                    "show_default_blocks": false
                  }
                }
              }
            };
            var rzp1 = new Razorpay(options);
            rzp1.on('payment.failed', function (response){
              window.ReactNativeWebView.postMessage(JSON.stringify({
                status: 'failed',
                error: response.error
              }));
            });
            window.onload = function() {
              rzp1.open();
            };
          </script>
        </body>
        </html>
      `;
    }

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        <style>
          body {
            margin: 0;
            padding: 0;
            background-color: #EEF3F9;
            display: flex;
            justify-content: center;
            align-items: center;
            height: 100vh;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          }
          .loader-container {
            text-align: center;
            color: #0F2C59;
            padding: 20px;
          }
          .spinner {
            border: 4px solid rgba(15, 44, 89, 0.1);
            width: 40px;
            height: 40px;
            border-radius: 50%;
            border-left-color: #FF5100;
            animation: spin 1s linear infinite;
            margin: 0 auto 16px auto;
          }
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        </style>
        <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
      </head>
      <body>
        <div class="loader-container">
          <div class="spinner"></div>
          <h3 style="margin: 0; font-size: 16px;">Opening Razorpay Checkout...</h3>
        </div>
        <script>
          var options = {
            "key": ${JSON.stringify(razorpayOrder.keyId)},
            "amount": ${razorpayOrder.amount},
            "currency": "INR",
            "name": "Arenova Sports",
            "description": "Coaching Session Booking",
            "order_id": ${JSON.stringify(razorpayOrder.orderId)},
            "handler": function (response){
              window.ReactNativeWebView.postMessage(JSON.stringify({
                status: 'success',
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_signature: response.razorpay_signature
              }));
            },
            "modal": {
              "ondismiss": function(){
                window.ReactNativeWebView.postMessage(JSON.stringify({ status: 'cancelled' }));
              }
            },
            "prefill": {
              "name": ${JSON.stringify(user?.name || studentName || 'Customer')},
              "email": ${JSON.stringify(user?.email || '')},
              "contact": ${JSON.stringify(user?.phone || '')}
            },
            "theme": {
              "color": "#FF5100"
            },
            "config": {
              "display": {
                "blocks": {
                  "upi": {
                    "name": "Pay via UPI",
                    "instruments": [
                      {
                        "method": "upi",
                        "flows": ["intent", "collect", "qr"]
                      }
                    ]
                  },
                  "other": {
                    "name": "Cards, NetBanking & Wallets",
                    "instruments": [
                      { "method": "card" },
                      { "method": "netbanking" },
                      { "method": "wallet" }
                    ]
                  }
                },
                "sequence": ["block.upi", "block.other"],
                "preferences": {
                  "show_default_blocks": true
                }
              }
            }
          };
          var rzp1 = new Razorpay(options);
          rzp1.on('payment.failed', function (response){
            window.ReactNativeWebView.postMessage(JSON.stringify({
              status: 'failed',
              error: response.error
            }));
          });
          window.onload = function() {
            rzp1.open();
          };
        </script>
      </body>
      </html>
    `;
  };

  const handleCloseRazorpay = () => {
    showThemedModal({
      title: 'Exit Checkout?',
      message: 'Are you sure you want to cancel payment? Your slot will not be reserved until payment is completed.',
      variant: 'warning',
      iconName: 'wallet-outline',
      cancelText: 'Keep Paying',
      confirmText: 'Exit Checkout',
      onConfirm: () => {
        setIsRazorpayModalVisible(false);
      }
    });
  };

  return (
    <View className="flex-1 bg-[#EEF3F9]">
      {/* Dark Navy Header + 3-Step Checkout Stepper */}
      <View style={{ backgroundColor: '#0B1E3D', paddingTop: insets.top + 6, paddingBottom: 16 }} className="px-4">
        <View className="flex-row items-center justify-between mb-3.5">
          <TouchableOpacity onPress={() => router.back()} className="p-2 -ml-2">
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Typography variant="h2" color="white" weight="bold" className="font-outfit-bold text-[18px]">
            Checkout
          </Typography>
          <View style={{ width: 36 }} />
        </View>

        <View className="flex-row items-center justify-center px-2">
          <View className="flex-row items-center">
            <View className="w-5 h-5 rounded-full bg-[#FF5100] items-center justify-center mr-1.5">
              <Ionicons name="checkmark" size={12} color="#FFFFFF" />
            </View>
            <Typography variant="caption" color="white" weight="semibold" className="font-outfit-semibold text-[11px]">
              Select Session
            </Typography>
          </View>
          <View className="w-6 h-[1.5px] bg-[#FF5100] mx-2" />
          <View className="flex-row items-center">
            <View className="w-5 h-5 rounded-full bg-[#FF5100] items-center justify-center mr-1.5">
              <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold text-[10px]">
                2
              </Typography>
            </View>
            <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold text-[11px]">
              Checkout
            </Typography>
          </View>
          <View className="w-6 h-[1.5px] bg-white/25 mx-2" />
          <View className="flex-row items-center">
            <View className="w-5 h-5 rounded-full border border-white/40 items-center justify-center mr-1.5">
              <Typography variant="caption" color="white" className="font-outfit text-[10px] text-white/70">
                3
              </Typography>
            </View>
            <Typography variant="caption" color="white" className="font-outfit text-[11px] text-white/65">
              Confirmation
            </Typography>
          </View>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} className="flex-1 px-4 pt-4" contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom + 115, 135) }}>
        {holdSecondsLeft !== null && (
          <View className="bg-amber-50 border border-amber-200 rounded-2xl p-3 mb-3.5 flex-row items-center justify-between">
            <View className="flex-row items-center flex-1 mr-2">
              <Ionicons name="time-outline" size={18} color="#D97706" />
              <Typography variant="caption" className="text-amber-900 font-outfit-semibold text-[12px] ml-2">
                {holdSecondsLeft > 0
                  ? `Slot reserved — complete payment in ${Math.floor(holdSecondsLeft / 60)}:${String(holdSecondsLeft % 60).padStart(2, '0')}`
                  : 'Reservation hold expired — checking latest order status...'}
              </Typography>
            </View>
          </View>
        )}

        {/* Booking Summary Card */}
        <View className="bg-white rounded-2xl p-4 mb-3.5 shadow-sm border border-gray-100">
          <View className="flex-row items-center mb-3">
            <Ionicons name="calendar-outline" size={17} color="#0F2C59" />
            <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold text-[15px] ml-1.5">
              Booking Summary
            </Typography>
          </View>

          <View className="flex-row items-center pb-3 border-b border-gray-100">
            <View className="w-12 h-12 rounded-2xl bg-[#0B1E3D] items-center justify-center mr-3">
              <Typography variant="subtitle1" color="white" weight="bold" className="font-outfit-bold text-[16px]">
                {(coachName || 'C').charAt(0).toUpperCase()}
              </Typography>
            </View>
            <View className="flex-1 mr-2">
              <View className="flex-row items-center">
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px] mr-1" numberOfLines={1}>
                  {coachName || 'Coach'}
                </Typography>
                <Ionicons name="checkmark-circle" size={14} color="#2563EB" />
              </View>
              <Typography variant="caption" color="muted" className="font-outfit text-[11px]">
                {coachSport || 'Sports'} Coach
              </Typography>
              <View className="flex-row items-center mt-0.5">
                <Ionicons name="star" size={11} color="#FACC15" />
                <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[10px] ml-1">
                  {coachRating || 'New'}{Number(coachReviews || 0) > 0 ? ` (${coachReviews} Reviews)` : ''}
                </Typography>
              </View>
            </View>
            <View className="items-end">
              <View className="bg-[#FFF0E6] px-2.5 py-1 rounded-full mb-1">
                <Typography variant="caption" weight="bold" className="font-outfit-bold text-[10px]" style={{ color: '#FF5100' }}>
                  {coachSport || 'Sports'}
                </Typography>
              </View>
              <Typography variant="caption" color="muted" className="font-outfit text-[10px]">
                {coachExperience || 'Verified Coach'}
              </Typography>
            </View>
          </View>

          {/* Venue / Location Row */}
          <View className="py-3 border-b border-gray-100">
            <View className="flex-row items-center">
              <View className="w-11 h-11 rounded-xl mr-3 items-center justify-center bg-[#FFF0E6] border border-orange-100">
                <Ionicons name="location" size={20} color="#FF5100" />
              </View>
              <View className="flex-1 mr-2">
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[13px]" numberOfLines={1}>
                  {communityName ? `${communityName}${communityBlockTower ? ` · ${communityBlockTower}` : ''}` : (location || venueName || 'Community Location')}
                </Typography>
                <View className="flex-row items-center mt-0.5">
                  <Ionicons name="navigate-outline" size={12} color="#64748B" />
                  <Typography variant="caption" color="muted" className="font-outfit text-[11px] ml-1" numberOfLines={1}>
                    {communityAddress ? `${communityAddress}, ${communityCity || ''}` : (venueCity || 'Confirmed Community Location')}
                  </Typography>
                </View>
              </View>
            </View>
          </View>

          {/* Date, Time & Attendee */}
          <View className="pt-3 flex-row items-center justify-between mb-2">
            <View className="flex-row items-center">
              <Ionicons name="calendar-outline" size={14} color="#0F2C59" />
              <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold text-[12px] ml-1.5">
                {date || 'Scheduled Date'}
              </Typography>
            </View>
            <View className="flex-row items-center">
              <Ionicons name="time-outline" size={14} color="#0F2C59" />
              <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold text-[12px] ml-1.5">
                {time || 'Scheduled Time'}
              </Typography>
            </View>
          </View>
          <View className="flex-row items-start pt-1">
            <Ionicons name="people-outline" size={14} color="#0F2C59" style={{ marginTop: 2 }} />
            <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold text-[12px] ml-1.5 flex-1">
              {parsedAttendees > 1 ? `Attendees (${parsedAttendees}): ` : 'Attendee: '}
              {studentName || 'Player'}
            </Typography>
          </View>
        </View>

        {/* Select Payment Method */}
        <View className="bg-white rounded-2xl p-4 mb-3.5 shadow-sm border border-gray-100">
          <View className="flex-row items-center mb-3">
            <Ionicons name="wallet-outline" size={17} color="#0F2C59" />
            <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold text-[15px] ml-1.5">
              Select Payment Method
            </Typography>
          </View>

          {/* Option 1: Online Payment (Razorpay) */}
          <TouchableOpacity 
            onPress={() => setSelectedPaymentMethod('standard')}
            activeOpacity={0.8}
            className={`p-3.5 rounded-2xl border mb-2.5 ${
              selectedPaymentMethod === 'standard' ? 'bg-[#FFF8F4] border-[#FF5100]' : 'bg-white border-gray-200'
            }`}
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center flex-1 mr-3">
                <View className="w-10 h-10 rounded-xl bg-blue-50 items-center justify-center mr-3">
                  <Ionicons name="card" size={20} color="#0F2C59" />
                </View>
                <View className="flex-1">
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[13px]">
                    Online Payment (Razorpay)
                  </Typography>
                  <Typography variant="caption" color="muted" className="font-outfit text-[11px]">
                    Cards, UPI, NetBanking, Wallets
                  </Typography>
                  <View className="flex-row items-center mt-0.5">
                    <Ionicons name="shield-checkmark" size={11} color="#10B981" />
                    <Typography variant="caption" className="text-emerald-700 font-outfit text-[10px] ml-1">
                      Secured by Razorpay
                    </Typography>
                  </View>
                </View>
              </View>
              <View className={`w-5 h-5 rounded-full items-center justify-center ${
                selectedPaymentMethod === 'standard' ? 'bg-[#FF5100]' : 'border border-gray-300'
              }`}>
                {selectedPaymentMethod === 'standard' && <Ionicons name="checkmark" size={12} color="white" />}
              </View>
            </View>
          </TouchableOpacity>

          {/* Option 2 (UPI ID) and Option 3 (Scan QR Code) temporarily removed */}
        </View>

        {/* Order Summary */}
        <View className="bg-white rounded-2xl p-4 mb-3.5 shadow-sm border border-gray-100">
          <View className="flex-row items-center mb-3">
            <Ionicons name="receipt-outline" size={17} color="#0F2C59" />
            <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold text-[15px] ml-1.5">
              Order Summary
            </Typography>
          </View>
          <View className="flex-row justify-between items-center mb-2">
            <Typography variant="body2" color="text" className="font-outfit text-[13px]">
              {sessionType === 'group' ? `Group Session (${parsedAttendees} ${parsedAttendees === 1 ? 'Player' : 'Players'})` : 'Individual 1-on-1 Session'}
            </Typography>
            <Typography variant="body2" color="secondary" weight="semibold" className="font-outfit-semibold text-[13px]">
              ₹{v3Quote ? Math.round(v3Quote.coachingPaise / 100) : (parsedAttendees > 1 && parsedUnitPrice > 0 ? `${parsedUnitPrice} × ${parsedAttendees} = ₹${computedTotal}` : computedTotal)}
            </Typography>
          </View>
          {v3Quote ? (
            <>
              <View className="flex-row justify-between items-center mb-2">
                <Typography variant="body2" color="text" className="font-outfit text-[13px]">Convenience Fee</Typography>
                <Typography variant="body2" color="secondary" weight="semibold" className="font-outfit-semibold text-[13px]">
                  ₹{(v3Quote.convenienceFeePaise / 100).toFixed(2)}
                </Typography>
              </View>
              <View className="flex-row justify-between items-center mb-3">
                <Typography variant="body2" color="text" className="font-outfit text-[13px]">Platform GST</Typography>
                <Typography variant="body2" color="secondary" weight="semibold" className="font-outfit-semibold text-[13px]">
                  ₹{(v3Quote.platformGstPaise / 100).toFixed(2)}
                </Typography>
              </View>
            </>
          ) : (
            <View className="flex-row justify-between items-center mb-3">
              <Typography variant="body2" color="text" className="font-outfit text-[13px]">Platform Fee & Taxes</Typography>
              <Typography variant="body2" color="secondary" weight="semibold" className="font-outfit-semibold text-[13px]">Included</Typography>
            </View>
          )}
          <View className="bg-[#FFF8F4] rounded-xl px-3.5 py-2.5 flex-row justify-between items-center border border-orange-100">
            <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold text-[15px]">
              Total Payable
            </Typography>
            <Typography variant="h3" weight="bold" className="font-outfit-bold text-[18px]" style={{ color: '#FF5100' }}>
              ₹{v3Quote ? (v3Quote.totalPayablePaise / 100).toFixed(2) : computedTotal}
            </Typography>
          </View>
          {v3Quote && parsedAttendees > 1 && parsedUnitPrice > 0 && Math.round(v3Quote.coachingPaise / 100) <= parsedUnitPrice ? (
            <View className="mt-2.5 p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex-row items-start">
              <Ionicons name="information-circle-outline" size={15} color="#B45309" style={{ marginTop: 1 }} />
              <Typography variant="caption" className="font-outfit text-[11px] text-amber-800 ml-1.5 flex-1">
                You selected {parsedAttendees} players ({studentName}). The payment gateway currently bills 1 participant per checkout (₹{(v3Quote.totalPayablePaise / 100).toFixed(2)}). Complete this booking, then book the next player separately.
              </Typography>
            </View>
          ) : null}
        </View>

        {savedCommunityId && !savedCommunityId.startsWith('comm_') ? (
          <View className="bg-white rounded-2xl p-4 mb-4 border border-gray-100 shadow-sm">
            <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[13px] mb-2">
              Personal Billing Address (for Tax Invoice)
            </Typography>
            <TextInput
              label="Street Address"
              value={billingAddr}
              onChangeText={setBillingAddr}
              placeholder="e.g. 25 Example Road"
              className="mb-2"
            />
            <View className="flex-row gap-2">
              <View className="flex-1">
                <TextInput
                  label="City"
                  value={billingCity}
                  onChangeText={setBillingCity}
                  placeholder="Hyderabad"
                />
              </View>
              <View style={{ width: 76 }}>
                <TextInput
                  label="State Code"
                  value={billingStateCode}
                  onChangeText={setBillingStateCode}
                  maxLength={2}
                  keyboardType="number-pad"
                  placeholder="36"
                />
              </View>
              <View style={{ width: 96 }}>
                <TextInput
                  label="PIN Code"
                  value={billingPin}
                  onChangeText={setBillingPin}
                  maxLength={6}
                  keyboardType="number-pad"
                  placeholder="500018"
                />
              </View>
            </View>
          </View>
        ) : null}

        {directCheckoutUnavailableMsg ? (
          <View className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-4 flex-row items-start">
            <Ionicons name="information-circle" size={20} color="#D97706" style={{ marginTop: 1 }} />
            <View className="ml-2.5 flex-1">
              <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-amber-900 text-[13px]">
                {directCheckoutUnavailableMsg}
              </Typography>
              <Typography variant="caption" className="font-outfit text-amber-800 text-[11px] mt-0.5">
                Your coach, time slot, and community selection are saved. Online payments will open once billing activation is enabled.
              </Typography>
            </View>
          </View>
        ) : null}

        {/* Terms Checkbox */}
        <TouchableOpacity
          onPress={() => setAgreedToTerms(!agreedToTerms)}
          activeOpacity={0.8}
          className="flex-row items-center px-1 mb-4"
        >
          <View
            className={`w-5 h-5 rounded-md items-center justify-center mr-2.5 ${
              agreedToTerms ? 'bg-[#FF5100]' : 'border border-gray-300 bg-white'
            }`}
          >
            {agreedToTerms && <Ionicons name="checkmark" size={13} color="#FFFFFF" />}
          </View>
          <Typography variant="caption" color="secondary" className="font-outfit text-[12px] flex-1">
            I agree to the{' '}
            <Typography variant="caption" weight="bold" className="underline text-[#0F2C59] font-outfit-bold text-[12px]">
              Cancellation Policy & Terms and Conditions
            </Typography>
          </Typography>
        </TouchableOpacity>
      </ScrollView>

      {/* Sticky Bottom Pay CTA */}
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          width: '100%',
          backgroundColor: '#FFFFFF',
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom + 12, 20),
          borderTopWidth: 1,
          borderTopColor: '#F3F4F6',
          zIndex: 20,
        }}
      >
        <TouchableOpacity
          disabled={isProcessing || !agreedToTerms || !hasValidVenue || !isVenueConfirmed || Boolean(directCheckoutUnavailableMsg)}
          onPress={handlePayment}
          activeOpacity={0.88}
          className={`rounded-full py-3.5 flex-row items-center justify-center shadow-md ${
            agreedToTerms && hasValidVenue && isVenueConfirmed && !directCheckoutUnavailableMsg ? 'bg-[#FF5100]' : 'bg-gray-300'
          }`}
        >
          {isProcessing ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="lock-closed-outline" size={18} color="#FFFFFF" />
              <Typography variant="subtitle1" color="white" weight="bold" className="font-outfit-bold text-[16px] ml-2">
                {selectedPaymentMethod === 'qr'
                  ? `Show QR Code to Pay ₹${computedTotal}`
                  : selectedPaymentMethod === 'upi_id'
                  ? `Send UPI Request ₹${computedTotal}`
                  : `Pay Now ₹${computedTotal}`}
              </Typography>
            </>
          )}
        </TouchableOpacity>
        <View className="flex-row items-center justify-center mt-2">
          <Ionicons name="shield-checkmark-outline" size={12} color="#64748B" />
          <Typography variant="caption" color="muted" className="font-outfit text-[10px] ml-1">
            Your payment is secure and encrypted
          </Typography>
        </View>
      </View>

      <Modal
        visible={isRazorpayModalVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={handleCloseRazorpay}
      >
        <View style={{ flex: 1, backgroundColor: '#0F2C59', paddingTop: insets.top }}>
          <View className="px-4 py-3.5 bg-[#0F2C59] border-b border-white/10 flex-row justify-between items-center shadow-sm">
            <View className="flex-row items-center flex-1 mr-3">
              <View className="w-9 h-9 rounded-full bg-white/10 items-center justify-center mr-3 border border-white/15">
                <Ionicons name="shield-checkmark" size={18} color="#FF5100" />
              </View>
              <View className="flex-1">
                <Typography variant="subtitle1" color="white" weight="bold" className="font-outfit-bold text-sm">
                  {selectedPaymentMethod === 'qr' 
                    ? 'Scan QR Code to Pay' 
                    : selectedPaymentMethod === 'upi_id' 
                    ? 'Approve Payment on UPI App' 
                    : 'Complete Payment'}
                </Typography>
                <Typography variant="caption" color="light" className="font-outfit opacity-75 text-[11px]">
                  {selectedPaymentMethod === 'qr'
                    ? 'Scan using Google Pay, PhonePe, Paytm on other phone'
                    : selectedPaymentMethod === 'upi_id'
                    ? `Payment request sent to ${upiId.trim()}`
                    : 'Razorpay 256-bit Secure Checkout'}
                </Typography>
              </View>
            </View>
            <TouchableOpacity 
              onPress={handleCloseRazorpay}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              className="w-9 h-9 rounded-full bg-white/15 items-center justify-center active:bg-white/25"
            >
              <Ionicons name="close" size={20} color="white" />
            </TouchableOpacity>
          </View>

          <View style={{ flex: 1, backgroundColor: selectedPaymentMethod !== 'standard' ? '#0F2C59' : '#F9FAFB', paddingBottom: insets.bottom }}>
            {razorpayOrder && (
              <WebView
                key={`${selectedPaymentMethod}_${razorpayOrder.orderId}`}
                originWhitelist={['*']}
                source={{ html: getRazorpayHtml() }}
                onMessage={handleRazorpayMessage}
                style={{ flex: 1, backgroundColor: selectedPaymentMethod !== 'standard' ? '#0F2C59' : '#F9FAFB' }}
                userAgent={
                  selectedPaymentMethod !== 'standard' 
                    ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36" 
                    : undefined
                }
                onShouldStartLoadWithRequest={(request) => {
                  if (selectedPaymentMethod !== 'standard') {
                    if (request.url.startsWith('upi:') || request.url.startsWith('intent:')) {
                      return false;
                    }
                  }
                  return true;
                }}
                scalesPageToFit={true}
                javaScriptEnabled={true}
                domStorageEnabled={true}
                startInLoadingState={true}
                renderLoading={() => (
                  <View className="absolute inset-0 items-center justify-center bg-[#F9FAFB]">
                    <ActivityIndicator size="large" color="#FF5100" />
                    <Typography variant="body2" color="secondary" weight="bold" className="font-outfit-bold mt-3">
                      {selectedPaymentMethod === 'qr'
                        ? 'Generating QR Code...'
                        : selectedPaymentMethod === 'upi_id'
                        ? 'Sending UPI Request...'
                        : 'Connecting to Razorpay...'}
                    </Typography>
                  </View>
                )}
              />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}
