import { safeStorage } from '@/services/storage';

const STORAGE_KEY = 'deleted_pending_tournament_registrations';
const CONFIRMED_KEY = 'locally_confirmed_tournament_registrations';

export const normalizeInvoices = (response: any): any[] => {
  if (!response) return [];
  if (Array.isArray(response)) return response;
  if (Array.isArray(response.data)) return response.data;
  if (Array.isArray(response.invoices)) return response.invoices;
  if (Array.isArray(response.data?.invoices)) return response.data.invoices;
  if (Array.isArray(response.data?.data)) return response.data.data;
  if (Array.isArray(response.data?.items)) return response.data.items;
  if (Array.isArray(response.items)) return response.items;
  if (Array.isArray(response.data?.docs)) return response.data.docs;
  if (Array.isArray(response.docs)) return response.docs;
  return [];
};

const cleanDigits = (val: any): string => {
  if (!val) return '';
  return String(val).replace(/\D/g, '').slice(-10);
};

export const invoiceMatchesRegistration = (inv: any, reg: any): boolean => {
  if (!inv || !reg) return false;
  const regId = String(reg._id || reg.id || '').trim();
  const regTournId = String(
    reg.tournamentId?._id || 
    reg.tournamentId || 
    reg.tournament_id || 
    reg.tournament?._id || 
    reg.tournament || 
    ''
  ).trim();
  const regTournName = String(reg.tournament?.name || reg.tournamentName || reg.tournament_name || reg.tournamentId?.name || '').trim().toLowerCase();
  const regOrderId = String(reg.orderId || reg.order_id || reg.order?.id || reg.razorpayOrder?.id || '').trim();
  const regTransId = String(reg.transactionId || reg.transaction_id || reg.paymentTransactionId || reg.razorpay_payment_id || '').trim();
  const regPhone = cleanDigits(reg.phone || reg.mobileNumber || reg.mobile_number || reg.mobile);

  const invRegId = String(
    inv.registrationId || 
    inv.registration_id || 
    inv.registration?._id || 
    inv.registration || 
    inv.metadata?.registrationId || 
    inv.metadata?.registration_id || 
    inv.bookingId || 
    inv.booking_id || 
    inv.referenceId || 
    inv.reference_id || 
    ''
  ).trim();
  
  if (regId && invRegId && (invRegId === regId || invRegId.includes(regId) || regId.includes(invRegId))) {
    return true;
  }

  if (regId && Array.isArray(inv.items)) {
    const itemMatch = inv.items.some((item: any) => {
      const itemRegId = String(
        item.registrationId || 
        item.registration_id || 
        item.registration?._id || 
        item.registration || 
        item.bookingId || 
        item.booking_id || 
        ''
      ).trim();
      return itemRegId && (itemRegId === regId || itemRegId.includes(regId) || regId.includes(itemRegId));
    });
    if (itemMatch) return true;
  }

  const invTournId = String(
    inv.tournamentId || 
    inv.tournament_id || 
    inv.tournament?._id || 
    inv.tournament || 
    inv.metadata?.tournamentId || 
    inv.metadata?.tournament_id || 
    ''
  ).trim();
  
  if (regTournId && invTournId && (invTournId === regTournId || invTournId.includes(regTournId) || regTournId.includes(invTournId))) {
    return true;
  }

  if (regTournId && Array.isArray(inv.items)) {
    const itemMatch = inv.items.some((item: any) => {
      const itemTournId = String(item.tournamentId || item.tournament_id || item.tournament?._id || item.tournament || '').trim();
      return itemTournId && (itemTournId === regTournId || itemTournId.includes(regTournId) || regTournId.includes(itemTournId));
    });
    if (itemMatch) return true;
  }

  const invOrderId = String(inv.orderId || inv.order_id || inv.paymentOrderId || inv.razorpayOrderId || inv.metadata?.orderId || '').trim();
  if (regOrderId && invOrderId && regOrderId === invOrderId) {
    return true;
  }

  const invTransId = String(inv.paymentId || inv.payment_id || inv.transactionId || inv.transaction_id || inv.razorpayPaymentId || inv.metadata?.transactionId || '').trim();
  if (regTransId && invTransId && regTransId === invTransId) {
    return true;
  }

  if (regTournName && regTournName.length >= 3) {
    const invTitle = String(
      inv.title || 
      inv.tournamentName || 
      inv.tournament_name || 
      inv.description || 
      inv.name || 
      inv.metadata?.tournamentName || 
      inv.metadata?.tournament_name || 
      ''
    ).toLowerCase();
    if (invTitle.includes(regTournName) || regTournName.includes(invTitle)) {
      return true;
    }
  }

  const invPhone = cleanDigits(inv.phone || inv.mobileNumber || inv.mobile_number || inv.customerPhone || inv.user?.phone);
  if (regPhone && invPhone && regPhone === invPhone && isTournamentInvoice(inv)) {
    const regCategory = String(reg.categoryName || reg.category || '').toLowerCase();
    const invDesc = String(inv.title || inv.description || '').toLowerCase();
    if (!regCategory || !invDesc || invDesc.includes(regCategory) || regCategory.includes(invDesc)) {
      return true;
    }
  }

  return false;
};

export const isTournamentInvoice = (inv: any): boolean => {
  if (!inv) return false;
  const type = String(inv.type || '').toLowerCase();

  if (type.includes('tournament') || type.includes('novare') || type.includes('competition') || type.includes('event')) {
    return true;
  }

  if (
    inv.tournamentId || 
    inv.tournament_id || 
    inv.tournament || 
    inv.registrationId || 
    inv.registration_id || 
    inv.registration || 
    inv.metadata?.tournamentId || 
    inv.metadata?.tournament_id || 
    inv.metadata?.registrationId || 
    inv.metadata?.registration_id
  ) {
    return true;
  }

  const title = String(inv.title || inv.description || inv.name || '').toLowerCase();
  if (
    title.includes('tournament') || 
    title.includes('championship') || 
    title.includes('cup') || 
    title.includes('league') ||
    title.includes('trophy') ||
    title.includes('open') ||
    title.includes('slam') ||
    title.includes('entry')
  ) {
    return true;
  }

  if (!type.includes('coaching') && !title.includes('coaching session') && !title.includes('coach booking')) {
    return true;
  }

  return false;
};

export const isRegistrationConfirmed = (
  reg: any, 
  locallyConfirmedIds: string[] = [], 
  invoices: any[] = []
): boolean => {
  if (!reg) return false;
  const rid = String(reg._id || reg.id || '').trim();
  const tId = String(reg.tournamentId?._id || reg.tournamentId || reg.tournament?._id || reg.tournament || '').trim();

  const hasInvoice = invoices.some(inv => invoiceMatchesRegistration(inv, reg));
  if (hasInvoice) return true;

  if ((rid && locallyConfirmedIds.includes(rid)) || (tId && locallyConfirmedIds.includes(tId))) {
    return true;
  }

  const paymentStatus = String(reg?.paymentStatus || '').toUpperCase();
  const registrationStatus = String(reg?.registrationStatus || reg?.status || '').toUpperCase();

  const isPaid = 
    paymentStatus === 'PAID' || 
    paymentStatus === 'COMPLETED' || 
    paymentStatus === 'VERIFIED' || 
    paymentStatus === 'SUCCESS';
  if (isPaid) return true;

  const isConfirmed = 
    registrationStatus === 'CONFIRMED' || 
    registrationStatus === 'VERIFIED' || 
    registrationStatus === 'REGISTERED' || 
    registrationStatus === 'SUCCESS' || 
    registrationStatus === 'COMPLETED';
  if (isConfirmed && paymentStatus !== 'REFUNDED') return true;

  if (reg?.invoiceId || reg?.invoice || reg?.invoiceNumber) {
    return true;
  }

  return false;
};

export interface ProcessedTournamentsResult {
  confirmedRegistrations: any[];
  pendingRegistrations: any[];
  allInvoices: any[];
  totalPaidAmount: number;
}

export const processTournamentRegistrations = ({
  rawRegistrations,
  invoicesResponse,
  locallyConfirmedIds = [],
  deletedIds = [],
}: {
  rawRegistrations: any;
  invoicesResponse: any;
  locallyConfirmedIds: string[];
  deletedIds: string[];
}): ProcessedTournamentsResult => {
  const allInvoices = normalizeInvoices(invoicesResponse);
  const rawList = Array.isArray(rawRegistrations) 
    ? rawRegistrations 
    : (rawRegistrations?.registrations || rawRegistrations?.data || []);

  const matchedInvoiceIds = new Set<string>();
  const confirmedTournamentIds = new Set<string>();
  const confirmedTournamentNames = new Set<string>();

  const confirmedRegistrations: any[] = [];
  const candidatePendingRegistrations: any[] = [];

  rawList.forEach((regItem: any) => {
    if (!regItem) return;
    const reg = { ...regItem };
    const rid = String(reg._id || reg.id || '').trim();
    const tId = String(reg.tournamentId?._id || reg.tournamentId || reg.tournament?._id || reg.tournament || '').trim();
    const tName = String(reg.tournament?.name || reg.tournamentName || reg.tournamentId?.name || '').trim();

    const matchingInvoice = allInvoices.find(inv => invoiceMatchesRegistration(inv, reg));
    
    if (matchingInvoice) {
      const invId = matchingInvoice._id || matchingInvoice.id;
      if (invId) matchedInvoiceIds.add(invId);

      reg.paymentStatus = 'PAID';
      reg.registrationStatus = 'CONFIRMED';
      reg.status = 'CONFIRMED';
      reg.isPaid = true;
      reg.invoiceId = invId;
      reg.invoiceNumber = matchingInvoice.invoiceNumber || matchingInvoice.number;
      reg.amount = Number(reg.amount || matchingInvoice.total || matchingInvoice.amount || matchingInvoice.totalAmount || 0);
      reg.matchedInvoice = matchingInvoice;
      if (matchingInvoice.tournamentName && !reg.tournamentName) {
        reg.tournamentName = matchingInvoice.tournamentName;
      }

      confirmedRegistrations.push(reg);
      if (tId) confirmedTournamentIds.add(tId);
      if (tName.length >= 3) confirmedTournamentNames.add(tName.toLowerCase());
      return;
    }

    if (isRegistrationConfirmed(reg, locallyConfirmedIds, allInvoices)) {
      confirmedRegistrations.push(reg);
      if (tId) confirmedTournamentIds.add(tId);
      if (tName.length >= 3) confirmedTournamentNames.add(tName.toLowerCase());
    } else {
      if (rid && deletedIds.includes(rid)) return;
      candidatePendingRegistrations.push(reg);
    }
  });

  allInvoices.forEach((inv: any) => {
    const invId = inv._id || inv.id;
    if (invId && matchedInvoiceIds.has(invId)) return;

    if (!isTournamentInvoice(inv)) return;

    const invTournId = String(
      inv.tournamentId?._id || 
      inv.tournamentId || 
      inv.tournament_id || 
      inv.tournament?._id || 
      inv.tournament || 
      inv.metadata?.tournamentId || 
      inv.metadata?.tournament_id || 
      ''
    ).trim();

    const invRegId = String(
      inv.registrationId || 
      inv.registration_id || 
      inv.registration?._id || 
      inv.registration || 
      inv.metadata?.registrationId || 
      inv.metadata?.registration_id || 
      inv.bookingId || 
      inv.booking_id || 
      inv.referenceId || 
      inv.reference_id || 
      ''
    ).trim();

    const invTournName = String(
      inv.tournamentName || 
      inv.tournament_name || 
      inv.tournament?.name || 
      inv.tournament?.title || 
      inv.metadata?.tournamentName || 
      inv.metadata?.tournament_name || 
      inv.items?.[0]?.name || 
      inv.items?.[0]?.tournamentName || 
      inv.title || 
      inv.name || 
      inv.description || 
      ''
    ).trim();

    const existing = confirmedRegistrations.find(r => {
      const rid = String(r._id || r.id || '').trim();
      const rTid = String(r.tournamentId?._id || r.tournamentId || r.tournament?._id || r.tournament || '').trim();
      const rName = String(r.tournament?.name || r.tournamentName || r.tournamentId?.name || '').trim().toLowerCase();

      if (invRegId && rid && (rid === invRegId || rid.includes(invRegId) || invRegId.includes(rid))) return true;
      if (invTournId && rTid && (rTid === invTournId || rTid.includes(invTournId) || invTournId.includes(rTid))) return true;
      if (invTournName.length >= 4 && rName.length >= 4 && (rName.includes(invTournName.toLowerCase()) || invTournName.toLowerCase().includes(rName))) return true;
      return false;
    });

    if (existing) {
      if (!existing.invoiceId) existing.invoiceId = invId;
      if (!existing.invoiceNumber) existing.invoiceNumber = inv.invoiceNumber || inv.number;
      if (!existing.matchedInvoice) existing.matchedInvoice = inv;
      if (invId) matchedInvoiceIds.add(invId);
      return;
    }

    const targetRegId = invRegId || invId || `tourn_reg_${Date.now()}`;
    const displayTournamentName = invTournName || (invTournId ? `Tournament #${invTournId.slice(-6)}` : 'Tournament Registration');

    const synthReg = {
      _id: targetRegId,
      id: targetRegId,
      registrationId: targetRegId,
      tournamentId: inv.tournament || inv.tournamentId || {
        _id: invTournId || `synth_t_${invId}`,
        name: displayTournamentName,
      },
      tournamentName: displayTournamentName,
      categoryName: String(
        inv.categoryName || 
        inv.category_name || 
        inv.category?.name || 
        inv.category || 
        inv.metadata?.categoryName || 
        inv.metadata?.category || 
        'Confirmed Entry'
      ),
      childName: String(
        inv.participantName || 
        inv.participant_name || 
        inv.childName || 
        inv.child_name || 
        inv.metadata?.participantName || 
        inv.metadata?.childName || 
        ''
      ),
      participantName: String(
        inv.participantName || 
        inv.participant_name || 
        inv.childName || 
        inv.child_name || 
        inv.metadata?.participantName || 
        'Athlete'
      ),
      phone: String(
        inv.phone || 
        inv.mobileNumber || 
        inv.mobile_number || 
        inv.customerPhone || 
        inv.user?.phone || 
        ''
      ),
      email: String(inv.email || inv.user?.email || ''),
      amount: Number(inv.total || inv.amount || inv.totalAmount || inv.subtotal || 0),
      fee: Number(inv.total || inv.amount || inv.totalAmount || inv.subtotal || 0),
      paymentStatus: 'PAID',
      registrationStatus: 'CONFIRMED',
      status: 'CONFIRMED',
      isPaid: true,
      createdAt: inv.createdAt || inv.date || inv.invoiceDate || new Date().toISOString(),
      invoiceId: invId,
      invoiceNumber: inv.invoiceNumber || inv.number || '',
      matchedInvoice: inv,
      isFromInvoice: true,
    };

    confirmedRegistrations.push(synthReg);
    if (invId) matchedInvoiceIds.add(invId);
    if (invTournId) confirmedTournamentIds.add(invTournId);
    if (displayTournamentName.length >= 3) confirmedTournamentNames.add(displayTournamentName.toLowerCase());
  });

  const pendingRegistrations = candidatePendingRegistrations.filter((reg: any) => {
    const tId = String(reg.tournamentId?._id || reg.tournamentId || reg.tournament?._id || reg.tournament || '').trim();
    const tName = String(reg.tournament?.name || reg.tournamentName || reg.tournamentId?.name || '').trim().toLowerCase();

    if (tId && confirmedTournamentIds.has(tId)) return false;
    if (tName && tName.length >= 3 && confirmedTournamentNames.has(tName)) return false;

    return true;
  });

  let totalPaidAmount = 0;
  confirmedRegistrations.forEach((reg: any) => {
    totalPaidAmount += Number(reg.amount || reg.fee || 0);
  });

  return {
    confirmedRegistrations,
    pendingRegistrations,
    allInvoices,
    totalPaidAmount,
  };
};

/**
 * Parses raw date and optional time into a Date object.
 * If isEndOfDay is true and no specific non-zero time was provided, defaults to 23:59:59.999.
 */
export const parseTournamentDateTime = (rawDate: any, rawTime?: any, isEndOfDay: boolean = true): Date | null => {
  if (!rawDate) return null;
  try {
    let parsedDateTime: Date | null = null;

    if (rawDate instanceof Date) {
      parsedDateTime = new Date(rawDate.getTime());
    } else if (typeof rawDate === 'string') {
      const trimmed = rawDate.trim();
      // Check if it has an explicit time part (ISO 'T' or space) with non-zero hours/minutes
      if (trimmed.includes('T') || trimmed.includes(' ')) {
        const parsed = new Date(trimmed);
        if (!isNaN(parsed.getTime())) {
          const hasNonZeroTime = parsed.getHours() !== 0 || parsed.getMinutes() !== 0 || parsed.getSeconds() !== 0;
          if (hasNonZeroTime && !rawTime) {
            parsedDateTime = parsed;
          }
        }
      }

      if (!parsedDateTime) {
        let datePart = trimmed.split('T')[0].split(' ')[0];
        if (datePart && datePart.includes('-')) {
          const [y, m, d] = datePart.split('-').map(Number);
          if (y && m && d) {
            let hours = isEndOfDay ? 23 : 0;
            let minutes = isEndOfDay ? 59 : 0;
            let seconds = isEndOfDay ? 59 : 0;
            let ms = isEndOfDay ? 999 : 0;

            if (rawTime && typeof rawTime === 'string') {
              const trimmedTime = rawTime.trim();
              const isPM = /pm/i.test(trimmedTime);
              const isAM = /am/i.test(trimmedTime);
              const cleanTime = trimmedTime.replace(/[^\d:]/g, '');
              const timeParts = cleanTime.split(':').map(Number);

              if (timeParts.length >= 1 && !isNaN(timeParts[0])) {
                hours = timeParts[0];
                minutes = timeParts.length >= 2 && !isNaN(timeParts[1]) ? timeParts[1] : 0;
                seconds = timeParts.length >= 3 && !isNaN(timeParts[2]) ? timeParts[2] : 0;
                ms = 0;

                if (isPM && hours < 12) {
                  hours += 12;
                } else if (isAM && hours === 12) {
                  hours = 0;
                }
              }
            }

            parsedDateTime = new Date(y, m - 1, d, hours, minutes, seconds, ms);
          }
        }
      }

      if (!parsedDateTime) {
        const fallback = new Date(trimmed);
        if (!isNaN(fallback.getTime())) {
          parsedDateTime = fallback;
        }
      }
    } else if (typeof rawDate === 'number') {
      const parsed = new Date(rawDate);
      if (!isNaN(parsed.getTime())) {
        parsedDateTime = parsed;
      }
    }

    return parsedDateTime;
  } catch {
    return null;
  }
};

/**
 * Checks whether a tournament is completed / ended based on status or end date & time.
 */
export const isTournamentCompleted = (tournament: any): boolean => {
  if (!tournament) return false;

  // 1. Direct status flags
  const status = String(tournament.status || tournament.state || '').toLowerCase().trim();
  if (['completed', 'past', 'finished', 'closed', 'ended', 'archived', 'cancelled', 'inactive'].includes(status)) {
    return true;
  }
  if (tournament.isCompleted === true || tournament.hasEnded === true || tournament.isClosed === true) {
    return true;
  }

  const now = new Date();

  // 2. Resolve target end date and end time
  const rawEndDate = tournament.endDate || tournament.end_date || tournament.tournamentEndDate || tournament.to_date;
  const rawStartDate = tournament.startDate || tournament.start_date || tournament.tournamentStartDate || tournament.from_date || tournament.date;
  const rawEndTime = tournament.endTime || tournament.end_time || tournament.time;

  // If neither start nor end date is provided, we cannot determine it has ended
  const dateTarget = rawEndDate || rawStartDate;
  if (!dateTarget) return false;

  const endDateTime = parseTournamentDateTime(dateTarget, rawEndTime, true);
  if (endDateTime && !isNaN(endDateTime.getTime())) {
    return endDateTime.getTime() < now.getTime();
  }

  return false;
};

/**
 * Checks whether registration for a tournament is closed.
 * Considers:
 * 1. Completed / concluded tournaments
 * 2. Explicit boolean flags (registrationClosed, isRegistrationClosed, isRegistrationOpen === false, etc.)
 * 3. Status string matches ('registration_closed', 'closed', etc.)
 * 4. Registration deadline / end date (registrationEndDate, registrationDeadline, etc.)
 * 5. Tournament start date (tournaments already underway do not accept registrations)
 * 6. Capacity limits (maxTeams or categories full)
 */
export const isTournamentRegistrationClosed = (tournament: any): boolean => {
  if (!tournament) return false;

  // 1. If tournament itself is completed, registrations are closed
  if (isTournamentCompleted(tournament)) {
    return true;
  }

  // 2. Direct boolean flags
  if (
    tournament.registrationClosed === true ||
    tournament.isRegistrationClosed === true ||
    tournament.registration_closed === true ||
    tournament.is_registration_closed === true ||
    tournament.isRegistrationOpen === false ||
    tournament.registrationOpen === false ||
    tournament.is_registration_open === false ||
    tournament.registration_open === false ||
    tournament.canRegister === false ||
    tournament.isRegisterable === false ||
    tournament.allowRegistration === false ||
    tournament.allowRegistrations === false ||
    tournament.isFull === true ||
    tournament.capacityFull === true
  ) {
    return true;
  }

  // 3. Status string checks
  const status = String(tournament.status || tournament.state || '').toLowerCase().trim();
  const closedStatuses = [
    'registration_closed',
    'registration-closed',
    'registrationclosed',
    'reg_closed',
    'closed',
    'completed',
    'past',
    'finished',
    'ended',
    'archived',
    'cancelled',
    'inactive',
    'full',
    'suspended'
  ];
  if (closedStatuses.includes(status)) {
    return true;
  }

  const regStatus = String(
    tournament.registrationStatus || 
    tournament.registration_status || 
    tournament.registrationState || 
    tournament.regStatus || 
    ''
  ).toLowerCase().trim();

  if (['closed', 'ended', 'past', 'finished', 'completed', 'cancelled', 'inactive', 'stopped', 'full'].includes(regStatus)) {
    return true;
  }

  const now = new Date();

  // 4. Registration End Date / Deadline checks
  const rawRegEndDate = 
    tournament.registrationEndDate || 
    tournament.registration_end_date || 
    tournament.registrationDeadline || 
    tournament.registration_deadline || 
    tournament.registrationEnd || 
    tournament.registration_end || 
    tournament.lastDateToRegister || 
    tournament.last_date_to_register || 
    tournament.registrationCloseDate || 
    tournament.registration_close_date || 
    tournament.regEndDate || 
    tournament.reg_end_date || 
    tournament.regDeadline;

  const rawRegEndTime = 
    tournament.registrationEndTime || 
    tournament.registration_end_time || 
    tournament.regEndTime;

  if (rawRegEndDate) {
    const regDeadline = parseTournamentDateTime(rawRegEndDate, rawRegEndTime, true);
    if (regDeadline && !isNaN(regDeadline.getTime())) {
      if (regDeadline.getTime() <= now.getTime()) {
        return true;
      }
    }
  }

  // 5. If no explicit registration deadline is set, check tournament start date.
  // Sports tournaments do not accept new registrations once the tournament has already started.
  const rawStartDate = tournament.startDate || tournament.start_date || tournament.tournamentStartDate || tournament.from_date || tournament.date;
  const rawStartTime = tournament.startTime || tournament.start_time || tournament.time;
  if (!rawRegEndDate && rawStartDate) {
    const startDateTime = parseTournamentDateTime(rawStartDate, rawStartTime, false);
    if (startDateTime && !isNaN(startDateTime.getTime())) {
      if (startDateTime.getTime() <= now.getTime()) {
        return true;
      }
    }
  }

  // 6. Capacity check: if maxTeams is reached
  if (
    typeof tournament.maxTeams === 'number' &&
    typeof tournament.registeredTeams === 'number' &&
    tournament.maxTeams > 0 &&
    tournament.registeredTeams >= tournament.maxTeams
  ) {
    return true;
  }

  // 7. Check if all categories have capacity full
  if (Array.isArray(tournament.categories) && tournament.categories.length > 0) {
    const allCategoriesFull = tournament.categories.every((c: any) => {
      if (!c || typeof c !== 'object') return false;
      if (c.isFull === true || c.capacityFull === true || c.isClosed === true) return true;
      const cap = Number(c.capacity || c.maxCapacity || c.maxPlayers || c.maxTeams || 0);
      const registered = Number(c.registeredCount || c.registeredPlayers || c.registeredTeams || c.totalRegistrations || 0);
      return cap > 0 && registered >= cap;
    });
    if (allCategoriesFull) {
      return true;
    }
  }

  return false;
};

/**
 * Helper to determine if a tournament should be visible in explore/register lists.
 */
export const shouldShowTournamentInExplore = (tournament: any): boolean => {
  if (!tournament) return false;
  if (isTournamentCompleted(tournament)) return false;
  if (isTournamentRegistrationClosed(tournament)) return false;
  return true;
};
