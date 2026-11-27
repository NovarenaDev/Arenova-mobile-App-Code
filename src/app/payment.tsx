import React, { useState } from 'react';
import { View, ScrollView, TouchableOpacity, Modal, ActivityIndicator } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, TextInput } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { api, RAZORPAY_KEY_ID } from '@/services/api';
import { queryClient } from '@/services/queryClient';
import { useAuthStore, showThemedModal } from '@/store';

export default function PaymentScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuthStore();
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'standard' | 'upi_id' | 'qr'>('standard');
  const [upiId, setUpiId] = useState('');
  const [upiError, setUpiError] = useState<string | null>(null);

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
    childId, 
    childIds,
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
    totalAmount 
  } = useLocalSearchParams<{ 
    slotId?: string; 
    childId?: string; 
    childIds?: string;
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
  }>();

  const sessionFee = Number(totalAmount || price || 0);
  const computedTotal = sessionFee;

  const handlePayment = async () => {
    if (!slotId) {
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

    setIsProcessing(true);

    try {
      const orderPayload: any = { 
        slotId,
        amount: computedTotal
      };
      if (childId) {
        orderPayload.childId = childId;
      }
      if (childIds) {
        orderPayload.childIds = childIds.split(',').filter(Boolean);
      }
      if (attendeeCount) {
        orderPayload.attendeeCount = Number(attendeeCount);
      }
      if (studentName) {
        orderPayload.studentName = studentName;
      }

      const orderRes = await api.post('/bookings/create-order', orderPayload);
      const orderData = orderRes.data?.data || orderRes.data;
      const orderId = orderData.orderId || orderData.id || `order_${Date.now()}`;
      const amountPaise = orderData.amountInPaise || orderData.amount || Math.round(computedTotal * 100);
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
    } catch (err: any) {
      setIsProcessing(false);
      const serverMsg = err.response?.data?.message || err.message || 'Could not initialize payment order.';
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
            amount: computedTotal.toString(),
            txnId: data.razorpay_payment_id
          }
        });
      } else if (data.status === 'cancelled') {
        setIsRazorpayModalVisible(false);
        showThemedModal({
          title: 'Payment Cancelled',
          message: 'You cancelled the payment transaction. No amount was charged. You can complete your booking whenever you are ready.',
          variant: 'warning',
          iconName: 'card-outline',
          confirmText: 'Understood'
        });
      } else if (data.status === 'failed') {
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
      setIsRazorpayModalVisible(false);
      setIsProcessing(false);
      const errorMsg = err?.response?.data?.message || err?.message || 'An error occurred during payment processing.';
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
    <SafeAreaView className="flex-1 bg-[#EEF3F9]" edges={['top']}>
      <View className="px-4 py-4 flex-row justify-between items-center bg-white border-b border-gray-100 shadow-sm z-10">
        <TouchableOpacity onPress={() => router.back()} className="p-2 -ml-2">
          <Ionicons name="arrow-back" size={24} color="#0F2C59" />
        </TouchableOpacity>
        <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold">
          Checkout
        </Typography>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} className="flex-1 px-4 pt-6" contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom + 80, 100) }}>
        
        <View className="bg-white rounded-2xl p-5 mb-5 shadow-sm border border-gray-50">
          <Typography variant="subtitle1" color="secondary" weight="bold" className="mb-3 font-outfit-bold">
            Booking Details
          </Typography>
          <View className="flex-row items-center mb-3">
            <View className="w-10 h-10 rounded-full bg-emerald-100 items-center justify-center mr-3">
              <Ionicons name="people" size={20} color="#059669" />
            </View>
            <View className="flex-1">
              <Typography variant="body2" color="secondary" weight="bold" className="font-outfit-bold">
                {studentName || 'Attendee'}
              </Typography>
              <Typography variant="caption" color="muted" className="font-outfit">
                Coach {coachName || 'Coach'} • {coachSport || 'Sports'}
              </Typography>
            </View>
          </View>
          <View className="flex-row items-center pt-3 border-t border-gray-100">
            <Ionicons name="calendar-outline" size={16} color="#FF5100" style={{ marginRight: 6 }} />
            <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold mr-4">
              {date || 'Scheduled Date'}
            </Typography>
            <Ionicons name="time-outline" size={16} color="#FF5100" style={{ marginRight: 6 }} />
            <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold">
              {time || 'Scheduled Time'}
            </Typography>
          </View>
        </View>
        
        <View className="bg-white rounded-2xl p-5 mb-6 shadow-sm border border-gray-50">
          <Typography variant="subtitle1" color="secondary" weight="bold" className="mb-4 font-outfit-bold">
            Select Payment Method
          </Typography>

          {/* Option 1: Standard Razorpay (UPI Apps, Cards, NetBanking on this phone) */}
          <TouchableOpacity 
            onPress={() => setSelectedPaymentMethod('standard')}
            activeOpacity={0.8}
            className={`p-4 rounded-2xl border-2 mb-3 ${
              selectedPaymentMethod === 'standard' ? 'bg-orange-50/50 border-primary' : 'bg-white border-gray-200'
            }`}
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center flex-1 mr-3">
                <View className={`w-10 h-10 rounded-full items-center justify-center mr-3 ${
                  selectedPaymentMethod === 'standard' ? 'bg-orange-100' : 'bg-gray-100'
                }`}>
                  <Ionicons name="card" size={20} color={selectedPaymentMethod === 'standard' ? '#FF5100' : '#6B7280'} />
                </View>
                <View className="flex-1">
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                    UPI Apps & Cards (This Phone)
                  </Typography>
                  <Typography variant="caption" color="muted" className="font-outfit text-xs">
                    Google Pay, PhonePe, Cards & NetBanking on this phone
                  </Typography>
                </View>
              </View>
              <View className={`w-6 h-6 rounded-full items-center justify-center ${
                selectedPaymentMethod === 'standard' ? 'bg-primary' : 'border border-gray-300'
              }`}>
                {selectedPaymentMethod === 'standard' && <Ionicons name="checkmark" size={14} color="white" />}
              </View>
            </View>
          </TouchableOpacity>

          {/* Option 2: Enter UPI ID (Pay from other phone / device) */}
          <TouchableOpacity 
            onPress={() => setSelectedPaymentMethod('upi_id')}
            activeOpacity={0.8}
            className={`p-4 rounded-2xl border-2 mb-3 ${
              selectedPaymentMethod === 'upi_id' ? 'bg-orange-50/50 border-primary' : 'bg-white border-gray-200'
            }`}
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center flex-1 mr-3">
                <View className={`w-10 h-10 rounded-full items-center justify-center mr-3 ${
                  selectedPaymentMethod === 'upi_id' ? 'bg-orange-100' : 'bg-gray-100'
                }`}>
                  <Ionicons name="at" size={20} color={selectedPaymentMethod === 'upi_id' ? '#FF5100' : '#6B7280'} />
                </View>
                <View className="flex-1">
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                    Enter UPI ID / VPA
                  </Typography>
                  <Typography variant="caption" color="muted" className="font-outfit text-xs">
                    Send payment request to any UPI app on another device
                  </Typography>
                </View>
              </View>
              <View className={`w-6 h-6 rounded-full items-center justify-center ${
                selectedPaymentMethod === 'upi_id' ? 'bg-primary' : 'border border-gray-300'
              }`}>
                {selectedPaymentMethod === 'upi_id' && <Ionicons name="checkmark" size={14} color="white" />}
              </View>
            </View>

            {selectedPaymentMethod === 'upi_id' && (
              <View className="mt-4 pt-3 border-t border-orange-100">
                <Typography variant="body2" weight="medium" color="secondary" className="font-outfit-medium mb-1.5 text-xs">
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
                  leftIcon={<Ionicons name="at-circle-outline" size={20} color="#FF5100" />}
                  error={upiError || undefined}
                />
                
                {/* Quick Suffix Chips */}
                <View className="flex-row flex-wrap gap-1.5 -mt-2 mb-3">
                  {['@okhdfcbank', '@oksbi', '@paytm', '@ybl', '@upi'].map((suffix) => (
                    <TouchableOpacity
                      key={suffix}
                      onPress={() => {
                        const base = upiId.includes('@') ? upiId.split('@')[0] : upiId;
                        setUpiId((base || 'username') + suffix);
                        if (upiError) setUpiError(null);
                      }}
                      className="bg-white border border-gray-200 px-2.5 py-1 rounded-full shadow-2xs"
                    >
                      <Typography variant="caption" color="primary" weight="semibold" className="text-[11px] font-outfit-semibold">
                        {suffix}
                      </Typography>
                    </TouchableOpacity>
                  ))}
                </View>

                <View className="flex-row items-center bg-blue-50/80 p-2.5 rounded-xl border border-blue-100">
                  <Ionicons name="information-circle" size={18} color="#2563EB" style={{ marginRight: 6 }} />
                  <Typography variant="caption" color="secondary" className="font-outfit text-[11px] flex-1">
                    A payment request will be sent to this UPI ID. Approve it on your other phone to complete payment.
                  </Typography>
                </View>
              </View>
            )}
          </TouchableOpacity>

          {/* Option 3: Scan QR Code (Pay with another phone) */}
          <TouchableOpacity 
            onPress={() => setSelectedPaymentMethod('qr')}
            activeOpacity={0.8}
            className={`p-4 rounded-2xl border-2 mb-4 ${
              selectedPaymentMethod === 'qr' ? 'bg-orange-50/50 border-primary' : 'bg-white border-gray-200'
            }`}
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center flex-1 mr-3">
                <View className={`w-10 h-10 rounded-full items-center justify-center mr-3 ${
                  selectedPaymentMethod === 'qr' ? 'bg-orange-100' : 'bg-gray-100'
                }`}>
                  <Ionicons name="qr-code" size={20} color={selectedPaymentMethod === 'qr' ? '#FF5100' : '#6B7280'} />
                </View>
                <View className="flex-1">
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                    Scan & Pay with QR Code
                  </Typography>
                  <Typography variant="caption" color="muted" className="font-outfit text-xs">
                    Display QR code to scan with any UPI app on another phone
                  </Typography>
                </View>
              </View>
              <View className={`w-6 h-6 rounded-full items-center justify-center ${
                selectedPaymentMethod === 'qr' ? 'bg-primary' : 'border border-gray-300'
              }`}>
                {selectedPaymentMethod === 'qr' && <Ionicons name="checkmark" size={14} color="white" />}
              </View>
            </View>

            {selectedPaymentMethod === 'qr' && (
              <View className="mt-3 pt-3 border-t border-orange-100">
                <View className="flex-row items-center bg-emerald-50 p-2.5 rounded-xl border border-emerald-100">
                  <Ionicons name="scan-circle" size={20} color="#059669" style={{ marginRight: 6 }} />
                  <Typography variant="caption" color="secondary" className="font-outfit text-[11px] flex-1">
                    Razorpay will display a live QR code on this screen. Open Google Pay, PhonePe, Paytm or BHIM on your other device and scan to pay.
                  </Typography>
                </View>
              </View>
            )}
          </TouchableOpacity>

          <Typography variant="caption" color="muted" className="font-outfit text-center">
            Secured 256-bit encrypted payments powered by Razorpay.
          </Typography>
        </View>

        <View className="bg-white rounded-2xl p-5 mb-8 shadow-sm border border-gray-50">
          <Typography variant="subtitle1" color="secondary" weight="bold" className="mb-4 font-outfit-bold">
            Order Summary
          </Typography>
          <View className="flex-row justify-between items-center mb-3">
            <Typography variant="body2" color="text" className="font-outfit">Coaching Session</Typography>
            <Typography variant="body2" color="secondary" weight="semibold" className="font-outfit-semibold">₹{computedTotal}</Typography>
          </View>
          <View className="flex-row justify-between items-center pt-3 border-t border-gray-100 mt-2">
            <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold">Total Amount</Typography>
            <Typography variant="subtitle1" color="primary" weight="bold" className="font-outfit-bold">₹{computedTotal}</Typography>
          </View>
        </View>

      </ScrollView>

      <View style={{ position: 'absolute', bottom: 0, width: '100%', backgroundColor: '#ffffff', padding: 16, borderTopWidth: 1, borderTopColor: '#f3f4f6', paddingBottom: Math.max(insets.bottom + 16, 32), zIndex: 20 }}>
        <Button 
          title={
            selectedPaymentMethod === 'qr'
              ? `Show QR Code to Pay (₹${computedTotal})`
              : selectedPaymentMethod === 'upi_id'
              ? `Send Payment Request (₹${computedTotal})`
              : `Pay Now (₹${computedTotal})`
          }
          onPress={handlePayment}
          isLoading={isProcessing}
        />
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
    </SafeAreaView>
  );
}
