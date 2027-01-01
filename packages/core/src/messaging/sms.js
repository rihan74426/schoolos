import { z } from 'zod';

// GSM 03.38 basic set; extension chars cost 2 septets.
const GSM_BASIC = new Set(
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',
);
const GSM_EXT = new Set('^{}\\[~]|€');

/** SMS cost estimate. Bangla (Unicode) = 70 chars/segment, 67 when split; GSM-7 = 160 / 153. */
export function smsSegments(text) {
  const value = String(text ?? '');
  let septets = 0;
  let gsm = true;
  for (const ch of value) {
    if (GSM_BASIC.has(ch)) septets += 1;
    else if (GSM_EXT.has(ch)) septets += 2;
    else {
      gsm = false;
      break;
    }
  }
  if (gsm) {
    return { encoding: 'GSM7', length: septets, segments: septets === 0 ? 0 : septets <= 160 ? 1 : Math.ceil(septets / 153) };
  }
  const units = value.length; // UTF-16 code units, as carriers count them
  return { encoding: 'UNICODE', length: units, segments: units <= 70 ? 1 : Math.ceil(units / 67) };
}

export const DEFAULT_ABSENCE_TEMPLATES = {
  en: 'Dear guardian, {student} was absent from {school} on {date}.',
  bn: 'প্রিয় অভিভাবক, {student} {date} তারিখে {school}-এ অনুপস্থিত ছিল।',
};

// No marks or grades in the SMS: it only says results exist. The guardian reads them after logging in.
export const DEFAULT_RESULT_TEMPLATES = {
  en: 'Dear guardian, {exam} results for {student} are now available from {school}.',
  bn: 'প্রিয় অভিভাবক, {student}-এর {exam} পরীক্ষার ফলাফল {school} থেকে প্রকাশিত হয়েছে।',
};

// Amount is the unpaid balance, already formatted (e.g. "BDT 1,500.00").
export const DEFAULT_FEE_REMINDER_TEMPLATES = {
  en: 'Dear guardian, {student}: fee of {amount} is due on {date}. {school}',
  bn: 'প্রিয় অভিভাবক, {student}-এর {amount} ফি {date} তারিখে প্রদেয়। {school}',
};

/** Fills {placeholders}; unknown placeholders are left as-is, control characters removed. */
export function renderTemplate(template, vars) {
  return String(template)
    .replace(/\{(\w+)\}/g, (whole, key) => (key in vars ? String(vars[key]) : whole))
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ')
    .trim();
}

export const MESSAGING_PROVIDERS = ['FAKE', 'SMS_NET_BD', 'BULKSMSBD'];

// Only SMS is wired today; WhatsApp joins this enum when its adapter ships.
export const messagingChannelInputSchema = z.object({
  kind: z.literal('SMS'),
  provider: z.enum(MESSAGING_PROVIDERS),
  senderId: z.string().trim().max(20).regex(/^[A-Za-z0-9 ._-]*$/, 'Letters, digits, space . _ - only').optional().default(''),
  // Omitted on edit = keep the stored key.
  apiKey: z.string().trim().min(8, 'API key looks too short').max(200).optional(),
});

/** Language of an alert to one guardian: their own choice when set, else the school's. Only English and Bangla have templates. */
export function alertLocale(guardianLocale, schoolLocale) {
  const pick = guardianLocale === 'en' || guardianLocale === 'bn' ? guardianLocale : schoolLocale;
  return pick === 'bn' ? 'bn' : 'en';
}
