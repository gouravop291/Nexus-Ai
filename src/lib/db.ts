import { openDB } from "idb";
import type { DBSchema, IDBPDatabase } from "idb";
import type {
  Employee,
  AttendanceRecord,
  SalaryAdvance,
  PayrollRecord,
  Holiday,
  WeeklyOff,
  Settings,
  AuditLog,
  BackupData,
} from '../types';

interface MSDB extends DBSchema {
  employees: {
    key: string;
    value: Employee;
    indexes: { 'by-name': string; 'by-role': string };
  };
  attendance: {
    key: string;
    value: AttendanceRecord;
    indexes: { 'by-employee': string; 'by-date': string; 'by-employee-date': [string, string] };
  };
  salaryAdvances: {
    key: string;
    value: SalaryAdvance;
    indexes: { 'by-employee': string; 'by-date': string; 'by-type': string };
  };
  payrollRecords: {
    key: string;
    value: PayrollRecord;
    indexes: { 'by-employee': string; 'by-month-year': [number, number] };
  };
  holidays: {
    key: string;
    value: Holiday;
    indexes: { 'by-date': string };
  };
  weeklyOffs: {
    key: string;
    value: WeeklyOff;
  };
  settings: {
    key: string;
    value: Settings;
  };
  auditLogs: {
    key: string;
    value: AuditLog;
    indexes: { 'by-timestamp': string; 'by-entity': [string, string] };
  };
}

const DB_NAME = 'ms-trading-attendance';
const DB_VERSION = 1;
const STORAGE_KEY = 'ms-trading-attendance-backup';

let dbInstance: IDBPDatabase<MSDB> | null = null;
let useLocalStorage = false;

export async function initDB(): Promise<IDBPDatabase<MSDB>> {
  if (dbInstance) return dbInstance;

  try {
    dbInstance = await openDB<MSDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('employees')) {
          const empStore = db.createObjectStore('employees', { keyPath: 'id' });
          empStore.createIndex('by-name', 'name');
          empStore.createIndex('by-role', 'role');
        }
        if (!db.objectStoreNames.contains('attendance')) {
          const attStore = db.createObjectStore('attendance', { keyPath: 'id' });
          attStore.createIndex('by-employee', 'employeeId');
          attStore.createIndex('by-date', 'date');
          attStore.createIndex('by-employee-date', ['employeeId', 'date']);
        }
        if (!db.objectStoreNames.contains('salaryAdvances')) {
          const advStore = db.createObjectStore('salaryAdvances', { keyPath: 'id' });
          advStore.createIndex('by-employee', 'employeeId');
          advStore.createIndex('by-date', 'date');
          advStore.createIndex('by-type', 'type');
        }
        if (!db.objectStoreNames.contains('payrollRecords')) {
          const payStore = db.createObjectStore('payrollRecords', { keyPath: 'id' });
          payStore.createIndex('by-employee', 'employeeId');
          payStore.createIndex('by-month-year', ['month', 'year']);
        }
        if (!db.objectStoreNames.contains('holidays')) {
          const holStore = db.createObjectStore('holidays', { keyPath: 'id' });
          holStore.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('weeklyOffs')) {
          db.createObjectStore('weeklyOffs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('auditLogs')) {
          const auditStore = db.createObjectStore('auditLogs', { keyPath: 'id' });
          auditStore.createIndex('by-timestamp', 'timestamp');
          auditStore.createIndex('by-entity', ['entityType', 'entityId']);
        }
      },
    });
    useLocalStorage = false;
    console.log('IndexedDB initialized successfully');
    return dbInstance;
  } catch (error) {
    console.warn('IndexedDB not available, falling back to localStorage:', error);
    useLocalStorage = true;
    await initLocalStorage();
    return null as any;
  }
}

async function initLocalStorage(): Promise<void> {
  const stores = ['employees', 'attendance', 'salaryAdvances', 'payrollRecords', 'holidays', 'weeklyOffs', 'settings', 'auditLogs'];
  for (const store of stores) {
    if (!localStorage.getItem(`${STORAGE_KEY}-${store}`)) {
      localStorage.setItem(`${STORAGE_KEY}-${store}`, JSON.stringify([]));
    }
  }
  if (!localStorage.getItem(`${STORAGE_KEY}-settings`)) {
    const defaultSettings: Settings = {
      id: 'main',
      adminPin: '1234',
      companyName: 'MS TRADING COMPANY',
      companyAddress: '',
      companyPhone: '',
      companyEmail: '',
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
    localStorage.setItem(`${STORAGE_KEY}-settings`, JSON.stringify(defaultSettings));
  }
}

function getStore<T>(storeName: string): T[] {
  if (useLocalStorage) {
    return JSON.parse(localStorage.getItem(`${STORAGE_KEY}-${storeName}`) || '[]');
  }
  throw new Error('IndexedDB not initialized');
}

function setStore<T>(storeName: string, data: T[]): void {
  if (useLocalStorage) {
    localStorage.setItem(`${STORAGE_KEY}-${storeName}`, JSON.stringify(data));
    return;
  }
  throw new Error('IndexedDB not initialized');
}

export const db = {
  async employees(): Promise<Employee[]> {
    if (useLocalStorage) return getStore<Employee>('employees');
    const db = await initDB();
    return db.getAll('employees');
  },

  async getEmployee(id: string): Promise<Employee | undefined> {
    if (useLocalStorage) return getStore<Employee>('employees').find(e => e.id === id);
    const db = await initDB();
    return db.get('employees', id);
  },

  async addEmployee(employee: Employee): Promise<void> {
    if (useLocalStorage) {
      const employees = getStore<Employee>('employees');
      employees.push(employee);
      setStore('employees', employees);
      return;
    }
    const db = await initDB();
    await db.add('employees', employee);
  },

  async updateEmployee(employee: Employee): Promise<void> {
    if (useLocalStorage) {
      const employees = getStore<Employee>('employees');
      const idx = employees.findIndex(e => e.id === employee.id);
      if (idx >= 0) employees[idx] = employee;
      setStore('employees', employees);
      return;
    }
    const db = await initDB();
    await db.put('employees', employee);
  },

  async deleteEmployee(id: string): Promise<void> {
    if (useLocalStorage) {
      const employees = getStore<Employee>('employees').filter(e => e.id !== id);
      setStore('employees', employees);
      return;
    }
    const db = await initDB();
    await db.delete('employees', id);
  },

  async attendance(): Promise<AttendanceRecord[]> {
    if (useLocalStorage) return getStore<AttendanceRecord>('attendance');
    const db = await initDB();
    return db.getAll('attendance');
  },

  async getAttendanceByEmployeeDate(employeeId: string, date: string): Promise<AttendanceRecord | undefined> {
    if (useLocalStorage) {
      return getStore<AttendanceRecord>('attendance').find(a => a.employeeId === employeeId && a.date === date);
    }
    const db = await initDB();
    return db.getFromIndex('attendance', 'by-employee-date', [employeeId, date]);
  },

  async getAttendanceByEmployee(employeeId: string): Promise<AttendanceRecord[]> {
    if (useLocalStorage) return getStore<AttendanceRecord>('attendance').filter(a => a.employeeId === employeeId);
    const db = await initDB();
    return db.getAllFromIndex('attendance', 'by-employee', employeeId);
  },

  async getAttendanceByDateRange(startDate: string, endDate: string): Promise<AttendanceRecord[]> {
    if (useLocalStorage) {
      return getStore<AttendanceRecord>('attendance').filter(a => a.date >= startDate && a.date <= endDate);
    }
    const db = await initDB();
    const all = await db.getAll('attendance');
    return all.filter(a => a.date >= startDate && a.date <= endDate);
  },

  async addAttendance(record: AttendanceRecord): Promise<void> {
    if (useLocalStorage) {
      const records = getStore<AttendanceRecord>('attendance');
      records.push(record);
      setStore('attendance', records);
      return;
    }
    const db = await initDB();
    await db.add('attendance', record);
  },

  async updateAttendance(record: AttendanceRecord): Promise<void> {
    if (useLocalStorage) {
      const records = getStore<AttendanceRecord>('attendance');
      const idx = records.findIndex(r => r.id === record.id);
      if (idx >= 0) records[idx] = record;
      setStore('attendance', records);
      return;
    }
    const db = await initDB();
    await db.put('attendance', record);
  },

  async salaryAdvances(): Promise<SalaryAdvance[]> {
    if (useLocalStorage) return getStore<SalaryAdvance>('salaryAdvances');
    const db = await initDB();
    return db.getAll('salaryAdvances');
  },

  async getAdvancesByEmployee(employeeId: string): Promise<SalaryAdvance[]> {
    if (useLocalStorage) return getStore<SalaryAdvance>('salaryAdvances').filter(a => a.employeeId === employeeId);
    const db = await initDB();
    return db.getAllFromIndex('salaryAdvances', 'by-employee', employeeId);
  },

  async addSalaryAdvance(advance: SalaryAdvance): Promise<void> {
    if (useLocalStorage) {
      const advances = getStore<SalaryAdvance>('salaryAdvances');
      advances.push(advance);
      setStore('salaryAdvances', advances);
      return;
    }
    const db = await initDB();
    await db.add('salaryAdvances', advance);
  },

  async updateSalaryAdvance(advance: SalaryAdvance): Promise<void> {
    if (useLocalStorage) {
      const advances = getStore<SalaryAdvance>('salaryAdvances');
      const idx = advances.findIndex(a => a.id === advance.id);
      if (idx >= 0) advances[idx] = advance;
      setStore('salaryAdvances', advances);
      return;
    }
    const db = await initDB();
    await db.put('salaryAdvances', advance);
  },

  async deleteSalaryAdvance(id: string): Promise<void> {
    if (useLocalStorage) {
      const advances = getStore<SalaryAdvance>('salaryAdvances').filter(a => a.id !== id);
      setStore('salaryAdvances', advances);
      return;
    }
    const db = await initDB();
    await db.delete('salaryAdvances', id);
  },

  async payrollRecords(): Promise<PayrollRecord[]> {
    if (useLocalStorage) return getStore<PayrollRecord>('payrollRecords');
    const db = await initDB();
    return db.getAll('payrollRecords');
  },

  async getPayrollByEmployeeMonth(employeeId: string, month: number, year: number): Promise<PayrollRecord | undefined> {
    if (useLocalStorage) {
      return getStore<PayrollRecord>('payrollRecords').find(p => p.employeeId === employeeId && p.month === month && p.year === year);
    }
    const db = await initDB();
    return db.getFromIndex('payrollRecords', 'by-month-year', [month, year]);
  },

  async addPayrollRecord(record: PayrollRecord): Promise<void> {
    if (useLocalStorage) {
      const records = getStore<PayrollRecord>('payrollRecords');
      records.push(record);
      setStore('payrollRecords', records);
      return;
    }
    const db = await initDB();
    await db.add('payrollRecords', record);
  },

  async updatePayrollRecord(record: PayrollRecord): Promise<void> {
    if (useLocalStorage) {
      const records = getStore<PayrollRecord>('payrollRecords');
      const idx = records.findIndex(r => r.id === record.id);
      if (idx >= 0) records[idx] = record;
      setStore('payrollRecords', records);
      return;
    }
    const db = await initDB();
    await db.put('payrollRecords', record);
  },

  async holidays(): Promise<Holiday[]> {
    if (useLocalStorage) return getStore<Holiday>('holidays');
    const db = await initDB();
    return db.getAll('holidays');
  },

  async addHoliday(holiday: Holiday): Promise<void> {
    if (useLocalStorage) {
      const holidays = getStore<Holiday>('holidays');
      holidays.push(holiday);
      setStore('holidays', holidays);
      return;
    }
    const db = await initDB();
    await db.add('holidays', holiday);
  },

  async deleteHoliday(id: string): Promise<void> {
    if (useLocalStorage) {
      const holidays = getStore<Holiday>('holidays').filter(h => h.id !== id);
      setStore('holidays', holidays);
      return;
    }
    const db = await initDB();
    await db.delete('holidays', id);
  },

  async weeklyOffs(): Promise<WeeklyOff[]> {
    if (useLocalStorage) return getStore<WeeklyOff>('weeklyOffs');
    const db = await initDB();
    return db.getAll('weeklyOffs');
  },

  async addWeeklyOff(off: WeeklyOff): Promise<void> {
    if (useLocalStorage) {
      const offs = getStore<WeeklyOff>('weeklyOffs');
      offs.push(off);
      setStore('weeklyOffs', offs);
      return;
    }
    const db = await initDB();
    await db.add('weeklyOffs', off);
  },

  async deleteWeeklyOff(id: string): Promise<void> {
    if (useLocalStorage) {
      const offs = getStore<WeeklyOff>('weeklyOffs').filter(o => o.id !== id);
      setStore('weeklyOffs', offs);
      return;
    }
    const db = await initDB();
    await db.delete('weeklyOffs', id);
  },

  async getSettings(): Promise<Settings | undefined> {
    if (useLocalStorage) {
      const settings = getStore<Settings>('settings');
      return settings[0];
    }
    const db = await initDB();
    return db.get('settings', 'main');
  },

  async updateSettings(settings: Settings): Promise<void> {
    if (useLocalStorage) {
      setStore('settings', [settings]);
      return;
    }
    const db = await initDB();
    await db.put('settings', settings);
  },

  async auditLogs(): Promise<AuditLog[]> {
    if (useLocalStorage) return getStore<AuditLog>('auditLogs');
    const db = await initDB();
    return db.getAll('auditLogs');
  },

  async addAuditLog(log: AuditLog): Promise<void> {
    if (useLocalStorage) {
      const logs = getStore<AuditLog>('auditLogs');
      logs.unshift(log);
      if (logs.length > 1000) logs.length = 1000;
      setStore('auditLogs', logs);
      return;
    }
    const db = await initDB();
    await db.add('auditLogs', log);
  },

  async exportBackup(): Promise<BackupData> {
    const [
      employees,
      attendance,
      salaryAdvances,
      payrollRecords,
      holidays,
      weeklyOffs,
      settings,
      auditLogs,
    ] = await Promise.all([
      this.employees(),
      this.attendance(),
      this.salaryAdvances(),
      this.payrollRecords(),
      this.holidays(),
      this.weeklyOffs(),
      this.getSettings(),
      this.auditLogs(),
    ]);

    return {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      employees,
      attendance,
      salaryAdvances,
      payrollRecords,
      holidays,
      weeklyOffs,
      settings: settings!,
      auditLogs,
    };
  },

  async importBackup(data: BackupData): Promise<void> {
    if (useLocalStorage) {
      setStore('employees', data.employees);
      setStore('attendance', data.attendance);
      setStore('salaryAdvances', data.salaryAdvances);
      setStore('payrollRecords', data.payrollRecords);
      setStore('holidays', data.holidays);
      setStore('weeklyOffs', data.weeklyOffs);
      setStore('settings', [data.settings]);
      setStore('auditLogs', data.auditLogs);
      return;
    }
    const db = await initDB();
    const tx = db.transaction(['employees', 'attendance', 'salaryAdvances', 'payrollRecords', 'holidays', 'weeklyOffs', 'settings', 'auditLogs'], 'readwrite');

    await Promise.all([
      tx.objectStore('employees').clear(),
      tx.objectStore('attendance').clear(),
      tx.objectStore('salaryAdvances').clear(),
      tx.objectStore('payrollRecords').clear(),
      tx.objectStore('holidays').clear(),
      tx.objectStore('weeklyOffs').clear(),
      tx.objectStore('settings').clear(),
      tx.objectStore('auditLogs').clear(),
    ]);

    await Promise.all([
      ...data.employees.map(e => tx.objectStore('employees').add(e)),
      ...data.attendance.map(a => tx.objectStore('attendance').add(a)),
      ...data.salaryAdvances.map(a => tx.objectStore('salaryAdvances').add(a)),
      ...data.payrollRecords.map(p => tx.objectStore('payrollRecords').add(p)),
      ...data.holidays.map(h => tx.objectStore('holidays').add(h)),
      ...data.weeklyOffs.map(w => tx.objectStore('weeklyOffs').add(w)),
      tx.objectStore('settings').put(data.settings),
      ...data.auditLogs.map(a => tx.objectStore('auditLogs').add(a)),
    ]);

    await tx.done;
  },

  // Factory-reset: wipe every store (employees, attendance, payroll, holidays,
  // weekly-offs, audit logs) but keep the settings record so the admin PIN and
  // company profile survive.
  async wipeAllData(): Promise<void> {
    if (useLocalStorage) {
      for (const s of ['employees', 'attendance', 'salaryAdvances', 'payrollRecords', 'holidays', 'weeklyOffs', 'auditLogs']) {
        setStore(s, []);
      }
      return;
    }
    const db = await initDB();
    const tx = db.transaction(['employees', 'attendance', 'salaryAdvances', 'payrollRecords', 'holidays', 'weeklyOffs', 'auditLogs'], 'readwrite');
    await Promise.all([
      tx.objectStore('employees').clear(),
      tx.objectStore('attendance').clear(),
      tx.objectStore('salaryAdvances').clear(),
      tx.objectStore('payrollRecords').clear(),
      tx.objectStore('holidays').clear(),
      tx.objectStore('weeklyOffs').clear(),
      tx.objectStore('auditLogs').clear(),
    ]);
    await tx.done;
  },

  isUsingLocalStorage(): boolean {
    return useLocalStorage;
  },
};