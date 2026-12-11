import { format, parse, isBefore, isAfter, startOfMonth, endOfMonth, eachDayOfInterval, getDay, addDays, differenceInMinutes, parseISO } from 'date-fns';
import type { Employee, AttendanceRecord, Settings, AttendanceStatus, SalaryAdvance, PayrollRecord, Holiday, WeeklyOff } from '../types';

export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

export function getCurrentDateString(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function getCurrentTimeString(): string {
  return format(new Date(), 'HH:mm:ss');
}

export function getCurrentDateTimeString(): string {
  return new Date().toISOString();
}

/**
 * Format a time. `punchIn`/`punchOut` are stored as *time-only* strings
 * ("09:15:30"). `parseISO` (and `new Date()`) cannot parse a bare time and
 * returns Invalid Date, so `format()` then throws "RangeError: Invalid time
 * value" — this was the crash on the Attendance/Kiosk/Payroll screens. We parse
 * time-only strings by hand and anchor them to today's date.
 */
export function formatTime(date: Date | string): string {
  if (date == null || (typeof date === 'string' && date.trim() === '')) return '';
  if (typeof date === 'string') {
    const trimmed = date.trim();
    const m = /^([0-9]{1,2}):([0-9]{1,2})(?::([0-9]{1,2}))?$/.exec(trimmed);
    if (m) {
      const now = new Date();
      const d = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        parseInt(m[1], 10),
        parseInt(m[2], 10),
        m[3] ? parseInt(m[3], 10) : 0,
      );
      return format(d, 'hh:mm:ss a');
    }
    // Full date/datetime string — parseISO is safe here.
    const parsed = parseISO(trimmed);
    if (!isNaN(parsed.getTime())) return format(parsed, 'hh:mm:ss a');
    return trimmed;
  }
  const d = date;
  return isNaN(d.getTime()) ? '' : format(d, 'hh:mm:ss a');
}

export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return format(d, 'MMM dd, yyyy');
}

export function formatDateShort(date: Date | string): string {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return format(d, 'dd/MM/yyyy');
}

export function parseTimeString(timeStr: string): Date {
  const [hours, minutes] = timeStr.split(':').map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
}

export function getAttendanceStatus(
  punchInTime: string,
  settings: Settings
): AttendanceStatus {
  const punchIn = parseTimeString(punchInTime);
  const fullDayCutoff = parseTimeString(settings.fullDayCutoff);
  const halfDayCutoff = parseTimeString(settings.halfDayCutoff);

  if (isBefore(punchIn, fullDayCutoff) || punchIn.getTime() === fullDayCutoff.getTime()) {
    return 'full';
  }
  if (isAfter(punchIn, fullDayCutoff) && (isBefore(punchIn, halfDayCutoff) || punchIn.getTime() === halfDayCutoff.getTime())) {
    return 'half';
  }
  return 'holiday';
}

export function getCurrentCutoffStatus(settings: Settings): AttendanceStatus {
  const now = new Date();
  const currentTime = format(now, 'HH:mm');
  return getAttendanceStatus(currentTime, settings);
}

export function calculateWorkedDuration(punchIn: string, punchOut: string): number {
  const start = parseTimeString(punchIn);
  const end = parseTimeString(punchOut);
  return differenceInMinutes(end, start);
}

export function formatDuration(minutes: number): string {
  if (minutes <= 0) return '0h 0m';
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours}h ${mins}m`;
}

export function getWorkingDaysInMonth(year: number, month: number, settings: Settings): number {
  const start = startOfMonth(new Date(year, month - 1));
  const end = endOfMonth(new Date(year, month - 1));
  const days = eachDayOfInterval({ start, end });
  const weeklyOffs = settings.weeklyOffs;

  let holidays = 0;
  try {
    const storedHolidays = localStorage.getItem('ms-trading-holidays');
    if (storedHolidays) {
      const parsed: Holiday[] = JSON.parse(storedHolidays);
      const monthStr = `${year}-${month.toString().padStart(2, '0')}`;
      holidays = parsed.filter(h => h.date.startsWith(monthStr)).length;
    }
  } catch {}

  return days.filter(day => {
    const dayOfWeek = getDay(day);
    if (weeklyOffs.includes(dayOfWeek)) return false;
    return true;
  }).length - holidays;
}

export function calculateSalary(
  employee: Employee,
  attendanceRecords: AttendanceRecord[],
  advances: SalaryAdvance[],
  month: number,
  year: number,
  settings: Settings
): PayrollRecord {
  const totalWorkingDays = getWorkingDaysInMonth(year, month, settings);
  const perDayRate = employee.monthlySalary / totalWorkingDays;

  const monthStr = `${year}-${month.toString().padStart(2, '0')}`;
  const monthRecords = attendanceRecords.filter(r =>
    r.employeeId === employee.id && r.date.startsWith(monthStr)
  );

  const fullDays = monthRecords.filter(r => r.status === 'full').length;
  const halfDays = monthRecords.filter(r => r.status === 'half').length;
  const holidays = monthRecords.filter(r => r.status === 'holiday').length;
  const absentDays = totalWorkingDays - fullDays - halfDays - holidays;

  const earnedSalary = (fullDays * perDayRate) + (halfDays * perDayRate * 0.5);

  const monthAdvances = advances.filter(a =>
    a.employeeId === employee.id &&
    a.date.startsWith(monthStr)
  );

  const advancesTotal = monthAdvances
    .filter(a => a.type === 'advance' || a.type === 'deduction')
    .reduce((sum, a) => sum + a.amount, 0);

  const bonusTotal = monthAdvances
    .filter(a => a.type === 'bonus')
    .reduce((sum, a) => sum + a.amount, 0);

  const overtimeTotal = monthAdvances
    .filter(a => a.type === 'overtime')
    .reduce((sum, a) => sum + a.amount, 0);

  const netPayable = earnedSalary + bonusTotal + overtimeTotal - advancesTotal;

  return {
    id: generateId(),
    employeeId: employee.id,
    month,
    year,
    totalWorkingDays,
    fullDays,
    halfDays,
    holidays,
    absentDays,
    perDayRate: Math.round(perDayRate * 100) / 100,
    earnedSalary: Math.round(earnedSalary * 100) / 100,
    advances: Math.round(advancesTotal * 100) / 100,
    deductions: 0,
    bonus: Math.round(bonusTotal * 100) / 100,
    overtime: Math.round(overtimeTotal * 100) / 100,
    netPayable: Math.round(netPayable * 100) / 100,
    generatedAt: getCurrentDateTimeString(),
    generatedBy: 'system',
  };
}

export function calculateLiveStats(
  employee: Employee,
  attendanceRecords: AttendanceRecord[],
  advances: SalaryAdvance[],
  settings: Settings
): {
  totalMinutes: number;
  fullDays: number;
  halfDays: number;
  holidays: number;
  earnedSalary: number;
  workedDuration: string;
} {
  const today = getCurrentDateString();
  const startOfMonthStr = format(startOfMonth(new Date()), 'yyyy-MM-dd');

  const periodRecords = attendanceRecords.filter(r =>
    r.employeeId === employee.id &&
    r.date >= startOfMonthStr &&
    r.date <= today
  );

  const totalMinutes = periodRecords.reduce((sum, r) => sum + (r.workedDuration || 0), 0);
  const fullDays = periodRecords.filter(r => r.status === 'full').length;
  const halfDays = periodRecords.filter(r => r.status === 'half').length;
  const holidays = periodRecords.filter(r => r.status === 'holiday').length;

  const totalWorkingDays = getWorkingDaysInMonth(new Date().getFullYear(), new Date().getMonth() + 1, settings);
  const perDayRate = employee.monthlySalary / totalWorkingDays;
  const earnedSalary = (fullDays * perDayRate) + (halfDays * perDayRate * 0.5);

  return {
    totalMinutes,
    fullDays,
    halfDays,
    holidays,
    earnedSalary: Math.round(earnedSalary * 100) / 100,
    workedDuration: formatDuration(totalMinutes),
  };
}

export function isWeeklyOff(date: string, weeklyOffs: number[]): boolean {
  const day = getDay(parseISO(date));
  return weeklyOffs.includes(day);
}

export function isHoliday(date: string, holidays: Holiday[]): boolean {
  return holidays.some(h => h.date === date);
}

export function getStatusBadgeClass(status: AttendanceStatus): string {
  switch (status) {
    case 'full': return 'badge-full';
    case 'half': return 'badge-half';
    case 'holiday': return 'badge-holiday';
    case 'absent': return 'badge-holiday';
    default: return 'badge-holiday';
  }
}

export function getStatusLabel(status: AttendanceStatus): string {
  switch (status) {
    case 'full': return 'Full Day';
    case 'half': return 'Half Day';
    case 'holiday': return 'After 2:00 PM — Holiday Counted';
    case 'absent': return 'Absent';
    default: return 'Unknown';
  }
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCurrencyDecimal(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function animateCounter(
  element: HTMLElement,
  start: number,
  end: number,
  duration: number = 1000,
  formatter: (n: number) => string = n => n.toLocaleString()
): void {
  const startTime = performance.now();
  const animate = (currentTime: number) => {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = start + (end - start) * eased;
    element.textContent = formatter(current);
    if (progress < 1) {
      requestAnimationFrame(animate);
    } else {
      element.textContent = formatter(end);
    }
  };
  requestAnimationFrame(animate);
}

export function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportToCSV(data: any[], filename: string): void {
  if (data.length === 0) return;
  const headers = Object.keys(data[0]);
  const csv = [
    headers.join(','),
    ...data.map(row => headers.map(h => {
      const val = row[h];
      if (val === null || val === undefined) return '';
      if (typeof val === 'string' && val.includes(',')) return `"${val}"`;
      return val;
    }).join(','))
  ].join('\n');
  downloadFile(csv, filename, 'text/csv');
}

export function exportToExcel(data: any[], filename: string, sheetName: string = 'Sheet1'): void {
  try {
    const XLSX = require('xlsx');
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, filename);
  } catch (error) {
    console.error('Excel export failed, falling back to CSV:', error);
    exportToCSV(data, filename.replace('.xlsx', '.csv'));
  }
}

export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout | null = null;
  return (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

export function throttle<T extends (...args: any[]) => any>(
  func: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle = false;
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => inThrottle = false, limit);
    }
  };
}
export { isWeekend } from "date-fns";

export { format, parseISO, addDays, startOfMonth, endOfMonth, eachDayOfInterval, getDay } from "date-fns";

export function calculateWorkedMinutes(punchIn: string, punchOut?: string): number {
  if (!punchIn || !punchOut) return 0;
  const [inH, inM] = punchIn.split(":").map(Number);
  const [outH, outM] = punchOut.split(":").map(Number);
  if (isNaN(inH) || isNaN(inM) || isNaN(outH) || isNaN(outM)) return 0;
  return Math.max(0, (outH * 60 + outM) - (inH * 60 + inM));
}
