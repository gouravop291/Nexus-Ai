import type { Employee, AttendanceRecord, Holiday, WeeklyOff, Settings } from '../types';
import { generateId, getCurrentDateString, getCurrentDateTimeString, format, parseISO, addDays, startOfMonth, endOfMonth, eachDayOfInterval, getDay, isWeekend } from './utils';

const ROLES = [
  'Sales Executive',
  'Account Manager',
  'Store Manager',
  'Inventory Specialist',
  'Customer Support',
  'Logistics Coordinator',
  'Marketing Associate',
  'Finance Assistant',
  'Operations Lead',
  'HR Coordinator',
];

const FIRST_NAMES = [
  'Rajesh', 'Priya', 'Amit', 'Sunita', 'Vikram', 'Anjali', 'Suresh', 'Meera', 'Arjun', 'Kavya',
  'Rohit', 'Pooja', 'Sanjay', 'Neha', 'Rahul', 'Deepa', 'Manoj', 'Shreya', 'Kiran', 'Divya'
];

const LAST_NAMES = [
  'Sharma', 'Patel', 'Singh', 'Gupta', 'Kumar', 'Agarwal', 'Verma', 'Jain', 'Shah', 'Desai',
  'Reddy', 'Nair', 'Iyer', 'Menon', 'Pillai', 'Rao', 'Chandra', 'Bose', 'Das', 'Mukherjee'
];

export function generateRandomSalary(): number {
  const min = 12000;
  const max = 32000;
  const step = 500;
  return Math.round((Math.random() * (max - min) + min) / step) * step;
}

export function generateEmployeeName(index: number): string {
  return `Employee ${index + 1}`;
}

export function seedEmployees(): Employee[] {
  const employees: Employee[] = [];
  const now = getCurrentDateTimeString();

  for (let i = 0; i < 10; i++) {
    const firstName = FIRST_NAMES[i];
    const lastName = LAST_NAMES[i];
    const name = generateEmployeeName(i);

    employees.push({
      id: generateId(),
      name,
      role: ROLES[i],
      phone: `+91-${9000000000 + i * 123456}`,
      monthlySalary: generateRandomSalary(),
      fingerprintRegistered: false,
      faceIdRegistered: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  return employees;
}

export function seedAttendance(employees: Employee[]): AttendanceRecord[] {
  const records: AttendanceRecord[] = [];
  const now = new Date();
  const start = startOfMonth(now);
  const end = endOfMonth(now);
  const days = eachDayOfInterval({ start, end });

  const fullDayTimes = ['09:15:00', '09:30:00', '09:45:00', '10:00:00', '08:55:00', '09:20:00'];
  const halfDayTimes = ['12:35:00', '12:45:00', '13:05:00', '13:15:00', '13:30:00'];
  const holidayTimes = ['14:10:00', '14:20:00', '14:35:00', '15:00:00', '15:30:00'];
  const punchOutTimes = ['17:30:00', '17:45:00', '18:00:00', '18:15:00', '18:30:00'];

  for (const employee of employees) {
    for (const day of days) {
      const dayStr = format(day, 'yyyy-MM-dd');
      const dayOfWeek = getDay(day);

      if (dayOfWeek === 0) continue;

      const rand = Math.random();
      let punchIn: string;
      let status: 'full' | 'half' | 'holiday';
      let method: 'fingerprint' | 'faceid' = Math.random() > 0.5 ? 'fingerprint' : 'faceid';

      if (rand < 0.65) {
        punchIn = fullDayTimes[Math.floor(Math.random() * fullDayTimes.length)];
        status = 'full';
      } else if (rand < 0.85) {
        punchIn = halfDayTimes[Math.floor(Math.random() * halfDayTimes.length)];
        status = 'half';
      } else {
        punchIn = holidayTimes[Math.floor(Math.random() * holidayTimes.length)];
        status = 'holiday';
      }

      const punchOut = punchOutTimes[Math.floor(Math.random() * punchOutTimes.length)];
      const workedMinutes = calculateWorkedMinutes(punchIn, punchOut);

      records.push({
        id: generateId(),
        employeeId: employee.id,
        date: dayStr,
        punchIn,
        punchOut,
        workedDuration: workedMinutes,
        status,
        method,
        isManualEntry: false,
        createdAt: getCurrentDateTimeString(),
        updatedAt: getCurrentDateTimeString(),
      });
    }
  }

  return records;
}

function calculateWorkedMinutes(punchIn: string, punchOut: string): number {
  const [inH, inM] = punchIn.split(':').map(Number);
  const [outH, outM] = punchOut.split(':').map(Number);
  return (outH * 60 + outM) - (inH * 60 + inM);
}

export function seedHolidays(): Holiday[] {
  const holidays: Holiday[] = [];
  const now = new Date();
  const year = now.getFullYear();

  const fixedHolidays = [
    { date: `${year}-01-26`, name: 'Republic Day' },
    { date: `${year}-08-15`, name: 'Independence Day' },
    { date: `${year}-10-02`, name: 'Gandhi Jayanti' },
    { date: `${year}-12-25`, name: 'Christmas Day' },
  ];

  for (const h of fixedHolidays) {
    holidays.push({
      id: generateId(),
      date: h.date,
      name: h.name,
      isRecurring: true,
      createdAt: getCurrentDateTimeString(),
    });
  }

  return holidays;
}

export function seedWeeklyOffs(): WeeklyOff[] {
  return [
    { id: generateId(), dayOfWeek: 0, createdAt: getCurrentDateTimeString() },
  ];
}

export function seedSettings(): Settings {
  return {
    id: 'main',
    adminPin: '1234',
    companyName: 'MS TRADING COMPANY',
    companyAddress: '123 Business Street, Commercial Complex\nMumbai, Maharashtra 400001\nIndia',
    companyPhone: '+91-22-1234-5678',
    companyEmail: 'info@mstrading.com',
    weeklyOffs: [0],
    workStartTime: '09:00',
    fullDayCutoff: '12:30',
    halfDayCutoff: '14:00',
    holidayCutoff: '14:00',
    theme: 'dark',
    language: 'en',
    backupEnabled: true,
    biometricTimeout: 30000,
  };
}

export function generateInitialBackup() {
  const employees = seedEmployees();
  const attendance = seedAttendance(employees);
  const holidays = seedHolidays();
  const weeklyOffs = seedWeeklyOffs();
  const settings = seedSettings();

  return {
    version: '1.0.0',
    exportedAt: getCurrentDateTimeString(),
    employees,
    attendance,
    salaryAdvances: [],
    payrollRecords: [],
    holidays,
    weeklyOffs,
    settings,
    auditLogs: [],
  };
}