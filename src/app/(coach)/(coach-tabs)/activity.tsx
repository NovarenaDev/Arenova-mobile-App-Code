import React, { useState, useEffect } from 'react';
import { View, ScrollView, TouchableOpacity, ActivityIndicator, Alert, RefreshControl, Modal, TextInput } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Button } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { safeGoBack } from '@/utils/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore } from '@/store';
import { getQuickLocationCoordinates } from '@/utils/communityHelpers';
import { getFriendlyApiErrorMessage } from '@/utils/apiErrors';
import { 
  resolveSessionTime, 
  resolveSessionDate, 
  resolveSessionSport, 
  resolveSessionTitle, 
  resolveSessionLocation, 
  resolveStudentName, 
  formatSingleTime,
  getSessionTimingInfo,
  isSessionActuallyStarted,
  isSessionTimeOver,
  getNormalizedSessionStatus,
  markSessionAsLocallyCompleted,
  isLocallyCompletedSession
} from '@/utils/sessionFormatter';
import { SessionOtpVerificationModal } from '@/components/shared/SessionOtpVerificationModal';

export default function CoachActivityScreen() {
  const router = useRouter();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'upcoming' | 'current' | 'completed'>(
    (tab === 'current' || tab === 'completed' || tab === 'upcoming') ? (tab as any) : 'upcoming'
  );

  const [selectedSessionForOtp, setSelectedSessionForOtp] = useState<any | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionModal, setActionModal] = useState<{
    type: 'cancel' | 'report';
    bookingId: string;
    title: string;
  } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [reportKind, setReportKind] = useState<'CUSTOMER_NO_SHOW' | 'CUSTOMER_FACILITY' | 'COACH_FACILITY' | 'UNEXPECTED_FACILITY' | 'INCOMPLETE'>('CUSTOMER_NO_SHOW');
  const [evidenceRef, setEvidenceRef] = useState('');

  useEffect(() => {
    if (tab && (tab === 'current' || tab === 'upcoming' || tab === 'completed')) {
      setActiveTab(tab as any);
    } else if (tab === 'requested') {
      setActiveTab('upcoming');
    }
  }, [tab]);

  const onRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['coachSessions'] }),
      queryClient.invalidateQueries({ queryKey: ['coachUpcomingSessionsV2'] }),
      queryClient.invalidateQueries({ queryKey: ['coachHistorySessionsV2'] }),
      queryClient.invalidateQueries({ queryKey: ['coachReplacementProposals'] }),
      queryClient.invalidateQueries({ queryKey: ['segmentedSessions'] }),
      queryClient.invalidateQueries({ queryKey: ['coachDashboard'] })
    ]);
    setIsRefreshing(false);
  };

  const { data: sessionsResponse, isLoading: isSessionsLoading } = useQuery({
    queryKey: ['coachSessions'],
    queryFn: async () => {
      const res = await api.get('/coaches/my/sessions');
      return res.data?.data || res.data || [];
    }
  });

  const { data: upcomingV2Sessions } = useQuery({
    queryKey: ['coachUpcomingSessionsV2'],
    queryFn: async () => {
      try {
        const resV3 = await api.get('/coach-app/v3/sessions', { params: { scope: 'UPCOMING', limit: 20, offset: 0 } });
        const v3List = resV3.data?.data?.bookings || resV3.data?.data || [];
        if (Array.isArray(v3List) && v3List.length > 0) return v3List;
      } catch (_) {}
      try {
        const res = await api.get('/coach-app/v2/sessions?scope=upcoming');
        return res.data?.data || res.data || [];
      } catch {
        return [];
      }
    }
  });

  const { data: historyV2Sessions } = useQuery({
    queryKey: ['coachHistorySessionsV2'],
    queryFn: async () => {
      try {
        const resV3 = await api.get('/coach-app/v3/sessions', { params: { scope: 'HISTORY', limit: 20, offset: 0 } });
        const v3List = resV3.data?.data?.bookings || resV3.data?.data || [];
        if (Array.isArray(v3List) && v3List.length > 0) return v3List;
      } catch (_) {}
      try {
        const res = await api.get('/coach-app/v2/sessions?scope=history');
        return res.data?.data || res.data || [];
      } catch {
        return [];
      }
    }
  });

  const { data: segmentedSessions } = useQuery({
    queryKey: ['segmentedSessions'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/sessions/segmented');
        return res.data;
      } catch {
        return null;
      }
    }
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const res = await api.put(`/coaches/my/sessions/${id}/status`, { status });
      return res.data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
      queryClient.invalidateQueries({ queryKey: ['coachDashboard'] });
      queryClient.invalidateQueries({ queryKey: ['segmentedSessions'] });
      if (variables.status === 'accepted') {
        Alert.alert('Request Accepted', 'The booking request has been accepted!');
      } else if (variables.status === 'cancelled') {
        Alert.alert('Request Declined', 'The booking request was declined.');
      }
    },
    onError: (err: any) => {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to update session status');
    }
  });

  const { data: replacementProposals = [] } = useQuery({
    queryKey: ['coachReplacementProposals'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/v3/replacement-proposals');
        const raw = res.data?.data?.proposals || res.data?.data?.bookings || res.data?.data || res.data?.proposals || [];
        return Array.isArray(raw) ? raw : [];
      } catch {
        return [];
      }
    }
  });

  const respondReplacementMutation = useMutation({
    mutationFn: async ({ id, accept, amountPaise }: { id: string; accept: boolean; amountPaise: number }) => {
      const res = await api.post(`/coach-app/v3/sessions/${id}/replacement-consent`, {
        accept,
        amountPaise,
      });
      return res.data;
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['coachReplacementProposals'] });
      queryClient.invalidateQueries({ queryKey: ['coachUpcomingSessionsV2'] });
      queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
      Alert.alert(
        vars.accept ? 'Replacement Accepted' : 'Replacement Declined',
        vars.accept
          ? 'Your consent has been recorded. Waiting for customer confirmation.'
          : 'You have declined this replacement proposal.'
      );
    },
    onError: (err: any) => {
      Alert.alert('Replacement Notice', getFriendlyApiErrorMessage(err, 'Unable to respond to replacement proposal.'));
    }
  });

  const checkInMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      const coords = await getQuickLocationCoordinates();
      try {
        const res = await api.post(`/coach-app/v3/sessions/${sessionId}/check-in`, {
          lat: coords.latitude,
          lng: coords.longitude,
        });
        return res.data;
      } catch (errV3: any) {
        if (errV3?.response?.status === 404) {
          const resV2 = await api.post(`/coach-app/v2/sessions/${sessionId}/check-in`, {
            lat: coords.latitude,
            lng: coords.longitude,
          });
          return resV2.data;
        }
        throw errV3;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coachUpcomingSessionsV2'] });
      queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
      Alert.alert('Checked In', 'GPS arrival check-in recorded at the community venue.');
    },
    onError: (err: any) => {
      Alert.alert('Check-In Notice', getFriendlyApiErrorMessage(err, 'Unable to check in. Ensure you are within 100m of the venue and within the check-in window.'));
    }
  });

  const cancelSessionMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const res = await api.post(`/coach-app/v3/sessions/${id}/cancel`, { reason });
      return res.data;
    },
    onSuccess: () => {
      setActionModal(null);
      setActionReason('');
      queryClient.invalidateQueries({ queryKey: ['coachUpcomingSessionsV2'] });
      queryClient.invalidateQueries({ queryKey: ['coachHistorySessionsV2'] });
      queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
      Alert.alert('Session Cancelled', 'Your assignment cancellation has been submitted.');
    },
    onError: (err: any) => {
      Alert.alert('Cancellation Failed', getFriendlyApiErrorMessage(err, 'Unable to cancel this assignment.'));
    }
  });

  const reportIssueMutation = useMutation({
    mutationFn: async ({ id, kind, reason, evidenceReference }: { id: string; kind: string; reason: string; evidenceReference?: string }) => {
      const res = await api.post(`/coach-app/v3/sessions/${id}/review-case`, {
        kind,
        reason,
        ...(evidenceReference?.trim() ? { evidenceReference: evidenceReference.trim() } : {}),
      });
      return res.data;
    },
    onSuccess: () => {
      setActionModal(null);
      setActionReason('');
      setEvidenceRef('');
      queryClient.invalidateQueries({ queryKey: ['coachUpcomingSessionsV2'] });
      queryClient.invalidateQueries({ queryKey: ['coachHistorySessionsV2'] });
      Alert.alert('Report Submitted', 'Your session report has been submitted for admin review.');
    },
    onError: (err: any) => {
      Alert.alert('Report Notice', getFriendlyApiErrorMessage(err, 'Unable to submit report right now.'));
    }
  });

  const endSessionMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      markSessionAsLocallyCompleted(sessionId);
      let coords: { latitude: number; longitude: number } | null = null;
      try {
        coords = await getQuickLocationCoordinates();
      } catch (_) {}

      if (coords) {
        try {
          const resV3 = await api.post(`/coach-app/v3/sessions/${sessionId}/complete`, {
            lat: coords.latitude,
            lng: coords.longitude,
          });
          return resV3.data;
        } catch (errV3: any) {
          if (errV3?.response?.status !== 404) {
            throw errV3;
          }
        }
      }

      try {
        const res = await api.put(`/coach-app/sessions/${sessionId}/end`);
        return res.data;
      } catch (err: any) {
        if (err?.response?.status === 404) {
          try {
            const fallbackRes = await api.put(`/coaches/my/sessions/${sessionId}/status`, { status: 'completed' });
            return fallbackRes.data;
          } catch {
            const fallbackRes2 = await api.put(`/bookings/${sessionId}/status`, { status: 'completed' });
            return fallbackRes2.data;
          }
        }
        throw err;
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['coachSessions'] }),
        queryClient.invalidateQueries({ queryKey: ['segmentedSessions'] }),
        queryClient.invalidateQueries({ queryKey: ['coachDashboard'] })
      ]);
      setActiveTab('completed');
      Alert.alert('Session Completed', 'The session has concluded successfully and is now in Completed sessions!');
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Could not end session. Please try again.';
      Alert.alert('Cannot End Session', msg);
    }
  });

  const handleEndSessionPress = (booking: any) => {
    Alert.alert(
      'Complete Session',
      `Are you sure you want to conclude the coaching session for ${booking.name}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Complete Session', 
          style: 'default',
          onPress: () => endSessionMutation.mutate(booking.id)
        }
      ]
    );
  };

  const rawSegmentedUpcoming = Array.isArray(segmentedSessions?.data?.upcoming) ? segmentedSessions.data.upcoming : [];
  const rawSegmentedCurrent = Array.isArray(segmentedSessions?.data?.current) ? segmentedSessions.data.current : [];
  const rawSegmentedCompleted = Array.isArray(segmentedSessions?.data?.completed) ? segmentedSessions.data.completed : [];
  const rawMySessions = Array.isArray(sessionsResponse) ? sessionsResponse : (Array.isArray(sessionsResponse?.data) ? sessionsResponse.data : []);
  const rawV2Upcoming = Array.isArray(upcomingV2Sessions) ? upcomingV2Sessions : (Array.isArray(upcomingV2Sessions?.data) ? upcomingV2Sessions.data : []);
  const rawV2History = Array.isArray(historyV2Sessions) ? historyV2Sessions : (Array.isArray(historyV2Sessions?.data) ? historyV2Sessions.data : []);

  const sessionMap = new Map<string, any>();

  const registerSession = (s: any, defaultStatus?: string) => {
    if (!s) return;
    const sid = s._id || s.id;
    if (!sid) return;
    const prev = sessionMap.get(sid) || {};

    let chosenStatus = s.status || prev.status || defaultStatus;
    if (defaultStatus === 'ongoing' || prev.status === 'ongoing') {
      if (isSessionActuallyStarted(s) || isSessionActuallyStarted(prev)) {
        chosenStatus = 'ongoing';
      } else {
        chosenStatus = s.status || prev.status || 'accepted';
      }
    } else if (defaultStatus === 'completed' || prev.status === 'completed' || isSessionTimeOver(s) || isSessionTimeOver(prev)) {
      chosenStatus = 'completed';
    }

    sessionMap.set(sid, {
      ...prev,
      ...s,
      status: chosenStatus,
      slot: (typeof s.slot === 'object' && s.slot) ? s.slot : (prev.slot || s.slot),
      user: (typeof s.user === 'object' && s.user) ? s.user : (prev.user || s.user),
      child: (typeof s.child === 'object' && s.child) ? s.child : (prev.child || s.child),
      studentName: s.studentName || prev.studentName,
      time: (s.time && s.time !== 'Scheduled Time' && s.time !== 'Time TBD') ? s.time : (prev.time || s.time),
      endTime: s.endTime || prev.endTime,
      startTime: s.startTime || prev.startTime,
      title: s.title || prev.title,
      sport: (s.sport && s.sport !== 'Badminton') ? s.sport : (prev.sport || s.sport),
      date: s.date || prev.date || s.startDate || prev.startDate,
      location: s.location || prev.location
    });
  };

  rawV2Upcoming.forEach((s: any) => registerSession(s, 'upcoming'));
  rawV2History.forEach((s: any) => registerSession(s, 'completed'));
  rawSegmentedUpcoming.forEach((s: any) => registerSession(s, 'upcoming'));
  rawSegmentedCurrent.forEach((s: any) => registerSession(s, 'ongoing'));
  rawSegmentedCompleted.forEach((s: any) => registerSession(s, 'completed'));
  rawMySessions.forEach((s: any) => registerSession(s));

  const allSessions = Array.from(sessionMap.values());

  const getNormalizedStatus = (s: any) => {
    return getNormalizedSessionStatus(s);
  };

  // Automatically trigger backend session completion sync if scheduled session time has passed
  useEffect(() => {
    allSessions.forEach((s: any) => {
      const sid = s._id || s.id;
      if (sid && isSessionTimeOver(s) && !isLocallyCompletedSession(sid)) {
        markSessionAsLocallyCompleted(sid);
        api.put(`/coach-app/sessions/${sid}/end`).catch(() => {
          api.put(`/coaches/my/sessions/${sid}/status`, { status: 'completed' }).catch(() => {});
        });
      }
    });
  }, [allSessions]);

  const [, setClockTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setClockTick(t => t + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  const mapSessionToUI = (session: any) => {
    const id = session._id || session.id || Math.random().toString();
    const coachUser = useAuthStore.getState().user;
    const studentName = resolveStudentName(session);
    const sessionTitle = resolveSessionTitle(session, coachUser);
    const sportTitle = resolveSessionSport(session, coachUser);
    const dateFormatted = resolveSessionDate(
      session.localDate ||
      session.startAt ||
      session.slot?.date || 
      session.date || 
      session.slotDate || 
      session.startDate || 
      session.bookingDate || 
      session.createdAt
    );
    const timeFormatted = resolveSessionTime(session);
    const locationName = resolveSessionLocation(session, coachUser);

    const v3CoachingInr = typeof session.coachingPaise === 'number'
      ? Math.round(session.coachingPaise / 100)
      : (typeof session.amountPaise === 'number' ? Math.round(session.amountPaise / 100) : 0);

    const numericPrice = 
      v3CoachingInr ||
      session.amountInr || 
      session.amount || 
      session.slot?.pricePerPerson || 
      session.slot?.price || 
      session.price || 
      session.program?.price ||
      (coachUser as any)?.pricePerSession ||
      (coachUser as any)?.fee ||
      (coachUser as any)?.price ||
      0;

    const priceText = session.credits 
      ? `${session.credits} Credits` 
      : (numericPrice > 0 ? `₹${numericPrice}` : 'Free');

    const normStatus = getNormalizedStatus(session);

    let uiStatus = 'Requested';
    if (normStatus === 'ongoing') uiStatus = 'Ongoing';
    else if (normStatus === 'accepted') uiStatus = 'Confirmed';
    else if (normStatus === 'completed') uiStatus = 'Completed';
    else if (normStatus === 'cancelled') uiStatus = 'Cancelled';
    else uiStatus = 'Requested';

    const timing = getSessionTimingInfo(session);

    return {
      id,
      name: studentName,
      title: sessionTitle,
      sport: sportTitle,
      subtitle: `${sessionTitle || sportTitle} • ${priceText}`,
      price: numericPrice.toString(),
      priceText,
      date: dateFormatted,
      time: timeFormatted,
      rawDate: session.slot?.date || session.date || '',
      status: uiStatus,
      rawStatus: normStatus,
      location: locationName,
      courtName: session.courtName || session.court?.name || session.slot?.courtName || '',
      startedLate: session.startedLate || false,
      delayStatus: session.delayStatus || '',
      delayMinutes: session.delayMinutes || 0,
      absent: session.absent || 0,
      injured: session.injured || 0,
      timing,
      rawSession: session
    };
  };

  const dedupe = (list: any[]) => {
    const seenIds = new Set();
    return list.filter(item => {
      if (!item.id || seenIds.has(item.id)) return false;
      seenIds.add(item.id);
      return true;
    });
  };

  const upcomingBookings = dedupe(
    allSessions
      .filter((s: any) => {
        const st = getNormalizedStatus(s);
        return st === 'requested' || st === 'accepted';
      })
      .map(mapSessionToUI)
  );

  const currentBookings = dedupe(
    allSessions
      .filter((s: any) => getNormalizedStatus(s) === 'ongoing')
      .map(mapSessionToUI)
  );

  const completedBookings = dedupe(
    allSessions
      .filter((s: any) => getNormalizedStatus(s) === 'completed')
      .map(mapSessionToUI)
  );

  const displayBookings = 
    activeTab === 'upcoming' ? upcomingBookings : 
    activeTab === 'current' ? currentBookings : 
    completedBookings;

  return (
    <SafeAreaView className="flex-1 bg-[#EEF3F9]" edges={['top']}>
      <View className="px-4 py-4 bg-[#0F2C59] border-b border-gray-100 flex-row justify-between items-center">
        <TouchableOpacity onPress={() => safeGoBack('/(coach)/(coach-tabs)/coach-dashboard')} className="p-2 -ml-2">
          <Ionicons name="arrow-back" size={24} color="white" />
        </TouchableOpacity>
        <Typography variant="h2" color="white" weight="bold">
          My Activity
        </Typography>
        <View style={{ width: 40 }} />
      </View>

      <View className="px-3 pt-4 pb-1">
        <View className="flex-row bg-white rounded-full border border-gray-200 overflow-hidden h-12 p-1">
          <TouchableOpacity 
            className={`flex-1 justify-center items-center rounded-full ${activeTab === 'upcoming' ? 'bg-secondary' : 'bg-transparent'}`}
            onPress={() => setActiveTab('upcoming')}
          >
            <Typography variant="caption" color={activeTab === 'upcoming' ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold text-[12px]">
              Upcoming {upcomingBookings.length > 0 ? `(${upcomingBookings.length})` : ''}
            </Typography>
          </TouchableOpacity>
          <TouchableOpacity 
            className={`flex-1 justify-center items-center rounded-full ${activeTab === 'current' ? 'bg-secondary' : 'bg-transparent'}`}
            onPress={() => setActiveTab('current')}
          >
            <Typography variant="caption" color={activeTab === 'current' ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold text-[12px]">
              Current {currentBookings.length > 0 ? `(${currentBookings.length})` : ''}
            </Typography>
          </TouchableOpacity>
          <TouchableOpacity 
            className={`flex-1 justify-center items-center rounded-full ${activeTab === 'completed' ? 'bg-secondary' : 'bg-transparent'}`}
            onPress={() => setActiveTab('completed')}
          >
            <Typography variant="caption" color={activeTab === 'completed' ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold text-[12px]">
              Completed
            </Typography>
          </TouchableOpacity>
        </View>
      </View>

      <View className="px-3 pt-1 pb-2">
        <TouchableOpacity 
          onPress={() => router.push('/(coach)/community' as any)}
          className="bg-white rounded-2xl px-3.5 py-2.5 border border-blue-100 shadow-2xs flex-row items-center justify-between"
          activeOpacity={0.8}
        >
          <View className="flex-row items-center flex-1 pr-2">
            <View className="w-7 h-7 rounded-full bg-blue-50 items-center justify-center mr-2">
              <Ionicons name="business-outline" size={15} color="#0F2C59" />
            </View>
            <View className="flex-1">
              <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-xs">
                Community Batches & Daily Attendance
              </Typography>
              <Typography variant="caption" color="muted" className="font-outfit text-[10px]">
                Start daily attendance check-in for assigned academy programs
              </Typography>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={14} color="#FF5100" />
        </TouchableOpacity>
      </View>

      <ScrollView 
        showsVerticalScrollIndicator={false} 
        className="flex-1"
        refreshControl={
          <RefreshControl 
            refreshing={isRefreshing} 
            onRefresh={onRefresh} 
            tintColor="#FF5100" 
            colors={['#FF5100']} 
          />
        }
        contentContainerStyle={{ paddingLeft: 16, paddingRight: 16, paddingTop: 16, paddingBottom: Math.max(insets.bottom + 110, 130) }}
      >
        {Array.isArray(replacementProposals) && replacementProposals.length > 0 && (
          <View className="mb-4">
            <Typography variant="subtitle2" weight="bold" className="text-[#0F2C59] mb-2 font-outfit-bold">
              Replacement Proposals ({replacementProposals.length})
            </Typography>
            {replacementProposals.map((prop: any) => {
              const propId = prop.sessionId || prop.bookingId || prop._id || prop.id;
              const amountPaise = Number(prop.amountPaise ?? prop.coachingAmountPaise ?? 0);
              const amountRs = amountPaise > 0 ? `₹${(amountPaise / 100).toFixed(2)}` : 'Standard rate';
              const propCount = Number(prop.participantCount || 0);
              return (
                <View key={propId} className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 mb-2.5">
                  <View className="flex-row justify-between items-center mb-1">
                    <Typography variant="subtitle2" weight="bold" className="text-amber-900 font-outfit-bold">
                      {prop.sport || 'Coaching'}{propCount > 1 ? ` (${propCount} Players)` : ''} • {prop.city || 'Community'}
                    </Typography>
                    <Typography variant="caption" weight="bold" className="text-amber-800">
                      {amountRs}
                    </Typography>
                  </View>
                  <Typography variant="caption" className="text-amber-800 mb-2">
                    {prop.date || prop.localDate || ''} {prop.startTime ? `• ${prop.startTime}` : ''}
                    {prop.deadline ? ` • Respond before ${new Date(prop.deadline).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                  </Typography>
                  <View className="flex-row gap-2">
                    <TouchableOpacity
                      disabled={respondReplacementMutation.isPending}
                      onPress={() => respondReplacementMutation.mutate({ id: propId, accept: false, amountPaise })}
                      className="flex-1 py-2 rounded-xl bg-white border border-amber-300 items-center"
                    >
                      <Typography variant="caption" weight="bold" className="text-amber-900">Decline</Typography>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={respondReplacementMutation.isPending}
                      onPress={() => respondReplacementMutation.mutate({ id: propId, accept: true, amountPaise })}
                      className="flex-1 py-2 rounded-xl bg-[#FF5100] items-center"
                    >
                      <Typography variant="caption" weight="bold" className="text-white">Accept</Typography>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {isSessionsLoading ? (
          <ActivityIndicator size="large" color="#FF5100" style={{ marginTop: 24 }} />
        ) : displayBookings.length === 0 ? (
          <View className="items-center justify-center py-12 bg-white rounded-3xl p-6 border border-gray-100 shadow-sm mt-2">
            <Ionicons 
              name={
                activeTab === 'upcoming' ? "calendar-outline" :
                activeTab === 'current' ? "play-circle-outline" : "checkmark-circle-outline"
              } 
              size={40} 
              color="#9CA3AF" 
              className="mb-3" 
            />
            <Typography variant="body1" color="muted" align="center" className="font-outfit">
              No {activeTab} sessions found.
            </Typography>
          </View>
        ) : (
          displayBookings.map(booking => (
          <View key={booking.id} className="bg-white rounded-2xl p-4 mb-4 shadow-sm border border-gray-100">
            <View className="flex-row justify-between items-center mb-3 border-b border-gray-100 pb-3">
              <View className="flex-row items-center">
                <View className="w-10 h-10 rounded-full bg-blue-100 mr-3 items-center justify-center">
                  <Typography variant="subtitle1" color="primary" weight="bold">{booking.name.charAt(0)}</Typography>
                </View>
                <View>
                  <Typography variant="subtitle1" color="secondary" weight="bold">
                    {booking.title || `${booking.sport} Coaching`}
                  </Typography>
                  <Typography variant="caption" color="muted" weight="bold">
                    {booking.name} • {booking.priceText}
                  </Typography>
                </View>
              </View>
              <View className={`px-2 py-1 rounded-md ${
                booking.status === 'Ongoing' ? 'bg-red-100 border border-red-200' : 
                booking.status === 'Confirmed' || booking.status === 'Upcoming' ? 'bg-green-100 border border-green-200' : 
                booking.status === 'Requested' ? 'bg-orange-100 border border-orange-200' :
                booking.status === 'Completed' ? 'bg-emerald-50 border border-emerald-200' : 
                booking.status === 'Delayed Warning' ? 'bg-amber-100 border border-amber-200' :
                booking.status === 'Out of Time' || booking.status === 'Penalized' ? 'bg-red-100 border border-red-200' : 'bg-gray-100 border border-gray-200'
              }`}>
                <Typography 
                  variant="caption" 
                  className={
                    booking.status === 'Ongoing' ? 'text-red-700' : 
                    booking.status === 'Confirmed' || booking.status === 'Upcoming' ? 'text-green-700' : 
                    booking.status === 'Requested' ? 'text-orange-700' :
                    booking.status === 'Completed' ? 'text-emerald-700' : 
                    booking.status === 'Delayed Warning' ? 'text-amber-700' :
                    booking.status === 'Out of Time' || booking.status === 'Penalized' ? 'text-red-700' : 'text-gray-700'
                  } 
                  weight="bold"
                >
                  {booking.status}
                </Typography>
              </View>
            </View>

            <View className="flex-row justify-between items-center mb-2">
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="calendar-outline" size={15} color="#0F2C59" className="mr-1.5" />
                <Typography variant="body2" color="secondary" weight="medium" className="text-xs">{booking.date}</Typography>
              </View>
              <View className="flex-row items-center flex-1">
                <Ionicons name="time-outline" size={15} color="#0F2C59" className="mr-1.5" />
                <Typography variant="body2" color="secondary" weight="medium" className="text-xs">{booking.time}</Typography>
              </View>
            </View>

            <View className="flex-row items-center mb-3">
              <Ionicons name="location-outline" size={15} color="#FF5100" className="mr-1.5" />
              <Typography variant="body2" color="secondary" weight="medium" className="text-xs flex-1 font-outfit-medium" numberOfLines={1}>
                {booking.location || 'Sports Stadium Arena'}{booking.courtName ? ` · ${booking.courtName}` : ''}
              </Typography>
            </View>

            {booking.rawStatus === 'requested' ? (
              <View className="flex-row gap-2 pt-3 border-t border-gray-100 items-center">
                <TouchableOpacity
                  disabled={updateStatusMutation.isPending}
                  onPress={() => updateStatusMutation.mutate({ id: booking.id, status: 'cancelled' })}
                  className="flex-1 py-2.5 rounded-xl bg-gray-100 border border-gray-200 items-center justify-center active:opacity-80"
                >
                  <Typography variant="subtitle2" color="secondary" weight="bold" className="text-gray-700 text-xs font-outfit-bold">
                    Decline
                  </Typography>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={updateStatusMutation.isPending}
                  onPress={() => updateStatusMutation.mutate({ id: booking.id, status: 'accepted' })}
                  className="flex-1 py-2.5 rounded-xl bg-[#FF5100] items-center justify-center shadow-xs active:opacity-80"
                >
                  <Typography variant="subtitle2" style={{ color: '#FFFFFF' }} weight="bold" className="text-xs font-outfit-bold">
                    Accept
                  </Typography>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => router.push({
                    pathname: '/session-summary',
                    params: { 
                      id: booking.id,
                      status: 'requested',
                      studentName: booking.name,
                      date: booking.date,
                      time: booking.time,
                      location: booking.location,
                      price: booking.price,
                      coachSport: booking.sport,
                      sessionTitle: booking.title
                    }
                  })}
                  className="px-3.5 py-2.5 rounded-xl bg-blue-50 border border-blue-200 items-center justify-center active:opacity-80"
                >
                  <Typography variant="subtitle2" className="text-blue-700 text-xs font-outfit-bold">
                    Details
                  </Typography>
                </TouchableOpacity>
              </View>
            ) : activeTab === 'current' || booking.rawStatus === 'ongoing' ? (
              <View className="pt-3 border-t border-gray-100">
                <View className="flex-row items-center justify-between mb-2.5 bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-100">
                  <View className="flex-row items-center flex-1 mr-2">
                    <View className="w-2.5 h-2.5 rounded-full bg-emerald-500 mr-2" />
                    <Typography variant="caption" weight="bold" className="text-emerald-800 font-outfit-bold text-xs">
                      Session In Progress
                    </Typography>
                  </View>
                  <Typography variant="caption" color="muted" className="font-outfit text-[11px]">
                    {booking.time}
                  </Typography>
                </View>

                <View className="flex-row justify-end gap-2 items-center">
                  <TouchableOpacity
                    disabled={endSessionMutation.isPending}
                    onPress={() => handleEndSessionPress(booking)}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 flex-row items-center justify-center active:opacity-80 shadow-xs"
                  >
                    {endSessionMutation.isPending && (endSessionMutation.variables as any) === booking.id ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="checkmark-done-circle-outline" size={16} color="#FFFFFF" className="mr-1.5" />
                        <Typography variant="caption" weight="bold" className="text-white text-xs font-outfit-bold">
                          End / Complete Session
                        </Typography>
                      </>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => router.push({
                      pathname: '/session-summary',
                      params: { 
                        id: booking.id,
                        status: 'ongoing',
                        studentName: booking.name,
                        date: booking.date,
                        time: booking.time,
                        location: booking.location,
                        price: booking.price,
                        coachSport: booking.sport,
                        sessionTitle: booking.title
                      }
                    })}
                    className="px-3.5 py-2.5 rounded-xl bg-blue-50 border border-blue-200 items-center justify-center active:opacity-80"
                  >
                    <Typography variant="subtitle2" className="text-blue-700 text-xs font-outfit-bold">
                      Details
                    </Typography>
                  </TouchableOpacity>
                </View>
              </View>
            ) : activeTab === 'completed' || booking.rawStatus === 'completed' ? (
              <View className="flex-row justify-between items-center pt-3 border-t border-gray-100">
                <View className="flex-row items-center">
                  <Ionicons name="checkmark-circle" size={17} color="#059669" className="mr-1.5" />
                  <Typography variant="caption" weight="bold" className="text-emerald-700 font-outfit-bold text-xs">
                    Session Concluded
                  </Typography>
                </View>

                <TouchableOpacity
                  onPress={() => router.push({
                    pathname: '/session-summary',
                    params: { 
                      id: booking.id,
                      status: 'completed',
                      studentName: booking.name,
                      date: booking.date,
                      time: booking.time,
                      location: booking.location,
                      price: booking.price,
                      coachSport: booking.sport,
                      sessionTitle: booking.title
                    }
                  })}
                  className="px-4 py-2 rounded-xl bg-gray-100 border border-gray-200 items-center justify-center active:opacity-80"
                >
                  <Typography variant="subtitle2" className="text-gray-700 text-xs font-outfit-bold">
                    View Summary
                  </Typography>
                </TouchableOpacity>
              </View>
            ) : (
              <View className="pt-2 border-t border-gray-100">
                {booking.timing?.isWithinStartWindow ? (
                  <>
                    <View className="bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl mb-2 flex-row items-center">
                      <Ionicons name="time-outline" size={14} color="#D97706" className="mr-1.5" />
                      <Typography variant="caption" className="text-amber-800 text-[11px] font-outfit-medium flex-1">
                        {booking.timing.minutesUntilStart > 0 
                          ? `Session starts in ${booking.timing.minutesUntilStart} min. Enter OTP to start.`
                          : 'Session time reached. Enter OTP to start.'}
                      </Typography>
                    </View>

                    <View className="flex-row justify-end gap-2 items-center">
                      <TouchableOpacity
                        disabled={checkInMutation.isPending}
                        onPress={() => checkInMutation.mutate(booking.id)}
                        className="px-3 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 items-center justify-center active:opacity-80"
                      >
                        <Typography variant="caption" weight="bold" className="text-emerald-700 text-xs font-outfit-bold">
                          Check In
                        </Typography>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => setSelectedSessionForOtp({
                          id: booking.id,
                          studentName: booking.name,
                          sport: booking.sport,
                          date: booking.date,
                          time: booking.time,
                          type: booking.name.includes(',') || booking.subtitle.includes('Group') ? 'group' : 'individual'
                        })}
                        className="flex-1 py-2.5 rounded-xl bg-[#FF5100] flex-row items-center justify-center active:opacity-80 shadow-xs"
                      >
                        <Ionicons name="key-outline" size={15} color="#FFFFFF" className="mr-1.5" />
                        <Typography variant="caption" weight="bold" className="text-white text-xs font-outfit-bold">
                          Verify OTP & Start
                        </Typography>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => {
                          setActionReason('');
                          setReportKind('CUSTOMER_NO_SHOW');
                          setEvidenceRef('');
                          setActionModal({ type: 'report', bookingId: booking.id, title: booking.title || 'Session' });
                        }}
                        className="px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 items-center justify-center active:opacity-80"
                      >
                        <Typography variant="caption" weight="bold" className="text-amber-700 text-xs font-outfit-bold">
                          Report
                        </Typography>
                      </TouchableOpacity>
                    </View>
                  </>
                ) : (
                  <>
                    <View className="bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-xl mb-2 flex-row items-center">
                      <Ionicons name="time-outline" size={14} color="#2563EB" className="mr-1.5" />
                      <Typography variant="caption" className="text-blue-800 text-[11px] font-outfit-medium flex-1">
                        {booking.timing?.minutesUntilStart < 60
                          ? `Session starts in ${booking.timing.minutesUntilStart} min. OTP entry opens at -15m.`
                          : `Session ${booking.timing?.timingLabel.toLowerCase() || 'upcoming'}. OTP entry opens at -15m.`}
                      </Typography>
                    </View>

                    <View className="flex-row justify-end gap-2 items-center">
                      <TouchableOpacity
                        onPress={() => {
                          Alert.alert(
                            'Upcoming Session',
                            `This session is scheduled for ${booking.time} (${booking.timing?.timingLabel || ''}).\n\nThe athlete/parent has the 4-digit attendance OTP on their booking.\n\nYou can enter the OTP to start the session 15 minutes before the scheduled start time.`
                          );
                        }}
                        className="flex-1 py-2.5 rounded-xl bg-[#0F2C59] items-center justify-center active:opacity-80 shadow-xs"
                      >
                        <Typography variant="caption" weight="bold" className="text-white text-xs font-outfit-bold">
                          {booking.timing?.minutesUntilStart < 60 ? `Starts in ${booking.timing.minutesUntilStart}m` : (booking.timing?.timingLabel || 'Upcoming')}
                        </Typography>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => {
                          setActionReason('');
                          setActionModal({ type: 'cancel', bookingId: booking.id, title: booking.title || 'Session' });
                        }}
                        className="px-3 py-2.5 rounded-xl bg-red-50 border border-red-200 items-center justify-center active:opacity-80"
                      >
                        <Typography variant="subtitle2" className="text-red-700 text-xs font-outfit-bold">
                          Cancel
                        </Typography>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => router.push({
                          pathname: '/session-summary',
                          params: { 
                            id: booking.id,
                            status: 'accepted',
                            studentName: booking.name,
                            date: booking.date,
                            time: booking.time,
                            location: booking.location,
                            price: booking.price,
                            coachSport: booking.sport,
                            sessionTitle: booking.title
                          }
                        })}
                        className="px-3.5 py-2.5 rounded-xl bg-blue-50 border border-blue-200 items-center justify-center active:opacity-80"
                      >
                        <Typography variant="subtitle2" className="text-blue-700 text-xs font-outfit-bold">
                          Details
                        </Typography>
                      </TouchableOpacity>
                    </View>
                  </>
                )}
              </View>
            )}
          </View>
        )))}

      </ScrollView>

      <SessionOtpVerificationModal
        visible={!!selectedSessionForOtp}
        session={selectedSessionForOtp}
        onClose={() => setSelectedSessionForOtp(null)}
        onSuccess={async () => {
          setSelectedSessionForOtp(null);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['coachSessions'] }),
            queryClient.invalidateQueries({ queryKey: ['coachUpcomingSessionsV2'] }),
            queryClient.invalidateQueries({ queryKey: ['coachHistorySessionsV2'] }),
            queryClient.invalidateQueries({ queryKey: ['segmentedSessions'] }),
            queryClient.invalidateQueries({ queryKey: ['coachDashboard'] })
          ]);
          setActiveTab('current');
          Alert.alert(
            'Session Active!',
            'Session attendance verified successfully! The session is now active in your Current sessions tab.'
          );
        }}
      />

      <Modal visible={!!actionModal} transparent animationType="fade" onRequestClose={() => setActionModal(null)}>
        <View className="flex-1 bg-black/50 justify-center px-5">
          <View className="bg-white rounded-3xl p-5">
            <Typography variant="h4" weight="bold" className="text-[#0F2C59] mb-1">
              {actionModal?.type === 'cancel' ? 'Cancel Assignment' : 'Report Session Issue'}
            </Typography>
            <Typography variant="caption" color="muted" className="mb-3">
              {actionModal?.title}
            </Typography>

            {actionModal?.type === 'report' && (
              <View className="flex-row flex-wrap gap-1.5 mb-3">
                {(['CUSTOMER_NO_SHOW', 'CUSTOMER_FACILITY', 'COACH_FACILITY', 'UNEXPECTED_FACILITY', 'INCOMPLETE'] as const).map((k) => (
                  <TouchableOpacity
                    key={k}
                    onPress={() => setReportKind(k)}
                    className={`px-2.5 py-1.5 rounded-lg border ${reportKind === k ? 'bg-[#0F2C59] border-[#0F2C59]' : 'bg-gray-50 border-gray-200'}`}
                  >
                    <Typography variant="caption" className={reportKind === k ? 'text-white font-bold text-[10px]' : 'text-gray-700 text-[10px]'}>
                      {k.replace(/_/g, ' ')}
                    </Typography>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <TextInput
              value={actionReason}
              onChangeText={setActionReason}
              placeholder={actionModal?.type === 'cancel' ? 'Reason for cancellation...' : 'Describe the issue...'}
              multiline
              className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm text-gray-900 min-h-[80px] mb-3"
            />

            {actionModal?.type === 'report' && (
              <TextInput
                value={evidenceRef}
                onChangeText={setEvidenceRef}
                placeholder="Evidence / Support reference (optional)"
                className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm text-gray-900 mb-3"
              />
            )}

            <View className="flex-row gap-2">
              <TouchableOpacity
                onPress={() => setActionModal(null)}
                className="flex-1 py-3 rounded-xl bg-gray-100 items-center"
              >
                <Typography variant="subtitle2" weight="bold" className="text-gray-700">Close</Typography>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={cancelSessionMutation.isPending || reportIssueMutation.isPending}
                onPress={() => {
                  if (!actionReason.trim()) {
                    Alert.alert('Reason Required', 'Please enter a brief reason.');
                    return;
                  }
                  if (actionModal?.type === 'cancel') {
                    cancelSessionMutation.mutate({ id: actionModal.bookingId, reason: actionReason.trim() });
                  } else if (actionModal) {
                    reportIssueMutation.mutate({
                      id: actionModal.bookingId,
                      kind: reportKind,
                      reason: actionReason.trim(),
                      evidenceReference: evidenceRef,
                    });
                  }
                }}
                className="flex-1 py-3 rounded-xl bg-[#FF5100] items-center"
              >
                <Typography variant="subtitle2" weight="bold" className="text-white">Submit</Typography>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
