const ARABIC_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'إبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
];

export function getTodayDateString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getMonthKeyFromDate(dateStr: string): string {
  if (!dateStr || dateStr.length < 7) {
    return getCurrentMonthKey();
  }
  return dateStr.slice(0, 7);
}

export function getCurrentMonthKey(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatMonthName(monthKey: string): string {
  if (!monthKey || !monthKey.includes('-')) return monthKey;
  const [yearStr, monthStr] = monthKey.split('-');
  const monthIdx = parseInt(monthStr, 10) - 1;
  const monthName = ARABIC_MONTHS[monthIdx] || monthStr;
  return `${monthName} ${yearStr}`;
}

export function getPreviousMonthKey(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  let y = parseInt(yearStr, 10);
  let m = parseInt(monthStr, 10) - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function getNextMonthKey(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  let y = parseInt(yearStr, 10);
  let m = parseInt(monthStr, 10) + 1;
  if (m > 12) {
    m = 1;
    y += 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

/**
 * Format currency using English digits (1, 2, 3...) as requested by the user
 */
export function formatCurrency(amount: number, currency = 'ج.م'): string {
  const rounded = Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return `${rounded} ${currency}`;
}

export function formatCurrencyLatin(amount: number, currency = 'ج.م'): string {
  return formatCurrency(amount, currency);
}

/**
 * Format date in Arabic with English digits (e.g. 5 نوفمبر 2026)
 */
export function formatDateArabic(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const y = parts[0];
      const m = ARABIC_MONTHS[parseInt(parts[1], 10) - 1] || parts[1];
      const d = parseInt(parts[2], 10);
      return `${d} ${m} ${y}`;
    }
  } catch {
    // fallback
  }
  return dateStr;
}

export function generateInvoiceNumber(existingCount = 0): string {
  const now = new Date();
  const year = String(now.getFullYear()).slice(-2);
  const serial = String(existingCount + 1).padStart(3, '0');
  return `فاتورة-${year}-${serial}`;
}

export function generateReceiptNumber(existingCount = 0): string {
  const now = new Date();
  const year = String(now.getFullYear()).slice(-2);
  const serial = String(existingCount + 1).padStart(3, '0');
  return `سند-${year}-${serial}`;
}

export function generateOrderNumber(existingCount = 0): string {
  const now = new Date();
  const year = String(now.getFullYear()).slice(-2);
  const serial = String(existingCount + 1).padStart(3, '0');
  return `طلب-${year}-${serial}`;
}

/**
 * Period filter helpers for operations
 */
export function isDateToday(dateStr: string): boolean {
  if (!dateStr) return false;
  return dateStr.slice(0, 10) === getTodayDateString();
}

export function isDateWithinDays(dateStr: string, days = 7): boolean {
  if (!dateStr) return false;
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const diffTime = now.getTime() - d.getTime();
    const diffDays = diffTime / (1000 * 3600 * 24);
    return diffDays >= -1 && diffDays <= days;
  } catch {
    return false;
  }
}

export function isDateInCurrentMonth(dateStr: string, targetMonthKey?: string): boolean {
  if (!dateStr) return false;
  const monthKey = targetMonthKey || getCurrentMonthKey();
  return dateStr.slice(0, 7) === monthKey;
}

/**
 * Calculate relative time from ISO date string showing exact days and hours (or hours/minutes)
 */
export function getTimeAgoArabic(dateString: string): string {
  if (!dateString) return '';
  const past = new Date(dateString);
  if (isNaN(past.getTime())) return '';

  const diffMs = Date.now() - past.getTime();
  if (diffMs < 0) return 'الآن';

  const totalMinutes = Math.floor(diffMs / 60000);
  const totalHours = Math.floor(totalMinutes / 60);
  const days = Math.floor(totalHours / 24);
  const hours = Math.floor(totalHours % 24);
  const minutes = Math.floor(totalMinutes % 60);

  if (days > 0) {
    if (hours > 0) {
      return `منذ ${days} يوم و ${hours} ساعة`;
    }
    return `منذ ${days} يوم`;
  }
  if (hours > 0) {
    return `منذ ${hours} ساعة`;
  }
  if (minutes > 0) {
    return `منذ ${minutes} دقيقة`;
  }
  return 'الآن';
}

/**
 * Format relative time in Arabic (e.g. منذ 5 دقائق، منذ 3 ساعة، منذ 1 يوم و 6 ساعة)
 */
export function formatTimeAgoArabic(createdAt?: string, dateStr?: string): string {
  if (createdAt) return getTimeAgoArabic(createdAt);
  if (dateStr) return getTimeAgoArabic(dateStr);
  return '';
}

