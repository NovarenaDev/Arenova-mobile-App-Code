/**
 * Maps backend machine-readable error codes and HTTP statuses into
 * clear, user-friendly messages without exposing internal version labels.
 */

const ERROR_CODE_MESSAGES: Record<string, string> = {
  // Checkout & Payment (400 / 403 / 409 / 503)
  CHECKOUT_SEAT_UNAVAILABLE: 'This slot is temporarily held from a recent payment attempt (holds last up to 5 minutes). Please try again once the hold expires, or choose another time.',
  CHECKOUT_CUTOFF: 'Bookings close 1 hour before the session starts.',
  CHECKOUT_COACH_ASSIGNED: 'A coach assignment changed for this slot. Please refresh and try again.',
  CHECKOUT_SESSION_CHANGED: 'Session details have changed. Please refresh the slot before proceeding.',
  CHECKOUT_SESSION_CANCELLED: 'This session has been cancelled and can no longer be booked.',
  CHECKOUT_KEY_MISMATCH: 'This checkout attempt does not match the original selection. Please start a fresh booking.',
  CHECKOUT_NOT_FOUND: 'Checkout session was not found. Please start a fresh booking.',
  PARTICIPANT_NOT_OWNED: 'You can only book for yourself or your own registered child.',
  VENUE_OUTSIDE_RADIUS: 'This venue is outside the allowed discovery radius.',
  PAYMENT_NOT_CAPTURED: 'Payment was not captured yet. We will verify your payment status shortly.',
  PAYMENT_ALREADY_CONSUMED: 'This payment has already been applied to a booking.',
  PAYMENT_DUPLICATE_CONFLICT: 'A payment for this booking is already recorded or in progress.',
  PAYMENT_SIGNATURE_INVALID: 'Payment verification signature could not be confirmed. Please contact support.',
  PAYMENT_VERIFICATION_FAILED: 'Payment verification failed. If charged, your booking status will update automatically.',
  CAPTURE_AFTER_DEADLINE: 'Payment was captured after the hold expired and is queued for staff review.',
  CAPTURE_EVENT_UNMATCHED: 'Payment confirmation is still being matched. Please check your booking status shortly.',
  PROVIDER_ORDER_CONFLICT: 'An order conflict occurred with the payment provider. Please refresh and check your bookings.',
  PROVIDER_ORDER_QUOTE_MISMATCH: 'Slot pricing changed during checkout. Please refresh and try again.',
  PRICE_NOT_CONFIGURED: 'Pricing is not yet configured for this slot.',
  PRICING_STALE: 'Slot pricing has been updated. Please refresh to see the current price.',
  SCHEDULE_CANCELLED: 'This schedule has been cancelled.',
  OCCURRENCE_CLOSED: 'This session slot is closed for booking.',
  VENUE_NOT_ENABLED: 'Coaching is currently not enabled at this venue.',
  VENUE_RULES_CHANGED: 'Venue rules changed. Please refresh available slots.',
  CHECKOUT_DISABLED: "Online coaching payments aren't available yet.",
  DIRECT_CHECKOUT_SANDBOX_ONLY: "Online coaching payments aren't available yet.",
  DIRECT_SERVICING_DISABLED: "Online coaching payments aren't available yet.",
  DIRECT_LIVE_INTAKE_RESTRICTED: 'New online coaching checkout is temporarily paused. Existing bookings and order recovery remain available.',
  DIRECT_COACHING_INVALID_INPUT: 'Please check your booking and billing details and try again.',
  INVALID_SCHEDULE_INPUT: 'Please select a valid date and time.',
  DIRECT_QUOTE_STALE: 'This price quote has expired or changed. Refreshing the latest quote.',
  COACH_DISCOVERY_NOT_FOUND: 'This coach is no longer available in your area.',
  COACHING_SLOT_UNAVAILABLE: 'This slot is temporarily held from a recent payment attempt (holds last up to 5 minutes). Please try again once the hold expires, or choose another time.',
  DIRECT_FACILITY_BLOCKED: 'This saved community is currently restricted. Please choose another community or contact support.',
  DIRECT_FACILITY_LOCATION_INVALID: 'Please check the community address, map pin, and state code.',
  DIRECT_COMMUNITY_OUTSIDE_RADIUS: 'This community is outside the coach’s 5 km service area. Please select another community or coach.',
  DIRECT_CUSTOMER_BILLING_UNSUPPORTED: 'Only personal billing addresses are supported for coaching bookings.',
  DIRECT_CHECKOUT_KEY_MISMATCH: 'Order attempt mismatch. Please refresh and start a new checkout.',
  DIRECT_INVOICE_PREPARING: 'Your invoice PDF is still being prepared. Please try again in a few seconds.',
  DIRECT_GEOFENCE_REQUIRED: 'You must be within 100 metres of the booked community to perform this action.',
  DIRECT_SESSION_CODE_INVALID: 'Invalid 4-digit session code. Please double-check with the customer.',
  DIRECT_SESSION_CODE_ATTEMPTS_EXHAUSTED: 'Too many invalid code attempts. Please contact support.',
  DIRECT_SESSION_MINIMUM_DURATION: 'Session cannot be completed before 48 minutes have elapsed.',
  DIRECT_BANK_UNVERIFIED: 'Please verify your bank account before requesting a withdrawal.',
  DIRECT_COACH_FINANCIAL_INELIGIBLE: 'This coach is not yet approved for online bookings. Please select another coach.',
  DIRECT_WITHDRAWAL_ACTIVE: 'You already have an active withdrawal request in progress.',
  COACH_AGREEMENT_CHANGED: 'The coach agreement has been updated. Please review and accept the latest terms.',
  AVAILABILITY_REVISION_CONFLICT: 'Availability was updated elsewhere. Please reload your calendar and try again.',
  AVAILABILITY_COMMITMENT_CONFLICT: 'You have an existing confirmed session in this time range. Please retain the range covering your booking.',
  SAVED_COMMUNITY_REVISION_CONFLICT: 'Community details were updated elsewhere. Please reload and try again.',
  CHECKOUT_POLICY_REQUIRED: 'Checkout is temporarily unavailable while booking policies are being updated.',
  COURT_REQUIRED: 'Please select an available court for this session.',
  COURT_ASSIGNMENT_INVALID: 'The selected court assignment is no longer valid. Please refresh slots.',
  COURT_UNAVAILABLE: 'This court is currently unavailable. Please choose another court or time.',
  COURT_TIME_CONFLICT: 'This court has a scheduling conflict at the selected time.',
  PARTICIPANT_TIME_CONFLICT: 'The selected participant already has another session at this time.',
  COURT_INDEX_MIGRATION_REQUIRED: 'Court booking is temporarily unavailable while maintenance completes.',

  // Attendance, Swaps, Disputes & Completion (404 / 409 / 503)
  V4_CODE_REJECTED: 'Invalid session code. Please double-check the 4-digit code (including leading zeros).',
  V4_START_WINDOW: 'Session check-in is only allowed from 15 minutes before until 15 minutes after the scheduled start.',
  V4_GPS_OUTSIDE_VENUE: "Your selected location is outside the venue's allowed area.",
  NO_ELIGIBLE_COACH: 'No eligible coach available for this slot.',
  INDIVIDUAL_RESERVED: 'Already reserved for an individual session.',
  V4_GPS_UNAVAILABLE: 'Live GPS location is required. Please enable location services and try again.',
  V4_COMPLETION_EARLY: 'Session cannot be completed yet. At least 80% of the scheduled duration must elapse.',
  V4_CLOSE_WINDOW: 'The completion window for this session has closed.',
  V4_SESSION_NOT_OPEN: 'This session is not open for this action.',
  V4_SESSION_NOT_STARTED: 'The session has not been started yet.',
  V4_SESSION_STARTED: 'This session has already been started.',
  V4_SESSION_COMPLETED: 'This session has already been completed.',
  V4_ATTENDANCE_EARLY: 'Attendance cannot be marked before the session window opens.',
  V4_ATTENDANCE_FINAL: 'Attendance for this session has already been finalized.',
  V4_ATTENDANCE_STALE: 'Attendance record changed. Please refresh and try again.',
  V4_ATTENDANCE_UNVERIFIED: 'Attendance must be verified before this step can proceed.',
  V4_ATTENDANCE_PRESENT: 'A participant was already marked present for this session.',
  V4_NO_SHOW_CHECKIN_REQUIRED: 'You must check in at the venue before submitting a no-show report.',
  V4_NO_SHOW_EVIDENCE: 'Please attach valid photo or document evidence for the no-show claim.',
  V4_NO_SHOW_FINAL: 'This no-show claim has already been reviewed.',
  V4_SWAP_EXPIRED: 'This replacement coach offer has expired.',
  V4_SWAP_ALREADY_DECIDED: 'A decision has already been recorded for this replacement offer.',
  V4_SWAP_CLOSED: 'This replacement case is already closed.',
  V4_REPLACEMENT_INVALID: 'The selected replacement coach is no longer eligible.',
  V4_SESSION_NOT_CANCELLABLE: 'This session can no longer be cancelled.',
  V4_CANCEL_KEY_MISMATCH: 'Cancellation request conflict. Please refresh the session and try again.',
  V4_CANCELLATION_NOT_AVAILABLE: 'Voluntary cancellation is not available for this booking.',
  V4_CANCELLATION_POLICY_REQUIRED: 'Cancellation is temporarily unavailable while policies are updating.',
  V4_DISPUTE_WINDOW: 'The dispute submission window for this session has closed.',
  V4_DISPUTE_FINAL: 'This dispute has already been resolved.',
  V4_RECORD_NOT_FOUND: 'The requested record could not be found.',
  V4_ATTENDANCE_NOT_FOUND: 'Attendance record not found for this session.',
  V4_ATTENDANCE_DISABLED: 'Attendance verification is currently unavailable.',
  V4_ATTENDANCE_POLICY_REQUIRED: 'Attendance verification is temporarily unavailable.',
  V4_CODE_CONFIGURATION_REQUIRED: 'Session code verification is temporarily unavailable.',
  V4_SWAP_DISABLED: 'Replacement offers are currently unavailable.',
  V4_FINANCIAL_DISABLED: 'Financial actions are temporarily unavailable.',

  // Scheduling, Location, Leave & Availability (404 / 409 / 503)
  VENUE_TIME_CONFLICT: 'This time conflicts with another scheduled session at the venue.',
  SCHEDULE_WRITE_CONFLICT: 'The schedule was updated elsewhere. Please refresh and try again.',
  LOCATION_WRITE_CONFLICT: 'Location details were updated elsewhere. Please refresh and try again.',
  BASE_NOT_APPROVED: 'Your base location must be approved before viewing eligible venues.',
  BASE_CHANGE_NOT_FOUND: 'Base location request was not found.',
  BASE_CHANGE_PENDING: 'You already have a base location change request pending review.',
  BASE_CHANGE_REVIEWED: 'This base location request has already been reviewed.',
  BASE_CHANGE_PAID_WORK: 'Your base location cannot be changed because you have upcoming paid sessions.',
  BASE_CHANGE_STALE: 'Your base location request is out of date. Please reload and submit again.',
  COACH_APPROVAL_REQUIRED: 'Your coach profile must be approved before performing this action.',
  COACH_BUFFER_CONFLICT: 'This conflicts with the 1-hour buffer around another coaching session.',
  COACH_DAY_UNAVAILABLE: 'You are marked unavailable on this date.',
  COACH_ON_LEAVE: 'You have approved leave on this date.',
  AVAILABILITY_DAY_STARTED: "Today's availability cannot be changed after the day has started.",
  EMPLOYMENT_PERMANENT: 'Availability for permanent months is managed through employment and leave.',
  LEAVE_OVERLAP: 'This leave request overlaps with an existing leave request.',
  LEAVE_DAY_STARTED: 'Leave cannot be requested for a day that has already started.',
  LEAVE_NOT_PERMANENT: 'Leave requests are only available for permanent employment months.',
  LEAVE_REVIEWED: 'This leave request has already been reviewed.',
  V4_PAID_LEAVE_ALLOWANCE: 'Paid leave allowance limit reached for this calendar month.',
  V4_HOLIDAY: 'This date is marked as a holiday.',
  V4_WORK_LIMIT: 'This exceeds your daily coaching work limit.',
  V4_WORK_MAXIMUM: 'This exceeds the maximum allowed daily coaching hours.',
  SCHEDULING_DISABLED: 'Scheduling is currently unavailable.',
  SCHEDULING_UNAVAILABLE: 'Scheduling service is temporarily busy. Please try again in a moment.',

  // Provider / Transient (503)
  PROVIDER_ORDER_REVIEW: 'Payment provider is still confirming your order. Please check status before retrying.',
  PROVIDER_RECEIPT_REVIEW: 'Payment receipt is under verification. Please wait a moment and refresh.',
  ORDER_SCAN_INCOMPLETE: 'Payment status check is still in progress. Please refresh shortly.',
  CHECKOUT_INTENT_MISSING: 'Checkout session expired. Please start a fresh booking.',

  // Media / Files (413 / 415)
  LIMIT_FILE_SIZE: 'The selected file is too large. Please choose a smaller file.',
  UNSUPPORTED_FILE_TYPE: 'Unsupported file format. Please choose a valid image or PDF.',
};

export function getFriendlyApiErrorMessage(err: any, fallback = 'Something went wrong. Please try again.'): string {
  const status = err?.response?.status;
  const code = err?.response?.data?.code || err?.code;
  const serverMessage = err?.response?.data?.message;

  if (code && ERROR_CODE_MESSAGES[code]) {
    return ERROR_CODE_MESSAGES[code];
  }

  if (status === 429) {
    const retryAfterRaw = err?.response?.headers?.['retry-after'] ?? err?.response?.headers?.['Retry-After'];
    const retrySeconds = retryAfterRaw ? parseInt(String(retryAfterRaw), 10) : NaN;
    if (!Number.isNaN(retrySeconds) && retrySeconds > 0) {
      return `Too many requests. Try again in ${retrySeconds} seconds.`;
    }
    return 'Too many requests. Please wait a moment before trying again.';
  }

  if (status === 413) {
    return ERROR_CODE_MESSAGES.LIMIT_FILE_SIZE;
  }

  if (status === 415) {
    return ERROR_CODE_MESSAGES.UNSUPPORTED_FILE_TYPE;
  }

  if (typeof serverMessage === 'string' && serverMessage.trim().length > 0) {
    const trimmed = serverMessage.trim();
    const looksLikeRawRouteOrInternal =
      /\/api\//i.test(trimmed) ||
      /^Route\s+.*not\s+found$/i.test(trimmed) ||
      /\bv[234]\b/i.test(trimmed);
    if (!looksLikeRawRouteOrInternal) {
      return trimmed;
    }
  }

  if (typeof err?.message === 'string' && err.message.trim().length > 0) {
    const trimmedErr = err.message.trim();
    if (!/\/api\//i.test(trimmedErr) && !/^Request failed with status code/i.test(trimmedErr)) {
      return trimmedErr;
    }
  }

  return fallback;
}
