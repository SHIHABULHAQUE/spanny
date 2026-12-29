/** BullMQ queue names and job names shared by api (producer) and worker (consumer). */
export const Queues = {
  BOOKINGS: 'bookings',
  DISPATCH: 'dispatch',
  PAYMENTS: 'payments',
  INVOICES: 'invoices',
  NOTIFICATIONS: 'notifications',
  PAYOUTS: 'payouts',
  VERIFICATIONS: 'verifications', // RTO / KYC vendor calls
} as const;

export const Jobs = {
  BOOKING_ACCEPT_TIMEOUT: 'booking.acceptTimeout',
  BOOKING_PAYMENT_TIMEOUT: 'booking.paymentTimeout',
  SLOT_HOLD_EXPIRE: 'slot.holdExpire',
  CARWASH_REMINDER: 'carwash.reminder',
  DISPATCH_ROUND: 'dispatch.round',
  PAYMENT_RECONCILE: 'payment.reconcile',
  INVOICE_GENERATE: 'invoice.generate',
  NOTIFY_PUSH: 'notify.push',
  NOTIFY_SMS: 'notify.sms',
  PAYOUT_PROCESS: 'payout.process',
  RTO_VERIFY: 'rto.verify',
  KYC_VERIFY: 'kyc.verify',
} as const;

export const ALL_QUEUES = Object.values(Queues);
