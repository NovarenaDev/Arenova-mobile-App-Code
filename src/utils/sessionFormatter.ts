import { useAuthStore } from '@/store';

export const formatSingleTime = (t: string | Date | number | undefined | null): string => {
  if (!t) return '';
  const s = String(t).trim();
  if (!s || s === 'Scheduled Time' || s === 'Time TBD') return '';

  if (s.toLowerCase().includes('am') || s.toLowerCase().includes('pm')) {
    return s;
  }

  if (s.includes('T')) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      try {
        return new Intl.DateTimeFormat('en-US', {
          timeZone: 'Asia/Kolkata',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        }).format(d);
      } catch {
        const h = d.getHours();
        const m = d.getMinutes();
        const ampm = h >= 12 ? 'PM' : 'AM';
        const dispH = h % 12 || 12;
        return `${dispH}:${m < 10 ? '0' + m : m} ${ampm}`;
      }
    }
  }

  if (s.includes(':')) {
    const parts = s.split(':');
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (!isNaN(h)) {
      const ampm = h >= 12 ? 'PM' : 'AM';
      const dispH = h % 12 || 12;
      const minStr = isNaN(m) ? '00' : (m < 10 ? '0' + m : String(m));
      return `${dispH}:${minStr} ${ampm}`;
    }
  }

  const num = Number(s);
  if (!isNaN(num) && num >= 0 && num <= 24) {
    const ampm = num >= 12 ? 'PM' : 'AM';
    const dispH = num % 12 || 12;
    return `${dispH}:00 ${ampm}`;
  }

  return s;
};

export const resolveSessionTime = (session: any): string => {
  if (!session) return 'Time TBD';

  const directRangeCandidates = [
    session.timeRange,
    session.timing,
    session.timeSlot,
    session.slotTime,
    session.sessionTime,
    session.slot?.timeRange,
    session.slot?.timing,
    session.slot?.timeSlot,
    session.schedule?.timing,
    session.time
  ];

  for (const candidate of directRangeCandidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const clean = candidate.trim();
      if (clean === 'Scheduled Time' || clean === 'Time TBD') continue;
      if (clean.includes('-')) {
        const parts = clean.split('-').map(p => p.trim());
        const startFormatted = formatSingleTime(parts[0]);
        const endFormatted = formatSingleTime(parts[1]);
        if (startFormatted && endFormatted) {
          return `${startFormatted} - ${endFormatted}`;
        }
        if (startFormatted) return startFormatted;
      }
    }
  }

  const rawStart = 
    session.startAt ||
    session.startTime || 
    session.start_time || 
    session.slot?.startAt ||
    session.slot?.startTime || 
    session.slot?.start_time || 
    session.schedule?.startTime || 
    session.slotStartTime || 
    session.fromTime || 
    session.from || 
    session.start || 
    (session.time && session.time !== 'Scheduled Time' && session.time !== 'Time TBD' ? session.time : null);

  const rawEnd = 
    session.endAt ||
    session.endTime || 
    session.end_time || 
    session.slot?.endAt ||
    session.slot?.endTime || 
    session.slot?.end_time || 
    session.schedule?.endTime || 
    session.slotEndTime || 
    session.toTime || 
    session.to || 
    session.end;

  if (rawStart && rawEnd) {
    const startFormatted = formatSingleTime(rawStart);
    const endFormatted = formatSingleTime(rawEnd);
    if (startFormatted && endFormatted) {
      return `${startFormatted} - ${endFormatted}`;
    }
    if (startFormatted) return startFormatted;
  }

  if (rawStart) {
    const startFormatted = formatSingleTime(rawStart);
    if (startFormatted) {
      const match = startFormatted.match(/^(\d+):(\d+)\s*(AM|PM)$/i);
      if (match) {
        let h = parseInt(match[1], 10);
        const m = match[2];
        const ampm = match[3].toUpperCase();
        if (ampm === 'PM' && h !== 12) h += 12;
        if (ampm === 'AM' && h === 12) h = 0;
        const endH = (h + 1) % 24;
        const endAmpm = endH >= 12 ? 'PM' : 'AM';
        const dispEndH = endH % 12 || 12;
        return `${startFormatted} - ${dispEndH}:${m} ${endAmpm}`;
      }
      return startFormatted;
    }
  }

  const dateCandidates = [session.date, session.startDate, session.bookingDate, session.slot?.date, session.createdAt];
  for (const dVal of dateCandidates) {
    if (typeof dVal === 'string' && dVal.includes('T')) {
      const d = new Date(dVal);
      if (!isNaN(d.getTime()) && (d.getHours() !== 0 || d.getMinutes() !== 0)) {
        const startFormatted = formatSingleTime(d);
        const endD = new Date(d.getTime() + 60 * 60 * 1000);
        const endFormatted = formatSingleTime(endD);
        return `${startFormatted} - ${endFormatted}`;
      }
    }
  }

  if (typeof session.time === 'string' && session.time.trim() && session.time !== 'Scheduled Time' && session.time !== 'Time TBD') {
    const clean = formatSingleTime(session.time);
    if (clean) return clean;
  }

  return 'Time TBD';
};

export const resolveSessionDate = (dateVal: any): string => {
  if (!dateVal) return 'Scheduled Date';
  if (typeof dateVal === 'string') {
    const trimmed = dateVal.trim();
    if (trimmed === 'Scheduled Date') return trimmed;

    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      const y = parseInt(match[1], 10);
      const m = parseInt(match[2], 10) - 1;
      const d = parseInt(match[3], 10);
      const dt = new Date(y, m, d);
      if (!isNaN(dt.getTime())) {
        return dt.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
      }
    }

    const dt = new Date(trimmed);
    if (!isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    }
    return trimmed;
  }
  return 'Scheduled Date';
};

export const resolveSessionTitle = (session: any, coachUser?: any): string => {
  if (!session) return 'Coaching Session';

  const candidates = [
    session.title,
    session.sessionTitle,
    session.slot?.title,
    session.slot?.sessionTitle,
    session.slot?.name,
    session.schedule?.title,
    session.scheduleTitle,
    session.program?.title,
    session.programTitle,
    session.program?.name,
    session.programName,
    session.batchName,
    session.batchTitle,
    session.bookingTitle,
    session.serviceName,
    session.slot?.serviceName,
    session.sport ? `${session.sport} Coaching` : null,
    session.sportName ? `${session.sportName} Coaching` : null,
    session.coachSport ? `${session.coachSport} Coaching` : null,
    session.slot?.sport ? `${session.slot.sport} Coaching` : null,
    coachUser?.sports?.[0] ? `${coachUser.sports[0]} Coaching` : null,
    coachUser?.sport ? `${coachUser.sport} Coaching` : null
  ];

  for (const c of candidates) {
    if (
      typeof c === 'string' && 
      c.trim() && 
      c.trim().toLowerCase() !== 'coaching' && 
      c.trim().toLowerCase() !== 'coaching session' && 
      c.trim().toLowerCase() !== 'sports coaching' &&
      c.trim().toLowerCase() !== 'sports'
    ) {
      return c.trim();
    }
  }

  const detectedSport = resolveSessionSport(session, coachUser);
  return `${detectedSport} Coaching`;
};

export const resolveSessionSport = (session: any, coachUser?: any): string => {
  const authUser = useAuthStore.getState().user;
  const effectiveCoach = coachUser || session?.coach || (authUser?.role === 'coach' ? authUser : null);

  if (!session) {
    const fallback = effectiveCoach?.sports?.[0] || effectiveCoach?.sport || (authUser as any)?.sport || authUser?.sports?.[0];
    return (fallback && fallback.toLowerCase() !== 'sports') ? fallback : 'Tennis';
  }

  const candidates = [
    session.sport,
    session.sportName,
    session.coachSport,
    session.slot?.sport,
    session.slot?.sportName,
    session.slot?.sports?.[0],
    session.schedule?.sport,
    session.program?.sport,
    session.program?.sportName,
    session.coach?.sport,
    session.coach?.sports?.[0],
    effectiveCoach?.sport,
    effectiveCoach?.sports?.[0],
    Array.isArray(session.sports) ? session.sports[0] : null,
    Array.isArray(session.slot?.sports) ? session.slot.sports[0] : null,
  ];

  for (const c of candidates) {
    if (
      typeof c === 'string' && 
      c.trim() && 
      c.trim().toLowerCase() !== 'sports' && 
      c.trim().toLowerCase() !== 'coaching' &&
      c.trim().toLowerCase() !== 'coaching session' &&
      c.trim().toLowerCase() !== 'sports coaching'
    ) {
      return c.trim();
    }
  }

  const title = session.title || session.sessionTitle || session.slot?.title || session.schedule?.title || session.program?.title;
  if (typeof title === 'string' && title.trim()) {
    const knownSports = ['Tennis', 'Badminton', 'Football', 'Basketball', 'Cricket', 'Swimming', 'Table Tennis', 'Squash', 'Yoga', 'Fitness', 'Martial Arts', 'Athletics', 'Gym', 'Boxing', 'Volleyball', 'Golf'];
    for (const s of knownSports) {
      if (new RegExp(`\\b${s}\\b`, 'i').test(title)) {
        return s;
      }
    }
    const match = title.match(/^([A-Za-z]+)\s+Coaching/i);
    if (match && match[1] && match[1].toLowerCase() !== 'sports') {
      return match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase();
    }
  }

  if (effectiveCoach?.sports?.[0] && effectiveCoach.sports[0].toLowerCase() !== 'sports') {
    return effectiveCoach.sports[0];
  }
  if (effectiveCoach?.sport && effectiveCoach.sport.toLowerCase() !== 'sports') {
    return effectiveCoach.sport;
  }
  if (Array.isArray(effectiveCoach?.specialties) && effectiveCoach.specialties.length > 0) {
    const spec = effectiveCoach.specialties[0];
    if (typeof spec === 'string' && spec.trim() && spec.toLowerCase() !== 'sports') {
      return spec.trim();
    }
  }

  if (authUser?.sports?.[0] && authUser.sports[0].toLowerCase() !== 'sports') {
    return authUser.sports[0];
  }
  const authSport = (authUser as any)?.sport;
  if (authSport && authSport.toLowerCase() !== 'sports') {
    return authSport;
  }

  return 'Tennis';
};

export const resolveSessionLocation = (session: any, coachUser?: any): string => {
  if (!session) {
    return coachUser?.location || 'Training Venue';
  }

  const comm = session.community;
  if (comm && typeof comm === 'object') {
    const commParts = [comm.name, comm.blockTower, comm.address, comm.city].filter(
      (p) => typeof p === 'string' && p.trim()
    );
    if (commParts.length > 0) return commParts.slice(0, 3).join(', ');
  }

  const loc = session.location;
  if (
    typeof loc === 'string' && 
    loc.trim() && 
    !loc.includes('Central Sports Complex') && 
    !loc.includes('Arena Sports Complex')
  ) {
    return loc.trim();
  }

  if (loc && typeof loc === 'object') {
    const parts = [loc.name, loc.venue, loc.stadium, loc.court, loc.address, loc.city].filter(
      p => typeof p === 'string' && p.trim() && !p.includes('Central Sports Complex') && !p.includes('Arena Sports Complex')
    );
    if (parts.length > 0) return parts.slice(0, 2).join(' • ');
  }

  const slotLoc = session.slot?.location;
  if (
    typeof slotLoc === 'string' && 
    slotLoc.trim() && 
    !slotLoc.includes('Central Sports Complex') && 
    !slotLoc.includes('Arena Sports Complex')
  ) {
    return slotLoc.trim();
  }
  if (slotLoc && typeof slotLoc === 'object') {
    const parts = [slotLoc.name, slotLoc.venue, slotLoc.stadium, slotLoc.court, slotLoc.address, slotLoc.city].filter(
      p => typeof p === 'string' && p.trim() && !p.includes('Central Sports Complex') && !p.includes('Arena Sports Complex')
    );
    if (parts.length > 0) return parts.slice(0, 2).join(' • ');
  }

  const venueCandidates = [
    session.venue?.name || (typeof session.venue === 'string' ? session.venue : null),
    session.slot?.venue?.name || (typeof session.slot?.venue === 'string' ? session.slot.venue : null),
    session.stadium?.name || (typeof session.stadium === 'string' ? session.stadium : null),
    session.slot?.stadium?.name || (typeof session.slot?.stadium === 'string' ? session.slot.stadium : null),
    session.locationName,
    session.slot?.locationName,
    session.arena,
    session.court,
    session.courtName,
    session.slot?.court,
    session.slot?.courtName,
    session.address
  ];

  for (const v of venueCandidates) {
    if (
      typeof v === 'string' && 
      v.trim() && 
      !v.includes('Central Sports Complex') && 
      !v.includes('Arena Sports Complex')
    ) {
      return v.trim();
    }
  }

  if (coachUser?.location && typeof coachUser.location === 'string' && coachUser.location.trim()) {
    return coachUser.location.trim();
  }

  return 'Assigned Training Court';
};

export const resolveStudentName = (session: any): string => {
  if (!session) return 'Student';
  if (Array.isArray(session.participants) && session.participants.length > 0) {
    const names = session.participants
      .map((p: any) => (typeof p === 'string' ? p : p?.name))
      .filter((n: any) => typeof n === 'string' && n.trim().length > 0);
    if (names.length > 0) return names.join(', ');
  }
  return (
    session.participantName ||
    session.studentName ||
    session.childName ||
    session.playerName ||
    session.customerName ||
    session.payerName ||
    session.student?.name ||
    session.child?.name ||
    session.player?.name ||
    (Array.isArray(session.children) && session.children.length > 0 
      ? session.children.map((c: any) => c.name || c).join(', ') 
      : '') ||
    session.attendeeName ||
    session.participant?.name ||
    session.bookedBy?.name ||
    (session.bookedBy?.firstName ? `${session.bookedBy.firstName} ${session.bookedBy.lastName || ''}`.trim() : '') ||
    session.user?.name ||
    (session.user?.firstName ? `${session.user.firstName} ${session.user.lastName || ''}`.trim() : '') ||
    'Student'
  );
};

export const resolveCoachName = (session: any): string => {
  if (!session) return 'Coach';

  const coachObj = 
    (typeof session.currentCoach === 'object' && session.currentCoach !== null ? session.currentCoach : null) ||
    (typeof session.coach === 'object' && session.coach !== null ? session.coach : null) ||
    (typeof session.coachId === 'object' && session.coachId !== null ? session.coachId : null) ||
    (typeof session.coachUser === 'object' && session.coachUser !== null ? session.coachUser : null) ||
    (typeof session.coachProfile === 'object' && session.coachProfile !== null ? session.coachProfile : null) ||
    (typeof session.slot?.coach === 'object' && session.slot?.coach !== null ? session.slot.coach : null) ||
    (typeof session.slot?.coachId === 'object' && session.slot?.coachId !== null ? session.slot.coachId : null) ||
    (typeof session.schedule?.coach === 'object' && session.schedule?.coach !== null ? session.schedule.coach : null);

  if (coachObj) {
    const nestedUser = typeof coachObj.userId === 'object' && coachObj.userId !== null ? coachObj.userId : null;
    const objName =
      coachObj.name ||
      `${coachObj.firstName || ''} ${coachObj.lastName || ''}`.trim() ||
      nestedUser?.name ||
      `${nestedUser?.firstName || ''} ${nestedUser?.lastName || ''}`.trim();
    if (objName && objName.toLowerCase() !== 'coach') return objName;
  }

  const directCandidates = [
    session.currentCoachName,
    session.coachName,
    session.trainerName,
    session.instructorName,
    session.slot?.coachName,
    session.schedule?.coachName,
    typeof session.coach === 'string' && !/^[a-f0-9]{24}$/i.test(session.coach) && session.coach.length < 40 ? session.coach : null
  ];

  for (const c of directCandidates) {
    if (typeof c === 'string' && c.trim() && c.trim().toLowerCase() !== 'coach') {
      return c.trim();
    }
  }

  return 'Coach';
};

// In-memory sets to track locally started and completed sessions during current app runtime
const locallyStartedSessionIds = new Set<string>();
const locallyCompletedSessionIds = new Set<string>();

export const markSessionAsLocallyStarted = (sessionId: string) => {
  if (sessionId) {
    locallyStartedSessionIds.add(String(sessionId));
    locallyCompletedSessionIds.delete(String(sessionId));
  }
};

export const isLocallyStartedSession = (sessionId: string): boolean => {
  return locallyStartedSessionIds.has(String(sessionId));
};

export const markSessionAsLocallyCompleted = (sessionId: string) => {
  if (sessionId) {
    locallyCompletedSessionIds.add(String(sessionId));
    locallyStartedSessionIds.delete(String(sessionId));
  }
};

export const isLocallyCompletedSession = (sessionId: string): boolean => {
  return locallyCompletedSessionIds.has(String(sessionId));
};

export interface SessionTimingInfo {
  startDateTime: Date | null;
  endDateTime: Date | null;
  minutesUntilStart: number;
  isWithinStartWindow: boolean;
  isOver: boolean;
  timingLabel: string;
}

/**
 * Resolves session start and end Date objects, and calculates timing flags:
 * - isWithinStartWindow: true if session starts within 15 min or has reached start time
 * - isOver: true if session end time has passed
 * - timingLabel: human-friendly text like "Starts in 15 min", "Starts in 2h", "Session Ended"
 */
export const getSessionTimingInfo = (session: any): SessionTimingInfo => {
  const now = new Date();
  let startDateTime: Date | null = null;
  let endDateTime: Date | null = null;

  if (!session) {
    return {
      startDateTime: null,
      endDateTime: null,
      minutesUntilStart: 99999,
      isWithinStartWindow: false,
      isOver: false,
      timingLabel: ''
    };
  }

  // 0. If authoritative UTC ISO timestamps (startAt / endAt) are present, use them directly
  if (session.startAt) {
    const parsedStart = new Date(session.startAt);
    if (!isNaN(parsedStart.getTime())) {
      startDateTime = parsedStart;
      if (session.endAt) {
        const parsedEnd = new Date(session.endAt);
        if (!isNaN(parsedEnd.getTime())) {
          endDateTime = parsedEnd;
        }
      }
      if (!endDateTime) {
        endDateTime = new Date(startDateTime.getTime() + 60 * 60 * 1000);
      }
      const minutesUntilStart = Math.round((startDateTime.getTime() - now.getTime()) / 60000);
      const isWithinStartWindow = minutesUntilStart <= 15 && now.getTime() < endDateTime.getTime();
      const isOver = now.getTime() > endDateTime.getTime();
      let timingLabel = '';
      if (isOver) timingLabel = 'Session Ended';
      else if (minutesUntilStart <= 0) timingLabel = 'Starting Now';
      else if (minutesUntilStart <= 60) timingLabel = `Starts in ${minutesUntilStart}m`;
      else if (minutesUntilStart < 1440) timingLabel = `Starts in ${Math.round(minutesUntilStart / 60)}h`;
      else timingLabel = `In ${Math.round(minutesUntilStart / 1440)}d`;
      return { startDateTime, endDateTime, minutesUntilStart, isWithinStartWindow, isOver, timingLabel };
    }
  }

  // 1. Resolve date
  const rawDate = 
    session.localDate ||
    session.slot?.date || 
    session.date || 
    session.slotDate || 
    session.startDate || 
    session.bookingDate ||
    session.createdAt;

  let year = now.getFullYear();
  let month = now.getMonth();
  let day = now.getDate();

  if (rawDate) {
    if (rawDate instanceof Date) {
      year = rawDate.getFullYear();
      month = rawDate.getMonth();
      day = rawDate.getDate();
    } else if (typeof rawDate === 'string') {
      const match = rawDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (match) {
        year = parseInt(match[1], 10);
        month = parseInt(match[2], 10) - 1;
        day = parseInt(match[3], 10);
      } else {
        const d = new Date(rawDate);
        if (!isNaN(d.getTime())) {
          year = d.getFullYear();
          month = d.getMonth();
          day = d.getDate();
        }
      }
    }
  }

  // 2. Resolve start time & end time strings
  let rawStartTime = 
    session.startTime || 
    session.slot?.startTime || 
    session.schedule?.startTime || 
    session.time;

  let rawEndTime = 
    session.endTime || 
    session.slot?.endTime || 
    session.schedule?.endTime;

  if (typeof session.time === 'string' && session.time.includes('-')) {
    const parts = session.time.split('-').map((p: string) => p.trim());
    if (parts[0]) rawStartTime = parts[0];
    if (parts[1]) rawEndTime = parts[1];
  } else if (typeof session.timeRange === 'string' && session.timeRange.includes('-')) {
    const parts = session.timeRange.split('-').map((p: string) => p.trim());
    if (parts[0]) rawStartTime = parts[0];
    if (parts[1]) rawEndTime = parts[1];
  }

  const parseTimeParts = (tStr: any): { h: number; m: number } | null => {
    if (!tStr) return null;
    if (tStr instanceof Date) {
      return { h: tStr.getHours(), m: tStr.getMinutes() };
    }
    const str = String(tStr).trim();
    if (str.includes('T')) {
      const d = new Date(str);
      if (!isNaN(d.getTime())) {
        return { h: d.getHours(), m: d.getMinutes() };
      }
    }

    const matchAmPm = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (matchAmPm) {
      let h = parseInt(matchAmPm[1], 10);
      const m = parseInt(matchAmPm[2], 10);
      const ampm = matchAmPm[3]?.toUpperCase();
      if (ampm === 'PM' && h < 12) h += 12;
      if (ampm === 'AM' && h === 12) h = 0;
      return { h, m };
    }

    const matchSimple = str.match(/^(\d{1,2}):(\d{2})/);
    if (matchSimple) {
      return { h: parseInt(matchSimple[1], 10), m: parseInt(matchSimple[2], 10) };
    }

    const num = Number(str);
    if (!isNaN(num) && num >= 0 && num <= 24) {
      return { h: num, m: 0 };
    }

    return null;
  };

  const startParsed = parseTimeParts(rawStartTime);
  if (startParsed) {
    startDateTime = new Date(year, month, day, startParsed.h, startParsed.m, 0, 0);
  }

  const endParsed = parseTimeParts(rawEndTime);
  if (endParsed) {
    endDateTime = new Date(year, month, day, endParsed.h, endParsed.m, 0, 0);
    if (startDateTime && endDateTime < startDateTime) {
      endDateTime.setDate(endDateTime.getDate() + 1);
    }
  } else if (startDateTime) {
    const durMins = Number(session.duration || session.slot?.duration || 60);
    endDateTime = new Date(startDateTime.getTime() + (durMins > 0 ? durMins : 60) * 60 * 1000);
  }

  const nowMs = now.getTime();
  let minutesUntilStart = 99999;
  let isWithinStartWindow = false;
  let isOver = false;
  let timingLabel = '';

  if (startDateTime) {
    minutesUntilStart = Math.round((startDateTime.getTime() - nowMs) / 60000);

    if (endDateTime && nowMs >= endDateTime.getTime()) {
      isOver = true;
      timingLabel = 'Session Ended';
    } else if (minutesUntilStart <= 0) {
      isWithinStartWindow = true;
      timingLabel = 'Session Time Now';
    } else if (minutesUntilStart <= 15) {
      isWithinStartWindow = true;
      timingLabel = `Starts in ${minutesUntilStart} min`;
    } else if (minutesUntilStart < 60) {
      isWithinStartWindow = false;
      timingLabel = `Starts in ${minutesUntilStart} min`;
    } else if (minutesUntilStart < 1440) {
      const hrs = Math.floor(minutesUntilStart / 60);
      const mins = minutesUntilStart % 60;
      isWithinStartWindow = false;
      timingLabel = mins > 0 ? `Starts in ${hrs}h ${mins}m` : `Starts in ${hrs}h`;
    } else {
      const days = Math.floor(minutesUntilStart / 1440);
      isWithinStartWindow = false;
      timingLabel = days === 1 ? 'Starts Tomorrow' : `Starts in ${days} days`;
    }
  }

  return {
    startDateTime,
    endDateTime,
    minutesUntilStart,
    isWithinStartWindow,
    isOver,
    timingLabel
  };
};

/**
 * Checks if a session has ACTUALLY been started via OTP verification.
 * A session can NEVER be considered "ongoing" without verified OTP or explicit start.
 */
export const isSessionActuallyStarted = (session: any): boolean => {
  if (!session) return false;
  const sid = String(session._id || session.id || '');
  if (locallyCompletedSessionIds.has(sid)) return false;
  if (locallyStartedSessionIds.has(sid)) return true;

  const rawSt = (session.status || session.rawStatus || '').toString().toLowerCase().trim();
  if (['completed', 'done', 'finished', 'ended', 'cancelled', 'canceled', 'declined', 'rejected', 'no_show'].includes(rawSt)) {
    return false;
  }

  if (session.attendanceVerified === true || session.otpVerified === true || session.isStarted === true) {
    return true;
  }

  const attSt = String(session.attendanceStatus || session.attendance_status || '').toLowerCase().trim();
  if (attSt === 'verified' || attSt === 'checked_in' || attSt === 'present') {
    return true;
  }

  if (session.startedAt && !session.endedAt) {
    return true;
  }

  return false;
};

/**
 * Checks if the session's scheduled end time has passed, meaning the session should be automatically completed.
 */
export const isSessionTimeOver = (session: any): boolean => {
  if (!session) return false;
  const sid = String(session._id || session.id || '');
  if (locallyCompletedSessionIds.has(sid)) return true;

  const rawSt = (session.status || session.rawStatus || '').toString().toLowerCase().trim();
  if (['completed', 'done', 'finished', 'ended'].includes(rawSt)) {
    return true;
  }

  const timing = getSessionTimingInfo(session);
  return timing.isOver;
};

/**
 * Central status normalizer that guarantees:
 * 1. Sessions whose time is over are automatically categorized as 'completed'.
 * 2. Sessions CANNOT be 'ongoing' unless OTP is verified / session actually started.
 * 3. Confirmed sessions waiting for OTP entry remain 'accepted' / 'upcoming'.
 */
export const getNormalizedSessionStatus = (s: any): 'completed' | 'cancelled' | 'ongoing' | 'accepted' | 'requested' => {
  if (!s) return 'requested';

  const sid = String(s._id || s.id || '');
  if (locallyCompletedSessionIds.has(sid)) {
    return 'completed';
  }

  const st = (
    s.status || 
    s.rawStatus || 
    s.bookingStatus || 
    s.slotStatus || 
    s.state || 
    s.slot?.status || 
    ''
  ).toString().toLowerCase().trim();

  // 1. Explicit completed status
  if (st === 'completed' || st === 'done' || st === 'finished' || st === 'ended') {
    return 'completed';
  }

  // 2. Timing-based automatic completion: if scheduled session time has passed
  if (isSessionTimeOver(s)) {
    return 'completed';
  }

  // 3. Cancelled status
  if (st === 'cancelled' || st === 'canceled' || st === 'declined' || st === 'rejected' || st === 'no_show' || st === 'no-show') {
    return 'cancelled';
  }

  // 4. Ongoing: ONLY if actually started with verified OTP
  if (isSessionActuallyStarted(s)) {
    return 'ongoing';
  }

  // 5. Confirmed/Accepted/Upcoming
  if (st === 'confirmed' || st === 'accepted' || st === 'approved' || st === 'upcoming' || st === 'paid' || st === 'ongoing') {
    return 'accepted';
  }

  return 'requested';
};
