import React, { useState, useEffect } from 'react';
import { View, ScrollView, TouchableOpacity, KeyboardAvoidingView, Platform, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button, TextInput } from '@/components/ui';
import { useRouter, useNavigation } from 'expo-router';
import { safeGoBack } from '@/utils/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore } from '@/store';
import * as ImagePicker from 'expo-image-picker';
import { getFriendlyApiErrorMessage } from '@/utils/apiErrors';

interface Transaction {
  id: string;
  type: 'payout' | 'withdrawal';
  title: string;
  subtitle: string;
  date: string;
  amount: number;
  status: 'completed' | 'pending' | 'failed' | 'processing' | 'approved' | 'rejected';
  reason?: string;
}

export default function WalletScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [withdrawTab, setWithdrawTab] = useState<'upi' | 'bank'>('upi');
  const [activityTab, setActivityTab] = useState<'all' | 'transactions' | 'withdrawals'>('all');

  useEffect(() => {
    if (user && user.role !== 'coach') {
      const target = user.role === 'parent'
        ? '/(parent)/(parent-tabs)/parent-dashboard'
        : '/(individual)/(individual-tabs)/individual-dashboard';
      router.replace(target as any);
    }
  }, [user, router]);
  
  const [amount, setAmount] = useState('');
  const [upiId, setUpiId] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [bankEvidenceRef, setBankEvidenceRef] = useState('');
  const [bankEvidenceName, setBankEvidenceName] = useState('');
  const [isUploadingBankProof, setIsUploadingBankProof] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const { data: summaryResponse, isLoading: isSummaryLoading, refetch: refetchSummary } = useQuery({
    queryKey: ['walletSummary'],
    queryFn: async () => {
      const [v3WalletRes, walletRes, earningsRes] = await Promise.allSettled([
        api.get('/coach-app/v3/wallet'),
        api.get('/wallet/summary'),
        api.get('/coach-app/v2/earnings'),
      ]);
      const v3WalletData = v3WalletRes.status === 'fulfilled' ? (v3WalletRes.value.data?.data || v3WalletRes.value.data) : {};
      const walletData = walletRes.status === 'fulfilled' ? walletRes.value.data : {};
      const earningsData = earningsRes.status === 'fulfilled' ? (earningsRes.value.data?.data || earningsRes.value.data) : {};
      const rawAvail = v3WalletData?.directAvailablePaise ?? v3WalletData?.availablePaise;
      const rawPend = v3WalletData?.directPendingPaise ?? v3WalletData?.pendingPaise;
      const v3Available = typeof rawAvail === 'number' ? Math.round(rawAvail / 100) : undefined;
      const v3Pending = typeof rawPend === 'number' ? Math.round(rawPend / 100) : undefined;
      return {
        ...walletData,
        data: {
          ...(walletData?.data || walletData?.summary || {}),
          ...(earningsData && typeof earningsData === 'object' ? earningsData : {}),
          ...(v3WalletData && typeof v3WalletData === 'object' ? v3WalletData : {}),
          ...(v3Available !== undefined ? { availableBalance: v3Available } : {}),
          ...(v3Pending !== undefined ? { pendingBalance: v3Pending } : {}),
        }
      };
    }
  });

  const summaryData = summaryResponse?.data || summaryResponse?.summary || summaryResponse || {};
  const availableBalance = Number(
    summaryData?.availableBalance ?? 
    summaryData?.currentBalance ?? 
    summaryData?.balance ?? 
    summaryData?.walletBalance ?? 
    0
  );
  const pendingBalance = Number(
    summaryData?.pendingBalance ?? 
    summaryData?.heldBalance ?? 
    summaryData?.escrowBalance ?? 
    0
  );
  const rawFrozen = summaryData?.directFrozenPaise ?? summaryData?.disputedPaise;
  const rawReserved = summaryData?.directReservedPaise ?? summaryData?.reservedPaise;
  const rawPaid = summaryData?.directPaidPaise ?? summaryData?.paidPaise;
  const disputedBalance = typeof rawFrozen === 'number' ? Math.round(rawFrozen / 100) : Number(summaryData?.disputedBalance ?? 0);
  const reservedBalance = typeof rawReserved === 'number' ? Math.round(rawReserved / 100) : Number(summaryData?.reservedBalance ?? 0);
  const paidBalance = typeof rawPaid === 'number' ? Math.round(rawPaid / 100) : Number(summaryData?.paidBalance ?? summaryData?.totalWithdrawn ?? 0);
  const hasV3Wallet = typeof (summaryData?.directAvailablePaise ?? summaryData?.availablePaise) === 'number' || typeof (summaryData?.directPendingPaise ?? summaryData?.pendingPaise) === 'number';
  const totalEarnings = Number(
    summaryData?.totalEarnings ?? 
    summaryData?.earnings ?? 
    summaryData?.lifetimeEarnings ?? 
    (availableBalance + pendingBalance + paidBalance)
  );
  const totalWithdrawn = Number(
    summaryData?.totalWithdrawn ?? 
    summaryData?.withdrawn ?? 
    paidBalance
  );
  const minWithdrawal = Number(summaryData?.minWithdrawal ?? summaryData?.minWithdrawalAmount ?? (hasV3Wallet ? 1000 : 100));
  const maxWithdrawal = Number(summaryData?.maxWithdrawal ?? summaryData?.maxWithdrawalAmount ?? 50000);

  const { data: bankAccountData, refetch: refetchBankAccount } = useQuery({
    queryKey: ['coachBankAccountV3'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/v3/bank-account');
        if (res.data && 'data' in res.data) {
          return res.data.data || null;
        }
        return res.data || null;
      } catch {
        return null;
      }
    }
  });

  const { data: transactionsResponse, isLoading: isTransactionsLoading, refetch: refetchTransactions } = useQuery({
    queryKey: ['walletTransactions'],
    queryFn: async () => {
      try {
        const resV3 = await api.get('/coach-app/v3/wallet/transactions', { params: { limit: 20, offset: 0 } });
        return resV3.data;
      } catch (errV3: any) {
        if (errV3?.response?.status !== 404) {
          throw errV3;
        }
      }
      const res = await api.get('/wallet/transactions');
      return res.data;
    }
  });

  const { data: withdrawalsResponse, isLoading: isWithdrawalsLoading, refetch: refetchWithdrawals } = useQuery({
    queryKey: ['walletWithdrawals'],
    queryFn: async () => {
      try {
        const resV3 = await api.get('/coach-app/v3/withdrawals', { params: { limit: 20, offset: 0 } });
        return resV3.data;
      } catch (errV3: any) {
        if (errV3?.response?.status !== 404) {
          throw errV3;
        }
      }
      const res = await api.get('/wallet/withdrawals');
      return res.data;
    }
  });

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      refetchSummary();
      refetchTransactions();
      refetchWithdrawals();
      refetchBankAccount();
    });
    return unsubscribe;
  }, [navigation, refetchSummary, refetchTransactions, refetchWithdrawals, refetchBankAccount]);

  const rawTxList = Array.isArray(transactionsResponse?.data?.transactions)
    ? transactionsResponse.data.transactions
    : Array.isArray(transactionsResponse?.data)
      ? transactionsResponse.data
      : Array.isArray(transactionsResponse?.transactions)
        ? transactionsResponse.transactions
        : Array.isArray(transactionsResponse)
          ? transactionsResponse
          : [];

  const rawWithdrawalsList = Array.isArray(withdrawalsResponse?.data?.withdrawals)
    ? withdrawalsResponse.data.withdrawals
    : Array.isArray(withdrawalsResponse?.data)
      ? withdrawalsResponse.data
      : Array.isArray(withdrawalsResponse?.withdrawals)
        ? withdrawalsResponse.withdrawals
        : Array.isArray(withdrawalsResponse)
          ? withdrawalsResponse
          : [];

  const formatTxDate = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return isNaN(date.getTime()) ? dateStr : date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const mappedTx: Transaction[] = rawTxList.map((tx: any) => {
    const isCredit = tx.type === 'booking_credit' || tx.type === 'refund' || tx.type === 'credit' || tx.type === 'session_earning' || tx.amount > 0;
    let title = 'Session Earnings';
    if (tx.type === 'booking_credit' || tx.type === 'session_earning') title = 'Session Earnings';
    else if (tx.type === 'withdrawal' || tx.type === 'payout') title = 'Withdrawal Payout';
    else if (tx.type === 'refund') title = 'Session Refund';
    else if (tx.type === 'admin_adjustment') title = 'Admin Adjustment';
    else if (tx.title) title = tx.title;
    else if (tx.description) title = tx.description;

      const rawAmt = typeof tx.amountPaise === 'number'
        ? Math.round(tx.amountPaise / 100)
        : (typeof tx.directDeltas?.availablePaise === 'number'
          ? Math.round(tx.directDeltas.availablePaise / 100)
          : Math.abs(tx.amount || 0));

      return {
        id: tx._id || tx.id || Math.random().toString(),
        type: isCredit ? 'payout' : 'withdrawal',
        title,
        subtitle: tx.description || tx.note || (isCredit ? 'Credit added to wallet' : 'Transferred to account'),
        date: formatTxDate(tx.createdAt || tx.date),
        amount: Math.abs(rawAmt),
        status: tx.status || 'completed'
      };
  });

  const mappedWithdrawals: Transaction[] = rawWithdrawalsList.map((w: any) => {
    const amtRs = typeof w.amountPaise === 'number' ? Math.round(w.amountPaise / 100) : Math.abs(w.amount || 0);
    return {
      id: w._id || w.id || Math.random().toString(),
      type: 'withdrawal',
      title: 'Withdrawal Request',
      subtitle: w.upiId ? `UPI: ${w.upiId}` : (w.maskedAccount || (w.bankAccount ? `Bank Account ending in ${w.bankAccount.slice(-4)}` : 'Bank Transfer')),
      date: formatTxDate(w.createdAt || w.date),
      amount: -Math.abs(amtRs),
      status: String(w.status || 'pending').toLowerCase() as any,
      reason: w.reason || w.rejectionReason || w.adminNote
    };
  });

  const combinedMap = new Map<string, Transaction>();
  mappedTx.forEach(t => combinedMap.set(t.id, t));
  mappedWithdrawals.forEach(w => {
    const existing = combinedMap.get(w.id);
    if (!existing) {
      combinedMap.set(w.id, w);
    } else {
      combinedMap.set(w.id, { ...existing, status: w.status, reason: w.reason || existing.reason });
    }
  });

  const allActivityList = Array.from(combinedMap.values()).sort((a, b) => {
    return new Date(b.date).getTime() - new Date(a.date).getTime();
  });

  const displayedList = activityTab === 'all' 
    ? allActivityList 
    : activityTab === 'transactions' 
      ? mappedTx 
      : mappedWithdrawals;

  const handlePickBankProof = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Required', 'Please allow photo library access to upload bank proof.');
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setIsUploadingBankProof(true);
      const formData = new FormData();
      formData.append('document', {
        uri: asset.uri,
        name: asset.fileName || `bank-proof-${Date.now()}.jpg`,
        type: asset.mimeType || 'image/jpeg',
      } as any);
      const uploadRes = await api.post('/upload/document', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const publicId = uploadRes.data?.data?.publicId || uploadRes.data?.publicId || uploadRes.data?.data?.key || uploadRes.data?.key;
      if (!publicId) {
        throw new Error('Document upload did not return a document reference.');
      }
      setBankEvidenceRef(String(publicId));
      setBankEvidenceName(asset.fileName || 'Bank proof uploaded');
    } catch (err: any) {
      Alert.alert('Upload Failed', getFriendlyApiErrorMessage(err, 'Unable to upload bank proof document.'));
    } finally {
      setIsUploadingBankProof(false);
    }
  };

  const submitBankMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/coach-app/v3/bank-account', {
        accountHolder: accountName.trim(),
        accountNumber: accountNumber.trim(),
        ifsc: ifscCode.trim().toUpperCase(),
        evidenceReference: bankEvidenceRef.trim(),
      });
      return res.data;
    },
    onSuccess: () => {
      refetchBankAccount();
      Alert.alert('Bank Details Submitted', 'Your bank account details have been submitted for verification.');
    },
    onError: (err: any) => {
      Alert.alert('Bank Verification Notice', getFriendlyApiErrorMessage(err, 'Unable to submit bank details.'));
    }
  });

  const requestWithdrawalMutation = useMutation({
    mutationFn: async (withdrawAmount: number) => {
      // Try v3 withdrawal first (amountPaise in ₹1,000 - ₹50,000 range)
      try {
        const resV3 = await api.post('/coach-app/v3/withdrawals', {
          amountPaise: Math.round(withdrawAmount * 100),
        });
        return resV3.data;
      } catch (errV3: any) {
        if (errV3?.response?.status !== 404) {
          throw errV3;
        }
      }

      try {
        const payload: any = { amount: withdrawAmount };
        if (withdrawTab === 'upi' && upiId.trim()) {
          payload.upiId = upiId.trim();
        } else if (withdrawTab === 'bank' && accountNumber.trim()) {
          payload.bankAccount = accountNumber.trim();
          payload.ifsc = ifscCode.trim();
          payload.accountName = accountName.trim();
        }
        const res = await api.post('/wallet/withdraw', payload);
        return res.data;
      } catch (err: any) {
        if (err?.response?.status === 400) {
          const errMsg = err?.response?.data?.message || '';
          if (errMsg.includes('allowed') || errMsg.includes('extra') || errMsg.includes('property')) {
            const res2 = await api.post('/wallet/withdraw', { amount: withdrawAmount });
            return res2.data;
          }
        }
        throw err;
      }
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['walletSummary'] });
      queryClient.invalidateQueries({ queryKey: ['walletTransactions'] });
      queryClient.invalidateQueries({ queryKey: ['walletWithdrawals'] });
      queryClient.invalidateQueries({ queryKey: ['coachDashboard'] });
      setSubmitError(null);
      setAmount('');

      const msg = data?.message || `Your withdrawal request of ₹${amount} was successfully submitted to the server.`;
      Alert.alert(
        'Payout Requested',
        msg,
        [{ text: 'OK', onPress: () => {
          refetchSummary();
          refetchTransactions();
          refetchWithdrawals();
        }}]
      );
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to request withdrawal. Try again.';
      setSubmitError(msg);
      Alert.alert('Withdrawal Request Failed', msg);
    }
  });

  const handleWithdrawal = () => {
    setSubmitError(null);
    const withdrawAmount = parseFloat(amount);
    if (isNaN(withdrawAmount) || withdrawAmount <= 0) {
      setSubmitError('Please enter a valid withdrawal amount.');
      return;
    }
    if (withdrawAmount > availableBalance) {
      setSubmitError(`Withdrawal amount exceeds your available balance (₹${availableBalance}).`);
      return;
    }
    if (withdrawAmount < minWithdrawal) {
      setSubmitError(`Minimum withdrawal amount is ₹${minWithdrawal}.`);
      return;
    }

    if (withdrawTab === 'upi') {
      if (!upiId || !upiId.includes('@')) {
        setSubmitError('Please enter a valid UPI ID (e.g. coachname@upi).');
        return;
      }
    } else {
      if (!accountName || !accountNumber || !confirmAccountNumber || !ifscCode) {
        setSubmitError('Please fill in all bank details.');
        return;
      }
      if (accountNumber !== confirmAccountNumber) {
        setSubmitError('Account number and confirmation do not match.');
        return;
      }
    }

    requestWithdrawalMutation.mutate(withdrawAmount);
  };

  const isPageLoading = isSummaryLoading || isTransactionsLoading || isWithdrawalsLoading;

  return (
    <SafeAreaView className="flex-1 bg-[#EEF3F9]">
      <View className="px-4 py-4 flex-row justify-between items-center bg-white border-b border-gray-100 shadow-sm z-10">
        <TouchableOpacity onPress={() => safeGoBack('/(coach)/(coach-tabs)/coach-dashboard')} className="p-2 -ml-2">
          <Ionicons name="arrow-back" size={24} color="#0F2C59" />
        </TouchableOpacity>
        <Typography variant="h2" color="secondary" weight="bold">
          My Wallet
        </Typography>
        <TouchableOpacity 
          onPress={() => {
            refetchSummary();
            refetchTransactions();
            refetchWithdrawals();
          }} 
          className="p-2 -mr-2"
        >
          <Ionicons name="refresh" size={22} color="#0F2C59" />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        {isPageLoading ? (
          <View className="flex-1 justify-center items-center">
            <ActivityIndicator size="large" color="#FF5100" />
            <Typography variant="body2" color="muted" className="mt-2">Loading wallet details...</Typography>
          </View>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" className="flex-1 px-4 pt-6" contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom + 60, 80) }}>
            <View className="bg-white rounded-3xl p-5 mb-6 shadow-sm border border-gray-100">
              <View className="bg-[#EBF7F0] border border-[#D5EFE0] p-5 rounded-2xl mb-4 flex-row justify-between items-center">
                <View>
                  <Typography variant="caption" className="text-[#2b7a43] font-bold mb-1">Available to Withdraw</Typography>
                  <Typography variant="h1" className="text-[#1e582e] text-3xl font-bold">₹{availableBalance}</Typography>
                </View>
                <View className="w-12 h-12 rounded-full bg-[#D5EFE0] items-center justify-center">
                  <Ionicons name="wallet" size={24} color="#2b7a43" />
                </View>
              </View>

              <View className="flex-row justify-between gap-3 mb-3">
                <View className="flex-1 bg-amber-50 border border-amber-100 p-3.5 rounded-xl">
                  <Typography variant="caption" color="secondary" weight="semibold" className="mb-0.5 text-amber-800 text-[10px]">Pending Balance (Held)</Typography>
                  <Typography variant="subtitle1" className="text-amber-900 font-bold">₹{pendingBalance}</Typography>
                </View>
                <View className="flex-1 bg-blue-50 border border-blue-100 p-3.5 rounded-xl">
                  <Typography variant="caption" color="secondary" weight="semibold" className="mb-0.5 text-blue-800 text-[10px]">Lifetime Earnings</Typography>
                  <Typography variant="subtitle1" className="text-blue-900 font-bold">₹{totalEarnings}</Typography>
                </View>
              </View>

              <View className="flex-row justify-between gap-2">
                <View className="flex-1 bg-red-50 border border-red-100 p-2.5 rounded-xl">
                  <Typography variant="caption" className="text-red-700 text-[10px]">Disputed</Typography>
                  <Typography variant="subtitle2" className="text-red-900 font-bold">₹{disputedBalance}</Typography>
                </View>
                <View className="flex-1 bg-purple-50 border border-purple-100 p-2.5 rounded-xl">
                  <Typography variant="caption" className="text-purple-700 text-[10px]">Reserved</Typography>
                  <Typography variant="subtitle2" className="text-purple-900 font-bold">₹{reservedBalance}</Typography>
                </View>
                <View className="flex-1 bg-gray-50 border border-gray-200 p-2.5 rounded-xl">
                  <Typography variant="caption" className="text-gray-600 text-[10px]">Paid Out</Typography>
                  <Typography variant="subtitle2" className="text-gray-900 font-bold">₹{paidBalance}</Typography>
                </View>
              </View>
            </View>

            {bankAccountData && (bankAccountData.status || bankAccountData.lastFour || bankAccountData.maskedAccountNumber || bankAccountData.accountHolder) ? (
              <View className="bg-white rounded-3xl p-4 mb-5 shadow-sm border border-gray-100">
                <View className="flex-row items-center justify-between">
                  <View className="flex-1 pr-3">
                    <Typography variant="subtitle2" weight="bold" className="text-[#0F2C59]">
                      Bank Account {bankAccountData.maskedAccountNumber || bankAccountData.maskedDestination || (bankAccountData.lastFour ? `•••• ${bankAccountData.lastFour}` : '')}
                    </Typography>
                    <Typography variant="caption" color="muted">
                      {bankAccountData.accountHolder || ''} {bankAccountData.ifsc ? `• ${bankAccountData.ifsc}` : ''}
                    </Typography>
                  </View>
                  <View className={`px-2.5 py-1 rounded-full ${String(bankAccountData.status || '').toUpperCase() === 'VERIFIED' ? 'bg-emerald-100' : String(bankAccountData.status || '').toUpperCase() === 'REJECTED' ? 'bg-red-100' : 'bg-amber-100'}`}>
                    <Typography variant="caption" weight="bold" className={String(bankAccountData.status || '').toUpperCase() === 'VERIFIED' ? 'text-emerald-800 text-[10px]' : String(bankAccountData.status || '').toUpperCase() === 'REJECTED' ? 'text-red-800 text-[10px]' : 'text-amber-800 text-[10px]'}>
                      {String(bankAccountData.status || 'PENDING').toUpperCase()}
                    </Typography>
                  </View>
                </View>
                {String(bankAccountData.status || '').toUpperCase() === 'REJECTED' ? (
                  <Typography variant="caption" className="text-red-600 mt-2 text-[11px]">
                    {bankAccountData.reason || bankAccountData.rejectionReason || 'Submission rejected. Please update your details and resubmit below.'}
                  </Typography>
                ) : null}
              </View>
            ) : (
              <View className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 mb-5 flex-row items-center">
                <Ionicons name="card-outline" size={18} color="#1D4ED8" />
                <Typography variant="caption" className="text-blue-900 ml-2.5 flex-1 text-[11px]">
                  No bank account linked yet. Select Bank Account below to submit your details and proof for verification.
                </Typography>
              </View>
            )}

            <Typography variant="h3" color="secondary" weight="bold" className="mb-4">
              Request Payout
            </Typography>

            <View className="bg-white rounded-3xl p-5 mb-6 shadow-sm border border-gray-100">
              {submitError && (
                <View className="mb-5 bg-red-50 border border-red-200 rounded-2xl p-4 flex-row items-start shadow-sm">
                  <Ionicons name="alert-circle" size={20} color="#EF4444" className="mr-2.5 mt-0.5" />
                  <View className="flex-1">
                    <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-red-800">
                      Request Failed
                    </Typography>
                    <Typography variant="caption" className="font-outfit text-red-600 mt-0.5">
                      {submitError}
                    </Typography>
                  </View>
                  <TouchableOpacity onPress={() => setSubmitError(null)} className="p-1 -mr-1 -mt-1">
                    <Ionicons name="close" size={16} color="#EF4444" />
                  </TouchableOpacity>
                </View>
              )}

              <View className="flex-row bg-[#EEF3F9] rounded-full p-1 mb-6">
                <TouchableOpacity 
                  onPress={() => setWithdrawTab('upi')} 
                  className="flex-1 py-2.5 rounded-full items-center"
                  style={withdrawTab === 'upi' ? {
                    backgroundColor: '#FF5100',
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 1 },
                    shadowOpacity: 0.15,
                    shadowRadius: 2,
                    elevation: 2
                  } : {}}
                >
                  <Typography variant="subtitle2" color={withdrawTab === 'upi' ? 'white' : 'secondary'} weight="bold">UPI Transfer</Typography>
                </TouchableOpacity>
                <TouchableOpacity 
                  onPress={() => setWithdrawTab('bank')} 
                  className="flex-1 py-2.5 rounded-full items-center"
                  style={withdrawTab === 'bank' ? {
                    backgroundColor: '#FF5100',
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 1 },
                    shadowOpacity: 0.15,
                    shadowRadius: 2,
                    elevation: 2
                  } : {}}
                >
                  <Typography variant="subtitle2" color={withdrawTab === 'bank' ? 'white' : 'secondary'} weight="bold">Bank Account</Typography>
                </TouchableOpacity>
              </View>

            <View className="mb-4">
              <View className="flex-row justify-between items-center mb-1 ml-1">
                <Typography variant="caption" color="secondary" weight="bold">Withdrawal Amount (₹)</Typography>
                <Typography variant="caption" color="muted" className="text-[10px]">Min ₹{minWithdrawal} • Max ₹{availableBalance}</Typography>
              </View>
              <TextInput 
                placeholder="Enter amount to withdraw" 
                keyboardType="numeric"
                value={amount}
                onChangeText={setAmount}
              />
            </View>

              {withdrawTab === 'upi' ? (
                <View className="mb-6">
                  <Typography variant="caption" color="secondary" weight="bold" className="mb-1 ml-1">UPI ID (VPA)</Typography>
                  <TextInput 
                    placeholder="e.g. coachname@upi" 
                    value={upiId}
                    onChangeText={setUpiId}
                    autoCapitalize="none"
                  />
                </View>
              ) : (
                <View className="space-y-4 mb-6">
                  <View>
                    <Typography variant="caption" color="secondary" weight="bold" className="mb-1 ml-1">Account Holder Name</Typography>
                    <TextInput 
                      placeholder="Enter full name" 
                      value={accountName}
                      onChangeText={setAccountName}
                    />
                  </View>
                  <View>
                    <Typography variant="caption" color="secondary" weight="bold" className="mb-1 ml-1">Account Number</Typography>
                    <TextInput 
                      placeholder="Enter bank account number" 
                      keyboardType="number-pad"
                      value={accountNumber}
                      onChangeText={setAccountNumber}
                    />
                  </View>
                  <View>
                    <Typography variant="caption" color="secondary" weight="bold" className="mb-1 ml-1">Confirm Account Number</Typography>
                    <TextInput 
                      placeholder="Re-enter bank account number" 
                      keyboardType="number-pad"
                      value={confirmAccountNumber}
                      onChangeText={setConfirmAccountNumber}
                    />
                  </View>
                  <View>
                    <Typography variant="caption" color="secondary" weight="bold" className="mb-1 ml-1">IFSC Code</Typography>
                    <TextInput 
                      placeholder="e.g. SBIN0001234" 
                      value={ifscCode}
                      onChangeText={setIfscCode}
                      autoCapitalize="characters"
                    />
                  </View>
                  <View>
                    <Typography variant="caption" color="secondary" weight="bold" className="mb-1 ml-1">Bank Proof Document (Cancelled Cheque / Passbook)</Typography>
                    <TouchableOpacity
                      disabled={isUploadingBankProof}
                      onPress={handlePickBankProof}
                      className="border border-dashed border-gray-300 rounded-xl py-3 px-4 flex-row items-center justify-between bg-gray-50"
                    >
                      <Typography variant="caption" className="text-gray-700 flex-1">
                        {isUploadingBankProof ? 'Uploading...' : (bankEvidenceName || 'Upload bank proof image')}
                      </Typography>
                      <Ionicons name="cloud-upload-outline" size={18} color="#FF5100" />
                    </TouchableOpacity>
                  </View>
                  {accountName.trim() && accountNumber.trim() && accountNumber === confirmAccountNumber && ifscCode.trim() && bankEvidenceRef ? (
                    <TouchableOpacity
                      disabled={submitBankMutation.isPending}
                      onPress={() => submitBankMutation.mutate()}
                      className="py-2.5 rounded-xl bg-[#0F2C59] items-center"
                    >
                      <Typography variant="subtitle2" weight="bold" className="text-white text-xs">
                        {submitBankMutation.isPending ? 'Saving Bank Details...' : 'Save & Verify Bank Account'}
                      </Typography>
                    </TouchableOpacity>
                  ) : null}
                </View>
              )}

              <Button 
                title="Request Payout" 
                isLoading={requestWithdrawalMutation.isPending}
                disabled={requestWithdrawalMutation.isPending || !amount}
                onPress={handleWithdrawal}
              />
            </View>

            <View className="flex-row justify-between items-center mb-3">
              <Typography variant="h3" color="secondary" weight="bold">
                Wallet Activity
              </Typography>
              <Typography variant="caption" color="muted">
                {displayedList.length} items
              </Typography>
            </View>

            <View className="flex-row bg-[#EEF3F9] rounded-2xl p-1 mb-4">
              <TouchableOpacity 
                onPress={() => setActivityTab('all')}
                className={`flex-1 py-2 rounded-xl items-center ${activityTab === 'all' ? 'bg-white shadow-xs' : 'bg-transparent'}`}
              >
                <Typography 
                  variant="caption" 
                  color={activityTab === 'all' ? 'secondary' : 'muted'} 
                  weight="bold"
                  className="font-outfit-bold text-xs"
                >
                  All Activity
                </Typography>
              </TouchableOpacity>

              <TouchableOpacity 
                onPress={() => setActivityTab('transactions')}
                className={`flex-1 py-2 rounded-xl items-center ${activityTab === 'transactions' ? 'bg-white shadow-xs' : 'bg-transparent'}`}
              >
                <Typography 
                  variant="caption" 
                  color={activityTab === 'transactions' ? 'secondary' : 'muted'} 
                  weight="bold"
                  className="font-outfit-bold text-xs"
                >
                  Earnings
                </Typography>
              </TouchableOpacity>

              <TouchableOpacity 
                onPress={() => setActivityTab('withdrawals')}
                className={`flex-1 py-2 rounded-xl items-center ${activityTab === 'withdrawals' ? 'bg-white shadow-xs' : 'bg-transparent'}`}
              >
                <Typography 
                  variant="caption" 
                  color={activityTab === 'withdrawals' ? 'secondary' : 'muted'} 
                  weight="bold"
                  className="font-outfit-bold text-xs"
                >
                  Withdrawals
                </Typography>
              </TouchableOpacity>
            </View>

            <View className="bg-white rounded-3xl p-2 shadow-sm border border-gray-100 mb-8">
              {displayedList.length === 0 ? (
                <View className="p-8 items-center justify-center">
                  <Ionicons name="receipt-outline" size={32} color="#9CA3AF" className="mb-2" />
                  <Typography variant="body2" color="muted">
                    {activityTab === 'all' ? 'No transactions or withdrawals found.' : activityTab === 'transactions' ? 'No session earnings recorded yet.' : 'No withdrawal requests found.'}
                  </Typography>
                </View>
              ) : (
                displayedList.map((tx, index) => (
                  <View 
                    key={tx.id} 
                    className={`flex-row justify-between items-center p-4 ${index !== displayedList.length - 1 ? 'border-b border-gray-100' : ''}`}
                  >
                    <View className="flex-row items-center flex-1 mr-3">
                      <View className={`w-10 h-10 rounded-full items-center justify-center mr-3 ${tx.type === 'payout' ? 'bg-[#EBF7F0]' : 'bg-red-50'}`}>
                        <Ionicons 
                          name={tx.type === 'payout' ? 'arrow-down-outline' : 'arrow-up-outline'} 
                          size={18} 
                          color={tx.type === 'payout' ? '#2b7a43' : '#EF4444'} 
                        />
                      </View>
                      <View className="flex-1">
                        <Typography variant="subtitle2" color="secondary" weight="bold" className="mb-0.5">
                          {tx.title}
                        </Typography>
                        <Typography variant="caption" color="muted">
                          {tx.subtitle} • {tx.date}
                        </Typography>
                        {tx.reason && (
                          <Typography variant="caption" className="text-red-500 font-outfit text-[11px] mt-0.5">
                            Note: {tx.reason}
                          </Typography>
                        )}
                      </View>
                    </View>
                    <View className="items-end">
                      <Typography variant="body1" className={tx.type === 'payout' ? 'text-[#2b7a43] font-bold' : 'text-red-600 font-bold'} weight="bold">
                        {tx.type === 'payout' ? `+₹${tx.amount}` : `-₹${Math.abs(tx.amount)}`}
                      </Typography>
                      
                      <View className={`px-1.5 py-0.5 rounded-md mt-1 ${
                        tx.status === 'completed' || tx.status === 'approved' ? 'bg-green-100' : 
                        tx.status === 'processing' || tx.status === 'pending' ? 'bg-orange-100' : 'bg-red-100'
                      }`}>
                        <Typography variant="overline" className={`text-[8px] font-bold ${
                          tx.status === 'completed' || tx.status === 'approved' ? 'text-green-700' : 
                          tx.status === 'processing' || tx.status === 'pending' ? 'text-orange-700' : 'text-red-700'
                        }`}>
                          {tx.status}
                        </Typography>
                      </View>
                    </View>
                  </View>
                ))
              )}
            </View>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
