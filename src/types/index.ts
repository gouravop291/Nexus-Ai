export interface Employee {
  id: string;
  name: string;
  role: string;
  phone: string;
  monthlySalary: number;
  fingerprintRegistered: boolean;
  fingerprintRegisteredAt?: string;
  fingerprintCredentialId?: string;
  faceIdRegistered: boolean;
  faceIdRegisteredAt?: string;
  faceIdCredentialId?: string;
  faceTemplate?: string;
  faceDescriptor?: number[];
  faceRegisteredAt?: string;
  pin?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string;
  punchIn?: string;
  punchOut?: string;
  workedDuration?: number;
  status: 'full' | 'half' | 'holiday' | 'absent';
  method: 'fingerprint' | 'faceid' | 'manual' | 'pin';
  isManualEntry: boolean;
  selfieDataUrl?: string;
  authMethod?: 'face' | 'pin';
  createdAt: string;
  updatedAt: string;
}

export interface SalaryAdvance {
  id: string;
  employeeId: string;
  amount: number;
  date: string;
  description: string;
  type: 'advance' | 'deduction' | 'bonus' | 'overtime';
  createdAt: string;
}

export interface PayrollRecord {
  id: string;
  employeeId: string;
  month: number;
  year: number;
  totalWorkingDays: number;
  fullDays: number;
  halfDays: number;
  holidays: number;
  absentDays: number;
  perDayRate: number;
  earnedSalary: number;
  advances: number;
  deductions: number;
  bonus: number;
  overtime: number;
  netPayable: number;
  generatedAt: string;
  generatedBy: string;
}

export interface Holiday {
  id: string;
  date: string;
  name: string;
  isRecurring: boolean;
  createdAt: string;
}

export interface WeeklyOff {
  id: string;
  dayOfWeek: number;
  createdAt: string;
}

export interface Settings {
  adminPin: string;
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  weeklyOffs: number[];
  workStartTime: string;
  fullDayCutoff: string;
  halfDayCutoff: string;
  holidayCutoff: string;
  theme: 'dark' | 'light';
  language: 'en' | 'hi';
  backupEnabled: boolean;
  biometricTimeout: number;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string;
  entityType: 'employee' | 'attendance' | 'payroll' | 'settings' | 'biometric';
  entityId: string;
  performedBy: string;
  details: Record<string, unknown>;
  ipAddress?: string;
}

export interface BackupData {
  version: string;
  exportedAt: string;
  employees: Employee[];
  attendance: AttendanceRecord[];
  salaryAdvances: SalaryAdvance[];
  payrollRecords: PayrollRecord[];
  holidays: Holiday[];
  weeklyOffs: WeeklyOff[];
  settings: Settings;
  auditLogs: AuditLog[];
}

export type AttendanceStatus = 'full' | 'half' | 'holiday' | 'absent';

export type BiometricType = 'fingerprint' | 'faceid';

export interface BiometricRegistrationState {
  isRegistering: boolean;
  type: BiometricType | null;
  employeeId: string | null;
  progress: number;
  stage: 'idle' | 'scanning' | 'processing' | 'success' | 'error';
  error?: string;
}

export interface KioskState {
  selectedEmployeeId: string | null;
  searchQuery: string;
  currentCutoffStatus: 'full' | 'half' | 'holiday';
  lastScanResult: 'success' | 'error' | null;
  lastScanMessage: string;
}

export interface DashboardStats {
  totalEmployees: number;
  presentToday: number;
  absentToday: number;
  onLeaveToday: number;
  totalHoursWorkedThisMonth: number;
  totalSalaryAccruedThisMonth: number;
}