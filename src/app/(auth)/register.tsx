import React, { useState, useEffect } from 'react';
import { View, ScrollView, TouchableOpacity, KeyboardAvoidingView, Platform, Alert, Modal, Linking } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { safeGoBack } from '@/utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, TextInput, OtpInput } from '@/components/ui';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/store';
import { api } from '@/services/api';
import { parseAuthError, getFriendlyAuthErrorMessage } from '@/utils/authErrors';
import * as Location from 'expo-location';

const coachBenefits = [
  { title: 'Earn Money Coaching', desc: 'Get High-Quality Leads & Clients' },
  { title: 'Flexible Schedule', desc: 'Set Your Own Hours' },
  { title: 'Zero Commission', desc: 'Earn 100% In The First Month' },
  { title: 'Track Earnings', desc: 'Dashboard To View Your Income' },
  { title: 'Be Part Of A Community', desc: 'Join Sports Events & Programs' }
];

const validatePassword = (pass: string): string | null => {
  if (pass.length < 8) {
    return 'Password must be at least 8 characters long';
  }
  if (!/[A-Z]/.test(pass)) {
    return 'Password must contain at least one uppercase letter';
  }
  if (!/[a-z]/.test(pass)) {
    return 'Password must contain at least one lowercase letter';
  }
  if (!/[0-9]/.test(pass)) {
    return 'Password must contain at least one number';
  }
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(pass)) {
    return 'Password must contain at least one special character';
  }
  return null;
};

const formatPhoneForApi = (rawPhone: string): string => {
  const digits = rawPhone.trim().replace(/[^0-9]/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
};

export default function RegisterScreen() {
  const insets = useSafeAreaInsets();
  const { role, phone: paramPhone } = useLocalSearchParams<{ role: string; phone?: string }>();
  
  const setToken = useAuthStore(state => state.setToken);
  const setTokens = useAuthStore(state => state.setTokens);
  const setUser = useAuthStore(state => state.setUser);
  
  const [authMethod, setAuthMethod] = useState<'phone' | 'email'>('phone');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState(paramPhone || '');
  const [location, setLocation] = useState('');
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [selectedSports, setSelectedSports] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  
  const [registrationPhase, setRegistrationPhase] = useState<'input' | 'verify'>('input');
  const [screenError, setScreenError] = useState<string | null>(null);
  const [screenSuccess, setScreenSuccess] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState('');
  const [showReferralInput, setShowReferralInput] = useState(false);

  const [phoneOtp, setPhoneOtp] = useState('');
  const [isSendingOtp, setIsSendingOtp] = useState(false);

  // Request live GPS location during Player/Parent/Coach registration so Nearby Venues works immediately
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true);
        if (!servicesEnabled && mounted) {
          Alert.alert(
            'Turn On GPS',
            'Please turn on your device GPS / Location Services so we can find coaching venues and coaches near you.',
            [
              { text: 'Not Now', style: 'cancel' },
              { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) },
            ]
          );
          return;
        }
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted' && mounted) {
          const pos =
            (await Location.getLastKnownPositionAsync().catch(() => null)) ||
            (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
          if (mounted && pos?.coords) {
            try {
              const rev = await Location.reverseGeocodeAsync({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
              });
              if (mounted && rev?.[0]) {
                const area = (rev[0].district || rev[0].subregion || '').trim();
                const cityVal = (rev[0].city || rev[0].region || '').trim();
                const label = area && cityVal && area.toLowerCase() !== cityVal.toLowerCase() ? `${area}, ${cityVal}` : (cityVal || area);
                if (label) {
                  setLocation((prev) => prev || label);
                }
              }
            } catch (_) {}
          }
        }
      } catch (_) {}
    })();
    return () => { mounted = false; };
  }, []);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [isResendingOtp, setIsResendingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const sanitizeErrorMessage = (err: any): string => {
    return getFriendlyAuthErrorMessage(err, role, 'register');
  };

  const { data: sportsResponse } = useQuery({
    queryKey: ['activeSports'],
    queryFn: async () => {
      const res = await api.get('/sports');
      return res.data;
    }
  });

  const backendSports = sportsResponse?.data || [];
  const fallbackSports = ['Football', 'Basketball', 'Tennis', 'Cricket', 'Swimming', 'Gym', 'Athletics', 'Yoga', 'Martial Arts', 'Badminton', 'Fitness', 'Squash', 'Table Tennis'];
  const sportsList = backendSports.length > 0 ? backendSports.map((s: any) => s.name || s.title || s) : fallbackSports;

  const toggleSport = (sport: string) => {
    setSelectedSports(prev => 
      prev.includes(sport) ? prev.filter(s => s !== sport) : [...prev, sport]
    );
  };

  const handleNavigateToHome = () => {
    setShowWelcomeModal(false);
    if (role === 'coach') {
      router.replace('/(coach)/(coach-tabs)/coach-dashboard');
    } else if (role === 'parent') {
      router.replace('/(parent)/(parent-tabs)/parent-dashboard');
    } else {
      router.replace('/(individual)/(individual-tabs)/individual-dashboard');
    }
  };

  const handleInitialSubmit = async () => {
    const newErrors: Record<string, string> = {};
    if (!name.trim()) newErrors.name = 'Full name is required';

    if (role === 'coach') {
      if (selectedSports.length === 0) {
        newErrors.sports = 'Please select at least one sport';
      }

      if (authMethod === 'phone') {
        const cleanPhone = formatPhoneForApi(phone);
        if (!cleanPhone) {
          newErrors.phone = 'Phone number is required';
        } else if (cleanPhone.length < 10) {
          newErrors.phone = 'Please enter a valid 10-digit phone number';
        }

        setErrors(newErrors);
        if (Object.keys(newErrors).length > 0) return;

        setScreenError(null);
        setScreenSuccess(null);
        setIsSendingOtp(true);

        try {
          const response = await api.post('/auth/coach/send-otp', {
            name: name.trim(),
            phone: String(cleanPhone),
            sports: selectedSports,
            purpose: 'register'
          });

          setIsSendingOtp(false);
          if ((response.status === 200 || response.status === 201) && response.data?.success !== false) {
            setRegistrationPhase('verify');
            setPhoneOtp('');
            setResendCooldown(45);
            setScreenSuccess(`SMS OTP sent successfully to +91 ${cleanPhone}.`);
          } else {
            const errInfo = parseAuthError(response.data, role, 'register');
            if (errInfo.isRateLimit) setResendCooldown(60);
            setScreenError(errInfo.friendlyMessage);
          }
        } catch (err: any) {
          setIsSendingOtp(false);
          const errInfo = parseAuthError(err, role, 'register');
          if (errInfo.isRateLimit) setResendCooldown(60);
          setScreenError(errInfo.friendlyMessage);
        }
      } else {
        if (!email.trim()) {
          newErrors.email = 'Email is required';
        } else if (!validateEmail(email)) {
          newErrors.email = 'Please enter a valid email address';
        }

        if (!password) {
          newErrors.password = 'Password is required';
        } else if (password.length < 6) {
          newErrors.password = 'Password must be at least 6 characters';
        } else if (password.length > 72) {
          newErrors.password = 'Password must not exceed 72 characters';
        }

        setErrors(newErrors);
        if (Object.keys(newErrors).length > 0) return;

        setScreenError(null);
        setScreenSuccess(null);
        setIsSendingOtp(true);

        try {
          const emailSignupPayload = {
            name: name.trim(),
            email: email.trim().toLowerCase(),
            password,
            sports: selectedSports
          };
          let response;
          try {
            response = await api.post('/auth/coach/register-email', emailSignupPayload);
          } catch (regErr: any) {
            if (regErr?.response?.status === 404) {
              response = await api.post('/auth/coach/register', emailSignupPayload);
            } else {
              throw regErr;
            }
          }

          setIsSendingOtp(false);
          if ((response.status === 200 || response.status === 201) && response.data?.success !== false) {
            setRegistrationPhase('verify');
            setPhoneOtp('');
            setResendCooldown(45);
            setScreenSuccess(`Email verification OTP sent to ${email.trim().toLowerCase()}.`);
          } else {
            const errInfo = parseAuthError(response.data, role, 'register');
            if (errInfo.isRateLimit) setResendCooldown(60);
            setScreenError(errInfo.friendlyMessage);
          }
        } catch (err: any) {
          setIsSendingOtp(false);
          const errInfo = parseAuthError(err, role, 'register');
          if (errInfo.isRateLimit) setResendCooldown(60);
          setScreenError(errInfo.friendlyMessage);
        }
      }
    } else {
      if (authMethod === 'phone') {
        const cleanPhone = formatPhoneForApi(phone);
        if (!cleanPhone) {
          newErrors.phone = 'Phone number is required';
        } else if (cleanPhone.length < 10) {
          newErrors.phone = 'Please enter a valid 10-digit phone number';
        }

        setErrors(newErrors);
        if (Object.keys(newErrors).length > 0) return;

        setScreenError(null);
        setScreenSuccess(null);
        setIsSendingOtp(true);

        try {
          const payload = {
            phone: String(cleanPhone),
            purpose: 'register'
          };

          const response = await api.post('/auth/send-otp', payload);

          if ((response.status === 200 || response.status === 201) && response.data?.success !== false) {
            setIsSendingOtp(false);
            setRegistrationPhase('verify');
            setPhoneOtp('');
            setResendCooldown(45);
            setScreenSuccess(`SMS OTP sent successfully to +91 ${cleanPhone}.`);
          } else {
            setIsSendingOtp(false);
            const errInfo = parseAuthError(response.data, role, 'register');
            if (errInfo.isRateLimit) setResendCooldown(60);
            setScreenError(errInfo.friendlyMessage);
          }
        } catch (err: any) {
          setIsSendingOtp(false);
          const errInfo = parseAuthError(err, role, 'register');
          if (errInfo.isRateLimit) setResendCooldown(60);
          setScreenError(errInfo.friendlyMessage);
        }
      } else {
        if (!email.trim()) {
          newErrors.email = 'Email is required';
        } else if (!validateEmail(email)) {
          newErrors.email = 'Please enter a valid email address';
        }

        const passError = validatePassword(password);
        if (passError) {
          newErrors.password = passError;
        }

        setErrors(newErrors);
        if (Object.keys(newErrors).length > 0) return;

        setScreenError(null);
        setScreenSuccess(null);
        setIsSendingOtp(true);

        try {
          const nameParts = name.trim().split(/\s+/);
          const firstName = nameParts[0] || name.trim();
          const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '.';
          const roleParam = role === 'parent' ? 'parent' : 'player';

          const response = await api.post('/auth/register', {
            firstName,
            lastName,
            email: email.trim().toLowerCase(),
            password,
            role: roleParam
          });

          setIsSendingOtp(false);
          if ((response.status === 200 || response.status === 201) && response.data?.success !== false) {
            setRegistrationPhase('verify');
            setPhoneOtp('');
            setResendCooldown(45);
            setScreenSuccess(`Email verification OTP sent to ${email.trim().toLowerCase()}.`);
          } else {
            const errInfo = parseAuthError(response.data, role, 'register');
            if (errInfo.isRateLimit) setResendCooldown(60);
            setScreenError(errInfo.friendlyMessage);
          }
        } catch (err: any) {
          setIsSendingOtp(false);
          const errInfo = parseAuthError(err, role, 'register');
          if (errInfo.isRateLimit) setResendCooldown(60);
          setScreenError(errInfo.friendlyMessage);
        }
      }
    }
  };

  const handleVerifyOtp = async () => {
    const cleanOtp = phoneOtp.trim();
    if (!cleanOtp || cleanOtp.length < 4) {
      setScreenError('Please enter the 6-digit verification code.');
      return;
    }

    setScreenError(null);
    setScreenSuccess(null);
    setIsVerifyingOtp(true);

    if (role === 'coach') {
      if (authMethod === 'phone') {
        const cleanPhone = formatPhoneForApi(phone);
        try {
          const phoneRes = await api.post('/auth/coach/verify-otp', {
            phone: String(cleanPhone),
            otp: String(cleanOtp),
            purpose: 'register'
          });
          const data = phoneRes.data;

          const realToken = data?.token || data?.jwt || data?.access_token || (data?.data && data?.data?.token);
          const realRefreshToken = data?.refreshToken || data?.refresh_token || (data?.data && (data?.data?.refreshToken || data?.data?.refresh_token));
          if (realToken) {
            setTokens(realToken, realRefreshToken);
          }

          const coachObj = data?.data || data?.coach || data?.user;
          const coachUserId = coachObj?._id || coachObj?.id || data?._id || '1';

          setUser({
            id: coachUserId,
            name: coachObj?.name || name.trim(),
            phone: String(cleanPhone),
            email: coachObj?.email || '',
            location: '',
            sports: selectedSports,
            role: 'coach',
            status: 'pending',
            isRegistered: true,
          });

          setIsVerifyingOtp(false);

          router.replace({ 
            pathname: '/(coach)/onboarding', 
            params: { 
              role: 'coach',
              phone: String(cleanPhone)
            } 
          });
        } catch (err: any) {
          setIsVerifyingOtp(false);
          const errInfo = parseAuthError(err, role, 'otp');
          if (errInfo.isRateLimit) setResendCooldown(60);
          setScreenError(errInfo.friendlyMessage);
        }
      } else {
        const cleanEmail = email.trim().toLowerCase();
        try {
          const emailRes = await api.post('/auth/coach/verify-email-otp', {
            email: cleanEmail,
            otp: String(cleanOtp)
          });
          const data = emailRes.data;

          const realToken = data?.token || data?.jwt || data?.access_token || (data?.data && data?.data?.token);
          const realRefreshToken = data?.refreshToken || data?.refresh_token || (data?.data && (data?.data?.refreshToken || data?.data?.refresh_token));
          if (realToken) {
            setTokens(realToken, realRefreshToken);
          }

          const coachObj = data?.data || data?.coach || data?.user;
          const coachUserId = coachObj?._id || coachObj?.id || data?._id || '1';

          setUser({
            id: coachUserId,
            name: coachObj?.name || name.trim(),
            email: cleanEmail,
            phone: coachObj?.phone || '',
            location: '',
            sports: selectedSports,
            role: 'coach',
            status: 'pending',
            isRegistered: true,
          });

          setIsVerifyingOtp(false);

          router.replace({ 
            pathname: '/(coach)/onboarding', 
            params: { 
              role: 'coach',
              email: cleanEmail
            } 
          });
        } catch (err: any) {
          setIsVerifyingOtp(false);
          const errInfo = parseAuthError(err, role, 'otp');
          if (errInfo.isRateLimit) setResendCooldown(60);
          setScreenError(errInfo.friendlyMessage);
        }
      }
    } else {
      if (authMethod === 'email') {
        const cleanEmail = email.trim().toLowerCase();
        try {
          const emailRes = await api.post('/auth/verify-email-otp', {
            email: cleanEmail,
            otp: String(cleanOtp)
          });
          const data = emailRes.data;

          let realToken = data?.token || data?.jwt || data?.access_token || (data?.data && data?.data?.token);
          const realRefreshToken = data?.refreshToken || data?.refresh_token || (data?.data && (data?.data?.refreshToken || data?.data?.refresh_token));

          if (!realToken) {
            try {
              const loginRes = await api.post('/auth/login', {
                email: cleanEmail,
                password
              });
              realToken = loginRes.data?.token || loginRes.data?.jwt || loginRes.data?.access_token || (loginRes.data?.data && loginRes.data?.data?.token);
            } catch (_) {}
          }

          if (realToken) {
            setTokens(realToken, realRefreshToken);
          }

          const userObj = data?.user || data?.data?.user || data?.data;
          setUser({
            id: userObj?._id || userObj?.id || '1',
            name: name.trim(),
            phone: '',
            email: cleanEmail,
            location: location.trim(),
            role: role === 'individual' ? 'individual' : 'parent',
            status: 'active',
            isRegistered: true,
          });

          setIsVerifyingOtp(false);
          setShowWelcomeModal(true);
        } catch (err: any) {
          setIsVerifyingOtp(false);
          const errInfo = parseAuthError(err, role, 'otp');
          if (errInfo.isRateLimit) setResendCooldown(60);
          setScreenError(errInfo.friendlyMessage);
        }
      } else {
        try {
          const cleanPhone = formatPhoneForApi(phone);
          const nameParts = name.trim().split(/\s+/);
          const firstName = nameParts[0] || '';
          const lastName = nameParts.slice(1).join(' ') || '.';
          const roleParam = role === 'individual' ? 'player' : 'parent';

          const verifyPayload: any = {
            phone: String(cleanPhone),
            otp: String(cleanOtp),
            purpose: 'register',
            firstName,
            lastName,
            role: roleParam,
            location: location.trim(),
            address: location.trim()
          };
          if (referralCode) {
            verifyPayload.referralCode = referralCode.trim();
          }

          const res = await api.post('/auth/verify-otp', verifyPayload);
          const data = res.data;

          const realToken = data?.token || data?.jwt || data?.access_token || (data?.data && data?.data?.token);
          const realRefreshToken = data?.refreshToken || data?.refresh_token || (data?.data && (data?.data?.refreshToken || data?.data?.refresh_token));

          if (realToken) {
            setTokens(realToken, realRefreshToken);
          }
          const userObj = data?.user || data?.data?.user || data?.data;
          setUser({
            id: userObj?._id || userObj?.id || '1',
            name: name.trim(),
            phone: String(cleanPhone),
            email: userObj?.email || '',
            location: location.trim(),
            role: role === 'individual' ? 'individual' : 'parent',
            status: 'active',
            isRegistered: true,
          });

          setIsVerifyingOtp(false);
          setShowWelcomeModal(true);
        } catch (err: any) {
          setIsVerifyingOtp(false);
          const errInfo = parseAuthError(err, role, 'otp');
          if (errInfo.isRateLimit) setResendCooldown(60);
          setScreenError(errInfo.friendlyMessage);
        }
      }
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    setIsResendingOtp(true);
    setScreenError(null);
    try {
      if (role === 'coach') {
        if (authMethod === 'phone') {
          const cleanPhone = formatPhoneForApi(phone);
          const response = await api.post('/auth/coach/send-otp', {
            phone: String(cleanPhone),
            purpose: 'register'
          });
          setIsResendingOtp(false);
          if ((response.status === 200 || response.status === 201) && response.data?.success !== false) {
            setResendCooldown(45);
            setScreenSuccess(`A new SMS verification code has been sent to +91 ${cleanPhone}.`);
          } else {
            const errInfo = parseAuthError(response.data, role, 'register');
            if (errInfo.isRateLimit) setResendCooldown(60);
            setScreenError(errInfo.friendlyMessage);
          }
        } else {
          const cleanEmail = email.trim().toLowerCase();
          const response = await api.post('/auth/coach/resend-email-otp', {
            email: cleanEmail
          });
          setIsResendingOtp(false);
          if ((response.status === 200 || response.status === 201) && response.data?.success !== false) {
            setResendCooldown(45);
            setScreenSuccess(`A new verification code has been sent to ${cleanEmail}.`);
          } else {
            const errInfo = parseAuthError(response.data, role, 'register');
            if (errInfo.isRateLimit) setResendCooldown(60);
            setScreenError(errInfo.friendlyMessage);
          }
        }
      } else {
        if (authMethod === 'phone') {
          const cleanPhone = formatPhoneForApi(phone);
          const response = await api.post('/auth/send-otp', {
            phone: String(cleanPhone),
            purpose: 'register'
          });
          setIsResendingOtp(false);
          if ((response.status === 200 || response.status === 201) && response.data?.success !== false) {
            setResendCooldown(45);
            setScreenSuccess(`A new SMS verification code has been sent to +91 ${cleanPhone}.`);
          } else {
            const errInfo = parseAuthError(response.data, role, 'register');
            if (errInfo.isRateLimit) setResendCooldown(60);
            setScreenError(errInfo.friendlyMessage);
          }
        } else {
          const cleanEmail = email.trim().toLowerCase();
          const response = await api.post('/auth/resend-email-otp', {
            email: cleanEmail
          });
          setIsResendingOtp(false);
          if ((response.status === 200 || response.status === 201) && response.data?.success !== false) {
            setResendCooldown(45);
            setScreenSuccess(`A new verification code has been sent to ${cleanEmail}.`);
          } else {
            const errInfo = parseAuthError(response.data, role, 'register');
            if (errInfo.isRateLimit) setResendCooldown(60);
            setScreenError(errInfo.friendlyMessage);
          }
        }
      }
    } catch (err: any) {
      setIsResendingOtp(false);
      const errInfo = parseAuthError(err, role, 'register');
      if (errInfo.isRateLimit) setResendCooldown(60);
      setScreenError(errInfo.friendlyMessage);
    }
  };

  const validateEmail = (text: string) => {
    const reg = /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w\w+)+$/;
    return reg.test(text.trim());
  };

  const validateField = (field: string, val: string) => {
    let err = '';
    if (field === 'name') {
      if (!val.trim()) err = 'Full name is required';
    } else if (field === 'email') {
      if (!val.trim()) {
        err = 'Email is required';
      } else if (!validateEmail(val)) {
        err = 'Please enter a valid email address';
      }
    } else if (field === 'phone') {
      if (!val.trim()) {
        err = 'Phone number is required';
      } else if (val.trim().length < 10) {
        err = 'Please enter a valid 10-digit phone number';
      }
    } else if (field === 'location') {
      if (!val.trim()) err = 'Location / City is required';
    } else if (field === 'password') {
      if (role === 'coach') {
        if (!val) {
          err = 'Password is required';
        } else if (val.length < 6) {
          err = 'Password must be at least 6 characters';
        } else if (val.length > 72) {
          err = 'Password must not exceed 72 characters';
        }
      } else {
        const passError = validatePassword(val);
        if (passError) err = passError;
      }
    }
    
    setErrors(prev => {
      const next = { ...prev };
      if (err) {
        next[field] = err;
      } else {
        delete next[field];
      }
      return next;
    });
  };

  return (
    <SafeAreaView className="flex-1 bg-[#EEF3F9]">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">

        <View className="px-6 py-4 z-10">
          <TouchableOpacity onPress={() => {
            if (registrationPhase !== 'input') {
              setRegistrationPhase('input'); 
            } else {
              safeGoBack('/(auth)/role-selection');
            }
          }} className="p-2 -ml-2 w-12">
            <Ionicons name="arrow-back" size={28} color="#0F2C59" />
          </TouchableOpacity>
        </View>

        <ScrollView 
          className="flex-1 px-6 pt-4" 
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom + 80, 100) }}
        >
          
          {screenError && (
            <View className="mb-6 bg-red-50 border border-red-200 rounded-2xl p-4 shadow-sm animate-fade-in">
              <View className="flex-row items-start">
                <Ionicons name="alert-circle" size={20} color="#EF4444" className="mr-2.5 mt-0.5" />
                <View className="flex-1">
                  <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-red-800">
                    Registration Notice
                  </Typography>
                  <Typography variant="caption" className="font-outfit text-red-600 mt-0.5">
                    {screenError}
                  </Typography>
                </View>
                <TouchableOpacity onPress={() => setScreenError(null)} className="p-1 -mr-1 -mt-1">
                  <Ionicons name="close" size={16} color="#EF4444" />
                </TouchableOpacity>
              </View>

              {(screenError.toLowerCase().includes('already exists') ||
                screenError.toLowerCase().includes('already registered') ||
                screenError.toLowerCase().includes('log in instead')) && (
                <TouchableOpacity
                  onPress={() => router.push({ 
                    pathname: '/(auth)/login', 
                    params: { 
                      role, 
                      phone: phone.trim() || undefined 
                    } 
                  })}
                  activeOpacity={0.85}
                  className="mt-3 py-2.5 px-4 bg-[#FF5100] rounded-xl flex-row items-center justify-center shadow-sm"
                >
                  <Typography variant="caption" weight="bold" className="text-white font-outfit-bold mr-1.5">
                    {role === 'coach' ? 'Go to Coach Login' : (role === 'parent' ? 'Go to Parent Login' : 'Go to Athlete Login')}
                  </Typography>
                  <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
                </TouchableOpacity>
              )}
            </View>
          )}

          {screenSuccess && (
            <View className="mb-6 bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex-row items-start shadow-sm animate-fade-in">
              <Ionicons name="checkmark-circle" size={20} color="#10B981" className="mr-2.5 mt-0.5" />
              <View className="flex-1">
                <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-emerald-800">
                  Success
                </Typography>
                <Typography variant="caption" className="font-outfit text-emerald-600 mt-0.5">
                  {screenSuccess}
                </Typography>
              </View>
              <TouchableOpacity onPress={() => setScreenSuccess(null)} className="p-1 -mr-1 -mt-1">
                <Ionicons name="close" size={16} color="#10B981" />
              </TouchableOpacity>
            </View>
          )}
          
          {role === 'coach' && registrationPhase === 'input' ? (
            <View className="mb-6 bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
              {coachBenefits.map((benefit, i) => (
                <View key={benefit.title}>
                  <View className="flex-row items-start py-1">
                    <View className="mr-3 mt-0.5">
                      <Ionicons name="checkmark-circle" size={18} color="#FF5100" />
                    </View>
                    <View className="flex-1">
                      <Typography variant="body2" color="secondary" weight="bold" className="text-[#0F2C59] font-outfit-bold">
                        {benefit.title}
                      </Typography>
                      <Typography variant="caption" color="muted" className="text-gray-500 mt-0.5 font-outfit">
                        {benefit.desc}
                      </Typography>
                    </View>
                  </View>
                  {i < coachBenefits.length - 1 && (
                    <View className="h-[1px] bg-gray-100 my-2" />
                  )}
                </View>
              ))}
            </View>
          ) : (
            <View className="mb-8 items-center">
              <Typography variant="h1" color="secondary" className="mb-2 font-bold text-center font-outfit-bold">
                {role === 'parent' ? 'Parent Registration' : (role === 'individual' ? 'Athlete Registration' : 'Create Account')}
              </Typography>
              <Typography variant="body1" color="muted" className="text-center font-outfit">
                {registrationPhase === 'input' && (
                  role === 'parent' 
                    ? 'Create an account to manage child profiles and book training sessions.'
                    : (role === 'individual'
                      ? 'Create an account to track your progress and book expert coaching.'
                      : 'Get started by filling out your details below.')
                )}
                {registrationPhase === 'verify' && (authMethod === 'email' ? 'Verify your Email Address' : 'Verify your Mobile Number')}
              </Typography>
            </View>
          )}

          {registrationPhase === 'input' && (
            <>
              {role === 'coach' && (
                <View className="flex-row justify-between items-center mb-4">
                  <Typography variant="h2" color="secondary" weight="bold" className="text-[#0F2C59] text-lg font-outfit-bold">
                    Coach Registration
                  </Typography>
                  {!showReferralInput && (
                    <TouchableOpacity onPress={() => setShowReferralInput(true)}>
                      <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold">
                        Have A Referral Code? <Typography variant="caption" className="text-[#FF5100] font-outfit-bold" weight="bold">Enter</Typography>
                      </Typography>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              <View className="flex-row bg-gray-200 rounded-full p-1 mb-6">
                <TouchableOpacity 
                  onPress={() => {
                    setAuthMethod('phone');
                    setErrors({});
                    setScreenError(null);
                    setScreenSuccess(null);
                  }} 
                  className="flex-1 py-3 rounded-full items-center"
                  style={authMethod === 'phone' ? {
                    backgroundColor: 'white',
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 1 },
                    shadowOpacity: 0.1,
                    shadowRadius: 1,
                    elevation: 1
                  } : {}}
                >
                  <Typography variant="subtitle2" color={authMethod === 'phone' ? 'secondary' : 'muted'} weight="bold" className="font-outfit-bold">
                    Phone
                  </Typography>
                </TouchableOpacity>
                <TouchableOpacity 
                  onPress={() => {
                    setAuthMethod('email');
                    setErrors({});
                    setScreenError(null);
                    setScreenSuccess(null);
                  }} 
                  className="flex-1 py-3 rounded-full items-center"
                  style={authMethod === 'email' ? {
                    backgroundColor: 'white',
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 1 },
                    shadowOpacity: 0.1,
                    shadowRadius: 1,
                    elevation: 1
                  } : {}}
                >
                  <Typography variant="subtitle2" color={authMethod === 'email' ? 'secondary' : 'muted'} weight="bold" className="font-outfit-bold">
                    Email
                  </Typography>
                </TouchableOpacity>
              </View>
            </>
          )}

          {registrationPhase === 'input' && (
            <View className="space-y-4 mb-8">
              {role === 'coach' && showReferralInput && (
                <TextInput 
                  label="Referral Code (Optional)"
                  placeholder="Enter referral code" 
                  value={referralCode} 
                  onChangeText={setReferralCode}
                />
              )}

              <TextInput 
                label="Full Name"
                placeholder="Enter full name" 
                value={name} 
                onChangeText={(text) => {
                  setName(text);
                  validateField('name', text);
                }}
                onBlur={() => validateField('name', name)}
                error={errors.name}
              />

              {authMethod === 'phone' ? (
                <>
                  <TextInput 
                    label="Phone Number"
                    placeholder="Enter 10-digit mobile number" 
                    keyboardType="phone-pad" 
                    value={phone} 
                    onChangeText={(text) => {
                      setPhone(text);
                      validateField('phone', text);
                    }}
                    onBlur={() => validateField('phone', phone)}
                    maxLength={10}
                    error={errors.phone}
                  />

                  {role !== 'coach' && (
                    <TextInput 
                      label="Location / City (Optional)"
                      placeholder="e.g. Hyderabad, TS" 
                      value={location} 
                      onChangeText={(text) => {
                        setLocation(text);
                        validateField('location', text);
                      }}
                      onBlur={() => validateField('location', location)}
                      error={errors.location}
                    />
                  )}
                </>
              ) : (
                <>
                  <TextInput 
                    label="Email Address"
                    placeholder="Enter your email" 
                    keyboardType="email-address" 
                    value={email} 
                    onChangeText={(text) => {
                      setEmail(text);
                      validateField('email', text);
                    }}
                    onBlur={() => validateField('email', email)}
                    autoCapitalize="none" 
                    error={errors.email}
                  />

                  <TextInput 
                    label="Password"
                    placeholder="Create password (min 6 characters)" 
                    secureTextEntry 
                    isPassword
                    value={password} 
                    onChangeText={(text) => {
                      setPassword(text);
                      validateField('password', text);
                    }}
                    onBlur={() => validateField('password', password)}
                    error={errors.password}
                  />

                  {role !== 'coach' && (
                    <TextInput 
                      label="Location / City (Optional)"
                      placeholder="e.g. Hyderabad, TS" 
                      value={location} 
                      onChangeText={(text) => {
                        setLocation(text);
                        validateField('location', text);
                      }}
                      onBlur={() => validateField('location', location)}
                      error={errors.location}
                    />
                  )}
                </>
              )}

              {role === 'coach' && (
                <View className="mb-4">
                  <Typography variant="caption" color="secondary" weight="bold" className="mb-2 ml-1 font-outfit-bold">Select Sports</Typography>
                  <View className="flex-row flex-wrap gap-2 mt-1">
                    {sportsList.map((sport: string) => {
                      const isSelected = selectedSports.includes(sport);
                      return (
                        <TouchableOpacity 
                          key={sport} 
                          onPress={() => toggleSport(sport)}
                          activeOpacity={0.8}
                          className={`px-4 py-2 rounded-full border ${isSelected ? 'bg-primary border-primary' : 'bg-white border-gray-300'}`}
                        >
                          <Typography variant="caption" color={isSelected ? 'white' : 'muted'} weight="bold" className="font-outfit-bold">
                            {sport}
                          </Typography>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {errors.sports && (
                    <Typography variant="caption" color="error" className="mt-2 ml-1 font-outfit">
                      {errors.sports}
                    </Typography>
                  )}
                </View>
              )}
            </View>
          )}

          {registrationPhase === 'verify' && (
            <View className="mb-8">
              <View className="items-center mb-6">
                <View className="w-16 h-16 rounded-full bg-orange-50 items-center justify-center mb-3 border border-orange-100">
                  <Ionicons 
                    name={authMethod === 'email' ? "mail-outline" : "phone-portrait-outline"} 
                    size={32} 
                    color="#FF5100" 
                  />
                </View>
                <Typography variant="h2" color="secondary" weight="bold" className="mb-2 text-center font-outfit-bold text-xl">
                  {authMethod === 'email' ? 'Verify Email Address' : 'Verify Mobile Number'}
                </Typography>
                <Typography variant="body2" color="muted" className="text-center font-outfit text-sm px-4">
                  {authMethod === 'email'
                    ? `Please enter the 6-digit verification code sent to ${email}.`
                    : `Please enter the 6-digit SMS verification code sent to +91 ${phone}.`}
                </Typography>
                <TouchableOpacity onPress={() => setRegistrationPhase('input')} className="mt-3 py-1.5 px-4 bg-white border border-gray-200 rounded-full shadow-sm">
                  <Typography variant="caption" color="secondary" weight="semibold" className="font-outfit-semibold text-xs text-gray-700">
                    {authMethod === 'email' ? 'Edit Details / Email' : 'Edit Details / Phone'}
                  </Typography>
                </TouchableOpacity>
              </View>

              <View className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 mb-6">
                <View className="flex-row items-center justify-between mb-3">
                  <View className="flex-row items-center flex-1">
                    <View className="w-8 h-8 rounded-full bg-orange-100 items-center justify-center mr-2.5">
                      <Ionicons name="shield-checkmark" size={16} color="#FF5100" />
                    </View>
                    <View className="flex-1">
                      <Typography variant="subtitle2" weight="bold" color="secondary" className="font-outfit-bold">
                        {authMethod === 'email' ? 'Email Verification Code' : 'SMS Verification Code'}
                      </Typography>
                      <Typography variant="caption" color="muted" className="font-outfit">
                        {authMethod === 'email' ? `Sent to ${email}` : `Sent to +91 ${phone}`}
                      </Typography>
                    </View>
                  </View>
                </View>

                <OtpInput 
                  value={phoneOtp} 
                  onChange={setPhoneOtp} 
                  onComplete={() => handleVerifyOtp()}
                  autoFocus
                  disabled={isVerifyingOtp}
                  error={screenError ? true : false}
                />

                <TouchableOpacity 
                  onPress={handleResendOtp}
                  disabled={isResendingOtp || resendCooldown > 0}
                  className="mt-3 py-1 items-center"
                >
                  <Typography 
                    variant="caption" 
                    color={resendCooldown > 0 ? "muted" : "primary"} 
                    weight="bold" 
                    className="font-outfit-bold"
                  >
                    {isResendingOtp 
                      ? "Resending Code..." 
                      : (resendCooldown > 0 
                        ? `Resend OTP in ${resendCooldown}s` 
                        : (authMethod === 'email' 
                          ? "Didn't receive email? Resend Email OTP" 
                          : "Didn't receive SMS? Resend Mobile OTP"))}
                  </Typography>
                </TouchableOpacity>
              </View>

              <Button 
                title="Verify & Complete Registration" 
                onPress={handleVerifyOtp} 
                isLoading={isVerifyingOtp} 
                disabled={phoneOtp.trim().length < 6 || isVerifyingOtp}
              />
            </View>
          )}

          <View className="mb-12">
            {registrationPhase === 'input' && (
              <Button 
                title="Continue" 
                isLoading={isSendingOtp} 
                onPress={handleInitialSubmit}
              />
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={showWelcomeModal}
        transparent
        animationType="fade"
        onRequestClose={handleNavigateToHome}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(15, 44, 89, 0.75)', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
          <View 
            style={{ 
              backgroundColor: '#FFFFFF', 
              borderRadius: 28, 
              padding: 24, 
              width: '100%', 
              maxWidth: 380, 
              alignItems: 'center',
              shadowColor: '#000000', 
              shadowOffset: { width: 0, height: 12 },
              shadowOpacity: 0.3, 
              shadowRadius: 24, 
              elevation: 12,
              borderWidth: 1,
              borderColor: 'rgba(255, 81, 0, 0.15)'
            }}
          >
            <View 
              style={{ 
                width: 72, 
                height: 72, 
                borderRadius: 36, 
                backgroundColor: '#ECFDF5', 
                alignItems: 'center', 
                justifyContent: 'center', 
                marginBottom: 16,
                borderWidth: 2,
                borderColor: '#A7F3D0'
              }}
            >
              <Ionicons name="checkmark-circle" size={44} color="#10B981" />
            </View>

            <Typography variant="h2" color="secondary" weight="bold" className="font-outfit-bold text-2xl text-center mb-1">
              Welcome to Arenova!
            </Typography>

            <View className="bg-emerald-50 px-3.5 py-1 rounded-full border border-emerald-200 mb-4">
              <Typography variant="caption" color="primary" weight="bold" className="text-emerald-700 font-outfit-bold text-xs uppercase tracking-wider">
                {role === 'parent' ? '✓ Registered as Parent' : (role === 'individual' ? '✓ Registered as Athlete' : '✓ Registered Successfully')}
              </Typography>
            </View>

            <Typography variant="body2" color="muted" className="font-outfit text-center text-sm leading-5 mb-5 text-gray-600 px-2">
              {role === 'parent' 
                ? 'Your parent account has been successfully created! You can now manage child profiles and book sports training.' 
                : 'Your profile is active! You can now explore top coaches and book your training sessions.'}
            </Typography>

            <View className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 mb-6 space-y-2.5">
              <View className="flex-row items-center justify-between">
                <Typography variant="caption" color="muted" className="font-outfit">Full Name</Typography>
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">{name}</Typography>
              </View>

              <View className="h-[1px] bg-gray-200/60 my-0.5" />

              <View className="flex-row items-center justify-between">
                <Typography variant="caption" color="muted" className="font-outfit">Phone Number</Typography>
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">{phone}</Typography>
              </View>

              <View className="h-[1px] bg-gray-200/60 my-0.5" />

              <View className="flex-row items-center justify-between">
                <Typography variant="caption" color="muted" className="font-outfit">Location / City</Typography>
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">{location || 'Not Specified'}</Typography>
              </View>
            </View>

            <TouchableOpacity
              style={{ 
                width: '100%', 
                paddingVertical: 16, 
                borderRadius: 18, 
                backgroundColor: '#FF5100', 
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: '#FF5100',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.35,
                shadowRadius: 10,
                elevation: 6
              }}
              activeOpacity={0.85}
              onPress={handleNavigateToHome}
            >
              <Typography color="white" weight="bold" className="font-outfit-bold text-base mr-2">
                Go to Home Screen
              </Typography>
              <Ionicons name="arrow-forward" size={20} color="white" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
