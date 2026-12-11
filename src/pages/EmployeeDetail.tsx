'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect } from 'react';
import { ArrowLeft, Calendar, DollarSign, Clock, TrendingUp, Download, Edit2, Plus, Minus, Eye, Fingerprint, UserCheck, Shield, AlertCircle, CheckCircle, XCircle, ChevronLeft, ChevronRight, Calculator } from 'lucide-react';
import { db } from '../lib/db';
import { format, parseISO, startOfMonth, endOfMonth, eachDayOfInterval, getDay, addMonths, subMonths, format as formatDateFns } from 'date-fns';
import { formatDate, formatTime, getStatusBadgeClass, getStatusLabel, formatDuration, formatCurrency, formatCurrencyDecimal, calculateLiveStats, getWorkingDaysInMonth, calculateSalary } from '../lib/utils';
import { ThreeDHeader } from '../components/ThreeDHeader';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { BiometricScanner } from '../components/BiometricScanner';
import { registerFingerprint, registerFaceId, isBiometricRegistered, clearBiometricCredentials } from '../lib/biometric';
import { addAuditLog } from '../lib/audit';
import type { Employee, AttendanceRecord, AttendanceStatus, SalaryAdvance, Settings } from '../types';

interface EmployeeDetailProps {
  employeeId: string;
  onClose: () => void;
}

export function EmployeeDetail({ employeeId, onClose }: EmployeeDetailProps) {
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [advances, setAdvances] = useState<SalaryAdvance[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [viewMode, setViewMode] = useState<'overview' | 'attendance' | 'payroll'>('overview');
  const [liveStats, setLiveStats] = useState({
    totalMinutes: 0,
    fullDays: 0,
    halfDays: 0,
    holidays: 0,
    earnedSalary: 0,
    workedDuration: '0h 0m',
  });
  const [showBiometricScanner, setShowBiometricScanner] = useState(false);
  const [biometricType, setBiometricType] = useState<'fingerprint' | 'faceid'>('fingerprint');
  const [isBiometricRegistration, setIsBiometricRegistration] = useState(true);

  useEffect(() => {
    loadData();
  }, [employeeId, currentMonth]);

  const loadData = async () => {
    const [emp, settingsData, advancesData] = await Promise.all([
      db.getEmployee(employeeId),
      db.getSettings(),
      db.getAdvancesByEmployee(employeeId),
    ]);
    if (emp) {
      setEmployee(emp);
      const start = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
      const end = format(endOfMonth(currentMonth), 'yyyy-MM-dd');
      const records = await db.getAttendanceByEmployee(emp.id);
      const filtered = records.filter(r => r.date >= start && r.date <= end);
      setAttendanceRecords(filtered);
      setAdvances(advancesData);
      setSettings(settingsData ?? { id: 'main', adminPin: '1234', companyName: 'MS TRADING COMPANY', workStartTime: '09:00', fullDayCutoff: '12:30', halfDayCutoff: '14:00', holidayCutoff: '14:00', theme: 'dark', language: 'en' });

      const stats = await calculateLiveStats(emp, records, advancesData, settingsData!);
      setLiveStats(stats);
    }
  };

  const handlePrevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
  const handleNextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));

  const handleBiometricAction = async (type: 'fingerprint' | 'faceid', registration: boolean) => {
    if (!employee || !settings) return;
    setBiometricType(type);
    setIsBiometricRegistration(registration);
    setShowBiometricScanner(true);
  };

  const handleScannerComplete = async (success: boolean) => {
    if (!employee || !settings) return;

    if (success && isBiometricRegistration) {
      if (biometricType === 'fingerprint') {
        const result = await registerFingerprint(employee.id, employee.name);
        if (result.success) {
          await db.updateEmployee({
            ...employee,
            fingerprintRegistered: true,
            fingerprintRegisteredAt: new Date().toISOString(),
            fingerprintCredentialId: result.credentialId,
            updatedAt: new Date().toISOString(),
          });
          await addAuditLog({
            action: 'FINGERPRINT_REGISTERED',
            entityType: 'biometric',
            entityId: employee.id,
            performedBy: 'admin',
            details: { employeeName: employee.name },
          });
        }
      } else {
        const result = await registerFaceId(employee.id, employee.name);
        if (result.success) {
          await db.updateEmployee({
            ...employee,
            faceIdRegistered: true,
            faceIdRegisteredAt: new Date().toISOString(),
            faceIdCredentialId: result.credentialId,
            updatedAt: new Date().toISOString(),
          });
          await addAuditLog({
            action: 'FACEID_REGISTERED',
            entityType: 'biometric',
            entityId: employee.id,
            performedBy: 'admin',
            details: { employeeName: employee.name },
          });
        }
      }
      loadData();
    }
    setShowBiometricScanner(false);
  };

  const handleAddAdvance = async (type: 'advance' | 'deduction' | 'bonus' | 'overtime', amount: number, description: string) => {
    if (!employee) return;
    const newAdvance = {
      id: `adv-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      employeeId: employee.id,
      amount,
      date: format(new Date(), 'yyyy-MM-dd'),
      description,
      type,
      createdAt: new Date().toISOString(),
    };
    await db.addSalaryAdvance(newAdvance);
    setAdvances(prev => [...prev, newAdvance]);
    loadData();
  };

  const monthRecords = attendanceRecords.filter(r => r.date.startsWith(format(currentMonth, 'yyyy-MM')));
  const fullDays = monthRecords.filter(r => r.status === 'full').length;
  const halfDays = monthRecords.filter(r => r.status === 'half').length;
  const holidays = monthRecords.filter(r => r.status === 'holiday').length;
  const totalMinutes = monthRecords.reduce((sum, r) => sum + (r.workedDuration || 0), 0);

  const payroll = settings && employee ? calculateSalary(employee, attendanceRecords, advances, currentMonth.getMonth() + 1, currentMonth.getFullYear(), settings) : null;

  if (!employee) {
    return <div className="flex items-center justify-center h-64">Loading...</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-6 max-w-5xl"
    >
      <div className="flex items-center justify-between">
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={onClose}
          className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-slate-100 hover:border-slate-600 transition-all"
        >
          <ArrowLeft className="w-5 h-5" />
        </motion.button>
        <ThreeDHeader subtitle={employee.name} showTagline={false} />
        <div className="w-10" />
      </div>

      <motion.div className="card-elevated p-6">
        <div className="flex items-center gap-4 mb-6">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 flex items-center justify-center font-bold text-2xl text-slate-950">
            {employee.name.charAt(0)}
          </div>
          <div>
            <h2 className="text-3d-gold text-2xl font-bold">{employee.name}</h2>
            <p className="text-slate-400">{employee.role} • {formatCurrency(employee.monthlySalary)}/month</p>
            <p className="text-sm text-slate-500 mt-1">{employee.phone}</p>
          </div>
          <div className="flex-1" />
          <div className="flex items-center gap-2">
            {employee.fingerprintRegistered && (
              <span className="px-3 py-1.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5 text-sm font-medium">
                <Fingerprint className="w-4 h-4" />
                Fingerprint Locked
              </span>
            )}
            {employee.faceIdRegistered && (
              <span className="px-3 py-1.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center gap-1.5 text-sm font-medium">
                <UserCheck className="w-4 h-4" />
                Face ID Locked
              </span>
            )}
          </div>
        </div>

        <div className="flex gap-2 border-b border-slate-800/50 mb-6">
          {(['overview', 'attendance', 'payroll'] as const).map(mode => (
            <motion.button
              key={mode}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setViewMode(mode)}
              className={`px-4 py-2 rounded-t-xl font-medium transition-all ${
                viewMode === mode
                  ? 'bg-emerald-500/20 text-emerald-300 border-b-2 border-emerald-500'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {mode.charAt(0).toUpperCase() + mode.slice(1)}
            </motion.button>
          ))}
        </div>

        {viewMode === 'overview' && (
          <div className="space-y-6">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.4 }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            >
              <div className="card-elevated p-4">
                <div className="flex items-center justify-between mb-2">
                  <Clock className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400" />
                  <span className="text-3d-emerald text-2xl font-bold">
                    <AnimatedCounter value={liveStats.totalMinutes} duration={1000} formatter={v => formatDuration(v)} />
                  </span>
                </div>
                <p className="text-emerald-300/80 text-sm font-medium">Total Hours This Month</p>
              </div>
              <div className="card-elevated p-4">
                <div className="flex items-center justify-between mb-2">
                  <DollarSign className="p-2 rounded-xl bg-gold-500/20 text-gold-400" />
                  <span className="text-3d-gold text-2xl font-bold">
                    <AnimatedCounter value={liveStats.earnedSalary} duration={1000} prefix="₹" />
                  </span>
                </div>
                <p className="text-gold-300/80 text-sm font-medium">Salary Earned</p>
              </div>
              <div className="card-elevated p-4">
                <div className="flex items-center justify-between mb-2">
                  <CheckCircle className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400" />
                  <span className="text-3d-emerald text-2xl font-bold">
                    <AnimatedCounter value={liveStats.fullDays} duration={800} />
                  </span>
                </div>
                <p className="text-emerald-300/80 text-sm font-medium">Full Days</p>
              </div>
              <div className="card-elevated p-4">
                <div className="flex items-center justify-between mb-2">
                  <AlertCircle className="p-2 rounded-xl bg-gold-500/20 text-gold-400" />
                  <span className="text-3d-gold text-2xl font-bold">
                    <AnimatedCounter value={liveStats.halfDays} duration={800} />
                  </span>
                </div>
                <p className="text-gold-300/80 text-sm font-medium">Half Days</p>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.4 }}
              className="grid grid-cols-1 lg:grid-cols-2 gap-6"
            >
              <div className="card-elevated p-6">
                <h3 className="text-3d-gold text-lg font-bold mb-4 flex items-center gap-2">
                  <Shield className="w-5 h-5" />
                  Biometric Registration
                </h3>
                <div className="space-y-4">
                  <div className="p-4 rounded-xl glass-morphism border border-slate-700/50">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Fingerprint className="w-5 h-5 text-slate-400" />
                        <div>
                          <p className="font-medium text-slate-100">Fingerprint</p>
                          <p className="text-sm text-slate-500">WebAuthn Platform Authenticator</p>
                        </div>
                      </div>
                      {employee.fingerprintRegistered ? (
                        <span className="badge-locked">
                          <Shield className="w-3.5 h-3.5" />
                          Registered & Locked
                        </span>
                      ) : (
                        <motion.button
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => handleBiometricAction('fingerprint', true)}
                          className="btn-primary text-sm"
                        >
                          Register
                        </motion.button>
                      )}
                    </div>
                    {employee.fingerprintRegisteredAt && (
                      <p className="text-xs text-slate-500 mt-2">Registered: {new Date(employee.fingerprintRegisteredAt).toLocaleDateString('en-IN')}</p>
                    )}
                  </div>

                  <div className="p-4 rounded-xl glass-morphism border border-slate-700/50">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <UserCheck className="w-5 h-5 text-slate-400" />
                        <div>
                          <p className="font-medium text-slate-100">Face ID</p>
                          <p className="text-sm text-slate-500">WebAuthn + Camera Verification</p>
                        </div>
                      </div>
                      {employee.faceIdRegistered ? (
                        <span className="badge-locked">
                          <Shield className="w-3.5 h-3.5" />
                          Registered & Locked
                        </span>
                      ) : (
                        <motion.button
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => handleBiometricAction('faceid', true)}
                          className="btn-primary text-sm"
                        >
                          Register
                        </motion.button>
                      )}
                    </div>
                    {employee.faceIdRegisteredAt && (
                      <p className="text-xs text-slate-500 mt-2">Registered: {new Date(employee.faceIdRegisteredAt).toLocaleDateString('en-IN')}</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="card-elevated p-6">
                <h3 className="text-3d-gold text-lg font-bold mb-4 flex items-center gap-2">
                  <DollarSign className="w-5 h-5" />
                  Quick Salary Adjustments
                </h3>
                <div className="space-y-3">
                  {(['advance', 'deduction', 'bonus', 'overtime'] as const).map(type => (
                    <motion.button
                      key={type}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => {
                        const amount = prompt(`Enter ${type} amount:`);
                        const desc = prompt(`Enter description:`);
                        if (amount && desc) handleAddAdvance(type, parseFloat(amount), desc);
                      }}
                      className={`w-full p-4 rounded-xl glass-morphism border transition-all flex items-center justify-between ${
                        type === 'advance' || type === 'deduction'
                          ? 'border-red-500/30 hover:border-red-500/50'
                          : 'border-gold-500/30 hover:border-gold-500/50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {type === 'advance' && <ArrowLeft className="w-5 h-5 text-red-400" />}
                        {type === 'deduction' && <Minus className="w-5 h-5 text-red-400" />}
                        {type === 'bonus' && <Plus className="w-5 h-5 text-gold-400" />}
                        {type === 'overtime' && <TrendingUp className="w-5 h-5 text-gold-400" />}
                        <div>
                          <p className="font-medium text-slate-100 capitalize">{type}</p>
                          <p className="text-xs text-slate-500">Adjust salary</p>
                        </div>
                      </div>
                      <span className={`text-sm font-medium ${
                        type === 'advance' || type === 'deduction' ? 'text-red-400' : 'text-gold-400'
                      }`}>
                        {type === 'advance' || type === 'deduction' ? '−' : '+'} Amount
                      </span>
                    </motion.button>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {viewMode === 'attendance' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <h3 className="text-3d-gold text-xl font-bold">Attendance for {format(currentMonth, 'MMMM yyyy')}</h3>
              <div className="flex items-center gap-2">
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={handlePrevMonth}
                  className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-300 hover:text-slate-100 hover:border-slate-600 transition-all"
                >
                  <ChevronLeft className="w-5 h-5" />
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={handleNextMonth}
                  className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-300 hover:text-slate-100 hover:border-slate-600 transition-all"
                >
                  <ChevronRight className="w-5 h-5" />
                </motion.button>
              </div>
            </div>

            <motion.div className="card-elevated overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-slate-800/50 bg-slate-900/50">
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Date</th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">Punch In</th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">Punch Out</th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">Worked</th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">Status</th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">Method</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthRecords.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-12 text-center text-slate-500">No attendance records for this month</td>
                      </tr>
                    ) : (
                      monthRecords
                        .sort((a, b) => b.date.localeCompare(a.date))
                        .map((record, index) => (
                          <motion.tr
                            key={record.id}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: index * 0.02, duration: 0.2 }}
                            className="border-b border-slate-800/30 hover:bg-slate-800/30"
                          >
                            <td className="px-4 py-3 font-mono text-slate-300">{formatDate(record.date)}</td>
                            <td className="px-4 py-3 text-center font-mono text-slate-300">{record.punchIn ? formatTime(record.punchIn) : '—'}</td>
                            <td className="px-4 py-3 text-center font-mono text-slate-300">{record.punchOut ? formatTime(record.punchOut) : '<span class="text-emerald-400">Active</span>'}</td>
                            <td className="px-4 py-3 text-center font-mono text-emerald-300">{record.workedDuration ? formatDuration(record.workedDuration) : '—'}</td>
                            <td className="px-4 py-3 text-center">
                              <span className={getStatusBadgeClass(record.status)}>{getStatusLabel(record.status)}</span>
                            </td>
                            <td className="px-4 py-3 text-center text-slate-400 capitalize">{record.method}</td>
                          </motion.tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>

            <motion.div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="card-elevated p-4 text-center">
                <p className="text-3d-emerald text-3xl font-bold">{fullDays}</p>
                <p className="text-emerald-300/80 text-sm font-medium">Full Days</p>
              </div>
              <div className="card-elevated p-4 text-center">
                <p className="text-3d-gold text-3xl font-bold">{halfDays}</p>
                <p className="text-gold-300/80 text-sm font-medium">Half Days</p>
              </div>
              <div className="card-elevated p-4 text-center">
                <p className="text-red-400 text-3xl font-bold">{holidays}</p>
                <p className="text-red-300/80 text-sm font-medium">Holidays</p>
              </div>
              <div className="card-elevated p-4 text-center">
                <p className="text-3d-emerald text-3xl font-bold">{formatDuration(totalMinutes)}</p>
                <p className="text-emerald-300/80 text-sm font-medium">Total Worked</p>
              </div>
            </motion.div>
          </div>
        )}

        {viewMode === 'payroll' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <h3 className="text-3d-gold text-xl font-bold">Payroll for {format(currentMonth, 'MMMM yyyy')}</h3>
              <div className="flex items-center gap-2">
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={handlePrevMonth}
                  className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-300 hover:text-slate-100 hover:border-slate-600 transition-all"
                >
                  <ChevronLeft className="w-5 h-5" />
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={handleNextMonth}
                  className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-300 hover:text-slate-100 hover:border-slate-600 transition-all"
                >
                  <ChevronRight className="w-5 h-5" />
                </motion.button>
              </div>
            </div>

            {payroll && (
              <>
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1, duration: 0.4 }}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
                >
                  <div className="card-elevated p-4">
                    <p className="text-slate-400 text-sm font-medium">Monthly Salary</p>
                    <p className="text-3d-gold text-2xl font-bold">{formatCurrency(employee.monthlySalary)}</p>
                  </div>
                  <div className="card-elevated p-4">
                    <p className="text-slate-400 text-sm font-medium">Per Day Rate</p>
                    <p className="text-3d-emerald text-2xl font-bold">{formatCurrencyDecimal(payroll.perDayRate)}</p>
                  </div>
                  <div className="card-elevated p-4">
                    <p className="text-slate-400 text-sm font-medium">Working Days</p>
                    <p className="text-3d-gold text-2xl font-bold">{payroll.totalWorkingDays}</p>
                  </div>
                  <div className="card-elevated p-4">
                    <p className="text-slate-400 text-sm font-medium">Net Payable</p>
                    <p className="text-3d-emerald text-2xl font-bold">{formatCurrency(payroll.netPayable)}</p>
                  </div>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2, duration: 0.4 }}
                  className="card-elevated p-6"
                >
                  <h4 className="text-3d-gold text-lg font-bold mb-4">Salary Breakdown</h4>
                  <div className="space-y-3">
                    <div className="flex justify-between p-3 rounded-xl bg-slate-800/50">
                      <span className="text-slate-300">Earned Salary ({payroll.fullDays} full + {payroll.halfDays} half days)</span>
                      <span className="font-bold text-emerald-300">{formatCurrency(payroll.earnedSalary)}</span>
                    </div>
                    {payroll.advances > 0 && (
                      <div className="flex justify-between p-3 rounded-xl bg-red-500/10 border border-red-500/20">
                        <span className="text-red-300">Advances/Deductions</span>
                        <span className="font-bold text-red-300">−{formatCurrency(payroll.advances)}</span>
                      </div>
                    )}
                    {(payroll.bonus + payroll.overtime) > 0 && (
                      <div className="flex justify-between p-3 rounded-xl bg-gold-500/10 border border-gold-500/20">
                        <span className="text-gold-300">Bonus/Overtime</span>
                        <span className="font-bold text-gold-300">+{formatCurrency(payroll.bonus + payroll.overtime)}</span>
                      </div>
                    )}
                    <div className="border-t border-slate-700/50 pt-3 flex justify-between text-lg">
                      <span className="font-bold text-slate-100">Net Payable</span>
                      <span className="font-bold text-3d-emerald text-xl">{formatCurrency(payroll.netPayable)}</span>
                    </div>
                  </div>
                </motion.div>

                {advances.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.3, duration: 0.4 }}
                    className="card-elevated p-6"
                  >
                    <h4 className="text-3d-gold text-lg font-bold mb-4">Adjustments This Month</h4>
                    <div className="space-y-2">
                      {advances
                        .filter(a => a.date.startsWith(format(currentMonth, 'yyyy-MM')))
                        .map(adv => (
                          <div key={adv.id} className="flex items-center justify-between p-3 rounded-xl glass-morphism border border-slate-700/50">
                            <div className="flex items-center gap-3">
                              {adv.type === 'advance' && <ArrowLeft className="w-5 h-5 text-red-400" />}
                              {adv.type === 'deduction' && <Minus className="w-5 h-5 text-red-400" />}
                              {adv.type === 'bonus' && <Plus className="w-5 h-5 text-gold-400" />}
                              {adv.type === 'overtime' && <TrendingUp className="w-5 h-5 text-gold-400" />}
                              <div>
                                <p className="font-medium text-slate-100 capitalize">{adv.type}</p>
                                <p className="text-xs text-slate-500">{adv.description}</p>
                              </div>
                            </div>
                            <span className={`font-mono font-bold ${
                              adv.type === 'advance' || adv.type === 'deduction' ? 'text-red-400' : 'text-gold-400'
                            }`}>
                              {adv.type === 'advance' || adv.type === 'deduction' ? '−' : '+'}{formatCurrency(adv.amount)}
                            </span>
                          </div>
                        ))}
                    </div>
                  </motion.div>
                )}
              </>
            )}

            {!payroll && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="card-elevated p-12 text-center"
              >
                <Calculator className="w-16 h-16 mx-auto mb-4 text-slate-600" />
                <h4 className="text-3d-gold text-xl font-bold mb-2">No Payroll Generated</h4>
                <p className="text-slate-400 mb-6">Generate payroll to see salary breakdown for this month</p>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => { /* would trigger payroll generation */ }}
                  className="btn-primary"
                >
                  Generate Payroll
                </motion.button>
              </motion.div>
            )}
          </div>
        )}
      </motion.div>

      <AnimatePresence>
        {showBiometricScanner && (
          <motion.div
            key="biometric-scanner"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-sm"
            onClick={() => setShowBiometricScanner(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -20 }}
              transition={{ duration: 0.3 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg"
            >
              <BiometricScanner
                type={biometricType}
                employeeName={employee.name}
                onComplete={handleScannerComplete}
                onCancel={() => setShowBiometricScanner(false)}
                isRegistration={isBiometricRegistration}
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}