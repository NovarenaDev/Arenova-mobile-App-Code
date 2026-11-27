import React, { useState } from 'react';
import { View, ScrollView, TouchableOpacity, ActivityIndicator, Image, Modal, Alert, KeyboardAvoidingView, Platform, Linking } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, TextInput } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, RAZORPAY_KEY_ID } from '@/services/api';
import { useAuthStore, showThemedModal } from '@/store';
import { getTournamentBanner } from '@/utils/tournamentImages';
import { 
  unmarkPendingTournamentAsDeleted, 
  markTournamentAsConfirmed, 
  getConfirmedTournamentIds,
  normalizeInvoices,
  invoiceMatchesRegistration,
  isTournamentInvoice,
  isTournamentCompleted,
  isTournamentRegistrationClosed
} from '@/utils/deletedTournaments';

export default function TournamentDetailsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, children: storedChildren } = useAuthStore();
  const queryClient = useQueryClient();

  const [selectedCategory, setSelectedCategory] = useState<any>(null);
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [regName, setRegName] = useState(user?.name || '');
  const [regPhone, setRegPhone] = useState(user?.phone || '');
  const [regEmail, setRegEmail] = useState(user?.email || '');
  const [partnerName, setPartnerName] = useState('');
  const [regStep, setRegStep] = useState<1 | 2>(1);

  const [isRegisterModalVisible, setIsRegisterModalVisible] = useState(false);
  const [registerError, setRegisterError] = useState<string | null>(null);

  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'standard' | 'upi_id' | 'qr'>('standard');
  const [upiId, setUpiId] = useState('');
  const [upiError, setUpiError] = useState<string | null>(null);
  const [isRazorpayModalVisible, setIsRazorpayModalVisible] = useState(false);
  const [razorpayOrder, setRazorpayOrder] = useState<{
    orderId: string;
    amount: number;
    keyId: string;
    currency?: string;
  } | null>(null);
  const [pendingRegistrationId, setPendingRegistrationId] = useState<string | null>(null);

  const [confirmedRegistration, setConfirmedRegistration] = useState<any>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [isDownloadingInvoice, setIsDownloadingInvoice] = useState(false);
  const [locallyConfirmedIds, setLocallyConfirmedIds] = useState<string[]>([]);

  React.useEffect(() => {
    getConfirmedTournamentIds().then(setLocallyConfirmedIds);
  }, []);

  const { data: tournamentResponse, isLoading, error } = useQuery({
    queryKey: ['novareTournament', id],
    queryFn: async () => {
      if (!id) return null;
      const res = await api.get(`/novare/tournaments/${id}`);
      return res.data?.data || res.data;
    },
    enabled: !!id,
  });

  const { data: myRegistrationsResponse } = useQuery({
    queryKey: ['myTournamentRegistrations'],
    queryFn: async () => {
      const res = await api.get('/novare/registrations/my');
      return res.data?.data || res.data;
    }
  });

  const { data: invoicesResponse } = useQuery({
    queryKey: ['invoices'],
    queryFn: async () => {
      const res = await api.get('/invoices/my', { params: { limit: 50 } });
      return res.data?.data || res.data || [];
    }
  });

  const tournament = tournamentResponse;

  const rawMyRegs = Array.isArray(myRegistrationsResponse) 
    ? myRegistrationsResponse 
    : (myRegistrationsResponse?.registrations || myRegistrationsResponse?.data || []);

  const invoicesList = normalizeInvoices(invoicesResponse);

  let existingConfirmedReg = rawMyRegs.find((r: any) => {
    const tId = String(r.tournamentId?._id || r.tournamentId || r.tournament?._id || r.tournament || '');
    if (tId !== String(id)) return false;

    const rid = r._id || r.id;
    if (rid && locallyConfirmedIds.includes(rid)) return true;
    if (locallyConfirmedIds.includes(String(id))) return true;

    const hasInvoice = invoicesList.some((inv: any) => invoiceMatchesRegistration(inv, r));
    if (hasInvoice) return true;

    const paymentStatus = String(r.paymentStatus || '').toUpperCase();
    const registrationStatus = String(r.registrationStatus || r.status || '').toUpperCase();

    if (registrationStatus === 'CANCELLED' || registrationStatus === 'REJECTED' || paymentStatus === 'REFUNDED') {
      return false;
    }
    if (r.invoiceId || r.invoice) return true;
    const isPaid = paymentStatus === 'PAID' || paymentStatus === 'COMPLETED' || paymentStatus === 'VERIFIED' || paymentStatus === 'SUCCESS';
    if (isPaid) return true;
    if (registrationStatus === 'CONFIRMED' || registrationStatus === 'VERIFIED' || registrationStatus === 'REGISTERED') return true;

    return false;
  });

  if (!existingConfirmedReg) {
    const matchingTournInvoice = invoicesList.find((inv: any) => {
      const invTournId = String(inv.tournamentId || inv.tournament?._id || inv.tournament || inv.metadata?.tournamentId || '');
      return invTournId === String(id);
    });
    if (matchingTournInvoice) {
      existingConfirmedReg = {
        _id: matchingTournInvoice.registrationId || matchingTournInvoice._id,
        id: matchingTournInvoice.registrationId || matchingTournInvoice._id,
        tournamentId: id,
        tournamentName: matchingTournInvoice.tournamentName || matchingTournInvoice.title || tournament?.name,
        categoryName: matchingTournInvoice.categoryName || 'Confirmed Entry',
        amount: matchingTournInvoice.total || matchingTournInvoice.amount || 0,
        paymentStatus: 'PAID',
        registrationStatus: 'CONFIRMED',
        invoiceId: matchingTournInvoice._id || matchingTournInvoice.id,
      };
    }
  }

  const { data: childrenResponse } = useQuery({
    queryKey: ['children'],
    queryFn: async () => {
      const res = await api.get('/users/me/children');
      return res.data;
    },
    enabled: user?.role === 'parent',
  });

  const serverChildren = childrenResponse?.data || childrenResponse?.children || [];
  const childrenList = Array.isArray(serverChildren) && serverChildren.length > 0 ? serverChildren : storedChildren || [];

  const getCategoryFee = (cat: any) => {
    if (typeof cat === 'object' && cat !== null && cat.fee !== undefined && !isNaN(Number(cat.fee))) {
      return Number(cat.fee);
    }
    if (typeof cat === 'object' && cat !== null && cat.price !== undefined && !isNaN(Number(cat.price))) {
      return Number(cat.price);
    }
    if (tournament?.entryFee !== undefined && !isNaN(Number(tournament.entryFee))) {
      return Number(tournament.entryFee);
    }
    if (tournament?.fee !== undefined && !isNaN(Number(tournament.fee))) {
      return Number(tournament.fee);
    }
    return 0;
  };

  const handleDownloadInvoice = async (registrationId?: string) => {
    setIsDownloadingInvoice(true);
    try {
      let invoiceId = null;
      const targetRegId = registrationId || confirmedRegistration?._id || confirmedRegistration?.id;

      const match = invoicesList.find((inv: any) => {
        if (targetRegId && invoiceMatchesRegistration(inv, { _id: targetRegId, id: targetRegId })) return true;
        const invTournId = String(inv.tournamentId || inv.tournament?._id || inv.tournament || inv.metadata?.tournamentId || '');
        if (invTournId === String(id)) return true;
        return false;
      }) || invoicesList[0];

      if (match) {
        invoiceId = match._id || match.id;
      }

      if (!invoiceId) {
        try {
          const freshRes = await api.get('/invoices/my', { params: { limit: 25 } });
          const freshList = normalizeInvoices(freshRes.data);
          const freshMatch = freshList.find((inv: any) => {
            const invTournId = String(inv.tournamentId || inv.tournament?._id || inv.tournament || inv.metadata?.tournamentId || '');
            return invTournId === String(id);
          }) || freshList[0];
          if (freshMatch) {
            invoiceId = freshMatch._id || freshMatch.id;
          }
        } catch (_) {}
      }

      if (!invoiceId) {
        Alert.alert(
          'Invoice Being Prepared',
          'Your registration invoice PDF is currently being generated. You can view and download it anytime from My Tournaments in your Profile.'
        );
        setIsDownloadingInvoice(false);
        return;
      }

      const downloadRes = await api.get(`/invoices/${invoiceId}/download`);
      const downloadData = downloadRes.data?.data || downloadRes.data;
      const pdfUrl = downloadData?.downloadUrl || downloadData?.url || downloadData?.pdfUrl;

      if (pdfUrl) {
        await Linking.openURL(pdfUrl);
      } else {
        Alert.alert('Notice', 'Invoice PDF will be ready in a few moments.');
      }
      setIsDownloadingInvoice(false);
    } catch (err: any) {
      setIsDownloadingInvoice(false);
      const status = err?.response?.status;
      if (status === 400) {
        Alert.alert(
          'PDF Being Generated',
          'Your invoice PDF is currently being prepared on the server. Please tap download again in a moment.'
        );
      } else {
        Alert.alert('Invoice', err?.response?.data?.message || 'Invoice will be ready shortly in My Tournaments.');
      }
    }
  };

  const handleOpenRegisterModal = (cat?: any) => {
    if (isTournamentCompleted(tournament)) {
      Alert.alert(
        'Tournament Concluded',
        'This tournament has already ended. Registrations are closed.',
        [{ text: 'OK' }]
      );
      return;
    }

    if (isTournamentRegistrationClosed(tournament)) {
      Alert.alert(
        'Registrations Closed',
        'Registrations for this tournament are currently closed.',
        [{ text: 'OK' }]
      );
      return;
    }

    if (existingConfirmedReg) {
      const registeredPhone = existingConfirmedReg.phone || existingConfirmedReg.mobileNumber || user?.phone || '';
      Alert.alert(
        'Already Registered',
        `You have already registered for ${tournament?.name || 'this tournament'} with mobile number +91 ${registeredPhone}.\n\nRegistration ID: #${existingConfirmedReg._id || existingConfirmedReg.id}`,
        [
          { text: 'OK', style: 'cancel' },
          { text: 'Download Invoice', onPress: () => handleDownloadInvoice(existingConfirmedReg._id || existingConfirmedReg.id) },
          { text: 'My Registrations', onPress: () => router.push('/my-tournaments') }
        ]
      );
      return;
    }

    const targetCat = cat || (tournament?.categories?.[0] || null);
    setSelectedCategory(targetCat);
    setRegisterError(null);
    setRegStep(1);
    setRegName(user?.name || '');
    setRegPhone(user?.phone || '');
    setRegEmail(user?.email || '');
    setPartnerName('');
    if (childrenList.length > 0 && !selectedChildId) {
      setSelectedChildId(childrenList[0]._id || childrenList[0].id || '');
    }
    setIsRegisterModalVisible(true);
  };

  const handleProceedToReview = () => {
    setRegisterError(null);
    const cleanPhone = regPhone.trim();
    const cleanEmail = regEmail.trim();

    if (!cleanPhone || cleanPhone.replace(/[^0-9]/g, '').length < 10) {
      setRegisterError('Please enter a valid 10-digit mobile number for registration.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setRegisterError('Please enter a valid email address for tournament communications and invoice receipt.');
      return;
    }
    if (user?.role === 'parent' && !selectedChildId && childrenList.length > 0) {
      setRegisterError('Please select a child profile for registration.');
      return;
    }
    setRegStep(2);
  };

  const handleInitiatePayment = async () => {
    setRegisterError(null);

    const fee = getCategoryFee(selectedCategory);
    if (fee > 0 && selectedPaymentMethod === 'upi_id') {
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

    setIsProcessingPayment(true);

    const categoryIdVal = selectedCategory?._id || selectedCategory?.id || selectedCategory?.name || selectedCategory;
    const categoryNameVal = typeof selectedCategory === 'string' ? selectedCategory : (selectedCategory?.name || selectedCategory?.title || 'Open Division');

    const payload: any = {
      categoryId: categoryIdVal,
      category: categoryNameVal,
      categoryName: categoryNameVal,
      phone: regPhone.trim() || user?.phone || '',
      mobileNumber: regPhone.trim() || user?.phone || '',
      email: regEmail.trim() || user?.email || '',
      name: regName.trim() || user?.name || 'Athlete',
      amount: fee,
      fee: fee,
    };

    if (partnerName.trim()) {
      payload.partnerName = partnerName.trim();
      payload.teamName = partnerName.trim();
    }

    let participantDisplayName = regName.trim() || user?.name || 'Player';
    if (user?.role === 'parent') {
      if (selectedChildId) {
        payload.childId = selectedChildId;
        payload.participantId = selectedChildId;
        const childObj = childrenList.find((c: any) => (c._id || c.id) === selectedChildId);
        if (childObj?.name) {
          payload.childName = childObj.name;
          payload.participantName = childObj.name;
          participantDisplayName = childObj.name;
        }
      }
    } else {
      payload.participantName = participantDisplayName;
    }

    try {
      const regRes = await api.post(`/novare/tournaments/${id}/register`, payload);
      const resPayload = regRes.data;
      const regData = resPayload?.data || resPayload?.registration || resPayload;

      const regId = 
        regData?._id || 
        regData?.id || 
        regData?.registration?._id || 
        regData?.registration?.id || 
        regData?.registrationId || 
        resPayload?.registration?._id || 
        resPayload?.registration?.id || 
        resPayload?.registrationId || 
        resPayload?._id || 
        resPayload?.id;

      if (!regId) {
        throw new Error(resPayload?.message || 'Registration could not be created. Please try again.');
      }

      setPendingRegistrationId(regId);
      const regSummary = {
        ...(typeof regData === 'object' ? regData : {}),
        _id: regId,
        id: regId,
        tournamentName: tournament?.name || tournament?.title,
        categoryName: categoryNameVal,
        amount: fee,
        participantName: participantDisplayName,
        paymentStatus: 'PENDING',
        registrationStatus: 'PENDING_PAYMENT',
      };
      setConfirmedRegistration(regSummary);

      if (fee === 0) {
        try {
          await api.post(`/novare/registrations/${regId}/verify-payment`, {
            transactionId: 'FREE_ENTRY',
            paymentStatus: 'PAID',
            registrationStatus: 'CONFIRMED',
            status: 'verified'
          });
        } catch (e) {}

        setIsProcessingPayment(false);
        setIsRegisterModalVisible(false);
        setShowSuccessModal(true);
        queryClient.invalidateQueries({ queryKey: ['myTournamentRegistrations'] });
        return;
      }

      const orderObj = 
        resPayload?.order || 
        resPayload?.data?.order || 
        resPayload?.razorpayOrder || 
        resPayload?.data?.razorpayOrder || 
        regData?.order || 
        regData?.razorpayOrder || 
        {};

      let orderId = 
        orderObj.id || 
        orderObj.orderId || 
        resPayload?.orderId || 
        resPayload?.data?.orderId || 
        regData?.orderId || 
        '';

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
        resPayload?.razorpayKeyId || 
        resPayload?.gatewayKeyId || 
        resPayload?.keyId || 
        resPayload?.data?.razorpayKeyId || 
        resPayload?.data?.gatewayKeyId || 
        resPayload?.data?.keyId || 
        regData?.razorpayKeyId || 
        regData?.gatewayKeyId || 
        RAZORPAY_KEY_ID;

      if (!orderId || !orderId.startsWith('order_') || orderId.startsWith('order_tourn_')) {
        try {
          const orderRes = await api.post('/bookings/create-order', {
            amount: fee,
            tournamentId: id,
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
        } catch (orderErr) {
          console.log('Order creation notice:', orderErr);
        }
      }

      setRazorpayOrder({
        orderId: orderId || '',
        amount: amountPaise,
        keyId,
        currency: orderObj.currency || 'INR'
      });

      setIsProcessingPayment(false);
      setIsRegisterModalVisible(false);
      setIsRazorpayModalVisible(true);
    } catch (err: any) {
      setIsProcessingPayment(false);
      const resData = err?.response?.data;
      const errMsg = resData?.message || err?.message || 'Failed to initialize tournament registration. Please try again.';

      const isAlreadyRegistered = 
        errMsg.toLowerCase().includes('already') || 
        errMsg.toLowerCase().includes('duplicate') || 
        errMsg.toLowerCase().includes('registered');

      if (isAlreadyRegistered) {
        Alert.alert(
          'Already Registered',
          `You have already registered for ${tournament?.name || 'this tournament'} with mobile number +91 ${regPhone || user?.phone}.\n\nPlease check your registrations to view your entry and invoice.`,
          [
            { text: 'OK', style: 'cancel' },
            { text: 'View My Registrations', onPress: () => router.push('/my-tournaments') }
          ]
        );
        setIsRegisterModalVisible(false);
        return;
      }

      const existingReg = resData?.data?.registration || resData?.registration || resData?.data;
      const existingRegId = existingReg?._id || existingReg?.id;
      if (existingRegId) {
        setPendingRegistrationId(existingRegId);
        Alert.alert(
          'Registration Found',
          'You already have a pending registration for this category. Would you like to complete payment now?',
          [
            { text: 'Cancel', style: 'cancel' },
            { 
              text: 'Pay Now', 
              onPress: () => {
                const orderId = existingReg?.orderId || `order_tourn_${Date.now()}`;
                setRazorpayOrder({
                  orderId,
                  amount: Math.round(fee * 100),
                  keyId: RAZORPAY_KEY_ID,
                  currency: 'INR'
                });
                setIsRegisterModalVisible(false);
                setIsRazorpayModalVisible(true);
              } 
            }
          ]
        );
        return;
      }

      setRegisterError(errMsg);
    }
  };

  const handleRazorpayMessage = async (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);

      if (data.status === 'success') {
        setIsRazorpayModalVisible(false);
        setIsProcessingPayment(true);

        const verifyPayload = {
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
        };

        if (pendingRegistrationId) {
          try {
            await api.post(`/novare/registrations/${pendingRegistrationId}/verify-payment`, verifyPayload);
            await unmarkPendingTournamentAsDeleted(pendingRegistrationId);
            await markTournamentAsConfirmed(pendingRegistrationId, String(id));
            setLocallyConfirmedIds(prev => [...prev, pendingRegistrationId, String(id)]);
          } catch (e) {
            console.warn('Payment verification fallback:', e);
          }
        } else if (id) {
          await markTournamentAsConfirmed('', String(id));
          setLocallyConfirmedIds(prev => [...prev, String(id)]);
        }

        queryClient.invalidateQueries({ queryKey: ['myTournamentRegistrations'] });
        queryClient.invalidateQueries({ queryKey: ['invoices'] });

        if (confirmedRegistration) {
          setConfirmedRegistration({
            ...confirmedRegistration,
            transactionId: data.razorpay_payment_id,
            paymentStatus: 'PAID',
            registrationStatus: 'CONFIRMED',
          });
        }

        setIsProcessingPayment(false);
        setShowSuccessModal(true);
      } else if (data.status === 'cancelled') {
        setIsRazorpayModalVisible(false);
        setIsRegisterModalVisible(false);
        queryClient.invalidateQueries({ queryKey: ['myTournamentRegistrations'] });
        showThemedModal({
          title: 'Payment Pending',
          message: 'Your registration has been created with status Payment Pending. You can complete your payment anytime from your Activity tab or My Tournaments.',
          variant: 'warning',
          iconName: 'card-outline',
          confirmText: 'Understood'
        });
      } else if (data.status === 'failed') {
        setIsRazorpayModalVisible(false);
        setIsRegisterModalVisible(true);
        setRegStep(2);
        const errorDesc = data.error?.description || 'Payment transaction failed. Please retry or choose a different payment method.';
        setRegisterError(errorDesc);
        showThemedModal({
          title: 'Payment Failed',
          message: errorDesc,
          variant: 'danger',
          iconName: 'alert-circle-outline',
          confirmText: 'Try Again'
        });
      }
    } catch (e) {
      setIsRazorpayModalVisible(false);
    }
  };

  const handleCloseRazorpay = () => {
    showThemedModal({
      title: 'Exit Payment?',
      message: 'Are you sure you want to cancel payment? You can complete payment anytime from your pending list.',
      variant: 'warning',
      iconName: 'wallet-outline',
      cancelText: 'Keep Paying',
      confirmText: 'Exit Payment',
      onConfirm: () => {
        setIsRazorpayModalVisible(false);
        setIsRegisterModalVisible(true);
        setRegStep(2);
      }
    });
  };

  const generateRazorpayHtml = () => {
    if (!razorpayOrder) return '';
    const cleanPhone = (regPhone || user?.phone || '').replace(/\D/g, '').slice(-10);
    const cleanName = regName || user?.name || 'Athlete';
    const cleanEmail = regEmail || user?.email || '';
    const cleanUpi = upiId.trim();
    const isRealOrderId = !!(razorpayOrder.orderId && razorpayOrder.orderId.startsWith('order_') && !razorpayOrder.orderId.startsWith('order_tourn_'));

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
              "name": "Arenova Tournaments",
              "description": ${JSON.stringify(tournament?.name || 'Tournament Registration')},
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
            "description": ${JSON.stringify(tournament?.name || 'Tournament Registration')},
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

  const bannerUrl = getTournamentBanner(tournament);
  const categories = tournament?.categories || tournament?.divisions || [];

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-[#EEF3F9] justify-center items-center">
        <ActivityIndicator size="large" color="#FF5100" />
        <Typography variant="body2" color="muted" className="mt-2 font-outfit">
          Loading tournament details...
        </Typography>
      </SafeAreaView>
    );
  }

  if (error || !tournament) {
    return (
      <SafeAreaView className="flex-1 bg-[#EEF3F9] justify-center items-center px-6">
        <Ionicons name="alert-circle-outline" size={48} color="#EF4444" className="mb-2" />
        <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold mb-2">
          Tournament Not Found
        </Typography>
        <Typography variant="body2" color="muted" align="center" className="font-outfit mb-6">
          Unable to load tournament information or it may no longer be available.
        </Typography>
        <Button title="Go Back" onPress={() => { try { router.back(); } catch (e) { router.replace('/'); } }} fullWidth={false} className="px-6" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-[#EEF3F9]">
      <View className="px-4 py-3 flex-row justify-between items-center bg-white border-b border-gray-100 shadow-sm z-10">
        <TouchableOpacity 
          onPress={() => {
            try {
              router.back();
            } catch (e) {
              router.replace('/');
            }
          }} 
          className="p-2 -ml-2"
        >
          <Ionicons name="arrow-back" size={24} color="#0F2C59" />
        </TouchableOpacity>
        <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold flex-1 text-center mx-2" numberOfLines={1}>
          {tournament.name || tournament.title || 'Tournament Details'}
        </Typography>
        <TouchableOpacity className="p-2 -mr-2">
          <Ionicons name="share-social-outline" size={22} color="#0F2C59" />
        </TouchableOpacity>
      </View>

      <ScrollView 
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 90, 110) }}
      >
        <View className="h-56 bg-secondary relative overflow-hidden">
          <Image source={{ uri: bannerUrl }} className="w-full h-full" resizeMode="cover" />
          <View className="absolute top-4 right-4 bg-primary px-3 py-1.5 rounded-full shadow-md">
            <Typography variant="caption" color="white" weight="bold" className="font-outfit-bold uppercase text-[11px]">
              {tournament.sport || tournament.sportName || 'Sports'}
            </Typography>
          </View>
        </View>

        <View className="px-5 pt-5">
          {existingConfirmedReg && (
            <View className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 mb-4 flex-row items-center shadow-xs">
              <View className="w-10 h-10 rounded-xl bg-emerald-100 items-center justify-center mr-3">
                <Ionicons name="checkmark-circle" size={24} color="#059669" />
              </View>
              <View className="flex-1 mr-2">
                <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-emerald-800">
                  Already Registered
                </Typography>
                <Typography variant="caption" className="font-outfit text-emerald-700 mt-0.5 text-xs">
                  Registered with: +91 {existingConfirmedReg.phone || existingConfirmedReg.mobileNumber || user?.phone}
                </Typography>
              </View>
              <TouchableOpacity
                onPress={() => handleDownloadInvoice(existingConfirmedReg._id || existingConfirmedReg.id)}
                className="px-3 py-1.5 bg-white border border-emerald-300 rounded-xl flex-row items-center shadow-xs active:bg-emerald-50"
              >
                <Ionicons name="download-outline" size={13} color="#059669" style={{ marginRight: 4 }} />
                <Typography variant="caption" weight="bold" className="font-outfit-bold text-emerald-800 text-xs">
                  Invoice
                </Typography>
              </TouchableOpacity>
            </View>
          )}

          <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold mb-3">
            {tournament.name || tournament.title || 'Tournament Name'}
          </Typography>

          <View className="flex-row flex-wrap items-center gap-3 mb-5">
            <View className="flex-row items-center bg-white px-3.5 py-2.5 rounded-2xl border border-gray-100 shadow-sm">
              <Ionicons name="calendar" size={16} color="#FF5100" className="mr-2" />
              <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold">
                {tournament.startDate ? `${new Date(tournament.startDate).toLocaleDateString()} - ${tournament.endDate ? new Date(tournament.endDate).toLocaleDateString() : ''}` : (tournament.date || 'TBA')}
              </Typography>
            </View>

            <View className="flex-row items-center bg-white px-3.5 py-2.5 rounded-2xl border border-gray-100 shadow-sm">
              <Ionicons name="location" size={16} color="#4A90E2" className="mr-2" />
              <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold">
                {tournament.location || tournament.venue || 'Sports Arena'}
              </Typography>
            </View>

            <View className="flex-row items-center bg-white px-3.5 py-2.5 rounded-2xl border border-gray-100 shadow-sm">
              <Ionicons name="pricetag" size={16} color="#10B981" className="mr-2" />
              <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold">
                {tournament.entryFee !== undefined ? `₹${tournament.entryFee}` : (tournament.fee || 'Free Entry')}
              </Typography>
            </View>
          </View>

          <View className="bg-white rounded-3xl p-5 mb-5 border border-gray-100 shadow-sm">
            <Typography variant="subtitle1" color="secondary" weight="bold" className="mb-2 font-outfit-bold">
              About Tournament
            </Typography>
            <Typography variant="body2" color="muted" className="font-outfit leading-6">
              {tournament.description || tournament.details || 'Join this exciting tournament! Challenge top athletes, showcase your skills, and compete for trophies and prizes.'}
            </Typography>
          </View>

          <View className="bg-white rounded-3xl p-5 mb-6 border border-gray-100 shadow-sm">
            <Typography variant="subtitle1" color="secondary" weight="bold" className="mb-4 font-outfit-bold">
              Categories & Divisions
            </Typography>

            {categories.length === 0 ? (
              <TouchableOpacity
                onPress={() => handleOpenRegisterModal()}
                className="p-4 rounded-2xl bg-orange-50/60 border border-orange-100 flex-row items-center justify-between"
              >
                <View className="flex-1 mr-2">
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                    Open General Registration
                  </Typography>
                  <Typography variant="caption" color="muted" className="font-outfit mt-0.5">
                    Standard division open for all participants.
                  </Typography>
                </View>
                <View className={`${(isTournamentCompleted(tournament) || isTournamentRegistrationClosed(tournament)) ? 'bg-gray-200' : 'bg-primary'} px-4 py-2 rounded-full shadow-sm`}>
                  <Typography variant="caption" color={(isTournamentCompleted(tournament) || isTournamentRegistrationClosed(tournament)) ? 'muted' : 'white'} weight="bold" className="font-outfit-bold text-xs">
                    {(isTournamentCompleted(tournament) || isTournamentRegistrationClosed(tournament)) ? 'Closed' : 'Register'}
                  </Typography>
                </View>
              </TouchableOpacity>
            ) : (
              categories.map((cat: any, idx: number) => {
                const catName = typeof cat === 'string' ? cat : (cat.name || cat.title || `Category ${idx + 1}`);
                const catFee = typeof cat === 'object' && cat.fee !== undefined ? `₹${cat.fee}` : null;
                const isCatClosed = isTournamentCompleted(tournament) || isTournamentRegistrationClosed(tournament);

                return (
                  <TouchableOpacity
                    key={cat._id || cat.id || idx}
                    onPress={() => handleOpenRegisterModal(cat)}
                    activeOpacity={0.8}
                    className="p-4 rounded-2xl bg-gray-50 border border-gray-200 flex-row items-center justify-between mb-3"
                  >
                    <View className="flex-1 mr-2">
                      <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                        {catName}
                      </Typography>
                      {cat.description && (
                        <Typography variant="caption" color="muted" className="font-outfit mt-0.5">
                          {cat.description}
                        </Typography>
                      )}
                    </View>
                    {catFee && (
                      <Typography variant="subtitle2" color="primary" weight="bold" className="font-outfit-bold mr-3">
                        {catFee}
                      </Typography>
                    )}
                    <View className={`${isCatClosed ? 'bg-gray-200' : 'bg-primary'} px-3.5 py-2 rounded-full shadow-sm`}>
                      <Typography variant="caption" color={isCatClosed ? 'muted' : 'white'} weight="bold" className="font-outfit-bold text-xs">
                        {isCatClosed ? 'Closed' : 'Register'}
                      </Typography>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        </View>
      </ScrollView>

      <View 
        className="absolute bottom-0 left-0 right-0 bg-white border-t border-gray-200 px-6 pt-4 flex-row items-center justify-between shadow-2xl z-20"
        style={{ paddingBottom: Math.max(insets.bottom + 12, 18) }}
      >
        <View>
          <Typography variant="caption" color="muted" className="font-outfit text-xs">Entry Fee</Typography>
          <Typography variant="h2" color="primary" weight="bold" className="font-outfit-bold text-xl">
            {tournament.entryFee !== undefined ? `₹${tournament.entryFee}` : 'Free'}
          </Typography>
        </View>

        {existingConfirmedReg ? (
          <TouchableOpacity
            onPress={() => {
              const regPhoneNum = existingConfirmedReg.phone || existingConfirmedReg.mobileNumber || user?.phone || '';
              Alert.alert(
                'Already Registered',
                `You have already registered for ${tournament.name || 'this tournament'} with mobile number +91 ${regPhoneNum}.\n\nRegistration ID: #${existingConfirmedReg._id || existingConfirmedReg.id}`,
                [
                  { text: 'OK', style: 'cancel' },
                  { text: 'Download Invoice', onPress: () => handleDownloadInvoice(existingConfirmedReg._id || existingConfirmedReg.id) },
                  { text: 'My Registrations', onPress: () => router.push('/my-tournaments') }
                ]
              );
            }}
            className="px-6 py-3.5 bg-emerald-600 rounded-full flex-row items-center shadow-md active:bg-emerald-700"
          >
            <Ionicons name="checkmark-circle" size={18} color="white" style={{ marginRight: 6 }} />
            <Typography variant="body2" color="white" weight="bold" className="font-outfit-bold">
              Already Registered
            </Typography>
          </TouchableOpacity>
        ) : isTournamentCompleted(tournament) ? (
          <View className="px-6 py-3.5 bg-gray-200 rounded-full flex-row items-center">
            <Ionicons name="time-outline" size={18} color="#6B7280" style={{ marginRight: 6 }} />
            <Typography variant="body2" color="muted" weight="bold" className="font-outfit-bold">
              Tournament Ended
            </Typography>
          </View>
        ) : isTournamentRegistrationClosed(tournament) ? (
          <View className="px-6 py-3.5 bg-gray-200 rounded-full flex-row items-center">
            <Ionicons name="close-circle-outline" size={18} color="#6B7280" style={{ marginRight: 6 }} />
            <Typography variant="body2" color="muted" weight="bold" className="font-outfit-bold">
              Registrations Closed
            </Typography>
          </View>
        ) : (
          <Button
            title="Register Now"
            onPress={() => handleOpenRegisterModal()}
            fullWidth={false}
            className="px-8 shadow-sm"
          />
        )}
      </View>

      <Modal
        visible={isRegisterModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (regStep === 2) {
            setRegStep(1);
          } else {
            setIsRegisterModalVisible(false);
          }
        }}
      >
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          className="flex-1 bg-black/60 justify-end"
        >
          <TouchableOpacity 
            className="flex-1" 
            activeOpacity={1} 
            onPress={() => setIsRegisterModalVisible(false)} 
          />
          <View 
            className="bg-white rounded-t-[32px] px-6 pt-4 shadow-2xl border-t border-gray-200 max-h-[90%]"
            style={{ paddingBottom: Math.max(insets.bottom + 16, 28) }}
          >
            <View className="w-12 h-1 bg-gray-300 rounded-full self-center mb-4" />

            <View className="flex-row justify-between items-center mb-3 pb-2 border-b border-gray-100">
              <View>
                <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold">
                  {regStep === 1 ? 'Tournament Registration' : 'Review & Payment'}
                </Typography>
                <Typography variant="caption" color="muted" className="font-outfit">
                  {regStep === 1 ? 'Step 1 of 2: Participant & Category' : 'Step 2 of 2: Review & Pay Fee'}
                </Typography>
              </View>
              <View className="flex-row items-center gap-2">
                <View className="flex-row items-center gap-1.5 mr-2">
                  <View className={`w-2.5 h-2.5 rounded-full ${regStep === 1 ? 'bg-primary' : 'bg-emerald-500'}`} />
                  <View className={`w-2.5 h-2.5 rounded-full ${regStep === 2 ? 'bg-primary' : 'bg-gray-200'}`} />
                </View>
                <TouchableOpacity 
                  onPress={() => setIsRegisterModalVisible(false)}
                  className="w-8 h-8 rounded-full bg-gray-100 items-center justify-center"
                >
                  <Ionicons name="close" size={20} color="#0F2C59" />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} className="flex-grow-0" keyboardShouldPersistTaps="handled">
              {registerError && (
                <View className="mb-4 bg-red-50 p-3.5 rounded-2xl border border-red-200 flex-row items-center">
                  <Ionicons name="alert-circle" size={20} color="#EF4444" className="mr-2.5" />
                  <Typography variant="caption" className="font-outfit text-red-600 flex-1 leading-4">
                    {registerError}
                  </Typography>
                </View>
              )}

              {regStep === 1 && (
                <>
                  <View className="bg-orange-50/70 p-4 rounded-2xl border border-orange-100 mb-4">
                    <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold uppercase text-[10px] tracking-wider">
                      Tournament Event
                    </Typography>
                    <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold mt-0.5">
                      {tournament.name || tournament.title}
                    </Typography>
                    {tournament.sport && (
                      <Typography variant="caption" color="muted" className="font-outfit mt-0.5">
                        Sport: {tournament.sport} {tournament.city ? `• ${tournament.city}` : ''}
                      </Typography>
                    )}
                  </View>

                  <View className="mb-5">
                    <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-2 font-outfit-bold">
                      Select Category / Division
                    </Typography>
                    {categories.length === 0 ? (
                      <View className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200">
                        <Typography variant="body2" color="secondary" weight="semibold" className="font-outfit-semibold">
                          Open Standard Division
                        </Typography>
                        <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold mt-1">
                          Fee: ₹{tournament.entryFee !== undefined ? tournament.entryFee : 0}
                        </Typography>
                      </View>
                    ) : (
                      categories.map((cat: any, idx: number) => {
                        const isSel = selectedCategory === cat || 
                          (typeof selectedCategory === 'object' && selectedCategory?._id === cat?._id) ||
                          (typeof selectedCategory === 'string' && (cat.name === selectedCategory || cat === selectedCategory));
                        const cName = typeof cat === 'string' ? cat : (cat.name || cat.title || `Category ${idx + 1}`);
                        const cFee = getCategoryFee(cat);

                        return (
                          <TouchableOpacity
                            key={cat._id || cat.id || idx}
                            onPress={() => setSelectedCategory(cat)}
                            className={`p-3.5 rounded-2xl border mb-2.5 flex-row items-center justify-between ${
                              isSel ? 'bg-primary/10 border-primary' : 'bg-gray-50 border-gray-200'
                            }`}
                          >
                            <View className="flex-1 mr-3">
                              <Typography variant="subtitle2" color={isSel ? 'primary' : 'secondary'} weight="bold" className="font-outfit-bold">
                                {cName}
                              </Typography>
                              {cat.description && (
                                <Typography variant="caption" color="muted" className="font-outfit text-xs mt-0.5" numberOfLines={1}>
                                  {cat.description}
                                </Typography>
                              )}
                            </View>
                            <View className="items-end">
                              <Typography variant="subtitle2" color="primary" weight="bold" className="font-outfit-bold">
                                {cFee > 0 ? `₹${cFee}` : 'Free'}
                              </Typography>
                              {isSel && (
                                <Ionicons name="checkmark-circle" size={18} color="#FF5100" style={{ marginTop: 2 }} />
                              )}
                            </View>
                          </TouchableOpacity>
                        );
                      })
                    )}
                  </View>

                  {user?.role === 'parent' ? (
                    <View className="mb-5">
                      <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-2 font-outfit-bold">
                        Select Participant (Child)
                      </Typography>
                      {childrenList.length === 0 ? (
                        <TouchableOpacity 
                          onPress={() => {
                            setIsRegisterModalVisible(false);
                            router.push('/(parent)/family/add-child');
                          }}
                          className="p-4 bg-blue-50 border border-blue-100 rounded-2xl flex-row items-center justify-between"
                        >
                          <Typography variant="body2" color="secondary" className="font-outfit">
                            No child profiles found. Tap to add a child profile.
                          </Typography>
                          <Ionicons name="add-circle" size={22} color="#FF5100" />
                        </TouchableOpacity>
                      ) : (
                        childrenList.map((child: any) => {
                          const cId = child._id || child.id;
                          const isSelected = selectedChildId === cId;
                          return (
                            <TouchableOpacity
                              key={cId}
                              onPress={() => setSelectedChildId(cId)}
                              className={`p-3.5 rounded-2xl border mb-2.5 flex-row items-center justify-between ${
                                isSelected ? 'bg-primary/10 border-primary' : 'bg-gray-50 border-gray-200'
                              }`}
                            >
                              <View className="flex-row items-center">
                                <Ionicons name="person-circle" size={28} color={isSelected ? '#FF5100' : '#9CA3AF'} className="mr-3" />
                                <View>
                                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                                    {child.name}
                                  </Typography>
                                  <Typography variant="caption" color="muted" className="font-outfit text-xs">
                                    {child.age ? `${child.age} yrs` : 'Child Profile'} {child.sport ? `• ${child.sport}` : ''}
                                  </Typography>
                                </View>
                              </View>
                              {isSelected && <Ionicons name="checkmark-circle" size={22} color="#FF5100" />}
                            </TouchableOpacity>
                          );
                        })
                      )}
                    </View>
                  ) : (
                    <View className="mb-5 bg-gray-50 p-4 rounded-2xl border border-gray-200">
                      <Typography variant="caption" color="muted" className="font-outfit">Registering Athlete</Typography>
                      <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold mt-0.5">
                        {user?.name || 'Individual Player'}
                      </Typography>
                      <Typography variant="caption" color="secondary" className="font-outfit opacity-80 mt-0.5">
                        {user?.email}
                      </Typography>
                    </View>
                  )}

                  <View className="mb-4">
                    <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-2 font-outfit-bold">
                      Contact & Participant Details
                    </Typography>
                    <TextInput
                      label="Full Name"
                      placeholder="Participant or Guardian name"
                      value={regName}
                      onChangeText={setRegName}
                      className="mb-2.5"
                    />
                    <TextInput
                      label="Mobile Number (10 Digits)"
                      placeholder="e.g. 9876543210"
                      keyboardType="phone-pad"
                      value={regPhone}
                      onChangeText={setRegPhone}
                      className="mb-2.5"
                    />
                    <TextInput
                      label="Email Address"
                      placeholder="name@example.com"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      value={regEmail}
                      onChangeText={setRegEmail}
                      className="mb-2.5"
                    />
                    <TextInput
                      label="Partner / Team Name (Optional)"
                      placeholder="For doubles or team events"
                      value={partnerName}
                      onChangeText={setPartnerName}
                      className="mb-2"
                    />
                  </View>

                  <Button
                    title="Continue to Review & Payment"
                    onPress={handleProceedToReview}
                    className="mt-2 mb-4 shadow-sm"
                  />
                </>
              )}

              {regStep === 2 && (
                <>
                  <View className="bg-white rounded-2xl border border-gray-200 p-4 mb-4 shadow-sm">
                    <Typography variant="caption" color="muted" weight="bold" className="font-outfit-bold uppercase tracking-wider text-[11px] mb-3">
                      Order Summary
                    </Typography>

                    <View className="flex-row justify-between py-2 border-b border-gray-100">
                      <Typography variant="body2" color="muted" className="font-outfit">Tournament</Typography>
                      <Typography variant="body2" color="secondary" weight="bold" className="font-outfit-bold text-right flex-1 ml-4" numberOfLines={1}>
                        {tournament.name || tournament.title}
                      </Typography>
                    </View>

                    <View className="flex-row justify-between py-2 border-b border-gray-100">
                      <Typography variant="body2" color="muted" className="font-outfit">Category</Typography>
                      <Typography variant="body2" color="secondary" weight="bold" className="font-outfit-bold text-right">
                        {typeof selectedCategory === 'string' ? selectedCategory : (selectedCategory?.name || selectedCategory?.title || 'Open Division')}
                      </Typography>
                    </View>

                    <View className="flex-row justify-between py-2 border-b border-gray-100">
                      <Typography variant="body2" color="muted" className="font-outfit">Participant</Typography>
                      <Typography variant="body2" color="primary" weight="bold" className="font-outfit-bold text-right">
                        {user?.role === 'parent' && selectedChildId
                          ? (childrenList.find((c: any) => (c._id || c.id) === selectedChildId)?.name || 'Child')
                          : (regName || user?.name || 'Athlete')}
                      </Typography>
                    </View>

                    {partnerName.trim() ? (
                      <View className="flex-row justify-between py-2 border-b border-gray-100">
                        <Typography variant="body2" color="muted" className="font-outfit">Partner / Team</Typography>
                        <Typography variant="body2" color="secondary" weight="medium" className="font-outfit text-right">
                          {partnerName}
                        </Typography>
                      </View>
                    ) : null}

                    <View className="flex-row justify-between py-2 border-b border-gray-100">
                      <Typography variant="body2" color="muted" className="font-outfit">Mobile</Typography>
                      <Typography variant="body2" color="secondary" weight="medium" className="font-outfit text-right">
                        +91 {regPhone}
                      </Typography>
                    </View>

                    <View className="flex-row justify-between py-2">
                      <Typography variant="body2" color="muted" className="font-outfit">Email</Typography>
                      <Typography variant="body2" color="secondary" weight="medium" className="font-outfit text-right flex-1 ml-4" numberOfLines={1}>
                        {regEmail}
                      </Typography>
                    </View>
                  </View>

                  <View className="bg-orange-50/60 rounded-2xl border border-orange-100 p-4 mb-5">
                    <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold uppercase tracking-wider text-[11px] mb-3">
                      Payment Details
                    </Typography>

                    <View className="flex-row justify-between py-1.5">
                      <Typography variant="body2" color="muted" className="font-outfit">Category Registration Fee</Typography>
                      <Typography variant="body2" color="secondary" weight="semibold" className="font-outfit-semibold">
                        ₹{getCategoryFee(selectedCategory)}
                      </Typography>
                    </View>

                    <View className="flex-row justify-between py-1.5">
                      <Typography variant="body2" color="muted" className="font-outfit">Platform Convenience Fee</Typography>
                      <Typography variant="body2" color="text" weight="bold" className="font-outfit-bold text-emerald-600">
                        Free (₹0)
                      </Typography>
                    </View>

                    <View className="flex-row justify-between pt-3 mt-2 border-t border-orange-200/80 items-center">
                      <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold">
                        Total Payable
                      </Typography>
                      <Typography variant="h2" color="primary" weight="bold" className="font-outfit-bold text-xl">
                        ₹{getCategoryFee(selectedCategory)}
                      </Typography>
                    </View>
                  </View>

                  {getCategoryFee(selectedCategory) > 0 && (
                    <View className="bg-white rounded-2xl p-4 mb-5 border border-gray-200 shadow-sm">
                      <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-3 font-outfit-bold">
                        Select Payment Method
                      </Typography>

                      {/* Option 1: Standard Razorpay */}
                      <TouchableOpacity 
                        onPress={() => setSelectedPaymentMethod('standard')}
                        activeOpacity={0.8}
                        className={`p-3.5 rounded-xl border-2 mb-2.5 ${
                          selectedPaymentMethod === 'standard' ? 'bg-orange-50/50 border-primary' : 'bg-white border-gray-200'
                        }`}
                      >
                        <View className="flex-row items-center justify-between">
                          <View className="flex-row items-center flex-1 mr-2">
                            <View className={`w-9 h-9 rounded-full items-center justify-center mr-2.5 ${
                              selectedPaymentMethod === 'standard' ? 'bg-orange-100' : 'bg-gray-100'
                            }`}>
                              <Ionicons name="card" size={18} color={selectedPaymentMethod === 'standard' ? '#FF5100' : '#6B7280'} />
                            </View>
                            <View className="flex-1">
                              <Typography variant="body2" color="secondary" weight="bold" className="font-outfit-bold text-xs">
                                UPI Apps & Cards (This Phone)
                              </Typography>
                              <Typography variant="caption" color="muted" className="font-outfit text-[11px]">
                                Google Pay, PhonePe, Cards on this device
                              </Typography>
                            </View>
                          </View>
                          <View className={`w-5 h-5 rounded-full items-center justify-center ${
                            selectedPaymentMethod === 'standard' ? 'bg-primary' : 'border border-gray-300'
                          }`}>
                            {selectedPaymentMethod === 'standard' && <Ionicons name="checkmark" size={12} color="white" />}
                          </View>
                        </View>
                      </TouchableOpacity>

                      {/* Option 2: Enter UPI ID */}
                      <TouchableOpacity 
                        onPress={() => setSelectedPaymentMethod('upi_id')}
                        activeOpacity={0.8}
                        className={`p-3.5 rounded-xl border-2 mb-2.5 ${
                          selectedPaymentMethod === 'upi_id' ? 'bg-orange-50/50 border-primary' : 'bg-white border-gray-200'
                        }`}
                      >
                        <View className="flex-row items-center justify-between">
                          <View className="flex-row items-center flex-1 mr-2">
                            <View className={`w-9 h-9 rounded-full items-center justify-center mr-2.5 ${
                              selectedPaymentMethod === 'upi_id' ? 'bg-orange-100' : 'bg-gray-100'
                            }`}>
                              <Ionicons name="at" size={18} color={selectedPaymentMethod === 'upi_id' ? '#FF5100' : '#6B7280'} />
                            </View>
                            <View className="flex-1">
                              <Typography variant="body2" color="secondary" weight="bold" className="font-outfit-bold text-xs">
                                Enter UPI ID / VPA
                              </Typography>
                              <Typography variant="caption" color="muted" className="font-outfit text-[11px]">
                                Send payment request to another phone
                              </Typography>
                            </View>
                          </View>
                          <View className={`w-5 h-5 rounded-full items-center justify-center ${
                            selectedPaymentMethod === 'upi_id' ? 'bg-primary' : 'border border-gray-300'
                          }`}>
                            {selectedPaymentMethod === 'upi_id' && <Ionicons name="checkmark" size={12} color="white" />}
                          </View>
                        </View>

                        {selectedPaymentMethod === 'upi_id' && (
                          <View className="mt-3 pt-3 border-t border-orange-100">
                            <Typography variant="caption" weight="medium" color="secondary" className="font-outfit-medium mb-1 text-[11px]">
                              Enter UPI ID (e.g. mobile@upi, name@okhdfcbank)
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
                            
                            <View className="flex-row flex-wrap gap-1.5 -mt-2 mb-2">
                              {['@okhdfcbank', '@oksbi', '@paytm', '@ybl', '@upi'].map((suffix) => (
                                <TouchableOpacity
                                  key={suffix}
                                  onPress={() => {
                                    const base = upiId.includes('@') ? upiId.split('@')[0] : upiId;
                                    setUpiId((base || 'username') + suffix);
                                    if (upiError) setUpiError(null);
                                  }}
                                  className="bg-white border border-gray-200 px-2 py-0.5 rounded-full shadow-2xs"
                                >
                                  <Typography variant="caption" color="primary" weight="semibold" className="text-[10px] font-outfit-semibold">
                                    {suffix}
                                  </Typography>
                                </TouchableOpacity>
                              ))}
                            </View>

                            <View className="flex-row items-center bg-blue-50/80 p-2 rounded-lg border border-blue-100">
                              <Ionicons name="information-circle" size={16} color="#2563EB" style={{ marginRight: 6 }} />
                              <Typography variant="caption" color="secondary" className="font-outfit text-[11px] flex-1">
                                A collect request will be sent to this UPI ID to approve on your other device.
                              </Typography>
                            </View>
                          </View>
                        )}
                      </TouchableOpacity>

                      {/* Option 3: Scan QR Code */}
                      <TouchableOpacity 
                        onPress={() => setSelectedPaymentMethod('qr')}
                        activeOpacity={0.8}
                        className={`p-3.5 rounded-xl border-2 mb-2 ${
                          selectedPaymentMethod === 'qr' ? 'bg-orange-50/50 border-primary' : 'bg-white border-gray-200'
                        }`}
                      >
                        <View className="flex-row items-center justify-between">
                          <View className="flex-row items-center flex-1 mr-2">
                            <View className={`w-9 h-9 rounded-full items-center justify-center mr-2.5 ${
                              selectedPaymentMethod === 'qr' ? 'bg-orange-100' : 'bg-gray-100'
                            }`}>
                              <Ionicons name="qr-code" size={18} color={selectedPaymentMethod === 'qr' ? '#FF5100' : '#6B7280'} />
                            </View>
                            <View className="flex-1">
                              <Typography variant="body2" color="secondary" weight="bold" className="font-outfit-bold text-xs">
                                Scan & Pay with QR Code
                              </Typography>
                              <Typography variant="caption" color="muted" className="font-outfit text-[11px]">
                                Display QR code to scan with another phone
                              </Typography>
                            </View>
                          </View>
                          <View className={`w-5 h-5 rounded-full items-center justify-center ${
                            selectedPaymentMethod === 'qr' ? 'bg-primary' : 'border border-gray-300'
                          }`}>
                            {selectedPaymentMethod === 'qr' && <Ionicons name="checkmark" size={12} color="white" />}
                          </View>
                        </View>

                        {selectedPaymentMethod === 'qr' && (
                          <View className="mt-2.5 pt-2.5 border-t border-orange-100">
                            <View className="flex-row items-center bg-emerald-50 p-2 rounded-lg border border-emerald-100">
                              <Ionicons name="scan-circle" size={18} color="#059669" style={{ marginRight: 6 }} />
                              <Typography variant="caption" color="secondary" className="font-outfit text-[11px] flex-1">
                                Razorpay will display a live QR code on screen. Open Google Pay, PhonePe, Paytm or BHIM on your other device and scan to pay.
                              </Typography>
                            </View>
                          </View>
                        )}
                      </TouchableOpacity>
                    </View>
                  )}

                  <Button
                    title={
                      getCategoryFee(selectedCategory) > 0
                        ? selectedPaymentMethod === 'qr'
                          ? `Show QR Code to Pay (₹${getCategoryFee(selectedCategory)})`
                          : selectedPaymentMethod === 'upi_id'
                          ? `Send Payment Request (₹${getCategoryFee(selectedCategory)})`
                          : `Pay ₹${getCategoryFee(selectedCategory)} via Razorpay`
                        : "Confirm Free Registration"
                    }
                    onPress={handleInitiatePayment}
                    isLoading={isProcessingPayment}
                    className="mb-3 shadow-sm"
                  />

                  <Button
                    title="Back to Edit Details"
                    variant="outline"
                    onPress={() => setRegStep(1)}
                    disabled={isProcessingPayment}
                    className="mb-4"
                  />
                </>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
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
                source={{ html: generateRazorpayHtml() }}
                onMessage={handleRazorpayMessage}
                javaScriptEnabled={true}
                domStorageEnabled={true}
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
                style={{ flex: 1, backgroundColor: selectedPaymentMethod !== 'standard' ? '#0F2C59' : '#F9FAFB' }}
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

      <Modal
        visible={showSuccessModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSuccessModal(false)}
      >
        <View className="flex-1 bg-black/60 justify-center items-center px-5">
          <View className="bg-white rounded-[32px] p-6 w-full max-w-sm shadow-2xl items-center border border-gray-100">
            <View className="w-20 h-20 rounded-full bg-emerald-50 border-2 border-emerald-200 items-center justify-center mb-4 shadow-sm">
              <Ionicons name="checkmark-circle" size={48} color="#10B981" />
            </View>

            <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold text-center mb-1">
              Registration Confirmed!
            </Typography>
            <Typography variant="caption" color="muted" align="center" className="font-outfit mb-5">
              Your entry and payment have been verified.
            </Typography>

            <View className="w-full bg-gray-50 rounded-2xl p-4 mb-5 border border-gray-200">
              <Typography variant="caption" color="muted" className="font-outfit text-xs">Tournament</Typography>
              <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold mt-0.5">
                {tournament?.name || tournament?.title}
              </Typography>

              <View className="flex-row justify-between items-center mt-3 pt-3 border-t border-gray-200">
                <Typography variant="caption" color="muted" className="font-outfit">Category</Typography>
                <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold">
                  {typeof selectedCategory === 'string' ? selectedCategory : (selectedCategory?.name || selectedCategory?.title || 'Standard')}
                </Typography>
              </View>

              <View className="flex-row justify-between items-center mt-2">
                <Typography variant="caption" color="muted" className="font-outfit">Participant</Typography>
                <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold">
                  {user?.role === 'parent' && selectedChildId
                    ? (childrenList.find((c: any) => (c._id || c.id) === selectedChildId)?.name || 'Child')
                    : (regName || user?.name || 'Athlete')}
                </Typography>
              </View>

              <View className="flex-row justify-between items-center mt-2">
                <Typography variant="caption" color="muted" className="font-outfit">Payment Status</Typography>
                <Typography variant="caption" weight="bold" className="font-outfit-bold text-emerald-600 uppercase">
                  Verified / Paid
                </Typography>
              </View>

              {confirmedRegistration?.transactionId ? (
                <View className="flex-row justify-between items-center mt-2">
                  <Typography variant="caption" color="muted" className="font-outfit">Transaction ID</Typography>
                  <Typography variant="caption" color="secondary" weight="medium" className="font-outfit text-xs">
                    {confirmedRegistration.transactionId}
                  </Typography>
                </View>
              ) : null}
            </View>

            <Button
              title="Download Invoice (PDF)"
              onPress={() => handleDownloadInvoice()}
              isLoading={isDownloadingInvoice}
              className="w-full mb-3"
            />

            <Button
              title="View My Registrations"
              variant="outline"
              onPress={() => {
                setShowSuccessModal(false);
                router.push('/my-tournaments');
              }}
              className="w-full mb-3"
            />

            <TouchableOpacity 
              onPress={() => setShowSuccessModal(false)}
              className="py-2 px-4"
            >
              <Typography variant="body2" color="muted" className="font-outfit">
                Done
              </Typography>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
