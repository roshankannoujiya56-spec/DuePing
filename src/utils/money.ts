/**
 * Integer paise currency utilities for INR.
 * Never store or compute monetary balances with floating-point rupees.
 */

const inrFormatterWithDecimals = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrFormatterWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatINR(paise: number, options?: { decimals?: boolean }): string {
  const safePaise = Number.isFinite(paise) ? Math.round(paise) : 0;
  const rupees = safePaise / 100;
  const showDecimals = options?.decimals ?? safePaise % 100 !== 0;
  return showDecimals
    ? inrFormatterWithDecimals.format(rupees)
    : inrFormatterWhole.format(rupees);
}

export function formatINRCompact(paise: number): string {
  const safePaise = Number.isFinite(paise) ? Math.round(paise) : 0;
  const rupees = safePaise / 100;
  const abs = Math.abs(rupees);
  const sign = rupees < 0 ? '-' : '';
  if (abs >= 10000000) {
    return `${sign}₹${(abs / 10000000).toFixed(2).replace(/\.00$/, '')}Cr`;
  }
  if (abs >= 100000) {
    return `${sign}₹${(abs / 100000).toFixed(2).replace(/\.00$/, '')}L`;
  }
  if (abs >= 1000) {
    return `${sign}₹${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return inrFormatterWhole.format(rupees);
}

/**
 * Safely parses a rupee input string (e.g., "15,000.50" or "25000") into integer paise.
 * Returns null if invalid or non-positive when allowZero is false.
 */
export function parseRupeesToPaise(
  input: string | number,
  options?: { allowZero?: boolean }
): number | null {
  const raw = String(input).replace(/₹/g, '').replace(/,/g, '').trim();
  if (!raw || !/^\d+(\.\d{1,2})?$/.test(raw)) {
    return null;
  }
  const [wholePart, fracPart = ''] = raw.split('.');
  const rupees = Number(wholePart);
  const paisePart = Number(fracPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(rupees) || !Number.isSafeInteger(paisePart)) {
    return null;
  }
  const total = rupees * 100 + paisePart;
  if (!Number.isSafeInteger(total)) {
    return null;
  }
  if (options?.allowZero ? total < 0 : total <= 0) {
    return null;
  }
  return total;
}

export function paiseToRupeeInput(paise: number): string {
  const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
  if (safe % 100 === 0) {
    return String(safe / 100);
  }
  return (safe / 100).toFixed(2);
}

export function getRemainingPaise(amountPaise: number, paidAmountPaise: number): number {
  return Math.max(0, Math.round(amountPaise) - Math.round(paidAmountPaise));
}
