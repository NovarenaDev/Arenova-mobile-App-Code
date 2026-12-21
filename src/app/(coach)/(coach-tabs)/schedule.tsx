import React, { useState, useEffect, useMemo } from 'react';
import { View, ScrollView, Modal, TouchableOpacity, KeyboardAvoidingView, Platform, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Typography, Card, Button, TextInput, ConfirmModal } from '@/components/ui';
import { Calendar } from 'react-native-calendars';
import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore } from '@/store';
import { getFriendlyApiErrorMessage } from '@/utils/apiErrors';
import * as Location from 'expo-location';

interface Slot {
  id: string;
  title: string;
  type: string;
  date: string;
  time: string;
  duration: string;
  sport?: string;
  raw?: {
    startDateStr: string;
    endDateStr: string;
    startTimeIso: string;
    endTimeIso: string;
    locationName?: string;
    locationAddress?: string;
    locationCity?: string;
    capacity?: string;
    sport?: string;
  };
}

const cleanSport = (sp: any): string => {
  if (!sp) return '';
  if (typeof sp === 'string') return sp.trim();
  if (typeof sp === 'object') {
    return String(sp.name || sp.sport || sp.title || sp.label || '').trim();
  }
  return String(sp).trim();
};

const extractLocationsArray = (raw: any): any[] => {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.data)) return raw.data;
  if (Array.isArray(raw?.locations)) return raw.locations;
  if (Array.isArray(raw?.data?.locations)) return raw.data.locations;
  return [];
};

const parseTimeAndDateToDateObject = (dateStr: any, timeStr: any): Date => {
  if (!dateStr || typeof dateStr !== 'string' || !timeStr || typeof timeStr !== 'string') return new Date();
  try {
    const [year, month, day] = dateStr.split('-').map(Number);
    const [hours, minutes] = timeStr.split(':').map(Number);
    return new Date(year, (month || 1) - 1, day || 1, hours || 0, minutes || 0, 0);
  } catch {
    return new Date();
  }
};

export default function ScheduleScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  
  const { data: profileResponse } = useQuery({
    queryKey: ['coachProfile'],
    queryFn: async () => {
      const res = await api.get('/coaches/my/profile');
      return res.data?.data || res.data;
    }
  });

  const { data: locationsResponse } = useQuery({
    queryKey: ['coachLocations'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/v2/base');
        const base = res.data?.data || res.data || null;
        return base ? [base] : [];
      } catch {
        return [];
      }
    }
  });

  const { data: availabilityData, refetch: refetchAvailability } = useQuery({
    queryKey: ['coachRollingAvailability'],
    queryFn: async () => {
      try {
        const resV3 = await api.get('/coach-app/v3/availability');
        return resV3.data?.data || resV3.data || {};
      } catch {
        try {
          const res = await api.get('/coach-app/v2/availability');
          return res.data?.data || res.data || {};
        } catch {
          return {};
        }
      }
    }
  });

  const [availabilityConflict, setAvailabilityConflict] = useState<string | null>(null);
  const [togglingDate, setTogglingDate] = useState<string | null>(null);

  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveStartDate, setLeaveStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [leaveEndDate, setLeaveEndDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [leaveType, setLeaveType] = useState<'PAID' | 'UNPAID'>('PAID');
  const [leaveReason, setLeaveReason] = useState('');
  const [isSubmittingLeave, setIsSubmittingLeave] = useState(false);

  const { data: leaveRequestsData, refetch: refetchLeaveRequests } = useQuery({
    queryKey: ['coachLeaveRequests'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/v2/leave', { params: { page: 1, limit: 30 } });
        const raw = res.data?.data || res.data?.leaves || res.data || [];
        return Array.isArray(raw) ? raw : [];
      } catch {
        return [];
      }
    }
  });

  const handleSubmitLeave = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(leaveStartDate.trim()) || !/^\d{4}-\d{2}-\d{2}$/.test(leaveEndDate.trim())) {
      Alert.alert('Invalid Date', 'Please enter dates in YYYY-MM-DD format.');
      return;
    }
    if (!leaveReason.trim()) {
      Alert.alert('Reason Required', 'Please enter a brief reason for your leave request.');
      return;
    }
    setIsSubmittingLeave(true);
    try {
      await api.post('/coach-app/v2/leave', {
        startDate: leaveStartDate.trim(),
        endDate: leaveEndDate.trim(),
        type: leaveType,
        reason: leaveReason.trim(),
      });
      await refetchLeaveRequests();
      setShowLeaveModal(false);
      setLeaveReason('');
      Alert.alert('Leave Requested', 'Your leave request has been submitted for admin review.');
    } catch (err: any) {
      Alert.alert('Leave Request Notice', err?.response?.data?.message || err?.message || 'Unable to submit leave request.');
    } finally {
      setIsSubmittingLeave(false);
    }
  };

  const rolling30Days = useMemo(() => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const rawMap: Record<string, { available: boolean; type?: string }> = {};
    const list = Array.isArray(availabilityData)
      ? availabilityData
      : (Array.isArray(availabilityData?.days) ? availabilityData.days : Array.isArray(availabilityData?.dates) ? availabilityData.dates : []);
    list.forEach((item: any) => {
      const dStr = item?.date || item?.localDate || item?.day;
      if (dStr) {
        rawMap[dStr] = {
          available: item?.available === true,
          type: item?.type,
        };
      }
    });
    if (!Array.isArray(availabilityData) && typeof availabilityData === 'object' && availabilityData !== null) {
      Object.keys(availabilityData).forEach((k) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
          const val = availabilityData[k];
          rawMap[k] = {
            available: typeof val === 'boolean' ? val : (val?.available === true),
            type: typeof val === 'object' ? val?.type : undefined,
          };
        }
      });
    }

    const tz = availabilityData?.timeZone || 'Asia/Kolkata';
    const fmtIso = (dt: Date) => {
      try {
        return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(dt);
      } catch {
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const d = String(dt.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
    };

    const now = new Date();
    return Array.from({ length: 30 }, (_, idx) => {
      const d = new Date(now.getTime() + idx * 86400000);
      const iso = fmtIso(d);
      const entry = rawMap[iso];
      return {
        iso,
        isToday: idx === 0,
        dayName: idx === 0 ? 'Today' : days[d.getDay()],
        dateNum: d.getDate(),
        monthName: months[d.getMonth()],
        available: entry ? entry.available : false,
        employmentType: entry?.type || 'TEMPORARY',
      };
    });
  }, [availabilityData]);

  const handleToggleDayAvailability = async (day: { iso: string; isToday: boolean; available: boolean; employmentType: string }) => {
    setAvailabilityConflict(null);
    if (day.isToday) {
      const msg = "Today's availability cannot be changed after the day has started.";
      setAvailabilityConflict(msg);
      Alert.alert('Availability Notice', msg);
      return;
    }
    if (day.employmentType === 'PERMANENT') {
      const msg = 'Availability for permanent months is managed through employment and leave.';
      setAvailabilityConflict(msg);
      Alert.alert('Permanent Schedule', msg);
      return;
    }
    setTogglingDate(day.iso);
    try {
      const nextAvailable = !day.available;
      const dayAny = day as any;
      try {
        await api.put(`/coach-app/v3/availability/${day.iso}`, {
          available: nextAvailable,
          expectedRevision: typeof dayAny.revision === 'number' ? dayAny.revision : 0,
          ranges: nextAvailable
            ? (Array.isArray(dayAny.ranges) && dayAny.ranges.length > 0 ? dayAny.ranges : [{ startTime: '06:00', endTime: '21:00' }])
            : [],
        });
      } catch (errV3: any) {
        if (errV3?.response?.status === 404) {
          await api.put(`/coach-app/v2/availability/${day.iso}`, { available: nextAvailable });
        } else {
          throw errV3;
        }
      }
      await refetchAvailability();
    } catch (err: any) {
      const msg = getFriendlyApiErrorMessage(err, 'Unable to update availability for this date.');
      setAvailabilityConflict(msg);
      Alert.alert('Availability Notice', msg);
    } finally {
      setTogglingDate(null);
    }
  };

  const coachRegisteredSports = useMemo(() => {
    const list: string[] = [];
    const add = (item: any) => {
      const s = cleanSport(item);
      if (s && s.toLowerCase() !== 'sports' && !list.some(existing => existing.toLowerCase() === s.toLowerCase())) {
        list.push(s);
      }
    };
    if (Array.isArray(profileResponse?.sports)) profileResponse.sports.forEach(add);
    if (Array.isArray(profileResponse?.profile?.sports)) profileResponse.profile.sports.forEach(add);
    if (profileResponse?.sport) add(profileResponse.sport);
    if (profileResponse?.profile?.sport) add(profileResponse.profile.sport);
    if (Array.isArray(user?.sports)) user.sports.forEach(add);
    return list;
  }, [profileResponse, user]);

  const availableSports = useMemo(() => {
    if (coachRegisteredSports.length > 0) {
      return coachRegisteredSports;
    }
    const fallback = cleanSport(profileResponse?.sport || (user as any)?.sport || user?.sports?.[0] || 'Tennis');
    return [fallback];
  }, [coachRegisteredSports, profileResponse, user]);

  const coachApprovedIndividualPrice = 
    profileResponse?.individualPrice ?? 
    profileResponse?.profile?.individualPrice ?? 
    profileResponse?.requestedIndividualPrice ?? 
    profileResponse?.profile?.requestedIndividualPrice ??
    profileResponse?.pricePerSession ??
    profileResponse?.price ??
    profileResponse?.fee;

  const coachApprovedGroupPrice = 
    profileResponse?.groupPricePerPerson ?? 
    profileResponse?.profile?.groupPricePerPerson ?? 
    profileResponse?.requestedGroupPricePerPerson ?? 
    profileResponse?.profile?.requestedGroupPricePerPerson;

  const [selectedSport, setSelectedSport] = useState<string>('Tennis');
  const [newTitle, setNewTitle] = useState('');
  const [locationName, setLocationName] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [locationCity, setLocationCity] = useState('');
  const [capacity, setCapacity] = useState('1');
  const [selectedDuration, setSelectedDuration] = useState<number>(60);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const resolvedSlotFee = useMemo(() => {
    const cap = parseInt(capacity, 10) || 1;
    if (cap > 1 && coachApprovedGroupPrice && Number(coachApprovedGroupPrice) > 0) {
      return Number(coachApprovedGroupPrice);
    }
    if (coachApprovedIndividualPrice && Number(coachApprovedIndividualPrice) > 0) {
      return Number(coachApprovedIndividualPrice);
    }
    return 0;
  }, [capacity, coachApprovedGroupPrice, coachApprovedIndividualPrice]);

  useEffect(() => {
    if (coachRegisteredSports.length > 0 && (!selectedSport || selectedSport === 'Tennis')) {
      const primary = coachRegisteredSports[0];
      setSelectedSport(primary);
      if (!newTitle.trim() || newTitle.includes('Coaching')) {
        setNewTitle(`${primary} Coaching`);
      }
    }
  }, [coachRegisteredSports]);
  
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showCalendarModal, setShowCalendarModal] = useState(false);

  const [startTime, setStartTime] = useState(new Date());
  const [showStartTimePicker, setShowStartTimePicker] = useState(false);
  const [endTime, setEndTime] = useState(new Date(new Date().getTime() + 60 * 60 * 1000));
  const [showEndTimePicker, setShowEndTimePicker] = useState(false);

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const parseDateString = (dateStr: string) => {
    const [year, month, day] = dateStr.split('-').map(Number);
    return new Date(year, month - 1, day, 12, 0, 0);
  };

  const formatToDateString = (date: Date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const formatDisplayDates = (start: string, end: string) => {
    if (!start) return 'Select Dates';
    const formatDate = (dateStr: string) => {
      const parts = dateStr.split('-');
      if (parts.length < 3) return dateStr;
      const [, month, day] = parts;
      return `${month}/${day}`;
    };
    if (end && start !== end) {
      return `${formatDate(start)} - ${formatDate(end)}`;
    }
    return formatDate(start);
  };

  const formatTime24 = (d: any): string => {
    if (!d) return '09:00';
    if (typeof d === 'string') {
      if (d.includes(':')) {
        const parts = d.trim().split(' ');
        const timePart = parts[0];
        const ampm = parts[1]?.toUpperCase();
        let [hStr, mStr] = timePart.split(':');
        let h = parseInt(hStr, 10);
        const m = parseInt(mStr, 10) || 0;
        if (ampm === 'PM' && h < 12) h += 12;
        if (ampm === 'AM' && h === 12) h = 0;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      }
      return d;
    }
    if (d instanceof Date || typeof d?.getHours === 'function') {
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      return `${hours}:${minutes}`;
    }
    const dateObj = new Date(d);
    if (!isNaN(dateObj.getTime())) {
      return `${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`;
    }
    return '09:00';
  };

  const TIME_SLOTS = [
    '06:00 AM', '06:30 AM', '07:00 AM', '07:30 AM',
    '08:00 AM', '08:30 AM', '09:00 AM', '09:30 AM',
    '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
    '12:00 PM', '12:30 PM', '01:00 PM', '01:30 PM',
    '02:00 PM', '02:30 PM', '03:00 PM', '03:30 PM',
    '04:00 PM', '04:30 PM', '05:00 PM', '05:30 PM',
    '06:00 PM', '06:30 PM', '07:00 PM', '07:30 PM',
    '08:00 PM', '08:30 PM', '09:00 PM', '09:30 PM',
    '10:00 PM'
  ];

  const parseTimeStringToDate = (tStr: string): Date => {
    const [t, mod] = tStr.split(' ');
    let [h, m] = t.split(':').map(Number);
    if (mod === 'PM' && h < 12) h += 12;
    if (mod === 'AM' && h === 12) h = 0;
    const d = new Date();
    d.setHours(h, m, 0, 0);
    return d;
  };

  const formatTime12Display = (date: Date): string => {
    let h = date.getHours();
    const m = String(date.getMinutes()).padStart(2, '0');
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${m} ${ampm}`;
  };

  const isTimeInPastForSelectedDate = (tStr: string): boolean => {
    if (!startDate) return false;
    const todayStr = formatToDateString(new Date());
    if (startDate !== todayStr) return false;

    const timeDate = parseTimeStringToDate(tStr);
    const now = new Date();
    return (
      timeDate.getHours() < now.getHours() ||
      (timeDate.getHours() === now.getHours() && timeDate.getMinutes() <= now.getMinutes())
    );
  };

  const handleSelectStartTime = (timeStr: string) => {
    if (isTimeInPastForSelectedDate(timeStr)) {
      Alert.alert(
        'Time Has Passed',
        'This time has already passed today. Please select an upcoming start time.'
      );
      return;
    }
    const newStart = parseTimeStringToDate(timeStr);
    setStartTime(newStart);
    const effectiveDuration = Math.min(selectedDuration, 120);
    const newEnd = new Date(newStart.getTime() + effectiveDuration * 60 * 1000);
    setEndTime(newEnd);
    if (formErrors.times) {
      setFormErrors(prev => {
        const next = { ...prev };
        delete next.times;
        return next;
      });
    }
  };

  const handleSelectDuration = (durationMins: number) => {
    if (durationMins > 120) {
      setFormErrors(prev => ({
        ...prev,
        times: "You can't create a slot exceeding 2 hours duration."
      }));
      Alert.alert(
        'Duration Limit Exceeded',
        "You can't create a slot exceeding 2 hours duration. Maximum allowed slot duration is 2 hours (120 mins)."
      );
      return;
    }

    setSelectedDuration(durationMins);
    const newEnd = new Date(startTime.getTime() + durationMins * 60 * 1000);
    setEndTime(newEnd);
    if (formErrors.times) {
      setFormErrors(prev => {
        const next = { ...prev };
        delete next.times;
        return next;
      });
    }
  };

  const handleSelectEndTime = (timeStr: string) => {
    const newEnd = parseTimeStringToDate(timeStr);
    const startMs = startTime.getTime();
    const endMs = newEnd.getTime();
    const diffMins = Math.round((endMs - startMs) / (60 * 1000));

    if (diffMins > 120) {
      setFormErrors(prev => ({
        ...prev,
        times: "You can't create a slot exceeding 2 hours duration."
      }));
      Alert.alert(
        'Duration Limit Exceeded',
        "You can't create a slot exceeding 2 hours duration. Please select a time slot within 2 hours of start time."
      );
      return;
    }

    if (diffMins <= 0) {
      setFormErrors(prev => ({
        ...prev,
        times: 'End time must be after start time'
      }));
      return;
    }

    setEndTime(newEnd);
    setSelectedDuration(diffMins);
    if (formErrors.times) {
      setFormErrors(prev => {
        const next = { ...prev };
        delete next.times;
        return next;
      });
    }
  };

  const availableCalendarDates = useMemo(
    () => rolling30Days.filter((d) => d.available).map((d) => d.iso),
    [rolling30Days]
  );

  const getMarkedDates = () => {
    let marked: any = {};
    if (startDate) {
      marked[startDate] = { startingDay: true, color: '#F58220', textColor: 'white' };
    }
    if (endDate) {
      marked[endDate] = { endingDay: true, color: '#F58220', textColor: 'white' };
      
      if (startDate && endDate) {
        let curr = parseDateString(startDate);
        curr.setDate(curr.getDate() + 1);
        const end = parseDateString(endDate);
        while (curr < end) {
          marked[formatToDateString(curr)] = { color: '#F5E6D3', textColor: '#0F2C59' };
          curr.setDate(curr.getDate() + 1);
        }
      }
    }
    return marked;
  };

  const onDayPress = (day: any) => {
    let nextStart = '';
    let nextEnd = '';
    if (!startDate || (startDate && endDate)) {
      nextStart = day.dateString;
      nextEnd = '';
      setStartDate(nextStart);
      setEndDate(nextEnd);
    } else if (startDate && !endDate) {
      const start = parseDateString(startDate);
      const current = parseDateString(day.dateString);
      if (current < start) {
        nextStart = day.dateString;
        nextEnd = startDate;
      } else if (current > start) {
        nextStart = startDate;
        nextEnd = day.dateString;
      } else {
        nextStart = startDate;
        nextEnd = '';
      }
      setStartDate(nextStart);
      setEndDate(nextEnd);
    }

    // If today is selected as start date, ensure startTime is automatically moved to an upcoming time
    const todayStr = formatToDateString(new Date());
    if (nextStart === todayStr) {
      const now = new Date();
      if (
        startTime.getHours() < now.getHours() ||
        (startTime.getHours() === now.getHours() && startTime.getMinutes() <= now.getMinutes())
      ) {
        const nextUpcoming = TIME_SLOTS.find(tStr => {
          const d = parseTimeStringToDate(tStr);
          return d.getHours() > now.getHours() || (d.getHours() === now.getHours() && d.getMinutes() > now.getMinutes());
        });
        if (nextUpcoming) {
          const newStart = parseTimeStringToDate(nextUpcoming);
          setStartTime(newStart);
          setEndTime(new Date(newStart.getTime() + selectedDuration * 60 * 1000));
        }
      }
    }
  };

  const createSlotMutation = useMutation({
    mutationFn: async (payload: {
      editingId: string | null;
      title: string;
      sport: string;
      locationName: string;
      locationCity: string;
      locationAddress: string;
      capacity: string;
      price?: string;
      startDate: string;
      endDate: string;
      startTime: any;
      endTime: any;
    }) => {
      const sport = cleanSport(payload.sport) || coachRegisteredSports[0] || 'Tennis';
      const cap = parseInt(payload.capacity, 10) || 1;
      const parsedPrice = payload.price && !isNaN(Number(payload.price)) ? Number(payload.price) : undefined;
      const isSingleSlot = !payload.endDate || payload.startDate === payload.endDate;
      const start24 = formatTime24(payload.startTime);
      const end24 = formatTime24(payload.endTime);

      // Use the v3 Direct Coaching availability endpoint for both new slots and editing v3avail slots
      // (uses the Coach's approved Base Location automatically without legacy /coach-app/locations).
      const isEditingV3 = Boolean(payload.editingId && String(payload.editingId).startsWith('v3avail:'));
      if (!payload.editingId || isEditingV3) {
        const datesToUpdate: string[] = [];
        const startDt = new Date(`${payload.startDate}T00:00:00`);
        const endDt = new Date(`${(payload.endDate || payload.startDate)}T00:00:00`);
        if (!isNaN(startDt.getTime()) && !isNaN(endDt.getTime()) && endDt >= startDt) {
          const cur = new Date(startDt);
          while (cur <= endDt && datesToUpdate.length < 31) {
            const y = cur.getFullYear();
            const m = String(cur.getMonth() + 1).padStart(2, '0');
            const d = String(cur.getDate()).padStart(2, '0');
            datesToUpdate.push(`${y}-${m}-${d}`);
            cur.setDate(cur.getDate() + 1);
          }
        } else if (payload.startDate) {
          datesToUpdate.push(payload.startDate);
        }

        let freshAvail: any = availabilityData;
        try {
          const freshRes = await api.get('/coach-app/v3/availability');
          freshAvail = freshRes.data?.data || freshRes.data || {};
        } catch (err: any) {
          if (err?.response?.status && err?.response?.status !== 404) {
            throw err;
          }
        }

        const dayMap: Record<string, { revision?: number; ranges?: Array<{ startTime: string; endTime: string }> }> = {};
        const list = Array.isArray(freshAvail)
          ? freshAvail
          : Array.isArray(freshAvail?.days)
            ? freshAvail.days
            : Array.isArray(freshAvail?.dates)
              ? freshAvail.dates
              : [];
        list.forEach((item: any) => {
          const dStr = item?.date || item?.localDate || item?.day;
          if (dStr) {
            dayMap[dStr] = {
              revision: typeof item?.revision === 'number' ? item.revision : 0,
              ranges: Array.isArray(item?.ranges) ? item.ranges : [],
            };
          }
        });
        if (!Array.isArray(freshAvail) && typeof freshAvail === 'object' && freshAvail !== null) {
          Object.keys(freshAvail).forEach((k) => {
            if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof freshAvail[k] === 'object' && freshAvail[k] !== null) {
              dayMap[k] = {
                revision: typeof freshAvail[k]?.revision === 'number' ? freshAvail[k].revision : 0,
                ranges: Array.isArray(freshAvail[k]?.ranges) ? freshAvail[k].ranges : [],
              };
            }
          });
        }

        // If editing an existing v3avail slot, remove the old range across its date span first
        if (isEditingV3 && payload.editingId) {
          const parts = String(payload.editingId).split(':');
          const oldStartDate = parts[1];
          const oldEndDate = parts.length >= 5 ? parts[2] : parts[1];
          const oldStart = parts.length >= 5 ? parts[3] : parts[2];
          const oldEnd = parts.length >= 5 ? parts[4] : parts[3];
          if (oldStartDate && oldStart && oldEnd) {
            const oldDates: string[] = [];
            const sDt = new Date(`${oldStartDate}T00:00:00`);
            const eDt = new Date(`${(oldEndDate || oldStartDate)}T00:00:00`);
            const cDt = new Date(sDt);
            while (!isNaN(cDt.getTime()) && cDt <= eDt && oldDates.length < 31) {
              oldDates.push(`${cDt.getFullYear()}-${String(cDt.getMonth() + 1).padStart(2, '0')}-${String(cDt.getDate()).padStart(2, '0')}`);
              cDt.setDate(cDt.getDate() + 1);
            }
            for (const oldDate of oldDates) {
              const oldDay = dayMap[oldDate] || { revision: 0, ranges: [] };
              const filteredOldRanges = (oldDay.ranges || []).filter(
                (r) => !(r?.startTime === oldStart && r?.endTime === oldEnd)
              );
              if (!datesToUpdate.includes(oldDate)) {
                const resOld = await api.put(`/coach-app/v3/availability/${oldDate}`, {
                  available: filteredOldRanges.length > 0,
                  expectedRevision: typeof oldDay.revision === 'number' ? oldDay.revision : 0,
                  ranges: filteredOldRanges,
                });
                dayMap[oldDate] = {
                  revision: typeof resOld.data?.data?.revision === 'number' ? resOld.data.data.revision : (oldDay.revision || 0) + 1,
                  ranges: filteredOldRanges,
                };
              } else {
                dayMap[oldDate] = { ...oldDay, ranges: filteredOldRanges };
              }
            }
          }
        }

        let lastRes: any = null;
        for (const dateIso of datesToUpdate) {
          const existingDay = dayMap[dateIso] || { revision: 0, ranges: [] };
          const existingRanges = Array.isArray(existingDay.ranges) ? existingDay.ranges : [];
          const alreadyHasRange = existingRanges.some(
            (r) => r?.startTime === start24 && r?.endTime === end24
          );
          const nextRanges = alreadyHasRange
            ? existingRanges
            : [...existingRanges, { startTime: start24, endTime: end24 }];

          const res = await api.put(`/coach-app/v3/availability/${dateIso}`, {
            available: true,
            expectedRevision: typeof existingDay.revision === 'number' ? existingDay.revision : 0,
            ranges: nextRanges,
          });
          lastRes = res.data;
        }
        return lastRes;
      }

      throw new Error('This legacy schedule cannot be edited in-place. Please delete it or create a new availability window.');
    },
    onSuccess: () => {
      refetchSchedules();
      refetchAvailability();
      queryClient.invalidateQueries({ queryKey: ['coachRollingAvailability'] });
      queryClient.invalidateQueries({ queryKey: ['coachSchedules'] });
      queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
      queryClient.invalidateQueries({ queryKey: ['coachSlots'] });
      queryClient.invalidateQueries({ queryKey: ['coachLocations'] });
      queryClient.invalidateQueries({ queryKey: ['slots'] });
      queryClient.invalidateQueries({ queryKey: ['coachDashboard'] });
      queryClient.invalidateQueries({ queryKey: ['segmentedSessions'] });
      setIsModalVisible(false);
      setEditingSlotId(null);
      setNewTitle('');
      setStartDate('');
      setEndDate('');
      setLocationName('');
      setLocationAddress('');
      setLocationCity('');
      setCapacity('1');
      setFormErrors({});
      setSubmitError(null);
      Alert.alert('Success', 'Availability slot saved successfully!');
    },
    onError: (error: any) => {
      let serverMessage = '';
      if (error?.response?.data) {
        const data = error.response.data;
        if (typeof data.message === 'string') {
          serverMessage = data.message;
        } else if (Array.isArray(data.message) && typeof data.message[0] === 'string') {
          serverMessage = data.message[0];
        } else if (typeof data.error === 'string') {
          serverMessage = data.error;
        } else if (typeof data.error?.message === 'string') {
          serverMessage = data.error.message;
        }
      }
      if (!serverMessage) {
        serverMessage = error?.message || 'Failed to save slot';
      }

      const lowerMsg = String(serverMessage).toLowerCase();
      const errCode = String(error?.response?.data?.code || error?.response?.data?.error?.code || '').toUpperCase();
      const status = error?.response?.status;

      if (errCode === 'BASE_CHANGE_PENDING' || lowerMsg.includes('base_change_pending')) {
        refetchAvailability();
        queryClient.invalidateQueries({ queryKey: ['coachBaseLocation'] });
        setSubmitError('A base location change is pending admin review. Current availability has been refreshed.');
        return;
      }
      if (errCode === 'AVAILABILITY_REVISION_CONFLICT' || lowerMsg.includes('revision_conflict')) {
        refetchAvailability();
        setSubmitError('Availability changed on the server and has been refreshed. Please submit again.');
        return;
      }
      if (errCode === 'AVAILABILITY_COMMITMENT_CONFLICT' || lowerMsg.includes('commitment_conflict')) {
        refetchAvailability();
        setFormErrors(prev => ({ ...prev, times: 'Retain the time range covering your existing booked session.' }));
        setSubmitError('You have an existing booked commitment on this day. Please retain the range covering that session.');
        return;
      }

      const isPastError = lowerMsg.includes('past') || lowerMsg.includes('earlier') || lowerMsg.includes('before') || lowerMsg.includes('expired');
      const isConflict = status === 409 || 
                         (status === 400 && (lowerMsg.includes('conflict') || lowerMsg.includes('already') || lowerMsg.includes('overlap') || lowerMsg.includes('duplicate')));

      if (isPastError) {
        setFormErrors(prev => ({
          ...prev,
          times: "Start time cannot be in the past for today's date. Please select an upcoming time."
        }));
        setSubmitError(serverMessage);
      } else if (isConflict) {
        setFormErrors(prev => ({
          ...prev,
          dates: "A slot already exists at this date and time.",
          times: "Please choose a different date or time."
        }));
        setSubmitError(serverMessage || "A slot already exists at this date and time.");
      } else {
        setSubmitError(serverMessage);
      }
    }
  });

  const { data: fetchedSchedules, isLoading: isSchedulesLoading, refetch: refetchSchedules } = useQuery({
    queryKey: ['coachSchedules'],
    queryFn: async () => {
      try {
        const res = await api.get('/coach-app/schedules?status=active');
        return res.data?.data || res.data || [];
      } catch {
        return [];
      }
    }
  });

  const deleteSlotMutation = useMutation({
    mutationFn: async (id: string) => {
      if (id.startsWith('v3avail:')) {
        const parts = id.split(':');
        const startIso = parts[1];
        const endIso = parts.length >= 5 ? parts[2] : parts[1];
        const rangeStart = parts.length >= 5 ? parts[3] : parts[2];
        const rangeEnd = parts.length >= 5 ? parts[4] : parts[3];
        if (startIso) {
          const datesToClear: string[] = [];
          const sDt = new Date(`${startIso}T00:00:00`);
          const eDt = new Date(`${(endIso || startIso)}T00:00:00`);
          const cDt = new Date(sDt);
          while (!isNaN(cDt.getTime()) && cDt <= eDt && datesToClear.length < 31) {
            datesToClear.push(`${cDt.getFullYear()}-${String(cDt.getMonth() + 1).padStart(2, '0')}-${String(cDt.getDate()).padStart(2, '0')}`);
            cDt.setDate(cDt.getDate() + 1);
          }

          let freshData: any = {};
          try {
            const freshRes = await api.get('/coach-app/v3/availability');
            freshData = freshRes.data?.data || freshRes.data || {};
          } catch (_) {}

          const list = Array.isArray(freshData)
            ? freshData
            : Array.isArray(freshData?.days)
              ? freshData.days
              : Array.isArray(freshData?.dates)
                ? freshData.dates
                : [];

          const todayIso = formatToDateString(new Date());
          let updatedCount = 0;
          let lastErr: any = null;
          for (const dateIso of datesToClear) {
            const dayEntry = list.find((d: any) => (d?.date || d?.localDate || d?.day) === dateIso)
              || (!Array.isArray(freshData) && typeof freshData === 'object' ? freshData[dateIso] : null);
            const currentRevision = (dayEntry && typeof dayEntry.revision === 'number') ? dayEntry.revision : 0;
            const currentRanges: Array<{ startTime: string; endTime: string }> =
              (dayEntry && Array.isArray(dayEntry.ranges)) ? dayEntry.ranges : [];

            const nextRanges = currentRanges.filter(
              (r) => !(r?.startTime === rangeStart && r?.endTime === rangeEnd)
            );
            try {
              await api.put(`/coach-app/v3/availability/${dateIso}`, {
                available: nextRanges.length > 0,
                expectedRevision: currentRevision,
                ranges: nextRanges,
              });
              updatedCount += 1;
            } catch (putErr: any) {
              if (dateIso === todayIso && datesToClear.length > 1) {
                // Backend protects today's started schedule; continue clearing future dates
                lastErr = putErr;
                continue;
              }
              throw putErr;
            }
          }
          if (updatedCount === 0 && lastErr) {
            throw lastErr;
          }
          return { success: true };
        }
      }

      let deleted = false;
      let lastErr: any = null;

      // 1. Try deleting via schedules endpoint
      try {
        const response = await api.delete(`/coach-app/schedules/${id}`);
        if (response?.status === 200 || response?.status === 204 || response?.data?.success !== false) {
          deleted = true;
        }
      } catch (err: any) {
        lastErr = err;
      }

      // 2. Try deleting via sessions endpoint
      try {
        const res2 = await api.delete(`/coach-app/sessions/${id}`);
        if (res2?.status === 200 || res2?.status === 204 || res2?.data?.success !== false) {
          deleted = true;
        }
      } catch (err2: any) {
        if (!deleted) lastErr = err2;
      }

      // 3. Try deleting via slots endpoint
      try {
        const res3 = await api.delete(`/coach-app/slots/${id}`);
        if (res3?.status === 200 || res3?.status === 204 || res3?.data?.success !== false) {
          deleted = true;
        }
      } catch (err3: any) {
        if (!deleted) lastErr = err3;
      }

      if (!deleted && lastErr) {
        throw lastErr;
      }
      return { success: true };
    },
    onSuccess: () => {
      refetchSchedules();
      refetchAvailability();
      queryClient.invalidateQueries({ queryKey: ['coachRollingAvailability'] });
      queryClient.invalidateQueries({ queryKey: ['coachSchedules'] });
      queryClient.invalidateQueries({ queryKey: ['coachSessions'] });
      queryClient.invalidateQueries({ queryKey: ['coachSlots'] });
      queryClient.invalidateQueries({ queryKey: ['coachLocations'] });
      queryClient.invalidateQueries({ queryKey: ['slots'] });
      queryClient.invalidateQueries({ queryKey: ['coachDashboard'] });
      queryClient.invalidateQueries({ queryKey: ['segmentedSessions'] });
      setDeleteError(null);
      Alert.alert('Success', 'Slot deleted successfully');
    },
    onError: (error: any) => {
      const msg = error?.response?.data?.message || error?.message || '';
      const lower = msg.toLowerCase();
      let friendlyMsg = msg || 'Failed to delete slot';
      if (lower.includes('booked') || lower.includes('booking') || lower.includes('participant') || lower.includes('attendee')) {
        friendlyMsg = 'This slot cannot be deleted because it already has confirmed client bookings. To cancel, please manage the booking from Session Details.';
      }
      setDeleteError(friendlyMsg);
      Alert.alert('Cannot Delete Slot', friendlyMsg);
    }
  });

  const mapBackendScheduleToSlot = (sched: any): Slot => {
    const formatTime12 = (timeStr: any) => {
      if (!timeStr || typeof timeStr !== 'string') return '';
      const [hStr, mStr] = timeStr.split(':');
      const h = parseInt(hStr, 10);
      if (isNaN(h)) return timeStr;
      const ampm = h >= 12 ? 'PM' : 'AM';
      const displayHour = h % 12 || 12;
      return `${String(displayHour).padStart(2, '0')}:${mStr || '00'} ${ampm}`;
    };

    const start12 = formatTime12(sched?.startTime);
    const end12 = formatTime12(sched?.endTime);
    const timeDisplay = start12 && end12 ? `${start12} - ${end12}` : (start12 || sched?.startTime || '');

    let durationStr = '1 Hr';
    if (typeof sched?.startTime === 'string' && typeof sched?.endTime === 'string') {
      const [sh, sm] = sched.startTime.split(':').map(Number);
      const [eh, em] = sched.endTime.split(':').map(Number);
      if (!isNaN(sh) && !isNaN(eh)) {
        const diffHrs = (eh + (em || 0)/60) - (sh + (sm || 0)/60);
        const resolvedHrs = diffHrs < 0 ? diffHrs + 24 : diffHrs;
        durationStr = `${Math.round(resolvedHrs * 10) / 10} Hr${resolvedHrs > 1 ? 's' : ''}`;
      }
    }

    let dateDisplay = sched?.startDate || '';
    if (sched?.startDate && sched?.endDate && sched.startDate !== sched.endDate) {
      dateDisplay = `${sched.startDate} - ${sched.endDate}`;
    }

    const startTimeObj = parseTimeAndDateToDateObject(sched?.startDate, sched?.startTime);
    const endTimeObj = parseTimeAndDateToDateObject(sched?.startDate, sched?.endTime);

    const loc = (sched?.location && typeof sched.location === 'object') ? sched.location : 
                ((sched?.locationId && typeof sched.locationId === 'object') ? sched.locationId : null);

    const titleLower = String(sched?.title || '').toLowerCase();
    const matchedTitleSport =
      ['badminton', 'cricket', 'tennis', 'football', 'pickleball', 'swimming', 'basketball', 'yoga', 'fitness', 'kabaddi']
        .find((sp) => titleLower.includes(sp));
    const slotSport = cleanSport(
      sched?.sport ||
      sched?.sportName ||
      (matchedTitleSport ? matchedTitleSport.charAt(0).toUpperCase() + matchedTitleSport.slice(1) : null) ||
      coachRegisteredSports[0] ||
      'Tennis'
    );

    return {
      id: sched?._id || sched?.id || Math.random().toString(),
      title: sched?.title || `${slotSport} Coaching`,
      type: `Capacity: ${sched?.capacity || 1} Person${(sched?.capacity || 1) > 1 ? 's' : ''}`,
      date: dateDisplay,
      time: timeDisplay,
      duration: durationStr,
      sport: slotSport,
      raw: {
        startDateStr: sched?.startDate || '',
        endDateStr: sched?.endDate || '',
        startTimeIso: startTimeObj.toISOString(),
        endTimeIso: endTimeObj.toISOString(),
        locationName: loc?.name || sched?.locationName || '',
        locationAddress: loc?.address || sched?.locationAddress || '',
        locationCity: loc?.city || sched?.locationCity || '',
        capacity: sched?.capacity ? sched.capacity.toString() : '1',
        sport: slotSport
      }
    };
  };

  const legacySlotsList = Array.isArray(fetchedSchedules) ? fetchedSchedules.map(mapBackendScheduleToSlot) : [];

  const v3ExplicitRangeSlots = useMemo(() => {
    const rawEntries: Array<{ dateIso: string; startTime: string; endTime: string }> = [];
    const list = Array.isArray(availabilityData)
      ? availabilityData
      : Array.isArray(availabilityData?.days)
        ? availabilityData.days
        : Array.isArray(availabilityData?.dates)
          ? availabilityData.dates
          : [];

    const collectDay = (dateIso: string, entry: any) => {
      if (!dateIso || !entry || entry.available !== true || !Array.isArray(entry.ranges) || entry.ranges.length === 0) return;
      entry.ranges.forEach((r: any) => {
        if (r?.startTime && r?.endTime) {
          rawEntries.push({ dateIso, startTime: r.startTime, endTime: r.endTime });
        }
      });
    };

    list.forEach((item: any) => {
      const dStr = item?.date || item?.localDate || item?.day;
      if (dStr) collectDay(dStr, item);
    });
    if (!Array.isArray(availabilityData) && typeof availabilityData === 'object' && availabilityData !== null) {
      Object.keys(availabilityData).forEach((k) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k)) collectDay(k, availabilityData[k]);
      });
    }

    // Group consecutive dates sharing the same (startTime, endTime) into a single clean card
    rawEntries.sort((a, b) =>
      a.startTime !== b.startTime
        ? a.startTime.localeCompare(b.startTime)
        : a.endTime !== b.endTime
          ? a.endTime.localeCompare(b.endTime)
          : a.dateIso.localeCompare(b.dateIso)
    );

    const grouped: Array<{ startDate: string; endDate: string; startTime: string; endTime: string }> = [];
    for (const cur of rawEntries) {
      const last = grouped[grouped.length - 1];
      if (last && last.startTime === cur.startTime && last.endTime === cur.endTime) {
        const prevDt = new Date(`${last.endDate}T00:00:00`);
        prevDt.setDate(prevDt.getDate() + 1);
        const expectedNext = `${prevDt.getFullYear()}-${String(prevDt.getMonth() + 1).padStart(2, '0')}-${String(prevDt.getDate()).padStart(2, '0')}`;
        if (cur.dateIso === expectedNext || cur.dateIso === last.endDate) {
          last.endDate = cur.dateIso;
          continue;
        }
      }
      grouped.push({
        startDate: cur.dateIso,
        endDate: cur.dateIso,
        startTime: cur.startTime,
        endTime: cur.endTime,
      });
    }

    grouped.sort((a, b) => a.startDate.localeCompare(b.startDate));

    return grouped.map((g) => {
      const startObj = parseTimeAndDateToDateObject(g.startDate, g.startTime);
      const endObj = parseTimeAndDateToDateObject(g.startDate, g.endTime);
      const diffHrs = Math.max(0.5, (endObj.getTime() - startObj.getTime()) / (1000 * 60 * 60));
      const sportLabel = coachRegisteredSports[0] || 'Coaching';
      return {
        id: `v3avail:${g.startDate}:${g.endDate}:${g.startTime}:${g.endTime}`,
        title: `${sportLabel} Availability`,
        type: 'Available Window',
        sport: sportLabel,
        location: 'Approved Base Area (5 km)',
        city: '',
        address: '',
        date: g.startDate === g.endDate ? g.startDate : `${g.startDate} → ${g.endDate}`,
        endDate: g.endDate,
        rawStartTime: g.startTime,
        rawEndTime: g.endTime,
        time: `${formatTime12Display(parseTimeStringToDate(g.startTime))} - ${formatTime12Display(parseTimeStringToDate(g.endTime))}`,
        duration: `${Math.round(diffHrs * 10) / 10} Hr${diffHrs > 1 ? 's' : ''}`,
        capacity: 1,
        booked: 0,
        status: 'available',
        isV3Range: true,
        raw: {
          startDateStr: g.startDate,
          endDateStr: g.endDate === g.startDate ? '' : g.endDate,
          startTimeIso: startObj.toISOString(),
          endTimeIso: endObj.toISOString(),
          locationName: 'Approved Base Area',
          locationAddress: '',
          locationCity: '',
          capacity: '1',
          sport: sportLabel,
        },
      };
    });
  }, [availabilityData, coachRegisteredSports]);

  // Use v3 Direct Coaching availability when available so legacy test schedules never appear as phantom slots
  const hasV3AvailabilityObj = availabilityData && typeof availabilityData === 'object' && Object.keys(availabilityData).length > 0;
  const slotsList = useMemo(
    () => (hasV3AvailabilityObj ? v3ExplicitRangeSlots : legacySlotsList),
    [hasV3AvailabilityObj, v3ExplicitRangeSlots, legacySlotsList]
  );

  const existingSlotsForSelectedDate = useMemo(() => {
    if (!startDate) return [];
    return slotsList.filter(s => {
      if (editingSlotId && String(s.id) === String(editingSlotId)) return false;
      const raw = s.raw;
      if (!raw?.startDateStr) return false;
      if (raw.endDateStr && raw.endDateStr !== raw.startDateStr) {
        return startDate >= raw.startDateStr && startDate <= raw.endDateStr;
      }
      return raw.startDateStr === startDate;
    });
  }, [startDate, slotsList, editingSlotId]);

  const availableEndSlots = useMemo(() => {
    const startMins = startTime.getHours() * 60 + startTime.getMinutes();
    return TIME_SLOTS.filter(tStr => {
      const d = parseTimeStringToDate(tStr);
      const endMins = d.getHours() * 60 + d.getMinutes();
      const diff = endMins - startMins;
      return diff > 0 && diff <= 120;
    });
  }, [startTime]);

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!startDate) errs.dates = 'Date selection is required';

    const sTime = startTime instanceof Date ? startTime : new Date(startTime);
    const eTime = endTime instanceof Date ? endTime : new Date(endTime);
    if (!isNaN(sTime.getTime()) && !isNaN(eTime.getTime())) {
      const diffMs = eTime.getTime() - sTime.getTime();
      const diffMins = Math.round(diffMs / (60 * 1000));
      if (diffMs <= 0) {
        errs.times = 'End time must be after start time';
      } else if (diffMins > 120) {
        errs.times = "You can't create a slot exceeding 2 hours duration.";
      }
    }

    const todayStr = formatToDateString(new Date());
    const effectiveEnd = endDate || startDate;
    if (!editingSlotId) {
      if (startDate === todayStr) {
        const now = new Date();
        if (
          sTime.getHours() < now.getHours() ||
          (sTime.getHours() === now.getHours() && sTime.getMinutes() <= now.getMinutes())
        ) {
          errs.times = "Cannot create a slot for an old or past time today. Please choose an upcoming start time.";
        }
      } else if (startDate && startDate < todayStr) {
        errs.dates = "Cannot create slots for past dates.";
      }
    } else if (effectiveEnd && effectiveEnd < todayStr) {
      errs.dates = "Cannot edit a slot that has already ended in the past.";
    }

    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateField = (field: string, val: string | undefined | null) => {
    const cleanVal = String(val || '').trim();
    let err = '';
    if (field === 'title' && !cleanVal) err = 'Title is required';
    if (field === 'locationName' && !cleanVal) err = 'Location name is required';
    if (field === 'locationCity' && !cleanVal) err = 'City is required';
    if (field === 'locationAddress' && !cleanVal) err = 'Address is required';

    setFormErrors(prev => {
      const next = { ...prev };
      if (err) {
        next[field] = err;
      } else {
        delete next[field];
      }
      return next;
    });
  };

  const handleSaveSlot = () => {
    if (!validate()) {
      const sTime = startTime instanceof Date ? startTime : new Date(startTime);
      const eTime = endTime instanceof Date ? endTime : new Date(endTime);
      const diffMins = Math.round((eTime.getTime() - sTime.getTime()) / (60 * 1000));
      if (diffMins > 120) {
        Alert.alert('Duration Limit', "You can't create a slot exceeding 2 hours duration. Please select a duration of 2 hours or less.");
      }
      return;
    }
    const finalSport = cleanSport(selectedSport) || coachRegisteredSports[0] || 'Tennis';
    createSlotMutation.mutate({
      editingId: editingSlotId,
      title: String(newTitle || '').trim() || `${finalSport} Coaching`,
      sport: finalSport,
      locationName,
      locationCity,
      locationAddress,
      capacity,
      price: resolvedSlotFee > 0 ? String(resolvedSlotFee) : undefined,
      startDate,
      endDate,
      startTime,
      endTime
    });
  };

  const handleEditSlot = (slot: Slot) => {
    setEditingSlotId(slot.id);
    setNewTitle(slot.title);
    if (slot.sport) {
      setSelectedSport(slot.sport);
    }
    setSubmitError(null);
    if (slot.raw) {
      setStartDate(slot.raw.startDateStr);
      setEndDate(slot.raw.endDateStr);
      setLocationName(slot.raw.locationName || '');
      setLocationAddress(slot.raw.locationAddress || '');
      setLocationCity(slot.raw.locationCity || '');
      setCapacity(slot.raw.capacity === '2' ? '2' : '1');
      if (slot.raw.sport) {
        setSelectedSport(slot.raw.sport);
      }
      
      const sObj = new Date(slot.raw.startTimeIso);
      const eObj = new Date(slot.raw.endTimeIso);
      setStartTime(sObj);
      setEndTime(eObj);
      const diffMins = Math.round((eObj.getTime() - sObj.getTime()) / (60 * 1000));
      if (diffMins > 0) {
        setSelectedDuration(diffMins);
      }
    } else {
      setStartDate('');
      setEndDate('');
      setStartTime(new Date());
      setEndTime(new Date(new Date().getTime() + 60 * 60 * 1000));
      setLocationName('');
      setLocationAddress('');
      setLocationCity('');
      setCapacity('1');
    }
    setFormErrors({});
    setIsModalVisible(true);
  };

  const handleOpenAddSlot = () => {
    setEditingSlotId(null);
    const initialSport = coachRegisteredSports[0] || cleanSport(selectedSport) || 'Tennis';
    setSelectedSport(initialSport);
    setNewTitle(`${initialSport} Coaching`);
    setStartDate('');
    setEndDate('');

    const existingLocs = extractLocationsArray(locationsResponse);
    if (existingLocs.length > 0) {
      const primaryLoc = existingLocs[0];
      setLocationName(primaryLoc.name || '');
      setLocationCity(primaryLoc.city || '');
      setLocationAddress(primaryLoc.address || '');
    } else {
      setLocationName('');
      setLocationAddress('');
      setLocationCity('');
    }

    const now = new Date();
    let defaultStartSlot = TIME_SLOTS.find(tStr => {
      const d = parseTimeStringToDate(tStr);
      return d.getHours() > now.getHours() || (d.getHours() === now.getHours() && d.getMinutes() > now.getMinutes());
    });
    if (!defaultStartSlot) {
      defaultStartSlot = '09:00 AM';
    }
    const defaultStart = parseTimeStringToDate(defaultStartSlot);
    const defaultEnd = new Date(defaultStart.getTime() + 60 * 60 * 1000);
    setStartTime(defaultStart);
    setEndTime(defaultEnd);
    setSelectedDuration(60);

    setCapacity('1');
    setFormErrors({});
    setSubmitError(null);
    setIsModalVisible(true);
  };

  const [slotToDelete, setSlotToDelete] = useState<string | null>(null);

  const handleDeleteSlot = (id: string) => {
    setSlotToDelete(id);
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScrollView className="flex-1 px-6 pt-4" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 110, 130) }}>
        <View className="flex-row justify-between items-center mb-6">
          <Typography variant="h2" color="secondary" className="font-outfit-bold">
            My Schedule
          </Typography>
          <TouchableOpacity 
            onPress={handleOpenAddSlot}
            activeOpacity={0.8}
            className="bg-primary px-4 py-2 rounded-full flex-row items-center shadow-sm"
          >
            <Ionicons name="add" size={16} color="white" />
            <Typography variant="subtitle2" color="white" weight="bold" className="ml-1 font-outfit-bold">Add Slot</Typography>
          </TouchableOpacity>
        </View>

        <Typography variant="body1" color="muted" className="mb-4 font-outfit">
          Manage your coaching availability and schedule slots
        </Typography>

        {/* Leave Requests Card (for Permanent Coaches / Leave Tracking) */}
        <View className="bg-white rounded-2xl p-4 mb-5 border border-gray-100 shadow-sm">
          <View className="flex-row items-center justify-between mb-2">
            <View className="flex-row items-center">
              <Ionicons name="briefcase-outline" size={18} color="#0F2C59" />
              <Typography variant="subtitle2" color="secondary" weight="bold" className="font-outfit-bold text-[14px] ml-1.5">
                Leave Requests
              </Typography>
            </View>
            <TouchableOpacity
              onPress={() => setShowLeaveModal(true)}
              className="bg-[#FFF0E6] px-3 py-1.5 rounded-full flex-row items-center"
            >
              <Ionicons name="add" size={14} color="#FF5100" />
              <Typography variant="caption" weight="bold" className="font-outfit-bold text-[11px] ml-0.5" style={{ color: '#FF5100' }}>
                Request Leave
              </Typography>
            </TouchableOpacity>
          </View>

          {Array.isArray(leaveRequestsData) && leaveRequestsData.length > 0 ? (
            <View className="gap-2 mt-1">
              {leaveRequestsData.slice(0, 3).map((lv: any, idx: number) => {
                const st = String(lv.status || 'PENDING').toUpperCase();
                const badgeColor = st === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : st === 'REJECTED' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800';
                return (
                  <View key={lv._id || lv.id || idx} className="bg-[#F8FAFC] rounded-xl p-2.5 border border-gray-100 flex-row items-center justify-between">
                    <View className="flex-1 mr-2">
                      <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[12px]">
                        {lv.startDate}{lv.endDate && lv.endDate !== lv.startDate ? ` → ${lv.endDate}` : ''} ({lv.type || 'PAID'})
                      </Typography>
                      <Typography variant="caption" color="muted" className="font-outfit text-[11px]" numberOfLines={1}>
                        {lv.reason || 'Leave request'}
                      </Typography>
                    </View>
                    <View className={`px-2 py-0.5 rounded-full ${badgeColor.split(' ')[0]}`}>
                      <Typography variant="caption" weight="bold" className={`font-outfit-bold text-[10px] ${badgeColor.split(' ')[1]}`}>
                        {st}
                      </Typography>
                    </View>
                  </View>
                );
              })}
            </View>
          ) : (
            <Typography variant="caption" color="muted" className="font-outfit text-[12px]">
              No leave requests submitted yet.
            </Typography>
          )}
        </View>

        {deleteError && (
          <View className="mb-4 bg-red-50 border border-red-200 rounded-2xl p-4 flex-row items-start shadow-sm animate-fade-in">
            <Ionicons name="alert-circle" size={20} color="#EF4444" className="mr-2.5 mt-0.5" />
            <View className="flex-1">
              <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-red-800">
                Deletion Failed
              </Typography>
              <Typography variant="caption" className="font-outfit text-red-600 mt-0.5">
                {deleteError}
              </Typography>
            </View>
            <TouchableOpacity onPress={() => setDeleteError(null)} className="p-1 -mr-1 -mt-1">
              <Ionicons name="close" size={16} color="#EF4444" />
            </TouchableOpacity>
          </View>
        )}

        {isSchedulesLoading ? (
          <ActivityIndicator size="large" color="#FF5100" style={{ marginTop: 40 }} />
        ) : slotsList.length === 0 ? (
          <View className="items-center justify-center py-12 bg-white rounded-2xl border border-gray-100 shadow-sm">
            <Ionicons name="calendar-outline" size={40} color="#9CA3AF" className="mb-2" />
            <Typography variant="body2" color="muted" align="center" className="font-outfit">No availability slots created yet.</Typography>
          </View>
        ) : (
          slotsList.map((slot, index) => (
            <Card key={slot.id} className={`mb-4 ${index === 0 ? 'border-l-4 border-primary' : ''}`}>
              <View className="flex-row justify-between">
                <View className="flex-1 mr-4">
                  <Typography variant="h3" color="secondary" className="font-outfit-bold">{slot.title}</Typography>
                  <Typography variant="caption" color="muted" className="mt-1 font-outfit">{slot.date}</Typography>
                  {slot.raw?.locationName ? (
                    <Typography variant="overline" color="text" className="mt-1 font-outfit opacity-75">
                      {slot.raw.locationName}{slot.raw.locationCity ? ` (${slot.raw.locationCity})` : ''}
                    </Typography>
                  ) : null}
                </View>
                <View className="items-end">
                  <Typography variant="body1" color="primary" className="font-outfit-bold font-bold">{slot.time}</Typography>
                  <Typography variant="body2" color="muted" className="font-outfit">{slot.duration}</Typography>
                  <View className="flex-row mt-3 items-center">
                    <TouchableOpacity onPress={() => handleEditSlot(slot)} activeOpacity={0.7} className="mr-3 bg-blue-50 p-2 rounded-full border border-blue-100 shadow-sm">
                      <Ionicons name="pencil" size={14} color="#3B82F6" />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDeleteSlot(slot.id)} activeOpacity={0.7} className="bg-red-50 p-2 rounded-full border border-red-100 shadow-sm">
                      <Ionicons name="trash" size={14} color="#EF4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal
        visible={isModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsModalVisible(false)}
      >
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          className="flex-1 justify-end bg-black/50"
        >
          <View className="bg-white rounded-t-3xl p-6 shadow-xl max-h-[85%]">
            <ScrollView 
              showsVerticalScrollIndicator={false} 
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom + 60, 80) }}
            >
              <View className="flex-row justify-between items-center mb-6">
                <Typography variant="h2" color="secondary" className="font-outfit-bold">{editingSlotId ? 'Edit Slot' : 'Add New Slot'}</Typography>
                <TouchableOpacity onPress={() => setIsModalVisible(false)}>
                  <Ionicons name="close" size={24} color="#0F2C59" />
                </TouchableOpacity>
              </View>

              {submitError && (
                <View className="mb-4 bg-red-50 border border-red-200 rounded-2xl p-4 flex-row items-start shadow-sm">
                  <Ionicons name="alert-circle" size={20} color="#EF4444" className="mr-2.5 mt-0.5" />
                  <View className="flex-1">
                    <Typography variant="subtitle2" weight="bold" className="font-outfit-bold text-red-800">
                      Save Failed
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

              <View className="space-y-4 mb-6">
                <View className="mb-2">
                  <Typography variant="caption" color="secondary" weight="bold" className="mb-2 ml-1 font-outfit-bold uppercase tracking-wider text-gray-500">
                    Session Sport
                  </Typography>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-row py-1">
                    {(() => {
                      const baseList = [...availableSports];
                      if (selectedSport && !baseList.some((sp) => cleanSport(sp).toLowerCase() === cleanSport(selectedSport).toLowerCase())) {
                        baseList.unshift(selectedSport);
                      }
                      return baseList;
                    })().map((sp) => {
                      const s = cleanSport(sp);
                      const isSelected = cleanSport(selectedSport).toLowerCase() === s.toLowerCase();
                      return (
                        <TouchableOpacity
                          key={s}
                          onPress={() => {
                            setSelectedSport(s);
                            setNewTitle(`${s} Coaching`);
                            if (formErrors.title) {
                              validateField('title', `${s} Coaching`);
                            }
                          }}
                          activeOpacity={0.8}
                          className={`px-4 py-2 rounded-full border-2 mr-2 justify-center items-center ${
                            isSelected ? 'bg-primary border-primary' : 'bg-white border-gray-200'
                          }`}
                        >
                          <Typography color={isSelected ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold text-xs">
                            {s}
                          </Typography>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <TextInput 
                  label="Title"
                  placeholder={`e.g. ${selectedSport} Coaching`}
                  value={newTitle}
                  onChangeText={(text) => {
                    setNewTitle(text);
                    validateField('title', text);
                  }}
                  onBlur={() => validateField('title', newTitle)}
                  error={formErrors.title}
                />

                <View className="mb-4 flex-row items-center bg-blue-50/90 border border-blue-200/80 px-4 py-3 rounded-2xl">
                  <View className="w-8 h-8 rounded-full bg-blue-100 items-center justify-center mr-3">
                    <Ionicons name="location" size={16} color="#0F2C59" />
                  </View>
                  <View className="flex-1">
                    <Typography variant="caption" color="muted" weight="bold" className="font-outfit-bold text-[10px] uppercase tracking-wider">
                      Service Area (Approved Base)
                    </Typography>
                    <Typography variant="body2" color="secondary" weight="medium" className="font-outfit-medium text-xs mt-0.5">
                      {Array.isArray(locationsResponse) && locationsResponse.length > 0
                        ? 'Your approved base location (5 km radius) is used automatically.'
                        : 'Set your base location in Coaching Locations so customers within 5 km can book you.'}
                    </Typography>
                  </View>
                </View>

                <View className="mb-4 flex-row items-center bg-orange-50/90 border border-orange-200/80 px-4 py-3 rounded-2xl">
                  <View className="w-8 h-8 rounded-full bg-orange-100 items-center justify-center mr-3">
                    <Ionicons name="pricetag" size={16} color="#FF5100" />
                  </View>
                  <View className="flex-1">
                    <Typography variant="caption" color="muted" weight="bold" className="font-outfit-bold text-[10px] uppercase tracking-wider">
                      {parseInt(capacity, 10) > 1 ? 'Approved Group Fee' : 'Approved Individual Fee'}
                    </Typography>
                    <Typography variant="body1" color="primary" weight="bold" className="font-outfit-bold text-base mt-0.5">
                      {resolvedSlotFee > 0 ? `₹${resolvedSlotFee}${parseInt(capacity, 10) > 1 ? ' / person' : ''}` : 'Free Session'}
                    </Typography>
                  </View>
                </View>

                <View className="flex-row gap-4 mb-4">
                  <View className="flex-1">
                    <Typography variant="caption" color="secondary" weight="bold" className="mb-2 ml-1 font-outfit-bold">
                      Capacity
                    </Typography>
                    <View className="flex-row bg-gray-100 rounded-full p-1 h-14 items-center">
                      <TouchableOpacity 
                        onPress={() => setCapacity('1')}
                        activeOpacity={0.8}
                        className={`flex-1 h-full rounded-full items-center justify-center ${capacity === '1' ? 'bg-primary' : 'bg-transparent'}`}
                      >
                        <Typography color={capacity === '1' ? 'white' : 'secondary'} weight={capacity === '1' ? 'bold' : 'normal'} className="font-outfit text-sm">
                          1 Person
                        </Typography>
                      </TouchableOpacity>
                      <TouchableOpacity 
                        onPress={() => setCapacity('2')}
                        activeOpacity={0.8}
                        className={`flex-1 h-full rounded-full items-center justify-center ${capacity === '2' ? 'bg-primary' : 'bg-transparent'}`}
                      >
                        <Typography color={capacity === '2' ? 'white' : 'secondary'} weight={capacity === '2' ? 'bold' : 'normal'} className="font-outfit text-sm">
                          2 Persons
                        </Typography>
                      </TouchableOpacity>
                    </View>
                  </View>
                  <View className="flex-1">
                    <Typography variant="caption" color="secondary" weight="bold" className="mb-2 ml-1 font-outfit-bold">Select Dates</Typography>
                    <TouchableOpacity 
                      onPress={() => setShowCalendarModal(true)}
                      activeOpacity={0.8}
                      className={`bg-white border-2 rounded-full h-14 px-5 flex-row justify-between items-center ${
                        formErrors.dates ? 'border-red-500' : 'border-gray-200'
                      }`}
                    >
                      <Typography color="secondary" numberOfLines={1} className="font-outfit text-sm">
                        {formatDisplayDates(startDate, endDate)}
                      </Typography>
                      <Ionicons name="calendar-outline" size={20} color="#0F2C59" />
                    </TouchableOpacity>
                    {formErrors.dates && (
                      <Typography variant="caption" color="error" className="mt-1 ml-2 font-outfit">
                        {formErrors.dates}
                      </Typography>
                    )}
                  </View>
                </View>

                {existingSlotsForSelectedDate.length > 0 && (
                  <View className="mb-4 bg-blue-50/90 border border-blue-200/80 rounded-2xl p-3.5">
                    <View className="flex-row items-center mb-1.5">
                      <Ionicons name="information-circle" size={16} color="#0F2C59" style={{ marginRight: 6 }} />
                      <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-xs">
                        Already Scheduled on {startDate}:
                      </Typography>
                    </View>
                    <View className="flex-row flex-wrap gap-1.5">
                      {existingSlotsForSelectedDate.map(slot => (
                        <View key={slot.id} className="bg-white border border-blue-200/60 px-2.5 py-1 rounded-lg">
                          <Typography variant="caption" color="secondary" weight="bold" className="font-outfit-bold text-[11px]">
                            {slot.time} • {slot.sport}
                          </Typography>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                <View className="mb-3">
                  <Typography variant="caption" color="secondary" weight="bold" className="mb-2 ml-1 font-outfit-bold uppercase tracking-wider text-gray-500">
                    Session Duration
                  </Typography>
                  <View className="flex-row flex-wrap gap-2">
                    {[
                      { label: '30 Mins', mins: 30 },
                      { label: '45 Mins', mins: 45 },
                      { label: '1 Hour', mins: 60 },
                      { label: '1.5 Hours', mins: 90 },
                      { label: '2 Hours', mins: 120 }
                    ].map(dur => {
                      const isDurSelected = selectedDuration === dur.mins;
                      return (
                        <TouchableOpacity
                          key={dur.mins}
                          onPress={() => handleSelectDuration(dur.mins)}
                          activeOpacity={0.8}
                          className={`px-3.5 py-2 rounded-full border ${
                            isDurSelected ? 'bg-secondary border-secondary' : 'bg-white border-gray-200'
                          }`}
                        >
                          <Typography color={isDurSelected ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold text-xs">
                            {dur.label}
                          </Typography>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View className="mb-3">
                  <Typography variant="caption" color="secondary" weight="bold" className="mb-2 ml-1 font-outfit-bold uppercase tracking-wider text-gray-500">
                    Start Time
                  </Typography>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-row py-1">
                    {TIME_SLOTS.map((tStr) => {
                      const timeDate = parseTimeStringToDate(tStr);
                      const isSelected = startTime.getHours() === timeDate.getHours() && startTime.getMinutes() === timeDate.getMinutes();
                      const isPast = isTimeInPastForSelectedDate(tStr);

                      return (
                        <TouchableOpacity
                          key={tStr}
                          onPress={() => handleSelectStartTime(tStr)}
                          activeOpacity={isPast ? 1 : 0.8}
                          className={`px-3.5 py-2 rounded-full border-2 mr-2 justify-center items-center ${
                            isPast
                              ? 'bg-gray-100 border-gray-200 opacity-40'
                              : isSelected 
                                ? 'bg-primary border-primary' 
                                : 'bg-white border-gray-200'
                          }`}
                        >
                          <Typography color={isPast ? 'muted' : isSelected ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold text-xs">
                            {tStr}
                          </Typography>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <View className="mb-4">
                  <View className="flex-row justify-between items-center mb-2">
                    <Typography variant="caption" color="secondary" weight="bold" className="ml-1 font-outfit-bold uppercase tracking-wider text-gray-500">
                      End Time (Max 2 Hours)
                    </Typography>
                    <Typography variant="caption" color="primary" weight="bold" className="font-outfit-bold text-xs mr-1">
                      {formatTime12Display(endTime)} ({selectedDuration} mins)
                    </Typography>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-row py-1">
                    {availableEndSlots.map((tStr) => {
                      const timeDate = parseTimeStringToDate(tStr);
                      const isSelected = endTime.getHours() === timeDate.getHours() && endTime.getMinutes() === timeDate.getMinutes();

                      return (
                        <TouchableOpacity
                          key={tStr}
                          onPress={() => handleSelectEndTime(tStr)}
                          activeOpacity={0.8}
                          className={`px-3.5 py-2 rounded-full border-2 mr-2 justify-center items-center ${
                            isSelected ? 'bg-primary border-primary' : 'bg-white border-gray-200'
                          }`}
                        >
                          <Typography color={isSelected ? 'white' : 'secondary'} weight="bold" className="font-outfit-bold text-xs">
                            {tStr}
                          </Typography>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {formErrors.times && (
                  <View className="mb-4 flex-row items-center bg-red-50 border border-red-200 px-3.5 py-2.5 rounded-xl">
                    <Ionicons name="alert-circle" size={16} color="#EF4444" style={{ marginRight: 6 }} />
                    <Typography variant="caption" weight="bold" className="font-outfit-bold text-xs text-red-600 flex-1">
                      {formErrors.times}
                    </Typography>
                  </View>
                )}
              </View>

              <Button 
                title="Save Availability Slot" 
                onPress={handleSaveSlot} 
                isLoading={createSlotMutation.isPending}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>

        {showCalendarModal && (
          <View className="absolute top-0 bottom-0 left-0 right-0 justify-center bg-black/60 px-4 z-50">
            <View className="bg-white rounded-3xl p-6 shadow-xl">
              <View className="flex-row justify-between items-center mb-4">
                <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold">Select Range</Typography>
                <TouchableOpacity onPress={() => setShowCalendarModal(false)}>
                  <Ionicons name="close-circle" size={28} color="#0F2C59" />
                </TouchableOpacity>
              </View>
              <Typography variant="body2" color="muted" className="mb-4 font-outfit">
                Tap a start date, then tap an end date to select a range of days.
              </Typography>
              <Calendar
                minDate={formatToDateString(new Date())}
                markingType={'period'}
                markedDates={getMarkedDates()}
                onDayPress={onDayPress}
                theme={{
                  todayTextColor: '#F58220',
                  arrowColor: '#0F2C59',
                }}
              />
              <Button 
                title="Confirm Dates" 
                className="mt-6" 
                onPress={() => setShowCalendarModal(false)} 
              />
            </View>
          </View>
        )}
      </Modal>
      <ConfirmModal
        visible={!!slotToDelete}
        onClose={() => setSlotToDelete(null)}
        onConfirm={() => {
          if (slotToDelete) {
            deleteSlotMutation.mutate(slotToDelete);
            setSlotToDelete(null);
          }
        }}
        title="Delete Availability Slot"
        message="Are you sure you want to delete this coaching availability slot?"
        confirmText="Delete Slot"
        cancelText="Cancel"
        variant="danger"
        iconName="trash"
        isLoading={deleteSlotMutation.isPending}
      />

      {/* Leave Request Modal */}
      <Modal
        visible={showLeaveModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowLeaveModal(false)}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-black/50 justify-end">
          <View className="bg-white rounded-t-3xl p-6" style={{ paddingBottom: Math.max(insets.bottom + 20, 28) }}>
            <View className="flex-row items-center justify-between mb-4">
              <Typography variant="h3" color="secondary" weight="bold" className="font-outfit-bold">
                Request Leave
              </Typography>
              <TouchableOpacity onPress={() => setShowLeaveModal(false)} className="p-1.5 bg-gray-100 rounded-full">
                <Ionicons name="close" size={20} color="#0F2C59" />
              </TouchableOpacity>
            </View>

            <View className="flex-row bg-[#EEF3F9] rounded-full p-1 mb-4">
              <TouchableOpacity
                onPress={() => setLeaveType('PAID')}
                className={`flex-1 py-2 rounded-full items-center ${leaveType === 'PAID' ? 'bg-[#0B1E3D]' : ''}`}
              >
                <Typography variant="caption" weight="bold" className={`font-outfit-bold ${leaveType === 'PAID' ? 'text-white' : 'text-gray-600'}`}>
                  Paid Leave
                </Typography>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setLeaveType('UNPAID')}
                className={`flex-1 py-2 rounded-full items-center ${leaveType === 'UNPAID' ? 'bg-[#0B1E3D]' : ''}`}
              >
                <Typography variant="caption" weight="bold" className={`font-outfit-bold ${leaveType === 'UNPAID' ? 'text-white' : 'text-gray-600'}`}>
                  Unpaid Leave
                </Typography>
              </TouchableOpacity>
            </View>

            <View className="flex-row gap-3 mb-2">
              <View className="flex-1">
                <TextInput
                  label="Start Date (YYYY-MM-DD)"
                  placeholder="2026-12-15"
                  value={leaveStartDate}
                  onChangeText={setLeaveStartDate}
                />
              </View>
              <View className="flex-1">
                <TextInput
                  label="End Date (YYYY-MM-DD)"
                  placeholder="2026-12-15"
                  value={leaveEndDate}
                  onChangeText={setLeaveEndDate}
                />
              </View>
            </View>

            <TextInput
              label="Reason"
              placeholder="Personal leave, medical, etc."
              value={leaveReason}
              onChangeText={setLeaveReason}
            />

            <Button
              title="Submit Leave Request"
              onPress={handleSubmitLeave}
              isLoading={isSubmittingLeave}
              className="mt-2"
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}
