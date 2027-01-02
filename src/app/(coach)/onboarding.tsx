import React, { useState, useEffect } from 'react';
import { View, ScrollView, TouchableOpacity, KeyboardAvoidingView, Platform, Alert, Modal, ActivityIndicator } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, TextInput } from '@/components/ui';
import { useAuthStore } from '@/store';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import * as ImagePicker from 'expo-image-picker';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import { getMapHtml } from '@/utils/mapHtml';
import { extractBaseLocation, formatCoords } from '@/utils/baseLocationHelpers';
import { inferIndianStateCode } from '@/utils/customerCommunities';

interface LocalFile {
  id: string;
  uri: string;
  name: string;
  type: string;
  documentType: 'aadhaar' | 'certificate' | 'pan' | 'passport' | 'other';
}

export default function CoachOnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { location: paramLocation, phone: paramPhone, email: paramEmail } = useLocalSearchParams<{ 
    location?: string;
    phone?: string;
    email?: string;
  }>();

  const setUser = useAuthStore(state => state.setUser);
  const user = useAuthStore(state => state.user);

  const [screenMode, setScreenMode] = useState<'form' | 'under_review' | 'rejected'>('form');
  const [rejectionNote, setRejectionNote] = useState<string>('');
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  const [email, setEmail] = useState(paramEmail || user?.email || '');
  const [phone, setPhone] = useState(paramPhone || user?.phone || '');
  const [experience, setExperience] = useState('');
  const [bio, setBio] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState(paramLocation || user?.location || '');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');
  const [supplierName, setSupplierName] = useState(user?.name || '');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [supplierStateCode, setSupplierStateCode] = useState('36');
  const [gstRegistration, setGstRegistration] = useState<'NOT_REGISTERED' | 'REGISTERED'>('NOT_REGISTERED');
  const [supplierGstin, setSupplierGstin] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState(user?.name || '');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [bankEvidenceRef, setBankEvidenceRef] = useState('');
  const [bankEvidenceName, setBankEvidenceName] = useState('');
  const [isUploadingBankProof, setIsUploadingBankProof] = useState(false);
  const [requestedIndividualPrice, setRequestedIndividualPrice] = useState('');
  const [requestedGroupPricePerPerson, setRequestedGroupPricePerPerson] = useState('');
  const [achievements, setAchievements] = useState<string[]>(['']);
  const [selectedFiles, setSelectedFiles] = useState<LocalFile[]>([]);

  // Registered Base Location state
  const [baseLat, setBaseLat] = useState<number | null>(null);
  const [baseLng, setBaseLng] = useState<number | null>(null);
  const [baseAddress, setBaseAddress] = useState<string>('');
  const [baseMapModalVisible, setBaseMapModalVisible] = useState(false);
  const [tempMapData, setTempMapData] = useState<any>(null);
  const [mapInitCoords, setMapInitCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isSubmittingStandaloneBase, setIsSubmittingStandaloneBase] = useState(false);

  const [showAgreementModal, setShowAgreementModal] = useState(false);
  const [isFetchingTerms, setIsFetchingTerms] = useState(false);
  const [agreementData, setAgreementData] = useState<{ title: string; text: string; version?: string }>({
    title: 'Coach Agreement',
    text: ''
  });

  const { data: coachStatusData, refetch: refetchStatus } = useQuery({
    queryKey: ['coachAppStatus'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/status');
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    enabled: !!user,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const { data: profileData } = useQuery({
    queryKey: ['coachOnboardingProfile'],
    queryFn: async () => {
      try {
        const res = await api.get('/coaches/my/profile');
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    enabled: !!user,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const { data: termsQueryData } = useQuery({
    queryKey: ['coachAgreementTerms'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/agreement-terms');
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    }
  });

  const { data: profileCompletionData } = useQuery({
    queryKey: ['coachProfileCompletion'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/profile-completion');
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    enabled: !!user,
  });

  const { data: baseLocationData, refetch: refetchBaseLocation } = useQuery({
    queryKey: ['coachBaseLocation'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/v2/base');
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    enabled: !!user,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const { data: baseChangesData, refetch: refetchBaseChanges } = useQuery({
    queryKey: ['coachBaseChanges'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/v2/base-changes');
        return res.data?.data || res.data || [];
      } catch (e) {
        return [];
      }
    },
    enabled: !!user,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const pendingBaseRequest = Array.isArray(baseChangesData)
    ? baseChangesData.find((req: any) => (req?.status || '').toUpperCase() === 'PENDING')
    : null;

  useEffect(() => {
    if (baseLocationData && baseLat === null) {
      const extracted = extractBaseLocation(baseLocationData, city || user?.location || 'Hyderabad');
      if (extracted.lat !== null && extracted.lng !== null) {
        setBaseLat(extracted.lat);
        setBaseLng(extracted.lng);
      }
      if (extracted.displayName && !baseAddress) {
        setBaseAddress(extracted.displayName);
      }
    }
  }, [baseLocationData]);

  // Auto-detect live location as default Base Location when onboarding starts
  useEffect(() => {
    if (baseLat !== null && baseLng !== null) return;
    let mounted = true;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted' || !mounted) return;
        const pos =
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null)) ||
          (await Location.getLastKnownPositionAsync().catch(() => null));
        if (!mounted || !pos?.coords) return;
        setBaseLat((prev) => (prev === null ? pos.coords.latitude : prev));
        setBaseLng((prev) => (prev === null ? pos.coords.longitude : prev));
        try {
          const rev = await Location.reverseGeocodeAsync({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          });
          if (mounted && rev?.[0]) {
            const r = rev[0];
            const c = (r.city || r.region || '').trim();
            const ignored = new Set(['india', 'telangana', 'andhra pradesh', 'karnataka', 'tamil nadu', 'maharashtra', 'kerala', 'delhi']);
            const directCandidates = [r.district, r.subregion, r.street, r.name]
              .map((v) => (typeof v === 'string' ? v.trim() : ''))
              .filter((v) => v.length > 1 && !/^\d+[/-]?\d*$/.test(v) && !ignored.has(v.toLowerCase()) && v.toLowerCase() !== c.toLowerCase());
            let area = directCandidates[0] || '';
            if (!area && (r as any).formattedAddress) {
              const parts = String((r as any).formattedAddress)
                .split(',')
                .map((p) => p.replace(/\b\d{6}\b/g, '').trim())
                .filter((p) => p.length > 1 && !/^\d+[/-]?\d*$/.test(p) && !ignored.has(p.toLowerCase()) && p.toLowerCase() !== c.toLowerCase());
              if (parts.length > 0) area = parts[parts.length - 1];
            }
            const full = area && c && area.toLowerCase() !== c.toLowerCase() ? `${area}, ${c}` : (c || area);
            if (full) {
              setBaseAddress((prev) => prev || full);
              setAddressLine1((prev) => prev || area || full);
              setCity((prev) => prev || c || area);
            }
            if (r.region) setStateName((prev) => prev || String(r.region).trim());
            if (r.postalCode) setPincode((prev) => prev || String(r.postalCode).trim());
          }
        } catch (_) {}
      } catch (_) {}
    })();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const statusObj = coachStatusData;
    if (statusObj) {
      const kyc = (statusObj.kyc || statusObj.status || '').toString().toLowerCase().trim();
      const screen = (statusObj.screen || '').toString().toLowerCase().trim();
      const note = statusObj.kycNote || statusObj.reason || '';

      if (kyc === 'approved' || screen === 'dashboard') {
        if (user) setUser({ ...user, status: 'active' });
        router.replace('/(coach)/(coach-tabs)/coach-dashboard');
      } else if (kyc === 'under_review' || screen === 'under_review') {
        setScreenMode('under_review');
        if (user) setUser({ ...user, status: 'under_review' });
      } else if (kyc === 'rejected' || screen === 'rejected') {
        setRejectionNote(note);
        setScreenMode('rejected');
      } else {
        setScreenMode('form');
      }
    }
  }, [coachStatusData]);

  useEffect(() => {
    if (profileData) {
      if (profileData.email && !email) setEmail(profileData.email);
      if (profileData.phone && !phone) setPhone(profileData.phone);
      if (profileData.name && user && !user.name) setUser({ ...user, name: profileData.name });

      const prof = profileData.profile || profileData;
      if (prof.experience && !experience) setExperience(String(prof.experience));
      if (prof.bio && !bio) setBio(prof.bio);
      if (prof.description && !bio) setBio(prof.description);

      if (prof.requestedIndividualPrice && !requestedIndividualPrice) {
        setRequestedIndividualPrice(String(prof.requestedIndividualPrice));
      }
      if (prof.requestedGroupPricePerPerson && !requestedGroupPricePerPerson) {
        setRequestedGroupPricePerPerson(String(prof.requestedGroupPricePerPerson));
      }

      if (Array.isArray(prof.achievements) && prof.achievements.length > 0) {
        setAchievements(prof.achievements);
      }

      const rawAddr = prof.address || profileData.address || profileData.location;
      if (rawAddr) {
        if (typeof rawAddr === 'object') {
          if (rawAddr.line1 && !addressLine1) setAddressLine1(rawAddr.line1);
          if (rawAddr.city && !city) setCity(rawAddr.city);
          if (rawAddr.state && !stateName) setStateName(rawAddr.state);
          if (rawAddr.pincode && !pincode) setPincode(rawAddr.pincode);
        } else if (typeof rawAddr === 'string') {
          try {
            const parsed = JSON.parse(rawAddr);
            if (parsed.line1 && !addressLine1) setAddressLine1(parsed.line1);
            if (parsed.city && !city) setCity(parsed.city);
            if (parsed.state && !stateName) setStateName(parsed.state);
            if (parsed.pincode && !pincode) setPincode(parsed.pincode);
          } catch {
            if (!city) setCity(rawAddr);
          }
        }
      }
    }
  }, [profileData]);

  useEffect(() => {
    if (termsQueryData) {
      setAgreementData({
        title: termsQueryData.title || 'Coach Agreement',
        text: termsQueryData.text || termsQueryData.content || '',
        version: termsQueryData.version,
      });
    }
  }, [termsQueryData]);

  const handlePickDocument = async (docType: 'aadhaar' | 'certificate' | 'pan' | 'passport' | 'other' = 'aadhaar') => {
    if (selectedFiles.length >= 5) {
      Alert.alert('Upload Limit', 'You can upload a maximum of 5 documents (up to 10 MB each).');
      return;
    }

    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Camera roll access is required to upload KYC documents.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.85,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      const asset = result.assets[0];
      const uri = asset.uri;
      const fileName = asset.fileName || uri.split('/').pop() || `kyc_${Date.now()}.jpg`;
      const ext = fileName.split('.').pop()?.toLowerCase() || 'jpg';
      const mimeType = ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : 'image/jpeg');

      if (asset.fileSize && asset.fileSize > 10 * 1024 * 1024) {
        Alert.alert('File Too Large', 'Selected file exceeds the maximum 10 MB limit.');
        return;
      }

      const newDoc: LocalFile = {
        id: Math.random().toString(),
        uri,
        name: fileName,
        type: mimeType,
        documentType: docType
      };

      setSelectedFiles(prev => [...prev, newDoc]);
    }
  };

  const handleRemoveFile = (id: string) => {
    setSelectedFiles(prev => prev.filter(f => f.id !== id));
  };

  const handleChangeDocType = (id: string, type: 'aadhaar' | 'certificate' | 'pan' | 'passport' | 'other') => {
    setSelectedFiles(prev => prev.map(f => f.id === id ? { ...f, documentType: type } : f));
  };

  const wordCount = bio.trim() ? bio.trim().split(/\s+/).length : 0;
  const handleBioChange = (text: string) => {
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    if (words <= 150 || text.length < bio.length) {
      setBio(text);
    }
  };

  const openBaseMapPicker = async (customLat?: number, customLng?: number) => {
    let initialLat = customLat ?? (baseLat || 0);
    let initialLng = customLng ?? (baseLng || 0);

    if (!initialLat || !initialLng || initialLat === 0) {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          if (loc?.coords?.latitude && loc?.coords?.longitude) {
            initialLat = loc.coords.latitude;
            initialLng = loc.coords.longitude;
          }
        }
      } catch (err) {
        console.log('Could not get GPS location for base map:', err);
      }
    }

    if (!initialLat || initialLat === 0) {
      initialLat = 17.4300;
      initialLng = 78.4500;
    }

    setMapInitCoords({
      lat: initialLat,
      lng: initialLng
    });
    setBaseMapModalVisible(true);
  };

  const confirmBaseMapSelection = async () => {
    if (tempMapData && tempMapData.latitude && tempMapData.longitude) {
      const lat = parseFloat(tempMapData.latitude);
      const lng = parseFloat(tempMapData.longitude);
      setBaseLat(lat);
      setBaseLng(lng);
      const resolvedAddress = tempMapData.address && tempMapData.address !== 'Fetching address details...'
        ? tempMapData.address
        : (tempMapData.name || '');
      setBaseAddress(resolvedAddress);

      if (!addressLine1 && tempMapData.name) {
        setAddressLine1(tempMapData.name);
      }
      if (!city && tempMapData.city) {
        setCity(tempMapData.city);
      }

      setBaseMapModalVisible(false);
      setTempMapData(null);

      if (screenMode === 'under_review' || screenMode === 'rejected') {
        try {
          setIsSubmittingStandaloneBase(true);
          try {
            await api.post('/coach-app/v2/base-changes', { 
              lat, 
              lng,
              address: resolvedAddress,
              city: tempMapData.city || city || ''
            });
          } catch (richErr: any) {
            if (richErr?.response?.status === 400 || richErr?.response?.status === 422) {
              await api.post('/coach-app/v2/base-changes', { lat, lng });
            } else {
              throw richErr;
            }
          }
          await Promise.all([refetchBaseChanges(), refetchBaseLocation()]);
          queryClient.invalidateQueries({ queryKey: ['coachBaseChanges'] });
          queryClient.invalidateQueries({ queryKey: ['coachBaseLocation'] });
          Alert.alert(
            'Base Location Submitted',
            'Your Registered Base Location has been submitted for admin review! The admin can now verify your base and approve your KYC.'
          );
        } catch (err: any) {
          Alert.alert(
            'Submission Notice',
            err?.response?.data?.message || err?.message || 'Failed to submit base location. Please try again.'
          );
        } finally {
          setIsSubmittingStandaloneBase(false);
        }
      }
    }
  };

  const submitProfileMutation = useMutation({
    mutationFn: async () => {
      const cleanEmail = email.trim().toLowerCase();
      const filteredAchievements = achievements.filter(a => a.trim() !== '');
      const derivedArea = addressLine1.trim() || (baseAddress.includes(',') ? baseAddress.split(',')[0].trim() : '');
      const fullAddress = {
        line1: addressLine1.trim() || baseAddress.trim() || city.trim(),
        area: derivedArea || undefined,
        city: city.trim(),
        state: stateName.trim() || city.trim(),
        pincode: pincode.trim() || '000000',
        latitude: baseLat || 0,
        longitude: baseLng || 0
      };

      const formData = new FormData();
      formData.append('email', cleanEmail);
      formData.append('experience', String(Number(experience) || 0));
      formData.append('bio', bio.trim());
      formData.append('address', JSON.stringify(fullAddress));
      formData.append('achievements', JSON.stringify(filteredAchievements));
      formData.append('requestedIndividualPrice', String(Number(requestedIndividualPrice) || 0));
      formData.append('requestedGroupPricePerPerson', String(Number(requestedGroupPricePerPerson) || 0));
      formData.append('agreedToTerms', 'true');
      if (agreementData.version) {
        formData.append('agreementVersion', agreementData.version);
      }
      const resolvedSupplierAddr =
        supplierAddress.trim() ||
        [fullAddress.line1, fullAddress.city, fullAddress.state, fullAddress.pincode].filter(Boolean).join(', ') ||
        city.trim() ||
        'Hyderabad';
      const resolvedStateCode = /^\d{2}$/.test(supplierStateCode.trim())
        ? supplierStateCode.trim()
        : inferIndianStateCode(fullAddress.state || fullAddress.city);
      formData.append('financialDetails', JSON.stringify({
        supplierName: (supplierName.trim() || String(user?.name || 'Coach').trim()),
        supplierAddress: resolvedSupplierAddr,
        stateCode: resolvedStateCode,
        gstRegistration,
        ...(gstRegistration === 'REGISTERED' && supplierGstin.trim()
          ? { supplierGstin: supplierGstin.trim().toUpperCase() }
          : {}),
      }));

      selectedFiles.forEach((file) => {
        formData.append('documents', {
          uri: file.uri,
          name: file.name,
          type: file.type
        } as any);
        formData.append('documentTypes', file.documentType);
      });

      const res = await api.put('/coach-app/onboarding', formData);

      // Submit Registered Base Location request as required by Section 4 & 5
      if (baseLat && baseLng) {
        const numericLat = Number(baseLat);
        const numericLng = Number(baseLng);
        try {
          await api.post('/coach-app/v2/base-changes', {
            lat: numericLat,
            lng: numericLng,
            address: baseAddress || addressLine1 || city,
            city: city
          });
        } catch (baseErr: any) {
          if (baseErr?.response?.status === 400 || baseErr?.response?.status === 422) {
            try {
              await api.post('/coach-app/v2/base-changes', {
                lat: numericLat,
                lng: numericLng
              });
            } catch (fallbackErr: any) {
              console.warn('Base change fallback submission in onboarding:', fallbackErr?.response?.data || fallbackErr?.message);
            }
          } else {
            console.warn('Base change submission in onboarding:', baseErr?.response?.data || baseErr?.message);
          }
        }
      }

      // Submit Bank Account for Admin verification if provided
      if (bankAccountHolder.trim() && bankAccountNumber.trim() && bankIfsc.trim() && bankEvidenceRef.trim()) {
        try {
          await api.post('/coach-app/v3/bank-account', {
            accountHolder: bankAccountHolder.trim(),
            accountNumber: bankAccountNumber.trim(),
            ifsc: bankIfsc.trim().toUpperCase(),
            evidenceReference: bankEvidenceRef.trim(),
          });
        } catch (bankErr: any) {
          console.warn('Bank account submission in onboarding:', bankErr?.response?.data || bankErr?.message);
        }
      }

      return res.data;
    },
    onSuccess: async () => {
      await Promise.all([
        refetchBaseChanges(),
        refetchBaseLocation(),
        refetchStatus(),
      ]);
      queryClient.invalidateQueries({ queryKey: ['coachAppStatus'] });
      queryClient.invalidateQueries({ queryKey: ['coachOnboardingProfile'] });
      queryClient.invalidateQueries({ queryKey: ['coachBaseChanges'] });
      queryClient.invalidateQueries({ queryKey: ['coachBaseLocation'] });
      if (user) {
        setUser({ ...user, status: 'under_review', email: email.trim().toLowerCase() });
      }
      setScreenMode('under_review');
    },
    onError: async (err: any) => {
      const code = err?.response?.data?.code || err?.response?.data?.errorCode || '';
      if (code === 'COACH_AGREEMENT_CHANGED') {
        try {
          const termsRes = await api.get('/coach-app/agreement-terms');
          const d = termsRes.data?.data || termsRes.data;
          if (d?.text) {
            setAgreementData({
              title: d.title || 'Arenova Coach Agreement & Terms of Service',
              text: d.text,
              version: d.version || d.agreementVersion,
            });
          }
        } catch (_) {}
        Alert.alert(
          'Agreement Updated',
          'The Coach Agreement terms have been updated. Please review and accept the latest version to submit.'
        );
        setShowAgreementModal(true);
        return;
      }
      const msg = err?.response?.data?.message || err?.message || 'Failed to submit profile for review. Please try again.';
      Alert.alert('Submission Failed', msg);
    }
  });

  const handleSubmitClick = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      Alert.alert('Email Required', 'Email address is mandatory for coach profile verification.');
      return;
    }
    const emailRegex = /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w\w+)+$/;
    if (!emailRegex.test(cleanEmail)) {
      Alert.alert('Invalid Email', 'Please enter a valid email address.');
      return;
    }
    if (!baseLat || !baseLng || isNaN(Number(baseLat)) || isNaN(Number(baseLng))) {
      Alert.alert(
        'Registered Base Location Required',
        'Please pin your Registered Base Location on the map. Admin requires this to approve your coach profile and verify nearby coaching venues.'
      );
      return;
    }
    if (!experience.trim() || isNaN(Number(experience)) || Number(experience) < 0) {
      Alert.alert('Experience Required', 'Please enter your coaching experience in years.');
      return;
    }
    if (!bio.trim()) {
      Alert.alert('Bio Required', 'Please enter a brief coach bio (max 150 words).');
      return;
    }
    if (wordCount > 150) {
      Alert.alert('Bio Too Long', 'Bio must be at most 150 words.');
      return;
    }
    if (!city.trim()) {
      Alert.alert('City Required', 'Please specify your coaching city/location.');
      return;
    }
    if (!requestedIndividualPrice.trim() || Number(requestedIndividualPrice) <= 0) {
      Alert.alert('Pricing Required', 'Please enter a valid individual session fee.');
      return;
    }
    if (!supplierName.trim()) {
      Alert.alert('Legal Name Required', 'Please enter your legal name under Coach Billing Details.');
      return;
    }
    if (gstRegistration === 'REGISTERED') {
      const cleanGstin = supplierGstin.trim().toUpperCase();
      if (!cleanGstin || cleanGstin.length !== 15) {
        Alert.alert('Valid GSTIN Required', 'Please enter a valid 15-character GSTIN or switch GST Registration to Not Registered.');
        return;
      }
      const resolvedCode = /^\d{2}$/.test(supplierStateCode.trim())
        ? supplierStateCode.trim()
        : inferIndianStateCode(stateName || city);
      if (!cleanGstin.startsWith(resolvedCode)) {
        Alert.alert('GSTIN State Mismatch', `Your GSTIN must start with state code ${resolvedCode}.`);
        return;
      }
    }
    if (!requestedGroupPricePerPerson.trim() || Number(requestedGroupPricePerPerson) <= 0) {
      Alert.alert('Pricing Required', 'Please enter a valid group session fee per person.');
      return;
    }
    if (selectedFiles.length === 0) {
      Alert.alert('KYC Document Required', 'Please upload at least one KYC document (Aadhaar, Certificate, etc.).');
      return;
    }

    try {
      setIsFetchingTerms(true);
      const res = await api.get('/coach-app/agreement-terms');
      const termsObj = res.data?.data || res.data;
      if (termsObj) {
        setAgreementData({
          title: termsObj.title || 'Coach Agreement',
          text: termsObj.text || termsObj.content || '',
          version: termsObj.version,
        });
      }
    } catch (e) {
    } finally {
      setIsFetchingTerms(false);
    }

    setShowAgreementModal(true);
  };

  const renderBaseMapModal = () => (
    <Modal
      animationType="slide"
      visible={baseMapModalVisible}
      onRequestClose={() => setBaseMapModalVisible(false)}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }} edges={['top', 'bottom']}>
        <View className="px-4 py-4 flex-row items-center justify-between border-b border-gray-100 shadow-sm z-10 bg-white">
          <TouchableOpacity onPress={() => setBaseMapModalVisible(false)} className="p-2 -ml-2 mr-4">
            <Ionicons name="arrow-back" size={24} color="#0F2C59" />
          </TouchableOpacity>
          <Typography variant="subtitle1" color="secondary" weight="bold" className="flex-1 font-outfit-bold">
            Pin Registered Base Location
          </Typography>
        </View>

        <View style={{ flex: 1, position: 'relative' }}>
          {mapInitCoords && (
            <WebView
              key={`base_map_${mapInitCoords.lat}_${mapInitCoords.lng}`}
              source={{ 
                html: getMapHtml(mapInitCoords.lat, mapInitCoords.lng),
                baseUrl: 'https://arenova.app'
              }}
              style={{ flex: 1, backgroundColor: '#F3F4F6' }}
              containerStyle={{ flex: 1 }}
              onMessage={(event) => {
                try {
                  const data = JSON.parse(event.nativeEvent.data);
                  if (data && data.latitude) {
                    setTempMapData(data);
                  }
                } catch (e) {
                  console.error('Failed to parse map data:', e);
                }
              }}
              geolocationEnabled={true}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              originWhitelist={['*']}
              mixedContentMode="always"
              allowFileAccess={true}
              allowUniversalAccessFromFileURLs={true}
              startInLoadingState={true}
              renderLoading={() => (
                <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F4F6' }}>
                  <ActivityIndicator size="large" color="#FF5100" />
                  <Typography variant="caption" className="font-outfit text-gray-500 mt-2">
                    Loading Map...
                  </Typography>
                </View>
              )}
              onError={(e) => console.warn('Map WebView error:', e.nativeEvent)}
              onHttpError={(e) => console.warn('Map WebView HTTP error:', e.nativeEvent)}
            />
          )}

          <View className="absolute left-4 right-4 bg-white rounded-2xl p-4 shadow-lg border border-gray-100 z-20" style={{ bottom: Math.max(insets.bottom + 16, 24) }}>
            <View className="flex-row items-start mb-4">
              <Ionicons name="location-sharp" size={20} color="#FF5100" className="mr-2 mt-0.5" />
              <View className="flex-1">
                <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold mb-1">
                  {tempMapData && tempMapData.address !== 'Fetching address details...' ? tempMapData.name : 'Selected Base Location'}
                </Typography>
                <Typography variant="caption" color="text" className="font-outfit text-gray-500 leading-4" numberOfLines={2}>
                  {tempMapData?.address || "Tap map or search to select your base coaching location..."}
                </Typography>
              </View>
            </View>

            <Button 
              title={screenMode === 'form' ? "Confirm Registered Base" : "Confirm & Submit Base to Admin"}
              onPress={confirmBaseMapSelection} 
              disabled={!tempMapData || tempMapData.address === 'Fetching address details...'}
            />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );

  if (screenMode === 'under_review') {
    return (
      <SafeAreaView className="flex-1 bg-[#EEF3F9]" edges={['top']}>
        <View className="flex-1 justify-center items-center px-6">
          <View className="w-full bg-white rounded-[32px] p-6 shadow-md items-center border border-gray-100">
            <View className="w-20 h-20 rounded-full bg-orange-50 items-center justify-center mb-5 border border-orange-200">
              <Ionicons name="hourglass-outline" size={40} color="#FF5100" />
            </View>

            <Typography variant="h2" color="secondary" weight="bold" className="text-center mb-2 text-2xl font-outfit-bold">
              Application Under Review
            </Typography>

            <Typography variant="body1" color="muted" align="center" className="text-gray-500 mb-6 leading-6 font-outfit">
              Thanks for submitting your coach application! Your profile and KYC documents are currently being reviewed by our admin team.
            </Typography>

            <View className="flex-row items-center bg-orange-50 border border-orange-200 px-4 py-2.5 rounded-full mb-6">
              <View className="w-2.5 h-2.5 rounded-full bg-orange-600 mr-2" />
              <Typography variant="body2" className="text-orange-700 font-bold font-outfit-bold">
                Status: Under KYC Review
              </Typography>
            </View>

            {(() => {
              const fallbackCity = city || user?.location || 'Hyderabad, Telangana';
              const approvedInfo = extractBaseLocation(baseLocationData, fallbackCity);
              const approvedCoords = formatCoords(approvedInfo.lat, approvedInfo.lng);

              const pendingBase = pendingBaseRequest ? extractBaseLocation(pendingBaseRequest, fallbackCity) : null;
              const pendingCoords = pendingBase ? formatCoords(pendingBase.lat, pendingBase.lng) : null;

              if (pendingBaseRequest && pendingBase) {
                return (
                  <View className="w-full bg-blue-50 border border-blue-200 rounded-2xl p-3.5 mb-5 flex-row items-center">
                    <Ionicons name="time" size={20} color="#2563EB" className="mr-2.5" />
                    <View className="flex-1">
                      <Typography variant="subtitle2" weight="bold" className="text-blue-900 font-outfit-bold">
                        {pendingBase.displayName}
                      </Typography>
                      {pendingCoords ? (
                        <Typography variant="caption" className="text-blue-800 font-outfit text-xs mt-0.5">
                          Coordinates: {pendingCoords}
                        </Typography>
                      ) : null}
                      <Typography variant="caption" className="text-blue-600 font-outfit text-[11px] mt-0.5">
                        Pending Admin Approval in Base Review Queue
                      </Typography>
                    </View>
                    <TouchableOpacity 
                      onPress={() => openBaseMapPicker(pendingBase.lat ?? undefined, pendingBase.lng ?? undefined)} 
                      className="p-1.5 bg-blue-100 rounded-full"
                    >
                      <Ionicons name="pencil" size={16} color="#2563EB" />
                    </TouchableOpacity>
                  </View>
                );
              }

              if (approvedInfo.lat !== null || baseLocationData) {
                return (
                  <View className="w-full bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 mb-5 flex-row items-center">
                    <Ionicons name="checkmark-circle" size={20} color="#10B981" className="mr-2.5" />
                    <View className="flex-1">
                      <Typography variant="subtitle2" weight="bold" className="text-emerald-900 font-outfit-bold">
                        {approvedInfo.displayName}
                      </Typography>
                      {approvedCoords ? (
                        <Typography variant="caption" className="text-emerald-800 font-outfit text-xs mt-0.5">
                          Coordinates: {approvedCoords}
                        </Typography>
                      ) : null}
                      <Typography variant="caption" className="text-emerald-600 font-outfit text-[11px] mt-0.5">
                        Approved Base Location
                      </Typography>
                    </View>
                  </View>
                );
              }

              return (
                <View className="w-full bg-amber-50 border border-amber-300 rounded-2xl p-4 mb-5 shadow-sm">
                  <View className="flex-row items-start mb-2.5">
                    <Ionicons name="alert-circle" size={22} color="#D97706" className="mr-2 mt-0.5" />
                    <View className="flex-1">
                      <Typography variant="subtitle2" weight="bold" className="text-amber-900 font-outfit-bold">
                        Base Location Required by Admin
                      </Typography>
                      <Typography variant="caption" className="text-amber-800 font-outfit mt-0.5 leading-4">
                        Admin cannot approve your coach profile because no registered base location request was submitted. Pin your base below so admin can approve it.
                      </Typography>
                    </View>
                  </View>
                  <Button
                    title="Pin & Submit Base Location"
                    size="sm"
                    isLoading={isSubmittingStandaloneBase}
                    onPress={() => openBaseMapPicker()}
                  />
                </View>
              );
            })()}

            <Button 
              title="Check Approval Status" 
              variant="primary" 
              isLoading={isCheckingStatus}
              onPress={async () => {
                setIsCheckingStatus(true);
                try {
                  const res = await refetchStatus();
                  const data = res.data;
                  const kyc = (data?.kyc || data?.status || '').toString().toLowerCase();
                  const screen = (data?.screen || '').toString().toLowerCase();
                  if (kyc === 'approved' || screen === 'dashboard') {
                    if (user) setUser({ ...user, status: 'active' });
                    Alert.alert('Congratulations!', 'Your coach profile has been approved!');
                    router.replace('/(coach)/(coach-tabs)/coach-dashboard');
                  } else if (kyc === 'rejected' || screen === 'rejected') {
                    setRejectionNote(data?.kycNote || data?.reason || '');
                    setScreenMode('rejected');
                  } else {
                    Alert.alert('Status Update', 'Your application is still under review. We will notify you once approved.');
                  }
                } catch {
                  Alert.alert('Status Check', 'Your application is currently being reviewed by the admin team.');
                } finally {
                  setIsCheckingStatus(false);
                }
              }}
              className="mb-3 w-full"
            />

            <Button 
              title="Contact Support" 
              variant="outline" 
              onPress={() => Alert.alert(
                'Contact Support',
                'Have questions regarding verification?\n\n📞 +91 98765 43210\n✉️ support@arenovasports.com'
              )} 
              className="mb-3 w-full"
            />

            <TouchableOpacity 
              onPress={() => {
                useAuthStore.getState().logout();
                router.replace('/(auth)');
              }}
              className="py-2.5"
            >
              <Typography variant="body2" color="muted" weight="bold" className="font-outfit-bold">
                Log Out
              </Typography>
            </TouchableOpacity>
          </View>
        </View>
        {renderBaseMapModal()}
      </SafeAreaView>
    );
  }

  if (screenMode === 'rejected') {
    return (
      <SafeAreaView className="flex-1 bg-[#EEF3F9]" edges={['top']}>
        <View className="flex-1 justify-center items-center px-6">
          <View className="w-full bg-white rounded-[32px] p-6 shadow-md items-center border border-gray-100">
            <View className="w-20 h-20 rounded-full bg-red-50 items-center justify-center mb-5 border border-red-200">
              <Ionicons name="alert-circle" size={44} color="#EF4444" />
            </View>

            <Typography variant="h2" color="secondary" weight="bold" className="text-center mb-2 text-2xl font-outfit-bold">
              Application Needs Revision
            </Typography>

            <Typography variant="body2" color="muted" align="center" className="text-gray-500 mb-5 leading-5 font-outfit">
              Our review team identified issues with your submission. Please check the feedback below, correct your information or documents, and resubmit for approval.
            </Typography>

            <View className="w-full bg-red-50 border border-red-200 rounded-2xl p-4 mb-6">
              <View className="flex-row items-center mb-1">
                <Ionicons name="information-circle" size={18} color="#EF4444" className="mr-2" />
                <Typography variant="subtitle2" weight="bold" className="text-red-800 font-outfit-bold">
                  Reviewer Reason:
                </Typography>
              </View>
              <Typography variant="body2" className="text-red-700 font-outfit leading-5 ml-6">
                {rejectionNote || 'Please upload clearer documents or correct your profile information.'}
              </Typography>
            </View>

            <Button 
              title="Update & Resubmit Profile" 
              variant="primary"
              onPress={() => setScreenMode('form')}
              className="mb-3 w-full"
            />

            <Button 
              title="Contact Support" 
              variant="outline" 
              onPress={() => Alert.alert(
                'Contact Support',
                'Have questions regarding your verification? Contact our support team:\n\n📞 +91 98765 43210\n✉️ support@arenovasports.com'
              )} 
              className="mb-3 w-full"
            />

            <TouchableOpacity 
              onPress={() => {
                useAuthStore.getState().logout();
                router.replace('/(auth)');
              }}
              className="py-2.5"
            >
              <Typography variant="body2" color="muted" weight="bold" className="font-outfit-bold">
                Log Out
              </Typography>
            </TouchableOpacity>
          </View>
        </View>
        {renderBaseMapModal()}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-[#EEF3F9]">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <View className="px-4 py-4 flex-row justify-between items-center bg-white border-b border-gray-200 shadow-sm z-10">
          <TouchableOpacity 
            onPress={() => {
              useAuthStore.getState().logout();
              router.replace('/(auth)/role-selection');
            }} 
            className="p-2 -ml-2"
          >
            <Ionicons name="arrow-back" size={24} color="#0F2C59" />
          </TouchableOpacity>
          <Typography variant="subtitle1" color="secondary" weight="bold" className="font-outfit-bold">
            Coach Profile & KYC
          </Typography>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView 
          className="flex-1" 
          showsVerticalScrollIndicator={false} 
          keyboardShouldPersistTaps="handled" 
          contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom + 80, 100) }}
        >
          <View className="px-6 pt-6 pb-12">
            <Typography variant="h2" color="secondary" weight="bold" className="mb-2 font-outfit-bold">
              Complete Coach Profile
            </Typography>
            <Typography variant="body2" color="muted" className="mb-6 font-outfit">
              Fill in your professional coaching details and upload KYC documents for admin review.
            </Typography>

            <View className="space-y-4">
              <View>
                <Typography variant="caption" color="secondary" weight="bold" className="mb-1 ml-1 font-outfit-bold">
                  Email Address * (Mandatory for Profile Review)
                </Typography>
                <TextInput 
                  placeholder="coach@example.com" 
                  value={email} 
                  onChangeText={setEmail} 
                  keyboardType="email-address" 
                  autoCapitalize="none" 
                  className="mb-0"
                />
              </View>

              {phone ? (
                <View>
                  <Typography variant="caption" color="secondary" weight="bold" className="mb-1 ml-1 font-outfit-bold">
                    Registered Mobile Number
                  </Typography>
                  <TextInput 
                    placeholder="Phone Number" 
                    value={phone} 
                    editable={false} 
                    className="mb-0 bg-gray-100 text-gray-500" 
                  />
                </View>
              ) : null}

              <View>
                <Typography variant="caption" color="secondary" weight="bold" className="mb-1 ml-1 font-outfit-bold">
                  Coaching Experience (Years) *
                </Typography>
                <TextInput 
                  placeholder="e.g. 5" 
                  value={experience} 
                  onChangeText={setExperience} 
                  keyboardType="numeric" 
                  className="mb-0" 
                />
              </View>

              <View className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm mt-1">
                <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-3 font-outfit-bold">
                  Address Details *
                </Typography>

                <TextInput 
                  label="Address Line 1"
                  placeholder="House, Flat or Street" 
                  value={addressLine1} 
                  onChangeText={setAddressLine1} 
                  className="mb-3"
                />

                <View className="flex-row gap-3 mb-3">
                  <View className="flex-1">
                    <TextInput 
                      label="City *"
                      placeholder="e.g. Hyderabad" 
                      value={city} 
                      onChangeText={setCity} 
                      className="mb-0"
                    />
                  </View>
                  <View className="flex-1">
                    <TextInput 
                      label="State"
                      placeholder="e.g. Telangana" 
                      value={stateName} 
                      onChangeText={setStateName} 
                      className="mb-0"
                    />
                  </View>
                </View>

                <TextInput 
                  label="Pincode"
                  placeholder="e.g. 500001" 
                  value={pincode} 
                  onChangeText={setPincode} 
                  keyboardType="numeric" 
                  maxLength={6}
                  className="mb-0"
                />
              </View>

              <View className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm mt-1">
                <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-1 font-outfit-bold">
                  Coach Billing Details (For Financial Documents) *
                </Typography>
                <Typography variant="caption" color="muted" className="mb-3 font-outfit text-[11px]">
                  Required for Super Admin Live eligibility approval and commission statements.
                </Typography>

                <TextInput
                  label="Legal Name *"
                  value={supplierName}
                  onChangeText={setSupplierName}
                  className="mb-3"
                />
                <TextInput
                  label="Full Billing Address (leave blank to use Profile Address)"
                  value={supplierAddress}
                  onChangeText={setSupplierAddress}
                  className="mb-3"
                />
                <View className="flex-row gap-3 mb-3 items-end">
                  <View style={{ width: 96 }}>
                    <TextInput
                      label="State Code *"
                      value={supplierStateCode}
                      onChangeText={setSupplierStateCode}
                      keyboardType="number-pad"
                      maxLength={2}
                      className="mb-0"
                    />
                  </View>
                  <View className="flex-1">
                    <Typography variant="caption" color="secondary" weight="bold" className="mb-1 ml-1 font-outfit-bold text-[11px]">
                      GST Registration *
                    </Typography>
                    <View className="flex-row gap-2">
                      <TouchableOpacity
                        onPress={() => setGstRegistration('NOT_REGISTERED')}
                        className={`flex-1 py-2.5 rounded-xl border items-center ${gstRegistration === 'NOT_REGISTERED' ? 'bg-[#0F2C59] border-[#0F2C59]' : 'bg-white border-gray-200'}`}
                      >
                        <Typography variant="caption" weight="bold" className={gstRegistration === 'NOT_REGISTERED' ? 'text-white text-[10px]' : 'text-gray-700 text-[10px]'}>
                          Not Registered
                        </Typography>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => setGstRegistration('REGISTERED')}
                        className={`flex-1 py-2.5 rounded-xl border items-center ${gstRegistration === 'REGISTERED' ? 'bg-[#0F2C59] border-[#0F2C59]' : 'bg-white border-gray-200'}`}
                      >
                        <Typography variant="caption" weight="bold" className={gstRegistration === 'REGISTERED' ? 'text-white text-[10px]' : 'text-gray-700 text-[10px]'}>
                          Registered
                        </Typography>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>

                {gstRegistration === 'REGISTERED' ? (
                  <TextInput
                    label="GSTIN *"
                    value={supplierGstin}
                    onChangeText={setSupplierGstin}
                    autoCapitalize="characters"
                    maxLength={15}
                    className="mb-0"
                  />
                ) : null}
              </View>

              <View className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm mt-1">
                <View className="flex-row items-center justify-between mb-1">
                  <View className="flex-row items-center">
                    <Ionicons name="location-sharp" size={18} color="#FF5100" className="mr-1.5" />
                    <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                      Registered Base Location *
                    </Typography>
                  </View>
                  {baseLat && baseLng ? (
                    <View className="bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      <Typography variant="caption" className="text-emerald-700 font-bold text-[10px]">
                        ✓ Pinned
                      </Typography>
                    </View>
                  ) : (
                    <View className="bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                      <Typography variant="caption" className="text-red-700 font-bold text-[10px]">
                        Required
                      </Typography>
                    </View>
                  )}
                </View>

                <Typography variant="caption" color="muted" className="mb-3 font-outfit text-xs leading-4">
                  Admin requires your verified coaching base coordinates to match with nearby venues and approve your profile.
                </Typography>

                {baseLat && baseLng ? (
                  <View className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 mb-3">
                    <Typography variant="body2" weight="bold" className="text-[#0F2C59] font-outfit-bold text-sm mb-0.5" numberOfLines={2}>
                      {baseAddress || `${addressLine1 || city}, ${city}`}
                    </Typography>
                    {formatCoords(baseLat, baseLng) ? (
                      <Typography variant="caption" className="text-emerald-800 font-outfit text-[11px]">
                        Coordinates: {formatCoords(baseLat, baseLng)}
                      </Typography>
                    ) : null}
                  </View>
                ) : (
                  <View className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-3">
                    <Typography variant="caption" className="text-amber-800 font-outfit text-xs">
                      No base location pinned yet. Tap below to select your base on the map.
                    </Typography>
                  </View>
                )}

                <Button
                  title={baseLat && baseLng ? "Change Base Location on Map" : "Pin Base Location on Map"}
                  variant={baseLat && baseLng ? "outline" : "primary"}
                  size="sm"
                  leftIcon={<Ionicons name="map-outline" size={16} color={baseLat && baseLng ? "#FF5100" : "#FFFFFF"} />}
                  onPress={() => openBaseMapPicker()}
                />
              </View>

              <View className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm mt-1">
                <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-2 font-outfit-bold">
                  Requested Session Pricing *
                </Typography>
                <Typography variant="caption" color="muted" className="mb-3 font-outfit">
                  Admin will review and approve your requested session fees.
                </Typography>

                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <TextInput 
                      label="Individual Fee (₹) *"
                      placeholder="e.g. 500" 
                      value={requestedIndividualPrice} 
                      onChangeText={setRequestedIndividualPrice} 
                      keyboardType="numeric"
                      className="mb-0"
                    />
                  </View>
                  <View className="flex-1">
                    <TextInput 
                      label="Group Fee / Person (₹) *"
                      placeholder="e.g. 200" 
                      value={requestedGroupPricePerPerson} 
                      onChangeText={setRequestedGroupPricePerPerson} 
                      keyboardType="numeric"
                      className="mb-0"
                    />
                  </View>
                </View>
              </View>

              <View className="mt-2">
                <View className="flex-row justify-between items-center px-1 mb-1">
                  <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold">
                    Bio / About Me *
                  </Typography>
                  <Typography variant="caption" color={wordCount > 150 ? 'error' : 'muted'} className="text-[11px] font-outfit">
                    {wordCount}/150 words
                  </Typography>
                </View>
                <TextInput 
                  placeholder="Tell clients about your background, training methods and certifications..." 
                  value={bio} 
                  onChangeText={handleBioChange} 
                  multiline 
                  style={{ minHeight: 100 }} 
                  className="mb-0"
                />
              </View>

              <View className="mt-2">
                <Typography variant="caption" color="secondary" weight="bold" className="mb-1 ml-1 font-outfit-bold">
                  Achievements (Optional)
                </Typography>
                {achievements.map((ach, index) => (
                  <View key={index} className="flex-row items-center mb-2">
                    <Typography variant="body1" color="secondary" weight="bold" className="mr-2 font-outfit-bold">
                      {index + 1}.
                    </Typography>
                    <View className="flex-1">
                      <TextInput 
                        placeholder="e.g. Certified Coach / State Level Champion" 
                        value={ach} 
                        onChangeText={(text) => {
                          const newAch = [...achievements];
                          newAch[index] = text;
                          setAchievements(newAch);
                        }}
                        className="mb-0"
                      />
                    </View>
                    {achievements.length > 1 && (
                      <TouchableOpacity onPress={() => setAchievements(achievements.filter((_, i) => i !== index))} className="ml-2 p-2">
                        <Ionicons name="close-circle-outline" size={24} color="#EF4444" />
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
                <TouchableOpacity onPress={() => setAchievements([...achievements, ''])} className="flex-row items-center mt-1 mb-2">
                  <Ionicons name="add-circle-outline" size={20} color="#FF5100" />
                  <Typography variant="body2" color="primary" weight="bold" className="ml-1 font-outfit-bold">
                    Add Another Achievement
                  </Typography>
                </TouchableOpacity>
              </View>

              <View className="mt-2 bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-1 font-outfit-bold">
                  Bank Account Details (Optional at KYC — Required for Withdrawals)
                </Typography>
                <Typography variant="caption" color="muted" className="mb-3 font-outfit text-[11px]">
                  You can submit bank details now or later in My Wallet after KYC approval.
                </Typography>
                <TextInput
                  label="Account Holder Name"
                  value={bankAccountHolder}
                  onChangeText={setBankAccountHolder}
                  className="mb-3"
                />
                <TextInput
                  label="Account Number"
                  keyboardType="number-pad"
                  value={bankAccountNumber}
                  onChangeText={setBankAccountNumber}
                  className="mb-3"
                />
                <TextInput
                  label="IFSC Code"
                  value={bankIfsc}
                  onChangeText={setBankIfsc}
                  autoCapitalize="characters"
                  className="mb-3"
                />
                <TouchableOpacity
                  disabled={isUploadingBankProof}
                  onPress={async () => {
                    try {
                      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
                      if (!perm.granted) {
                        Alert.alert('Permission Required', 'Please allow photo library access to upload bank proof.');
                        return;
                      }
                      const picked = await ImagePicker.launchImageLibraryAsync({
                        mediaTypes: ['images'],
                        quality: 0.85,
                      });
                      if (picked.canceled || !picked.assets?.[0]) return;
                      const asset = picked.assets[0];
                      setIsUploadingBankProof(true);
                      const fd = new FormData();
                      fd.append('document', {
                        uri: asset.uri,
                        name: asset.fileName || `bank-proof-${Date.now()}.jpg`,
                        type: asset.mimeType || 'image/jpeg',
                      } as any);
                      const upRes = await api.post('/upload/document', fd, {
                        headers: { 'Content-Type': 'multipart/form-data' },
                      });
                      const publicId = upRes.data?.data?.publicId || upRes.data?.publicId || upRes.data?.data?.key || upRes.data?.key;
                      if (!publicId) throw new Error('Upload did not return a document reference.');
                      setBankEvidenceRef(String(publicId));
                      setBankEvidenceName(asset.fileName || 'Bank proof uploaded');
                    } catch (err: any) {
                      Alert.alert('Upload Failed', err?.response?.data?.message || err?.message || 'Unable to upload bank proof.');
                    } finally {
                      setIsUploadingBankProof(false);
                    }
                  }}
                  className="flex-row items-center justify-center border border-dashed border-[#FF5100] bg-[#FFF8F4] rounded-xl py-3 px-4"
                >
                  {isUploadingBankProof ? (
                    <ActivityIndicator size="small" color="#FF5100" />
                  ) : (
                    <>
                      <Ionicons name={bankEvidenceRef ? 'checkmark-circle' : 'cloud-upload-outline'} size={18} color="#FF5100" />
                      <Typography variant="caption" weight="bold" className="ml-2 text-[#FF5100] font-outfit-bold">
                        {bankEvidenceRef ? `Uploaded: ${bankEvidenceName}` : 'Upload Bank Proof (Cheque / Passbook)'}
                      </Typography>
                    </>
                  )}
                </TouchableOpacity>
              </View>

              <View className="mt-2 bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                <View className="flex-row justify-between items-center mb-1">
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold">
                    KYC Documents * ({selectedFiles.length}/5 files)
                  </Typography>
                  <Typography variant="caption" color="muted" className="text-[11px] font-outfit">
                    Max 10 MB per file
                  </Typography>
                </View>
                <Typography variant="caption" color="muted" className="mb-3 font-outfit">
                  Upload identity proofs (Aadhaar, License) and sports coaching certificates. Files remain local until you accept the agreement.
                </Typography>

                {selectedFiles.map((file, idx) => (
                  <View key={file.id} className="p-3 bg-gray-50 rounded-xl mb-3 border border-gray-200">
                    <View className="flex-row items-center justify-between mb-2">
                      <View className="flex-row items-center flex-1 mr-2">
                        <Ionicons name="document-attach" size={18} color="#FF5100" className="mr-2" />
                        <Typography variant="caption" weight="bold" color="secondary" className="font-outfit-bold truncate flex-1">
                          {file.name}
                        </Typography>
                      </View>
                      <TouchableOpacity onPress={() => handleRemoveFile(file.id)} className="p-1">
                        <Ionicons name="close-circle" size={20} color="#EF4444" />
                      </TouchableOpacity>
                    </View>

                    <View className="flex-row items-center flex-wrap gap-1.5">
                      <Typography variant="caption" color="muted" className="text-[10px] mr-1">
                        Type:
                      </Typography>
                      {(['aadhaar', 'certificate', 'pan', 'passport', 'other'] as const).map(dt => (
                        <TouchableOpacity
                          key={dt}
                          onPress={() => handleChangeDocType(file.id, dt)}
                          className={`px-2 py-0.5 rounded-full border ${file.documentType === dt ? 'bg-[#FF5100] border-[#FF5100]' : 'bg-white border-gray-200'}`}
                        >
                          <Typography 
                            variant="caption" 
                            className={`text-[10px] font-bold capitalize ${file.documentType === dt ? 'text-white' : 'text-gray-600'}`}
                          >
                            {dt}
                          </Typography>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                ))}

                {selectedFiles.length < 5 && (
                  <View className="flex-row gap-2 mt-1">
                    <TouchableOpacity 
                      onPress={() => handlePickDocument(selectedFiles.length === 0 ? 'aadhaar' : 'certificate')}
                      className="flex-1 py-3 px-3 border border-dashed border-primary rounded-xl items-center justify-center bg-orange-50/50 flex-row"
                    >
                      <Ionicons name="add-circle-outline" size={18} color="#FF5100" />
                      <Typography variant="caption" color="primary" weight="bold" className="ml-1.5 font-outfit-bold">
                        Add Document / Certificate
                      </Typography>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              <View className="mt-4">
                <Button 
                  title="Submit Details for KYC Approval" 
                  onPress={handleSubmitClick} 
                  isLoading={submitProfileMutation.isPending || isFetchingTerms} 
                  disabled={submitProfileMutation.isPending || isFetchingTerms}
                />
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={showAgreementModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAgreementModal(false)}
      >
        <View className="flex-1 bg-black/50 justify-end">
          <View 
            className="bg-white rounded-t-[32px] px-6 pt-5 max-h-[85%] shadow-2xl"
            style={{ paddingBottom: Math.max(insets.bottom + 20, 24) }}
          >
            <View className="w-12 h-1 bg-gray-300 rounded-full self-center mb-4" />
            
            <View className="flex-row justify-between items-center pb-3 border-b border-gray-100">
              <Typography variant="h3" color="secondary" weight="bold" className="text-xl font-outfit-bold">
                {agreementData.title || 'Coach Agreement'}
              </Typography>
              <TouchableOpacity 
                onPress={() => setShowAgreementModal(false)}
                className="w-8 h-8 rounded-full bg-gray-100 items-center justify-center"
              >
                <Ionicons name="close" size={20} color="#0F2C59" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} className="py-4">
              {agreementData.text ? (
                <Typography variant="body2" color="secondary" className="leading-6 font-outfit">
                  {agreementData.text}
                </Typography>
              ) : (
                <>
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-1 font-outfit-bold">
                    1. Professional Coaching & Ethics
                  </Typography>
                  <Typography variant="body2" color="muted" className="mb-4 leading-5 font-outfit">
                    Coaches must strictly maintain professional conduct during individual and group sessions. Any form of verbal abuse, negligence, or unauthorized presence will lead to immediate suspension.
                  </Typography>

                  <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-1 font-outfit-bold">
                    2. KYC Verification & Identity Authenticity
                  </Typography>
                  <Typography variant="body2" color="muted" className="mb-4 leading-5 font-outfit">
                    By submitting your identity proof (Aadhaar/Driver License) and certificates, you certify under penalty of perjury that all uploaded documents are true, original, and belong to you.
                  </Typography>

                  <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-1 font-outfit-bold">
                    3. OTP Session Verification & Payouts
                  </Typography>
                  <Typography variant="body2" color="muted" className="mb-4 leading-5 font-outfit">
                    Before starting any session, the coach must verify the 4-digit Attendance OTP generated for the player/parent. Platform payouts will be processed upon verified session completions.
                  </Typography>

                  <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-1 font-outfit-bold">
                    4. Youth & Child Protection Guidelines
                  </Typography>
                  <Typography variant="body2" color="muted" className="mb-4 leading-5 font-outfit">
                    When coaching underage athletes, sessions must take place in open, approved sports facilities or under parent/guardian visibility. Child safety protocols must be upheld at all times.
                  </Typography>

                  <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-1 font-outfit-bold">
                    5. Cancellation & Timeliness
                  </Typography>
                  <Typography variant="body2" color="muted" className="mb-4 leading-5 font-outfit">
                    Coaches must report to scheduled venues on time. Frequent cancellations or unexcused absences may impact search ranking and coach badge status.
                  </Typography>
                </>
              )}
            </ScrollView>

            <View
              style={{
                paddingTop: 12,
                paddingBottom: Math.max(insets.bottom, 12),
                borderTopWidth: 1,
                borderTopColor: '#F3F4F6',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setShowAgreementModal(false)}
                style={{
                  flex: 1,
                  minHeight: 48,
                  borderRadius: 9999,
                  borderWidth: 1.5,
                  borderColor: '#FF5722',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 12,
                  paddingVertical: 12,
                }}
              >
                <Typography
                  variant="subtitle2"
                  color="primary"
                  weight="semibold"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  Cancel
                </Typography>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                disabled={submitProfileMutation.isPending}
                onPress={() => {
                  setShowAgreementModal(false);
                  submitProfileMutation.mutate();
                }}
                style={{
                  flex: 1.35,
                  minHeight: 48,
                  borderRadius: 9999,
                  backgroundColor: '#FF5722',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  opacity: submitProfileMutation.isPending ? 0.6 : 1,
                }}
              >
                {submitProfileMutation.isPending ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Typography
                    variant="subtitle2"
                    color="white"
                    weight="semibold"
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    Accept & Submit
                  </Typography>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {renderBaseMapModal()}
    </SafeAreaView>
  );
}
