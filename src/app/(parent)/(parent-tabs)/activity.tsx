import React, { useState, useRef, useEffect, useMemo } from 'react';
import { View, ScrollView, TouchableOpacity, ActivityIndicator, Modal, Alert, Linking } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, TextInput } from '@/components/ui';
import { useRouter, useNavigation } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, RAZORPAY_KEY_ID } from '@/services/api';
import { useAuthStore, showThemedModal } from '@/store';
import { 
  resolveSessionSport, 
  resolveSessionTitle, 
  resolveCoachName, 
  resolveStudentName,
  resolveSessionDate,
  resolveSessionTime,
  isSessionTimeOver
} from '@/utils/sessionFormatter';
import { 
  getDeletedPendingTournamentIds, 
  markPendingTournamentAsDeleted, 
  markMultiplePendingTournamentsAsDeleted,
  unmarkPendingTournamentAsDeleted,
  getConfirmedTournamentIds,
  markTournamentAsConfirmed,
  processTournamentRegistrations,
  normalizeInvoices,
  invoiceMatchesRegistration,
  isTournamentInvoice
} from '@/utils/deletedTournaments';

export default function BookingsScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const { user } = useAuthStore();

  useEffect(() => {
    const unsubscribe = navigation.addListener('tabPress' as any, () => {
      if (navigation.isFocused()) {
        scrollRef.current?.scrollTo({ y: 0, animated: true });
      }
    });
    return unsubscribe;
  }, [navigation]);

  const [sectionType, setSectionType] = useState<'coaching' | 'tournaments'>('coaching');
  const [activeTab, setActiveTab] = useState<'upcoming' | 'completed'>('upcoming');
  const [tournTab, setTournTab] = useState<'confirmed' | 'pending'>('confirmed');

  const [selectedReg, setSelectedReg] = useState<any | null>(null);
  const [isDownloadingInvoice, setIsDownloadingInvoice] = useState(false);

  const [activePayReg, setActivePayReg] = useState<any | null>(null);
  const [isRazorpayModalVisible, setIsRazorpayModalVisible] = useState(false);
  const [isResumingPayment, setIsResumingPayment] = useState(false);
  const [razorpayOrder, setRazorpayOrder] = useState<{
    orderId: string;
    amount: number;
    keyId: string;
    currency?: string;
  } | null>(null);
  const [paymentMode, setPaymentMode] = useState<'standard' | 'upi_id' | 'qr'>('standard');
  const [upiId, setUpiId] = useState('');
  const [upiError, setUpiError] = useState<string | null>(null);

  const { 
    data: bookingsResponse, 
    isLoading: isLoadingBookings, 
    refetch: refetchBookings, 
    isRefetching: isRefetchingBookings 
  } = useQuery({
    queryKey: ['parentBookings'],
    queryFn: async () => {
      const merged: any[] = [];
      const seen = new Set<string>();
      const pushList = (list: any[]) => {
        if (!Array.isArray(list)) return;
        for (const item of list) {
          const bid = String(item?._id || item?.id || '');
          if (bid && !seen.has(bid)) {
            seen.add(bid);
            merged.push(item);
          }
        }
      };

      const [v3Up, v3Hist, legacyRes] = await Promise.allSettled([
        api.get('/v3/bookings', { params: { scope: 'UPCOMING', limit: 20, offset: 0 } }),
        api.get('/v3/bookings', { params: { scope: 'HISTORY', limit: 20, offset: 0 } }),
        api.get('/bookings/my').catch(() => null),
      ]);

      if (v3Up.status === 'fulfilled') {
        const list = v3Up.value.data?.data?.bookings || v3Up.value.data?.bookings || v3Up.value.data?.data || [];
        pushList(list);
      }
      if (v3Hist.status === 'fulfilled') {
        const list = v3Hist.value.data?.data?.bookings || v3Hist.value.data?.bookings || v3Hist.value.data?.data || [];
        pushList(list);
      }
      if (legacyRes.status === 'fulfilled' && legacyRes.value?.data) {
        const list = legacyRes.value.data?.data || legacyRes.value.data?.bookings || legacyRes.value.data || [];
        pushList(list);
      }
      return { success: true, data: merged };
    }
  });

  const { 
    data: tournamentsResponse, 
    isLoading: isLoadingTournaments, 
    refetch: refetchTournaments, 
    isRefetching: isRefetchingTournaments 
  } = useQuery({
    queryKey: ['myTournamentRegistrations', user?.phone],
    queryFn: async () => {
      let list: any[] = [];
      const cleanPhone = (user?.phone || '').replace(/\D/g, '').slice(-10);

      try {
        const res = await api.get('/novare/registrations/my', {
          params: cleanPhone ? { phone: cleanPhone, mobile: cleanPhone, mobileNumber: cleanPhone } : undefined
        });
        const data = res.data?.data || res.data;
        list = Array.isArray(data) ? [...data] : (Array.isArray(data?.registrations) ? [...data.registrations] : []);
      } catch (e) {
        console.log('Error fetching registrations:', e);
      }

      try {
        const invRes = await api.get('/invoices/my', { params: { limit: 50 } });
        const invList = normalizeInvoices(invRes.data);
        for (const inv of invList) {
          const invRegId = String(
            inv.registrationId || 
            inv.registration_id || 
            inv.registration?._id || 
            inv.metadata?.registrationId || 
            inv.metadata?.registration_id || 
            ''
          ).trim();

          if (invRegId && invRegId.length > 5) {
            const alreadyExists = list.some(r => String(r._id || r.id) === invRegId);
            if (!alreadyExists) {
              try {
                const regRes = await api.get(`/novare/registrations/${invRegId}`);
                const regData = regRes.data?.data || regRes.data;
                if (regData && (regData._id || regData.id)) {
                  list.push(regData);
                }
              } catch (_) {}
            }
          }
        }
      } catch (_) {}

      return list;
    }
  });

  const { data: invoicesResponse } = useQuery({
    queryKey: ['invoices'],
    queryFn: async () => {
      const res = await api.get('/invoices/my', { params: { limit: 50 } }).catch(() => null);
      return res?.data?.data || res?.data || [];
    }
  });

  const { data: coachesLookupList = [] } = useQuery({
    queryKey: ['coachesNameLookup'],
    queryFn: async () => {
      try {
        const res = await api.get('/coaches');
        const list = res.data?.data || res.data?.coaches || res.data || [];
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    staleTime: 1000 * 60 * 10,
  });

  const coachNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of coachesLookupList) {
      const cid = String(c?._id || c?.id || '');
      const cname = c?.name || `${c?.firstName || ''} ${c?.lastName || ''}`.trim();
      if (cid && cname) map[cid] = cname;
    }
    return map;
  }, [coachesLookupList]);

  const allBookings = bookingsResponse?.data || [];
  const upcomingStatuses = new Set(['requested', 'accepted', 'confirmed', 'ongoing', 'checked_in', 'started', 'in_progress', 'upcoming', 'order_created']);
  const completedStatuses = new Set(['completed', 'done', 'finished', 'ended', 'cancelled', 'canceled', 'no_show', 'refunded', 'refund_pending', 'expired']);
  const upcomingBookings = allBookings.filter((b: any) => {
    const st = String(b.status || '').toLowerCase();
    if (completedStatuses.has(st) || isSessionTimeOver(b)) return false;
    return upcomingStatuses.has(st) || st !== '';
  });
  const completedBookings = allBookings.filter((b: any) => {
    const st = String(b.status || '').toLowerCase();
    return completedStatuses.has(st) || isSessionTimeOver(b);
  });
  const displayBookings = activeTab === 'upcoming' ? upcomingBookings : completedBookings;

  const [deletedTournamentIds, setDeletedTournamentIds] = useState<string[]>([]);
  const [locallyConfirmedIds, setLocallyConfirmedIds] = useState<string[]>([]);

  useEffect(() => {
    getDeletedPendingTournamentIds().then(setDeletedTournamentIds);
    getConfirmedTournamentIds().then(setLocallyConfirmedIds);
  }, []);

  const {
    confirmedRegistrations: confirmedTournaments,
    pendingRegistrations: pendingTournaments,
    allInvoices,
    totalPaidAmount,
  } = useMemo(() => {
    return processTournamentRegistrations({
      rawRegistrations: tournamentsResponse,
      invoicesResponse,
      locallyConfirmedIds,
      deletedIds: deletedTournamentIds,
    });
  }, [tournamentsResponse, invoicesResponse, locallyConfirmedIds, deletedTournamentIds]);

  const displayTournaments = tournTab === 'confirmed' ? confirmedTournaments : pendingTournaments;

  const isRegConfirmed = (reg: any) => {
    if (!reg) return false;
    const rid = reg._id || reg.id;
    return (
      confirmedTournaments.some((cr: any) => (cr._id || cr.id) === rid) ||
      locallyConfirmedIds.includes(rid) ||
      String(reg.paymentStatus || '').toUpperCase() === 'PAID' ||
      String(reg.registrationStatus || '').toUpperCase() === 'CONFIRMED'
    );
  };

  const handleResumePayment = async (reg: any) => {
    if (!reg) return;
    setActivePayReg(reg);
    setIsResumingPayment(true);

    const regId = reg._id || reg.id;
    const fee = Number(reg.amount || reg.fee || reg.category?.fee || 0);

    const orderObj = reg.order || reg.razorpayOrder || {};
    let orderId = orderObj.id || orderObj.orderId || reg.orderId || reg.order?.id || '';

    let amountPaise = 0;
    if (orderObj.amountInPaise) {
      amountPaise = Number(orderObj.amountInPaise);
    } else if (orderObj.amount) {
      const rawAmt = Number(orderObj.amount);
      if (fee > 0 && Math.abs(rawAmt - fee) < 1) {
        amountPaise = Math.round(fee * 100);
      } else if (rawAmt >= fee * 100) {
        amountPaise = Math.round(rawAmt);
      } else {
        amountPaise = Math.round(rawAmt * 100);
      }
    } else if (fee > 0) {
      amountPaise = Math.round(fee * 100);
    } else {
      amountPaise = 100;
    }

    let keyId = 
      orderObj.key || 
      orderObj.keyId || 
      orderObj.razorpayKeyId || 
      orderObj.gatewayKeyId || 
      reg.keyId || 
      reg.razorpayKeyId || 
      RAZORPAY_KEY_ID;

    if (!orderId || !orderId.startsWith('order_') || orderId.startsWith('order_tourn_')) {
      try {
        const orderRes = await api.post('/bookings/create-order', {
          amount: fee,
          tournamentId: reg.tournamentId?._id || reg.tournamentId || reg.tournament?._id || reg.tournament,
          registrationId: regId,
          type: 'tournament_registration'
        });
        const orderData = orderRes.data?.data || orderRes.data;
        if (orderData?.orderId || orderData?.id) {
          orderId = orderData.orderId || orderData.id;
        }
        if (orderData?.amountInPaise || orderData?.amount) {
          amountPaise = orderData.amountInPaise || orderData.amount;
        }
        if (orderData?.gatewayKeyId || orderData?.razorpayKeyId || orderData?.keyId) {
          keyId = orderData.gatewayKeyId || orderData.razorpayKeyId || orderData.keyId;
        }
      } catch (e) {
        console.log('Order creation notice:', e);
      }
    }

    setRazorpayOrder({
      orderId: orderId || '',
      amount: amountPaise,
      keyId,
      currency: 'INR'
    });

    setIsResumingPayment(false);
    setIsRazorpayModalVisible(true);
  };

  const handleDeleteRegistration = (regItem: any) => {
    if (!regItem) return;
    const regId = regItem._id || regItem.id;
    const tournName = regItem.tournament?.name || regItem.tournamentName || regItem.tournamentId?.name || 'Tournament';

    Alert.alert(
      'Delete Pending Registration',
      `Are you sure you want to remove your pending registration for ${tournName}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              if (regId) {
                await markPendingTournamentAsDeleted(regId);
                setDeletedTournamentIds(prev => prev.includes(regId) ? prev : [...prev, regId]);
              }
              await api.delete(`/novare/registrations/${regId}`).catch(() => 
                api.post(`/novare/registrations/${regId}/cancel`).catch(() => null)
              );
            } catch (e) {
              console.log('Delete registration API notice:', e);
            }

            queryClient.setQueryData(['myTournamentRegistrations'], (old: any) => {
              if (Array.isArray(old)) {
                return old.filter((r: any) => (r._id || r.id) !== regId);
              }
              if (old && typeof old === 'object') {
                const list = old.registrations || old.data || [];
                const filtered = list.filter((r: any) => (r._id || r.id) !== regId);
                return { ...old, registrations: filtered, data: filtered };
              }
              return old;
            });

            setSelectedReg(null);
            Alert.alert('Registration Removed', 'The pending registration has been successfully removed.');
          }
        }
      ]
    );
  };

  const handleClearAllPending = () => {
    if (pendingTournaments.length === 0) return;
    Alert.alert(
      'Clear All Pending Registrations',
      `Are you sure you want to delete all ${pendingTournaments.length} pending registration(s)?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete All',
          style: 'destructive',
          onPress: async () => {
            const ids = pendingTournaments.map((r: any) => r._id || r.id).filter(Boolean);
            await markMultiplePendingTournamentsAsDeleted(ids);
            setDeletedTournamentIds(prev => Array.from(new Set([...prev, ...ids])));
            queryClient.invalidateQueries({ queryKey: ['myTournamentRegistrations'] });
            Alert.alert('Cleared', 'All pending registrations have been deleted.');
          }
        }
      ]
    );
  };

  const handleCloseRazorpay = () => {
    Alert.alert(
      'Exit Checkout?',
      'Are you sure you want to cancel payment? You can complete payment anytime from your pending list.',
      [
        { text: 'Keep Paying', style: 'cancel' },
        { 
          text: 'Exit', 
          style: 'destructive',
          onPress: () => setIsRazorpayModalVisible(false)
        }
      ]
    );
  };

  const handleRazorpayMessage = async (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);

      if (data.status === 'success') {
        setIsRazorpayModalVisible(false);
        const targetRegId = activePayReg?._id || activePayReg?.id || selectedReg?._id || selectedReg?.id;

        if (targetRegId) {
          try {
            await api.post(`/novare/registrations/${targetRegId}/verify-payment`, {
              transactionId: data.razorpay_payment_id,
              paymentTransactionId: data.razorpay_payment_id,
              razorpay_payment_id: data.razorpay_payment_id,
              paymentOrderId: data.razorpay_order_id || razorpayOrder?.orderId,
              razorpay_order_id: data.razorpay_order_id || razorpayOrder?.orderId,
              paymentSignature: data.razorpay_signature,
              razorpay_signature: data.razorpay_signature,
              paymentStatus: 'PAID',
              registrationStatus: 'CONFIRMED',
              status: 'verified',
            });
            await unmarkPendingTournamentAsDeleted(targetRegId);
            await markTournamentAsConfirmed(targetRegId, activePayReg?.tournamentId?._id || activePayReg?.tournamentId);
            setLocallyConfirmedIds(prev => [...prev, targetRegId]);
            setDeletedTournamentIds(prev => prev.filter(id => id !== targetRegId));
          } catch (e) {
            console.warn('Payment verification error:', e);
          }
        }

        queryClient.invalidateQueries({ queryKey: ['myTournamentRegistrations'] });
        queryClient.invalidateQueries({ queryKey: ['invoices'] });
        setSelectedReg(null);

        Alert.alert('Payment Successful!', 'Your tournament entry has been verified and registered.');
      } else if (data.status === 'cancelled') {
        setIsRazorpayModalVisible(false);
        showThemedModal({
          title: 'Payment Cancelled',
          message: 'Payment was cancelled. No amount was deducted. You can complete your registration whenever you are ready.',
          variant: 'warning',
          iconName: 'card-outline',
          confirmText: 'Understood'
        });
      } else if (data.status === 'failed') {
        setIsRazorpayModalVisible(false);
        showThemedModal({
          title: 'Payment Failed',
          message: data.error?.description || 'Transaction failed. Please retry or choose a different payment method.',
          variant: 'danger',
          iconName: 'alert-circle-outline',
          confirmText: 'Try Again'
        });
      }
    } catch (e) {
      setIsRazorpayModalVisible(false);
    }
  };

  const generateRazorpayHtml = () => {
    if (!razorpayOrder) return '';
    const cleanPhone = (activePayReg?.phone || '').replace(/\D/g, '').slice(-10);
    const cleanName = activePayReg?.childName || activePayReg?.participantName || activePayReg?.name || 'Child';
    const cleanEmail = activePayReg?.email || '';
    const cleanUpi = upiId.trim();
    const isRealOrderId = !!(razorpayOrder.orderId && razorpayOrder.orderId.startsWith('order_') && !razorpayOrder.orderId.startsWith('order_tourn_'));

    if (paymentMode === 'qr' || paymentMode === 'upi_id') {
      const isQr = paymentMode === 'qr';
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
              ${isQr ? 'Scan with Google Pay, PhonePe, Paytm or BHIM on your other phone' : `Collect request sent to ${cleanUpi || 'your UPI ID'}. Please approve in your UPI app.`}
            </p>
          </div>
          <script>
            var options = {
              "key": ${JSON.stringify(razorpayOrder.keyId)},
              "amount": ${razorpayOrder.amount},
              "currency": "INR",
              "name": "Arenova Tournaments",
              "description": "Tournament Registration",
              "handler": function (response){
                window.ReactNativeWebView.postMessage(JSON.stringify({
                  status: 'success',
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_order_id: response.razorpay_order_id || ${JSON.stringify(razorpayOrder.orderId)},
                  razorpay_signature: response.razorpay_signature || ''
                }));
              },
              "modal": {
                "ondismiss": function(){
                  window.ReactNativeWebView.postMessage(JSON.stringify({ status: 'cancelled' }));
                }
              },
              "prefill": {
                "name": ${JSON.stringify(cleanName)},
                "email": ${JSON.stringify(cleanEmail)},
                "contact": ${JSON.stringify(cleanPhone)},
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
            if (${JSON.stringify(isRealOrderId)}) {
              options.order_id = ${JSON.stringify(razorpayOrder.orderId)};
            }
            var rzp = new Razorpay(options);
            rzp.on('payment.failed', function (response){
              window.ReactNativeWebView.postMessage(JSON.stringify({
                status: 'failed',
                error: response.error
              }));
            });
            window.onload = function() {
              rzp.open();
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
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
        <style>
          body { margin: 0; padding: 0; display: flex; justify-content: center; align-items: center; height: 100vh; font-family: -apple-system, sans-serif; background-color: #f9fafb; }
          .loader-container { text-align: center; }
          .spinner { width: 44px; height: 44px; border: 4px solid #E5E7EB; border-radius: 50%; border-left-color: #FF5100; animation: spin 1s linear infinite; margin: 0 auto 16px auto; }
          @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
        </style>
        <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
      </head>
      <body>
        <div class="loader-container">
          <div class="spinner"></div>
          <h3 style="margin: 0; font-size: 16px; color: #0F2C59;">Connecting to Secure Payment Gateway...</h3>
        </div>
        <script>
          var options = {
            "key": ${JSON.stringify(razorpayOrder.keyId)},
            "amount": ${razorpayOrder.amount},
            "currency": "INR",
            "name": "Arenova Tournaments",
            "description": "Tournament Registration",
            "handler": function (response){
              window.ReactNativeWebView.postMessage(JSON.stringify({
                status: 'success',
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_order_id: response.razorpay_order_id || ${JSON.stringify(razorpayOrder.orderId)},
                razorpay_signature: response.razorpay_signature || ''
              }));
            },
            "modal": {
              "ondismiss": function(){
                window.ReactNativeWebView.postMessage(JSON.stringify({ status: 'cancelled' }));
              }
            },
            "prefill": {
              "name": ${JSON.stringify(cleanName)},
              "email": ${JSON.stringify(cleanEmail)},
              "contact": ${JSON.stringify(cleanPhone)}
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

          if (${JSON.stringify(isRealOrderId)}) {
            options.order_id = ${JSON.stringify(razorpayOrder.orderId)};
          }

          var rzp = new Razorpay(options);
          rzp.on('payment.failed', function (response){
            window.ReactNativeWebView.postMessage(JSON.stringify({
              status: 'failed',
              error: response.error
            }));
          });
          window.onload = function() {
            rzp.open();
          };
        </script>
      </body>
      </html>
    `;
  };

  const handleDownloadInvoice = async (regId?: string, invoiceIdParam?: string) => {
    setIsDownloadingInvoice(true);
    try {
      let targetInvoiceId = invoiceIdParam;

      if (!targetInvoiceId) {
        const match = allInvoices.find((inv: any) => {
          if (regId && invoiceMatchesRegistration(inv, { _id: regId, id: regId })) return true;
          return false;
        }) || allInvoices.find((inv: any) => isTournamentInvoice(inv)) || allInvoices[0];

        if (match) {
          targetInvoiceId = match._id || match.id;
        }
      }

      if (!targetInvoiceId) {
        try {
          const freshRes = await api.get('/invoices/my', { params: { limit: 25 } });
          const freshList = normalizeInvoices(freshRes.data);
          const freshMatch = freshList.find((inv: any) => {
            if (regId && invoiceMatchesRegistration(inv, { _id: regId, id: regId })) return true;
            return false;
          }) || freshList[0];
          if (freshMatch) {
            targetInvoiceId = freshMatch._id || freshMatch.id;
          }
        } catch (_) {}
      }

      if (!targetInvoiceId) {
        Alert.alert(
          'Invoice Being Prepared',
          'Your registration invoice PDF is currently being generated. Please check back in a few moments.'
        );
        setIsDownloadingInvoice(false);
        return;
      }

      const downloadRes = await api.get(`/invoices/${targetInvoiceId}/download`);
      const downloadData = downloadRes.data?.data || downloadRes.data;
      const pdfUrl = downloadData?.downloadUrl || downloadData?.url || downloadData?.pdfUrl;

      if (pdfUrl) {
        await Linking.openURL(pdfUrl);
      } else {
        Alert.alert('Notice', 'Invoice PDF will be ready in a few moments.');
      }
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 400) {
        Alert.alert(
          'PDF Being Generated',
          'Your invoice PDF is currently being prepared on the server. Please tap download again in a moment.'
        );
      } else {
        const msg = err?.response?.data?.message || err?.message || 'Invoice PDF is being prepared.';
        Alert.alert('Invoice', msg);
      }
    } finally {
      setIsDownloadingInvoice(false);
    }
  };

  const isCurrentLoading = sectionType === 'coaching' 
    ? (isLoadingBookings || isRefetchingBookings) 
    : (isLoadingTournaments || isRefetchingTournaments);

  const handleRefresh = () => {
    if (sectionType === 'coaching') {
      refetchBookings();
    } else {
      refetchTournaments();
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#EEF3F9]" edges={['top']}>
      <View className="px-4 py-4 bg-white border-b border-gray-100 flex-row justify-between items-center shadow-sm z-10">
        <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold">
          Family Activity
        </Typography>
        <TouchableOpacity onPress={handleRefresh} className="p-1">
          <Ionicons name="refresh" size={20} color="#FF5100" />
        </TouchableOpacity>
      </View>

      <View className="px-4 pt-3 pb-1">
        <View className="flex-row bg-white rounded-2xl p-1 border border-gray-200 shadow-sm">
          <TouchableOpacity 
            className={`flex-1 py-2.5 rounded-xl flex-row items-center justify-center ${sectionType === 'coaching' ? 'bg-[#0F2C59]' : 'bg-transparent'}`}
            onPress={() => setSectionType('coaching')}
          >
            <Ionicons 
              name="calendar" 
              size={16} 
              color={sectionType === 'coaching' ? '#FF5100' : '#6B7280'} 
              style={{ marginRight: 6 }} 
            />
            <Typography 
              variant="subtitle2" 
              color={sectionType === 'coaching' ? 'white' : 'secondary'} 
              weight="bold" 
              className="font-outfit-bold text-xs"
            >
              Coaching Sessions
            </Typography>
          </TouchableOpacity>

          <TouchableOpacity 
            className={`flex-1 py-2.5 rounded-xl flex-row items-center justify-center ${sectionType === 'tournaments' ? 'bg-[#0F2C59]' : 'bg-transparent'}`}
            onPress={() => setSectionType('tournaments')}
          >
            <Ionicons 
              name="trophy" 
              size={16} 
              color={sectionType === 'tournaments' ? '#FF5100' : '#6B7280'} 
              style={{ marginRight: 6 }} 
            />
            <Typography 
              variant="subtitle2" 
              color={sectionType === 'tournaments' ? 'white' : 'secondary'} 
              weight="bold" 
              className="font-outfit-bold text-xs"
            >
              Tournaments
            </Typography>
          </TouchableOpacity>
        </View>
      </View>

      <View className="px-4 pt-1.5 pb-1">
        <TouchableOpacity 
          onPress={() => router.push('/(parent)/community?tab=subscriptions')}
          className="bg-white rounded-2xl px-3.5 py-2.5 border border-blue-100 shadow-2xs flex-row items-center justify-between"
          activeOpacity={0.8}
        >
          <View className="flex-row items-center flex-1 pr-2">
            <View className="w-7 h-7 rounded-full bg-blue-50 items-center justify-center mr-2">
              <Ionicons name="business-outline" size={15} color="#0F2C59" />
            </View>
            <View className="flex-1">
              <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-xs">
                Academy Subscriptions & Complaints
              </Typography>
              <Typography variant="caption" color="muted" className="text-[10px] font-outfit" numberOfLines={1}>
                View training passes, schedules, or report issues
              </Typography>
            </View>
          </View>
          <View className="flex-row items-center">
            <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold text-[11px] mr-0.5">
              Passes
            </Typography>
            <Ionicons name="chevron-forward" size={14} color="#FF5100" />
          </View>
        </TouchableOpacity>
      </View>

      {sectionType === 'coaching' && (
        <>
          <View className="px-4 pt-2 pb-2">
            <View className="flex-row bg-white rounded-full border border-gray-200 overflow-hidden h-11">
              <TouchableOpacity 
                className={`flex-1 justify-center items-center ${activeTab === 'upcoming' ? 'bg-secondary' : 'bg-transparent'}`}
                onPress={() => setActiveTab('upcoming')}
              >
                <Typography variant="caption" color={activeTab === 'upcoming' ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold">
                  Upcoming
                </Typography>
              </TouchableOpacity>
              <TouchableOpacity 
                className={`flex-1 justify-center items-center ${activeTab === 'completed' ? 'bg-secondary' : 'bg-transparent'}`}
                onPress={() => setActiveTab('completed')}
              >
                <Typography variant="caption" color={activeTab === 'completed' ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold">
                  Completed
                </Typography>
              </TouchableOpacity>
            </View>
          </View>

          {isCurrentLoading ? (
            <View className="flex-1 justify-center items-center">
              <ActivityIndicator size="large" color="#FF5100" />
            </View>
          ) : displayBookings.length === 0 ? (
            <View className="flex-1 px-8 pt-20 items-center">
              <View className="w-16 h-16 rounded-full bg-white shadow-sm items-center justify-center mb-4 border border-gray-100">
                <Ionicons name="calendar-outline" size={32} color="#9CA3AF" />
              </View>
              <Typography variant="subtitle1" color="secondary" weight="semibold" className="mb-2 font-outfit-semibold">
                No Bookings Found
              </Typography>
              <Typography variant="body2" color="muted" align="center" className="mb-6 font-outfit">
                No {activeTab} bookings scheduled for your family members at the moment.
              </Typography>
              {activeTab === 'upcoming' && (
                <Button 
                  title="Find a Coach" 
                  onPress={() => router.push('/search')}
                  fullWidth={false}
                  className="px-6"
                />
              )}
            </View>
          ) : (
            <ScrollView 
              ref={scrollRef}
              showsVerticalScrollIndicator={false} 
              scrollEventThrottle={16}
              decelerationRate="normal"
              className="flex-1"
              contentContainerStyle={{ paddingLeft: 16, paddingRight: 16, paddingTop: 12, paddingBottom: Math.max(insets.bottom + 40, 60) }}
            >
              {displayBookings.map((booking: any) => {
                const rawResolvedCoach = resolveCoachName(booking);
                const coachIdStr = String(booking.coachId?._id || booking.coachId || booking.coach?._id || booking.coach || '');
                const coachName = rawResolvedCoach !== 'Coach' ? rawResolvedCoach : (coachNameById[coachIdStr] || 'Coach');
                const childName = resolveStudentName(booking);
                const normStatus = String(booking.status || '').toLowerCase();
                const statusLabel = normStatus ? normStatus.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Confirmed';
                const resolvedSport = resolveSessionSport(booking, booking.coach);
                const isConfirmedLike = ['confirmed', 'accepted', 'checked_in', 'started', 'in_progress', 'ongoing'].includes(normStatus);
                const displayDate = resolveSessionDate(booking.localDate || booking.startAt || booking.slot?.date || booking.date || booking.createdAt);
                const displayTime = resolveSessionTime(booking);
                
                return (
                  <View key={booking._id || booking.id} className="bg-white rounded-2xl p-4 mb-4 shadow-sm border border-gray-100">
                    <View className="flex-row justify-between items-center mb-3 border-b border-gray-100 pb-3">
                      <View className="flex-row items-center flex-1 mr-2">
                        <View className="w-10 h-10 rounded-full bg-[#F5E6D3] mr-3 items-center justify-center shadow-sm">
                          <Typography variant="subtitle2" color="primary" weight="bold" className="font-outfit-bold">
                            {childName.substring(0, 2).toUpperCase()}
                          </Typography>
                        </View>
                        <View className="flex-1">
                          <View className="flex-row items-center flex-wrap">
                            <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold mr-2">
                              {coachName}
                            </Typography>
                            <View className="bg-[#FFECE2] px-2 py-0.5 rounded-full mt-0.5">
                              <Typography variant="overline" color="primary" weight="bold" className="font-outfit-bold text-[8px]">
                                For {childName}
                              </Typography>
                            </View>
                          </View>
                          <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold">
                            {resolvedSport}
                          </Typography>
                        </View>
                      </View>
                      <View className={`px-2.5 py-1 rounded-md ${
                        isConfirmedLike
                          ? 'bg-green-50 border border-green-100' 
                          : normStatus === 'completed' 
                            ? 'bg-emerald-50 border border-emerald-100' 
                            : 'bg-orange-50 border border-orange-100'
                      }`}>
                        <Typography 
                          variant="caption" 
                          className={`${
                            isConfirmedLike
                              ? 'text-green-700' 
                              : normStatus === 'completed' 
                                ? 'text-emerald-700' 
                                : 'text-orange-700'
                          } font-outfit-bold text-[11px]`} 
                          weight="bold"
                        >
                          {statusLabel}
                        </Typography>
                      </View>
                    </View>

                    <View className="flex-row justify-between items-center mb-3">
                      <View className="flex-row items-center">
                        <Ionicons name="calendar-outline" size={16} color="#6B7280" className="mr-2" />
                        <Typography variant="body2" color="text" className="font-outfit">
                          {displayDate}
                        </Typography>
                      </View>
                      <View className="flex-row items-center">
                        <Ionicons name="time-outline" size={16} color="#6B7280" className="mr-2" />
                        <Typography variant="body2" color="text" className="font-outfit">
                          {displayTime}
                        </Typography>
                      </View>
                    </View>

                    <View className="flex-row justify-between items-center mt-1 pt-2 border-t border-gray-50">
                      {booking.attendanceOtp && isConfirmedLike ? (
                        <View className="bg-orange-50 px-3 py-1.5 rounded-xl border border-orange-200 flex-row items-center">
                          <Ionicons name="key-outline" size={13} color="#FF5100" className="mr-1.5" />
                          <Typography variant="caption" className="text-orange-900 font-bold font-outfit-bold text-xs tracking-wider">
                            OTP: {booking.attendanceOtp}
                          </Typography>
                        </View>
                      ) : (normStatus === 'completed' || activeTab === 'completed') ? (
                        <TouchableOpacity
                          onPress={() => router.push({
                            pathname: '/review-player',
                            params: {
                              bookingId: booking._id || booking.id,
                              coachId: booking.coach?._id || booking.coachId || booking.coach?.id,
                              coachName: coachName,
                              dateDisplay: displayDate,
                              sport: resolvedSport,
                              type: 'coach'
                            }
                          })}
                          className="bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl flex-row items-center active:opacity-80"
                        >
                          <Ionicons name="star" size={13} color="#D97706" style={{ marginRight: 4 }} />
                          <Typography variant="caption" className="text-amber-800 font-bold font-outfit-bold text-xs">
                            Review Coach
                          </Typography>
                        </TouchableOpacity>
                      ) : (
                        <View />
                      )}

                      <View className="w-28">
                        <Button 
                          title="Details" 
                          variant="outline" 
                          size="sm"
                          onPress={() => router.push({
                            pathname: '/session-summary',
                            params: { 
                              id: booking._id || booking.id, 
                              status: booking.status,
                              coachSport: resolvedSport,
                              coachName: coachName
                            }
                          })}
                        />
                      </View>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          )}
        </>
      )}

      {sectionType === 'tournaments' && (
        <>
          <View className="px-4 pt-2 pb-1">
            <View className="bg-white rounded-2xl p-3 flex-row items-center justify-between border border-gray-200 shadow-sm">
              <View className="flex-row items-center flex-1 mr-2">
                <View className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200 items-center justify-center mr-2.5">
                  <Ionicons name="receipt-outline" size={18} color="#FF5100" />
                </View>
                <View>
                  <Typography variant="caption" color="muted" className="font-outfit text-[11px] uppercase tracking-wider">
                    Total Tournaments Paid
                  </Typography>
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-sm">
                    ₹{totalPaidAmount.toLocaleString('en-IN')}
                  </Typography>
                </View>
              </View>

              {allInvoices.length > 0 && (
                <TouchableOpacity
                  onPress={() => router.push('/my-tournaments')}
                  className="px-3 py-1.5 bg-[#FF5100] rounded-xl flex-row items-center shadow-xs"
                >
                  <Ionicons name="document-text-outline" size={13} color="white" style={{ marginRight: 4 }} />
                  <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold text-xs">
                    Invoices ({allInvoices.length})
                  </Typography>
                </TouchableOpacity>
              )}
            </View>
          </View>

          <View className="px-4 pt-2 pb-2">
            <View className="flex-row bg-white rounded-full border border-gray-200 overflow-hidden h-11">
              <TouchableOpacity 
                className={`flex-1 justify-center items-center ${tournTab === 'confirmed' ? 'bg-secondary' : 'bg-transparent'}`}
                onPress={() => setTournTab('confirmed')}
              >
                <Typography variant="caption" color={tournTab === 'confirmed' ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold">
                  Confirmed ({confirmedTournaments.length})
                </Typography>
              </TouchableOpacity>
              <TouchableOpacity 
                className={`flex-1 justify-center items-center ${tournTab === 'pending' ? 'bg-secondary' : 'bg-transparent'}`}
                onPress={() => setTournTab('pending')}
              >
                <Typography variant="caption" color={tournTab === 'pending' ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold">
                  Pending ({pendingTournaments.length})
                </Typography>
              </TouchableOpacity>
            </View>
          </View>

          {isCurrentLoading ? (
            <View className="flex-1 justify-center items-center">
              <ActivityIndicator size="large" color="#FF5100" />
              <Typography variant="caption" color="muted" className="mt-2 font-outfit">
                Loading family tournament registrations...
              </Typography>
            </View>
          ) : displayTournaments.length === 0 ? (
            <View className="flex-1 px-8 pt-20 items-center">
              <View className="w-16 h-16 rounded-full bg-white shadow-sm items-center justify-center mb-4 border border-gray-100">
                <Ionicons 
                  name={tournTab === 'confirmed' ? 'trophy-outline' : 'checkmark-done-circle-outline'} 
                  size={32} 
                  color={tournTab === 'confirmed' ? '#9CA3AF' : '#10B981'} 
                />
              </View>
              <Typography variant="subtitle1" color="secondary" weight="semibold" className="mb-2 font-outfit-semibold">
                {tournTab === 'confirmed' ? 'No Confirmed Tournaments' : 'No Pending Payments'}
              </Typography>
              <Typography variant="body2" color="muted" align="center" className="mb-6 font-outfit">
                {tournTab === 'confirmed' 
                  ? "No confirmed tournament registrations found for your family yet. Explore upcoming tournaments and register your child!"
                  : "Great news! You have no pending tournament payments for your family."}
              </Typography>
              {tournTab === 'confirmed' ? (
                <Button 
                  title="Explore Tournaments" 
                  onPress={() => router.push('/(parent)/(parent-tabs)/tournaments')}
                  fullWidth={false}
                  className="px-6"
                />
              ) : (
                <Button 
                  title="View Confirmed" 
                  onPress={() => setTournTab('confirmed')}
                  fullWidth={false}
                  className="px-6"
                />
              )}
            </View>
          ) : (
            <ScrollView 
              showsVerticalScrollIndicator={false} 
              className="flex-1"
              contentContainerStyle={{ paddingLeft: 16, paddingRight: 16, paddingTop: 12, paddingBottom: Math.max(insets.bottom + 110, 130) }}
            >
              {tournTab === 'pending' && pendingTournaments.length > 0 && (
                <View className="flex-row justify-between items-center mb-3 px-1">
                  <Typography variant="caption" color="muted" className="font-outfit">
                    {pendingTournaments.length} Pending Registration{pendingTournaments.length > 1 ? 's' : ''}
                  </Typography>
                  <TouchableOpacity
                    onPress={handleClearAllPending}
                    className="flex-row items-center px-2.5 py-1.5 bg-red-50 border border-red-200 rounded-xl active:bg-red-100 shadow-xs"
                  >
                    <Ionicons name="trash-outline" size={13} color="#EF4444" style={{ marginRight: 4 }} />
                    <Typography variant="caption" weight="bold" className="font-outfit-bold text-red-600 text-xs">
                      Clear All Pending
                    </Typography>
                  </TouchableOpacity>
                </View>
              )}

              {displayTournaments.map((reg: any, idx: number) => {
                const regId = reg._id || reg.id || idx.toString();
                const tournamentObj = reg.tournamentId || reg.tournament || {};
                const tournamentName = tournamentObj.name || tournamentObj.title || reg.tournamentName || 'Tournament';
                const categoryName = reg.categoryName || reg.category?.name || reg.category || 'Open Division';
                const participantName = reg.childName || reg.participantName || reg.name || 'Child';
                const confirmed = isRegConfirmed(reg);
                const fee = Number(reg.amount || reg.fee || reg.category?.fee || 0);
                const dateStr = reg.createdAt ? new Date(reg.createdAt).toLocaleDateString() : '';

                return (
                  <View 
                    key={regId}
                    className="bg-white rounded-3xl p-5 mb-4 shadow-sm border border-gray-100"
                  >
                    <View className="flex-row items-center justify-between mb-3 border-b border-gray-100 pb-3">
                      <View className="flex-row items-center flex-1 mr-2">
                        <View className="w-10 h-10 rounded-2xl bg-orange-50 items-center justify-center mr-3 border border-orange-100">
                          <Ionicons name="trophy" size={20} color="#FF5100" />
                        </View>
                        <View className="flex-1">
                          <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold" numberOfLines={1}>
                            {tournamentName}
                          </Typography>
                          <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold mt-0.5">
                            {categoryName}
                          </Typography>
                        </View>
                      </View>

                      <View className={`px-2.5 py-1 rounded-full border ${confirmed ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
                        <Typography 
                          variant="caption" 
                          weight="bold" 
                          className={`font-outfit-bold text-[10px] ${confirmed ? 'text-emerald-700' : 'text-amber-700'}`}
                        >
                          {confirmed ? (fee > 0 ? `PAID ₹${fee}` : 'REGISTERED') : 'PAYMENT PENDING'}
                        </Typography>
                      </View>
                    </View>

                    <View className="bg-gray-50 rounded-2xl p-3 mb-3 border border-gray-100">
                      <View className="flex-row justify-between items-center">
                        <Typography variant="caption" color="muted" className="font-outfit">Participant</Typography>
                        <View className="bg-orange-100/70 px-2.5 py-0.5 rounded-full flex-row items-center">
                          <Ionicons name="person" size={11} color="#FF5100" style={{ marginRight: 4 }} />
                          <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold text-xs">
                            {participantName}
                          </Typography>
                        </View>
                      </View>
                      {(reg.phone || user?.phone) ? (
                        <View className="flex-row justify-between items-center mt-1.5">
                          <Typography variant="caption" color="muted" className="font-outfit">Contact</Typography>
                          <Typography variant="caption" color="secondary" weight="medium" className="font-outfit text-xs">
                            +91 {reg.phone || user?.phone}
                          </Typography>
                        </View>
                      ) : null}
                      {regId && !regId.startsWith('synth_') && !regId.startsWith('tourn_reg_') ? (
                        <View className="flex-row justify-between items-center mt-1.5">
                          <Typography variant="caption" color="muted" className="font-outfit">Registration ID</Typography>
                          <Typography variant="caption" color="secondary" weight="medium" className="font-outfit text-xs">
                            #{regId.length > 8 ? regId.slice(-8) : regId}
                          </Typography>
                        </View>
                      ) : null}
                      {reg.invoiceNumber ? (
                        <View className="flex-row justify-between items-center mt-1.5">
                          <Typography variant="caption" color="muted" className="font-outfit">Invoice</Typography>
                          <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold text-xs">
                            #{reg.invoiceNumber}
                          </Typography>
                        </View>
                      ) : null}
                      {fee > 0 ? (
                        <View className="flex-row justify-between items-center mt-1.5">
                          <Typography variant="caption" color="muted" className="font-outfit">Fee</Typography>
                          <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold">
                            ₹{fee}
                          </Typography>
                        </View>
                      ) : null}
                    </View>

                    <View className="flex-row items-center justify-between pt-1">
                      <Typography variant="caption" color="muted" className="font-outfit text-xs">
                        {dateStr ? `Reg: ${dateStr}` : 'Confirmed'}
                      </Typography>

                      <View className="flex-row items-center gap-2">
                        {confirmed ? (
                          <TouchableOpacity
                            onPress={() => handleDownloadInvoice(regId, reg.invoiceId)}
                            className="px-3 py-1.5 bg-orange-50 border border-orange-200 rounded-xl flex-row items-center shadow-xs"
                          >
                            <Ionicons name="download-outline" size={14} color="#FF5100" style={{ marginRight: 4 }} />
                            <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold text-xs">
                              Invoice
                            </Typography>
                          </TouchableOpacity>
                        ) : (
                          <View className="flex-row items-center gap-1.5">
                            <TouchableOpacity
                              onPress={() => handleResumePayment(reg)}
                              disabled={isResumingPayment}
                              className="px-3 py-1.5 bg-[#FF5100] rounded-xl flex-row items-center shadow-xs"
                            >
                              <Ionicons name="card-outline" size={14} color="white" style={{ marginRight: 4 }} />
                              <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold text-xs">
                                Pay Now {fee > 0 ? `(₹${fee})` : ''}
                              </Typography>
                            </TouchableOpacity>

                            <TouchableOpacity
                              onPress={() => handleDeleteRegistration(reg)}
                              className="px-2.5 py-1.5 bg-red-50 border border-red-200 rounded-xl flex-row items-center justify-center shadow-xs active:bg-red-100"
                            >
                              <Ionicons name="trash-outline" size={13} color="#EF4444" style={{ marginRight: 4 }} />
                              <Typography variant="caption" weight="bold" className="font-outfit-bold text-red-600 text-xs">
                                Delete
                              </Typography>
                            </TouchableOpacity>
                          </View>
                        )}

                        <TouchableOpacity
                          onPress={() => setSelectedReg(reg)}
                          className="px-3 py-1.5 bg-[#0F2C59] rounded-xl flex-row items-center shadow-xs"
                        >
                          <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold text-xs">
                            Details
                          </Typography>
                          <Ionicons name="chevron-forward" size={13} color="white" style={{ marginLeft: 3 }} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          )}
        </>
      )}

      <Modal
        visible={!!selectedReg}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedReg(null)}
      >
        <View className="flex-1 bg-black/60 justify-end">
          <TouchableOpacity 
            className="flex-1" 
            activeOpacity={1} 
            onPress={() => setSelectedReg(null)} 
          />
          <View 
            className="bg-white rounded-t-[32px] px-6 pt-5 pb-8 shadow-2xl border-t border-gray-200"
            style={{ paddingBottom: Math.max(insets.bottom + 20, 32) }}
          >
            <View className="w-12 h-1 bg-gray-300 rounded-full self-center mb-4" />

            <View className="flex-row justify-between items-center mb-4">
              <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold">
                Tournament Entry
              </Typography>
              <TouchableOpacity 
                onPress={() => setSelectedReg(null)}
                className="w-8 h-8 rounded-full bg-gray-100 items-center justify-center"
              >
                <Ionicons name="close" size={20} color="#0F2C59" />
              </TouchableOpacity>
            </View>

            {selectedReg && (() => {
              const modalRegConfirmed = isRegConfirmed(selectedReg);
              const modalFee = Number(selectedReg.amount || selectedReg.fee || selectedReg.category?.fee || 0);

              return (
                <View style={{ gap: 16 }}>
                  <View className={`p-4 rounded-2xl border ${modalRegConfirmed ? 'bg-orange-50/70 border-orange-100' : 'bg-amber-50 border-amber-200'}`}>
                    <Typography 
                      variant="caption" 
                      weight="bold" 
                      className={`font-outfit-bold uppercase text-[10px] tracking-wider ${modalRegConfirmed ? 'text-primary' : 'text-amber-800'}`}
                    >
                      {modalRegConfirmed ? 'CONFIRMED REGISTRATION' : 'PAYMENT PENDING'}
                    </Typography>
                    <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold mt-0.5">
                      {selectedReg.tournament?.name || selectedReg.tournamentName || selectedReg.tournamentId?.name || 'Tournament'}
                    </Typography>
                    <Typography variant="body2" color="muted" className="font-outfit mt-1">
                      Category: <Typography weight="bold">{selectedReg.categoryName || selectedReg.category || 'Standard'}</Typography>
                    </Typography>
                    <Typography variant="caption" color="secondary" className="font-outfit mt-1">
                      Registration ID: #{selectedReg._id || selectedReg.id}
                    </Typography>
                    {!modalRegConfirmed && (
                      <Typography variant="caption" className="text-amber-700 font-outfit mt-1">
                        Complete payment to confirm registration for your child in this tournament.
                      </Typography>
                    )}
                  </View>

                  <View className="bg-gray-50 rounded-2xl p-4 border border-gray-100">
                    <View className="flex-row justify-between py-1.5 border-b border-gray-200/60">
                      <Typography variant="body2" color="muted" className="font-outfit">Participant (Child)</Typography>
                      <Typography variant="body2" color="primary" weight="bold" className="font-outfit-bold">
                        {selectedReg.childName || selectedReg.participantName || selectedReg.name || 'Child'}
                      </Typography>
                    </View>

                    {selectedReg.partnerName ? (
                      <View className="flex-row justify-between py-1.5 border-b border-gray-200/60">
                        <Typography variant="body2" color="muted" className="font-outfit">Partner / Team</Typography>
                        <Typography variant="body2" color="secondary" weight="medium" className="font-outfit">
                          {selectedReg.partnerName}
                        </Typography>
                      </View>
                    ) : null}

                    {selectedReg.phone ? (
                      <View className="flex-row justify-between py-1.5 border-b border-gray-200/60">
                        <Typography variant="body2" color="muted" className="font-outfit">Mobile</Typography>
                        <Typography variant="body2" color="secondary" weight="medium" className="font-outfit">
                          +91 {selectedReg.phone}
                        </Typography>
                      </View>
                    ) : null}

                    {selectedReg.email ? (
                      <View className="flex-row justify-between py-1.5 border-b border-gray-200/60">
                        <Typography variant="body2" color="muted" className="font-outfit">Email</Typography>
                        <Typography variant="body2" color="secondary" weight="medium" className="font-outfit">
                          {selectedReg.email}
                        </Typography>
                      </View>
                    ) : null}

                    <View className="flex-row justify-between py-1.5">
                      <Typography variant="body2" color="muted" className="font-outfit">Payment Status</Typography>
                      <Typography 
                        variant="body2" 
                        weight="bold" 
                        className={`font-outfit-bold uppercase ${modalRegConfirmed ? 'text-emerald-600' : 'text-amber-600'}`}
                      >
                        {modalRegConfirmed ? (selectedReg.paymentStatus || 'PAID') : 'PENDING'}
                      </Typography>
                    </View>
                  </View>

                  {modalRegConfirmed ? (
                    <Button
                      title="Download Invoice (PDF)"
                      onPress={() => handleDownloadInvoice(selectedReg._id || selectedReg.id, selectedReg.invoiceId)}
                      isLoading={isDownloadingInvoice}
                      className="mt-1"
                    />
                  ) : (
                    <>
                      <Button
                        title={`Pay Now (₹${modalFee})`}
                        onPress={() => handleResumePayment(selectedReg)}
                        isLoading={isResumingPayment}
                        className="mt-1"
                      />

                      <TouchableOpacity
                        onPress={() => handleDeleteRegistration(selectedReg)}
                        className="py-3 px-4 rounded-2xl border border-red-200 bg-red-50 flex-row items-center justify-center mt-1"
                      >
                        <Ionicons name="trash-outline" size={16} color="#EF4444" style={{ marginRight: 6 }} />
                        <Typography variant="body2" weight="bold" className="font-outfit-bold text-red-600">
                          Delete Pending Registration
                        </Typography>
                      </TouchableOpacity>
                    </>
                  )}

                  <Button
                    title="Close"
                    variant="white"
                    onPress={() => setSelectedReg(null)}
                  />
                </View>
              );
            })()}
          </View>
        </View>
      </Modal>

      <Modal
        visible={isRazorpayModalVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={handleCloseRazorpay}
      >
        <View style={{ flex: 1, backgroundColor: '#0F2C59', paddingTop: insets.top }}>
          <View className="flex-row items-center justify-between px-4 py-3.5 bg-[#0F2C59] border-b border-white/10">
            <View className="flex-row items-center flex-1 mr-3">
              <View className="w-9 h-9 rounded-full bg-white/10 items-center justify-center mr-3 border border-white/15">
                <Ionicons name="shield-checkmark" size={18} color="#FF5100" />
              </View>
              <View className="flex-1">
                <Typography variant="subtitle1" color="white" weight="bold" className="font-outfit-bold text-sm">
                  {paymentMode === 'qr' 
                    ? 'Scan QR Code to Pay' 
                    : paymentMode === 'upi_id' 
                    ? 'Approve Payment on UPI App' 
                    : 'Complete Payment'}
                </Typography>
                <Typography variant="caption" color="light" className="font-outfit opacity-75 text-[11px]">
                  {paymentMode === 'qr'
                    ? 'Scan using Google Pay, PhonePe, Paytm on other phone'
                    : paymentMode === 'upi_id'
                    ? `Payment request sent to ${upiId.trim() || 'UPI ID'}`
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

          {/* Payment Method Switcher Tabs */}
          <View className="flex-row bg-[#081B36] px-3 py-2 border-b border-white/10 gap-2">
            <TouchableOpacity
              onPress={() => setPaymentMode('standard')}
              className={`flex-1 py-1.5 px-2 rounded-lg items-center ${paymentMode === 'standard' ? 'bg-[#FF5100]' : 'bg-white/10'}`}
            >
              <Typography variant="caption" color="white" weight="bold" className="text-[11px] font-outfit-bold">
                Apps / Cards
              </Typography>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setPaymentMode('upi_id')}
              className={`flex-1 py-1.5 px-2 rounded-lg items-center ${paymentMode === 'upi_id' ? 'bg-[#FF5100]' : 'bg-white/10'}`}
            >
              <Typography variant="caption" color="white" weight="bold" className="text-[11px] font-outfit-bold">
                Enter UPI ID
              </Typography>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setPaymentMode('qr')}
              className={`flex-1 py-1.5 px-2 rounded-lg items-center ${paymentMode === 'qr' ? 'bg-[#FF5100]' : 'bg-white/10'}`}
            >
              <Typography variant="caption" color="white" weight="bold" className="text-[11px] font-outfit-bold">
                Scan QR Code
              </Typography>
            </TouchableOpacity>
          </View>

          {paymentMode === 'upi_id' && (
            <View className="px-3.5 py-2.5 bg-white border-b border-gray-200">
              <Typography variant="caption" weight="medium" color="secondary" className="font-outfit-medium mb-1 text-[11px]">
                Enter UPI ID (e.g. name@okhdfcbank or 9876543210@paytm)
              </Typography>
              <TextInput
                placeholder="yourname@okhdfcbank"
                value={upiId}
                onChangeText={(txt) => {
                  setUpiId(txt.trim());
                  if (upiError) setUpiError(null);
                }}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                leftIcon={<Ionicons name="at-circle-outline" size={18} color="#FF5100" />}
                error={upiError || undefined}
              />
              <View className="flex-row flex-wrap gap-1 -mt-2 mb-1">
                {['@okhdfcbank', '@oksbi', '@paytm', '@ybl', '@upi'].map((suffix) => (
                  <TouchableOpacity
                    key={suffix}
                    onPress={() => {
                      const base = upiId.includes('@') ? upiId.split('@')[0] : upiId;
                      setUpiId((base || 'username') + suffix);
                      if (upiError) setUpiError(null);
                    }}
                    className="bg-gray-100 px-2 py-0.5 rounded-full"
                  >
                    <Typography variant="caption" color="primary" weight="semibold" className="text-[10px] font-outfit-semibold">
                      {suffix}
                    </Typography>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {paymentMode === 'qr' && (
            <View className="px-3.5 py-2 bg-emerald-50 border-b border-emerald-100 flex-row items-center">
              <Ionicons name="scan-circle" size={18} color="#059669" style={{ marginRight: 6 }} />
              <Typography variant="caption" color="secondary" className="font-outfit text-[11px] flex-1">
                Scan the QR code displayed below using Google Pay, PhonePe, Paytm or BHIM on your other phone.
              </Typography>
            </View>
          )}

          <View style={{ flex: 1, backgroundColor: paymentMode !== 'standard' ? '#0F2C59' : '#F9FAFB', paddingBottom: insets.bottom }}>
            {razorpayOrder && (
              <WebView
                key={`${paymentMode}_${upiId}_${razorpayOrder.orderId}`}
                originWhitelist={['*']}
                source={{ html: generateRazorpayHtml() }}
                onMessage={handleRazorpayMessage}
                javaScriptEnabled={true}
                domStorageEnabled={true}
                userAgent={
                  paymentMode !== 'standard' 
                    ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36" 
                    : undefined
                }
                onShouldStartLoadWithRequest={(request) => {
                  if (paymentMode !== 'standard') {
                    if (request.url.startsWith('upi:') || request.url.startsWith('intent:')) {
                      return false;
                    }
                  }
                  return true;
                }}
                scalesPageToFit={true}
                style={{ flex: 1, backgroundColor: paymentMode !== 'standard' ? '#0F2C59' : '#F9FAFB' }}
                startInLoadingState={true}
                renderLoading={() => (
                  <View className="absolute inset-0 items-center justify-center bg-[#F9FAFB]">
                    <ActivityIndicator size="large" color="#FF5100" />
                    <Typography variant="body2" color="secondary" weight="bold" className="font-outfit-bold mt-3">
                      {paymentMode === 'qr'
                        ? 'Generating QR Code...'
                        : paymentMode === 'upi_id'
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
    </SafeAreaView>
  );
}
