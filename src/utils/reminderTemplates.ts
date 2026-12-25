import type { ReminderLanguage, ReminderTone } from '../types/domain';
import { formatINR } from './money.ts';
import { formatShortDate } from './invoices.ts';

export interface ReminderTemplateInput {
  clientName: string;
  businessName: string;
  invoiceNumber: string;
  outstandingPaise: number;
  dueDateISO: string;
  overdueDays: number;
  language: ReminderLanguage;
  tone: ReminderTone;
  previousReminderCount: number;
  upiId?: string;
}

export function generateTemplateReminder(input: ReminderTemplateInput): string {
  const firstName = input.clientName.trim().split(/\s+/)[0] || input.clientName.trim() || 'there';
  const amount = formatINR(input.outstandingPaise);
  const due = formatShortDate(input.dueDateISO);
  const upiSuffix = input.upiId?.trim() ? ` You can also settle via UPI: ${input.upiId.trim()}.` : '';
  const upiSuffixHinglish = input.upiId?.trim()
    ? ` UPI par bhi bhej sakte hain: ${input.upiId.trim()}.`
    : '';
  const followUpLine =
    input.previousReminderCount > 0
      ? input.language === 'hinglish'
        ? `Yeh hamara follow-up #${input.previousReminderCount + 1} hai.`
        : `This is follow-up #${input.previousReminderCount + 1} on this invoice.`
      : '';

  if (input.language === 'hinglish') {
    if (input.tone === 'friendly') {
      return `Hi ${firstName}, bas ek friendly reminder tha ki invoice ${input.invoiceNumber} (${amount}) ${
        input.overdueDays > 0 ? `${input.overdueDays} din se pending hai` : `${due} ko due hai`
      }. Jab bhi convenient ho, please payment status update kar dijiyega.${upiSuffixHinglish} Thanks! — ${input.businessName}`;
    }
    if (input.tone === 'professional') {
      return `Hi ${firstName}, hope you're doing well. Invoice ${input.invoiceNumber} for ${amount} (due ${due}) abhi clear hona pending hai.${
        followUpLine ? ` ${followUpLine}` : ''
      } Please confirm kar dein ki payment kab tak process ho jayega.${upiSuffixHinglish} Regards, ${input.businessName}`;
    }
    if (input.tone === 'polite_firm') {
      return `Hi ${firstName}, invoice ${input.invoiceNumber} for ${amount} ka payment ${
        input.overdueDays > 0 ? `${input.overdueDays} din overdue ho chuka hai (due ${due})` : `due date ${due} par hai`
      }.${followUpLine ? ` ${followUpLine}` : ''} Hamare accounts close karne ke liye zaroori hai ki yeh clear ho — please ek confirmed payment date share karein.${upiSuffixHinglish} Thank you, ${input.businessName}`;
    }
    return `Hi ${firstName}, urgent follow-up: invoice ${input.invoiceNumber} (${amount}) ${
      input.overdueDays > 0 ? `${input.overdueDays} din se overdue hai` : `immediately due hai`
    } (due ${due}).${followUpLine ? ` ${followUpLine}` : ''} Please aaj hi payment process karke reference number share karein taaki hum aage ke kaam bina pause ke continue kar sakein.${upiSuffixHinglish} — ${input.businessName}`;
  }

  // English templates
  if (input.tone === 'friendly') {
    return `Hi ${firstName}, just a friendly reminder that invoice ${input.invoiceNumber} for ${amount} ${
      input.overdueDays > 0 ? `was due on ${due} (${input.overdueDays} days ago)` : `is due on ${due}`
    }. Whenever convenient, please let us know when we can expect the payment.${upiSuffix} Thank you! — ${input.businessName}`;
  }
  if (input.tone === 'professional') {
    return `Hi ${firstName}, I hope your week is going well. I'm writing to follow up on invoice ${input.invoiceNumber} for ${amount}, due on ${due}.${
      followUpLine ? ` ${followUpLine}` : ''
    } Could you please share an expected payment date or remittance confirmation?${upiSuffix} Best regards, ${input.businessName}`;
  }
  if (input.tone === 'polite_firm') {
    return `Hi ${firstName}, invoice ${input.invoiceNumber} for ${amount} ${
      input.overdueDays > 0
        ? `is now ${input.overdueDays} days overdue (due ${due})`
        : `is due on ${due}`
    }.${followUpLine ? ` ${followUpLine}` : ''} We'd appreciate it if you could prioritize this settlement and confirm the scheduled transfer date so we can keep our records current.${upiSuffix} Thank you, ${input.businessName}`;
  }
  return `Hi ${firstName}, this is an urgent reminder regarding overdue invoice ${input.invoiceNumber} for ${amount} (due ${due}, ${input.overdueDays} days overdue).${
    followUpLine ? ` ${followUpLine}` : ''
  } Please arrange settlement today and share the payment reference so we can avoid pausing ongoing deliverables.${upiSuffix} Regards, ${input.businessName}`;
}
