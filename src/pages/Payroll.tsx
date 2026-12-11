'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect } from 'react';
import { Calculator, DollarSign, Download, Eye, Edit2, Plus, Minus, FileText, ChevronLeft, ChevronRight, X, Building2 } from 'lucide-react';
import { db } from '../lib/db';
import { format, startOfMonth, endOfMonth, getDaysInMonth } from 'date-fns';
import { formatCurrency, formatCurrencyDecimal, getWorkingDaysInMonth, calculateSalary, exportToCSV, exportToExcel } from '../lib/utils';
import { ThreeDHeader } from '../components/ThreeDHeader';
import { AnimatedCounter } from '../components/AnimatedCounter';
import type { Employee, PayrollRecord, SalaryAdvance, Settings, AttendanceRecord } from '../types';

export function Payroll() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [payrollRecords, setPayrollRecords] = useState<PayrollRecord[]>([]);
  const [advances, setAdvances] = useState<SalaryAdvance[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [showAdvanceModal, setShowAdvanceModal] = useState<{ employee: Employee; type: 'advance' | 'deduction' | 'bonus' | 'overtime' } | null>(null);
  const [advanceForm, setAdvanceForm] = useState({ amount: '', description: '' });
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showSlipModal, setShowSlipModal] = useState<Employee | null>(null);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    loadData();
  }, [currentMonth, selectedEmployeeId]);

  const loadData = async () => {
    const [emps, settingsData, advancesData, payrollData] = await Promise.all([
      db.employees(),
      db.getSettings(),
      db.salaryAdvances(),
      db.payrollRecords(),
    ]);
    setEmployees(emps);
    setSettings(settingsData ?? { id: 'main', adminPin: '1234', companyName: 'MS TRADING COMPANY', workStartTime: '09:00', fullDayCutoff: '12:30', halfDayCutoff: '14:00', holidayCutoff: '14:00', theme: 'dark', language: 'en' });
    setAdvances(advancesData);
    setPayrollRecords(payrollData);

    const start = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
    const end = format(endOfMonth(currentMonth), 'yyyy-MM-dd');
    const records = await db.getAttendanceByDateRange(start, end);
    setAttendanceRecords(records);
  };

  const handleGeneratePayroll = async () => {
    if (!settings) return;
    setGenerating(true);

    const month = currentMonth.getMonth() + 1;
    const year = currentMonth.getFullYear();

    for (const emp of employees) {
      const empAdvances = advances.filter(a => a.employeeId === emp.id);
      const empAttendance = attendanceRecords.filter(a => a.employeeId === emp.id);
      const payroll = calculateSalary(emp, empAttendance, empAdvances, month, year, settings);

      const existing = payrollRecords.find(p => p.employeeId === emp.id && p.month === month && p.year === year);
      if (existing) {
        await db.updatePayrollRecord({ ...payroll, id: existing.id });
      } else {
        await db.addPayrollRecord(payroll);
      }
    }

    loadData();
    setGenerating(false);
  };

  const handleAddAdvance = async () => {
    if (!showAdvanceModal) return;
    const amount = parseFloat(advanceForm.amount);
    if (isNaN(amount) || amount <= 0) return;

    const newAdvance: SalaryAdvance = {
      id: `adv-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      employeeId: showAdvanceModal.employee.id,
      amount,
      date: format(new Date(), 'yyyy-MM-dd'),
      description: advanceForm.description,
      type: showAdvanceModal.type,
      createdAt: new Date().toISOString(),
    };

    await db.addSalaryAdvance(newAdvance);
    setAdvances(prev => [...prev, newAdvance]);
    setShowAdvanceModal(null);
    setAdvanceForm({ amount: '', description: '' });
    loadData();
  };

  const handleViewSlip = (emp: Employee) => {
    setShowSlipModal(emp);
  };

  const handleExportPayroll = () => {
    const month = currentMonth.getMonth() + 1;
    const year = currentMonth.getFullYear();
    const monthStr = `${year}-${month.toString().padStart(2, '0')}`;

    const data = employees.map(emp => {
      const payroll = payrollRecords.find(p => p.employeeId === emp.id && p.month === month && p.year === year);
      const empAdvances = advances.filter(a => a.employeeId === emp.id && a.date.startsWith(monthStr));
      const empAttendance = attendanceRecords.filter(a => a.employeeId === emp.id && a.date.startsWith(monthStr));

      const fullDays = empAttendance.filter(a => a.status === 'full').length;
      const halfDays = empAttendance.filter(a => a.status === 'half').length;
      const holidays = empAttendance.filter(a => a.status === 'holiday').length;
      const totalWorkingDays = getWorkingDaysInMonth(year, month, settings!);

      return {
        Employee: emp.name,
        Role: emp.role,
        'Monthly Salary': emp.monthlySalary,
        'Working Days': totalWorkingDays,
        'Full Days': fullDays,
        'Half Days': halfDays,
        Holidays: holidays,
        'Absent Days': totalWorkingDays - fullDays - halfDays - holidays,
        'Per Day Rate': payroll?.perDayRate || (emp.monthlySalary / totalWorkingDays).toFixed(2),
        'Earned Salary': payroll?.earnedSalary || ((fullDays + halfDays * 0.5) * (emp.monthlySalary / totalWorkingDays)),
        Advances: empAdvances.filter(a => a.type === 'advance' || a.type === 'deduction').reduce((s, a) => s + a.amount, 0),
        Bonus: empAdvances.filter(a => a.type === 'bonus').reduce((s, a) => s + a.amount, 0),
        Overtime: empAdvances.filter(a => a.type === 'overtime').reduce((s, a) => s + a.amount, 0),
        'Net Payable': payroll?.netPayable || 0,
      };
    });

    exportToExcel(data, `payroll-${monthStr}.xlsx`, 'Payroll');
    setShowExportMenu(false);
  };

  const handleExportCSV = () => {
    const month = currentMonth.getMonth() + 1;
    const year = currentMonth.getFullYear();
    const monthStr = `${year}-${month.toString().padStart(2, '0')}`;

    const data = employees.map(emp => {
      const payroll = payrollRecords.find(p => p.employeeId === emp.id && p.month === month && p.year === year);
      return {
        Employee: emp.name,
        Role: emp.role,
        'Monthly Salary': emp.monthlySalary,
        'Full Days': payroll?.fullDays || 0,
        'Half Days': payroll?.halfDays || 0,
        Holidays: payroll?.holidays || 0,
        'Net Payable': payroll?.netPayable || 0,
      };
    });

    exportToCSV(data, `payroll-${monthStr}.csv`);
    setShowExportMenu(false);
  };

  const getPayrollForEmployee = (emp: Employee) => {
    const month = currentMonth.getMonth() + 1;
    const year = currentMonth.getFullYear();
    return payrollRecords.find(p => p.employeeId === emp.id && p.month === month && p.year === year);
  };

  const totalNetPayable = employees.reduce((sum, emp) => {
    const payroll = getPayrollForEmployee(emp);
    return sum + (payroll?.netPayable || 0);
  }, 0);

  const totalEarned = employees.reduce((sum, emp) => {
    const payroll = getPayrollForEmployee(emp);
    return sum + (payroll?.earnedSalary || 0);
  }, 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <ThreeDHeader subtitle={`Payroll for ${format(currentMonth, 'MMMM yyyy')}`} showTagline={false} />
        <div className="flex items-center gap-2">
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1))}
            className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-300 hover:text-slate-100 hover:border-slate-600 transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </motion.button>
          <span className="text-3d-gold text-lg font-bold min-w-[180px] text-center">{format(currentMonth, 'MMMM yyyy')}</span>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1))}
            className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-300 hover:text-slate-100 hover:border-slate-600 transition-all"
          >
            <ChevronRight className="w-5 h-5" />
          </motion.button>
        </div>
      </div>

      <motion.div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: 0.1, duration: 0.4 }}
          className="card-elevated p-6"
        >
          <div className="flex items-center justify-between mb-4">
            <DollarSign className="p-3 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-slate-950" />
            <span className="text-3d-emerald text-3xl font-bold">
              <AnimatedCounter value={totalEarned} duration={1200} prefix="₹" />
            </span>
          </div>
          <p className="text-emerald-300/80 text-sm font-medium">Total Earned Salary</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: 0.15, duration: 0.4 }}
          className="card-elevated p-6"
        >
          <div className="flex items-center justify-between mb-4">
            <DollarSign className="p-3 rounded-xl bg-gradient-to-br from-gold-500 to-gold-700 text-slate-950" />
            <span className="text-3d-gold text-3xl font-bold">
              <AnimatedCounter value={totalNetPayable} duration={1200} prefix="₹" />
            </span>
          </div>
          <p className="text-gold-300/80 text-sm font-medium">Total Net Payable</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: 0.2, duration: 0.4 }}
          className="card-elevated p-6"
        >
          <div className="flex items-center justify-between mb-4">
            <Calculator className="p-3 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-slate-950" />
            <span className="text-blue-300 text-3xl font-bold">
              <AnimatedCounter value={employees.length} duration={1000} />
            </span>
          </div>
          <p className="text-blue-300/80 text-sm font-medium">Employees</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: 0.25, duration: 0.4 }}
          className="card-elevated p-6"
        >
          <div className="flex items-center justify-between mb-4">
            <FileText className="p-3 rounded-xl bg-gradient-to-br from-purple-500 to-purple-700 text-slate-950" />
            <span className="text-purple-300 text-3xl font-bold">
              <AnimatedCounter value={payrollRecords.filter(p => p.month === currentMonth.getMonth() + 1 && p.year === currentMonth.getFullYear()).length} duration={1000} />
            </span>
          </div>
          <p className="text-purple-300/80 text-sm font-medium">Payrolls Generated</p>
        </motion.div>
      </motion.div>

      <motion.div className="flex flex-col sm:flex-row gap-4">
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={handleGeneratePayroll}
          disabled={generating}
          className="btn-primary flex items-center gap-2"
        >
          <Calculator className="w-5 h-5" />
          {generating ? 'Generating...' : 'Generate Payroll'}
        </motion.button>

        <div className="relative" onMouseEnter={() => setShowExportMenu(true)} onMouseLeave={() => setShowExportMenu(false)}>
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            className="btn-gold flex items-center gap-2"
          >
            <Download className="w-5 h-5" />
            Export
          </motion.button>
          <AnimatePresence>
            {showExportMenu && (
              <motion.div
                initial={{ opacity: 0, y: -10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.95 }}
                className="absolute bottom-full right-0 mb-2 w-40 glass-morphism border border-slate-700/50 rounded-xl overflow-hidden shadow-lg"
              >
                <button onClick={handleExportPayroll} className="w-full px-4 py-2 text-left text-slate-300 hover:bg-emerald-500/10 hover:text-emerald-300 transition-colors flex items-center gap-2">
                  <Download className="w-4 h-4" />
                  Excel (.xlsx)
                </button>
                <button onClick={handleExportCSV} className="w-full px-4 py-2 text-left text-slate-300 hover:bg-emerald-500/10 hover:text-emerald-300 transition-colors flex items-center gap-2 border-t border-slate-700/50">
                  <Download className="w-4 h-4" />
                  CSV (.csv)
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      <motion.div className="card-elevated overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-800/50 bg-slate-900/50">
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Employee</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Monthly Salary</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Working Days</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Full Days</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Half Days</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Holidays</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Per Day Rate</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Earned</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Adv/Ded</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Bonus/OT</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Net Payable</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody>
              {employees.length === 0 ? (
                <tr>
                  <td colSpan={13} className="px-4 py-12 text-center text-slate-500">
                    No employees found
                  </td>
                </tr>
              ) : (
                employees.map((emp, index) => {
                  const payroll = getPayrollForEmployee(emp);
                  const empAdvances = advances.filter(a => a.employeeId === emp.id);
                  const advanceTotal = empAdvances.filter(a => a.type === 'advance' || a.type === 'deduction').reduce((s, a) => s + a.amount, 0);
                  const bonusTotal = empAdvances.filter(a => a.type === 'bonus').reduce((s, a) => s + a.amount, 0);
                  const overtimeTotal = empAdvances.filter(a => a.type === 'overtime').reduce((s, a) => s + a.amount, 0);

                  return (
                    <motion.tr
                      key={emp.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.03, duration: 0.3 }}
                      className="border-b border-slate-800/30 hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3 font-medium text-slate-100">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 flex items-center justify-center font-bold text-xs text-slate-950">
                            {emp.name.charAt(0)}
                          </div>
                          <div>
                            <p>{emp.name}</p>
                            <p className="text-xs text-slate-500">{emp.role}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300">{formatCurrency(emp.monthlySalary)}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300">{payroll?.totalWorkingDays || getWorkingDaysInMonth(currentMonth.getFullYear(), currentMonth.getMonth() + 1, settings!)}</td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-300">{payroll?.fullDays || 0}</td>
                      <td className="px-4 py-3 text-right font-mono text-gold-300">{payroll?.halfDays || 0}</td>
                      <td className="px-4 py-3 text-right font-mono text-red-300">{payroll?.holidays || 0}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300">{payroll?.perDayRate ? formatCurrencyDecimal(payroll.perDayRate) : '—'}</td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-300">{payroll?.earnedSalary ? formatCurrency(payroll.earnedSalary) : '—'}</td>
                      <td className="px-4 py-3 text-right font-mono text-red-300">{advanceTotal > 0 ? formatCurrency(advanceTotal) : '—'}</td>
                      <td className="px-4 py-3 text-right font-mono text-gold-300">{(bonusTotal + overtimeTotal) > 0 ? formatCurrency(bonusTotal + overtimeTotal) : '—'}</td>
                      <td className="px-4 py-3 text-right font-mono text-3d-emerald text-lg font-bold">{payroll?.netPayable ? formatCurrency(payroll.netPayable) : '—'}</td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <motion.button
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.9 }}
                            onClick={() => handleViewSlip(emp)}
                            className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-emerald-300 hover:border-emerald-500/50 transition-all"
                            aria-label="View salary slip"
                          >
                            <Eye className="w-4 h-4" />
                          </motion.button>
                          {!payroll && (
                            <motion.button
                              whileHover={{ scale: 1.1 }}
                              whileTap={{ scale: 0.9 }}
                              onClick={() => setShowAdvanceModal({ employee: emp, type: 'advance' })}
                              className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-gold-300 hover:border-gold-500/50 transition-all"
                              aria-label="Add advance"
                            >
                              <Plus className="w-4 h-4" />
                            </motion.button>
                          )}
                        </div>
                      </td>
                    </motion.tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </motion.div>

      <AnimatePresence>
        {showAdvanceModal && (
          <motion.div
            key="advance-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            onClick={() => setShowAdvanceModal(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -20 }}
              transition={{ duration: 0.3 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-slate-900/95 backdrop-blur-xl rounded-2xl border border-slate-700/50 overflow-hidden"
            >
              <div className="p-6 border-b border-slate-800/50 flex items-center justify-between">
                <h3 className="text-3d-gold text-lg font-bold">Add {showAdvanceModal.type.charAt(0).toUpperCase() + showAdvanceModal.type.slice(1)}</h3>
                <button
                  onClick={() => setShowAdvanceModal(null)}
                  className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-slate-100 hover:border-slate-600 transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={(e) => { e.preventDefault(); handleAddAdvance(); }} className="p-6 space-y-4">
                <p className="text-slate-300 text-sm">For <strong className="text-slate-100">{showAdvanceModal.employee.name}</strong> ({showAdvanceModal.employee.role})</p>

                <div>
                  <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Amount (₹)</label>
                  <input
                    type="number"
                    value={advanceForm.amount}
                    onChange={(e) => setAdvanceForm({ ...advanceForm, amount: e.target.value })}
                    placeholder="e.g., 5000"
                    className="input-field"
                    required
                    min="1"
                    step="100"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Description</label>
                  <input
                    type="text"
                    value={advanceForm.description}
                    onChange={(e) => setAdvanceForm({ ...advanceForm, description: e.target.value })}
                    placeholder="Reason for adjustment"
                    className="input-field"
                    required
                  />
                </div>

                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowAdvanceModal(null)}
                    className="flex-1 btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 btn-primary"
                  >
                    Add {showAdvanceModal.type.charAt(0).toUpperCase() + showAdvanceModal.type.slice(1)}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSlipModal && (
          <motion.div
            key="slip-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-sm overflow-auto"
            onClick={() => setShowSlipModal(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -20 }}
              transition={{ duration: 0.3 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl p-8 print:shadow-none print:p-0"
              style={{ background: 'white', color: '#0f172a' }}
            >
              <div className="text-center mb-8 pb-6 border-b border-slate-200">
                <div className="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-800 text-white mb-4">
                  <Building2 className="w-6 h-6" />
                  <span className="font-bold text-lg">MS TRADING COMPANY</span>
                </div>
                <h2 className="text-2xl font-bold text-slate-900 mb-1">SALARY SLIP</h2>
                <p className="text-slate-600">{format(currentMonth, 'MMMM yyyy')}</p>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-6 text-sm">
                <div>
                  <p className="text-slate-500">Employee Name</p>
                  <p className="font-bold text-slate-900">{showSlipModal.name}</p>
                </div>
                <div>
                  <p className="text-slate-500">Role</p>
                  <p className="font-bold text-slate-900">{showSlipModal.role}</p>
                </div>
                <div>
                  <p className="text-slate-500">Monthly Salary</p>
                  <p className="font-bold text-slate-900">{formatCurrency(showSlipModal.monthlySalary)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Month</p>
                  <p className="font-bold text-slate-900">{format(currentMonth, 'MMMM yyyy')}</p>
                </div>
              </div>

              {(() => {
                const payroll = getPayrollForEmployee(showSlipModal);
                if (!payroll) return null;

                const empAdvances = advances.filter(a => a.employeeId === showSlipModal.id);
                const advanceTotal = empAdvances.filter(a => a.type === 'advance' || a.type === 'deduction').reduce((s, a) => s + a.amount, 0);
                const bonusTotal = empAdvances.filter(a => a.type === 'bonus').reduce((s, a) => s + a.amount, 0);
                const overtimeTotal = empAdvances.filter(a => a.type === 'overtime').reduce((s, a) => s + a.amount, 0);

                return (
                  <div className="space-y-4 mb-6">
                    <div className="bg-slate-50 rounded-xl p-4">
                      <h3 className="font-bold text-slate-900 mb-3 border-b border-slate-200 pb-2">Attendance Summary</h3>
                      <div className="grid grid-cols-4 gap-4 text-sm">
                        <div className="text-center p-2 bg-emerald-50 rounded-lg">
                          <p className="text-emerald-700 font-bold text-lg">{payroll.fullDays}</p>
                          <p className="text-emerald-600">Full Days</p>
                        </div>
                        <div className="text-center p-2 bg-gold-50 rounded-lg">
                          <p className="text-gold-700 font-bold text-lg">{payroll.halfDays}</p>
                          <p className="text-gold-600">Half Days</p>
                        </div>
                        <div className="text-center p-2 bg-red-50 rounded-lg">
                          <p className="text-red-700 font-bold text-lg">{payroll.holidays}</p>
                          <p className="text-red-600">Holidays</p>
                        </div>
                        <div className="text-center p-2 bg-slate-100 rounded-lg">
                          <p className="text-slate-700 font-bold text-lg">{payroll.absentDays}</p>
                          <p className="text-slate-600">Absent</p>
                        </div>
                      </div>
                    </div>

                    <div className="bg-slate-50 rounded-xl p-4">
                      <h3 className="font-bold text-slate-900 mb-3 border-b border-slate-200 pb-2">Salary Calculation</h3>
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Per Day Rate ({payroll.totalWorkingDays} days)</span>
                          <span className="font-medium text-slate-900">{formatCurrencyDecimal(payroll.perDayRate)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">Full Days ({payroll.fullDays} × 1.0)</span>
                          <span className="font-medium text-slate-900">{formatCurrency(payroll.fullDays * payroll.perDayRate)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">Half Days ({payroll.halfDays} × 0.5)</span>
                          <span className="font-medium text-slate-900">{formatCurrency(payroll.halfDays * payroll.perDayRate * 0.5)}</span>
                        </div>
                        <div className="border-t border-slate-200 pt-2 flex justify-between">
                          <span className="font-bold text-slate-900">Earned Salary</span>
                          <span className="font-bold text-emerald-700">{formatCurrency(payroll.earnedSalary)}</span>
                        </div>
                        {advanceTotal > 0 && (
                          <div className="flex justify-between text-red-600">
                            <span>Advances/Deductions</span>
                            <span className="font-medium">-{formatCurrency(advanceTotal)}</span>
                          </div>
                        )}
                        {(bonusTotal + overtimeTotal) > 0 && (
                          <div className="flex justify-between text-gold-600">
                            <span>Bonus/Overtime</span>
                            <span className="font-medium">+{formatCurrency(bonusTotal + overtimeTotal)}</span>
                          </div>
                        )}
                        <div className="border-t border-slate-200 pt-2 flex justify-between text-lg">
                          <span className="font-bold text-slate-900">Net Payable</span>
                          <span className="font-bold text-emerald-700 text-xl">{formatCurrency(payroll.netPayable)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="flex justify-end gap-3 pt-6 border-t border-slate-200">
                <button
                  onClick={() => setShowSlipModal(null)}
                  className="px-6 py-2 rounded-lg bg-slate-100 text-slate-700 font-medium hover:bg-slate-200 transition-colors"
                >
                  Close
                </button>
                <button
                  onClick={() => window.print()}
                  className="px-6 py-2 rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700 transition-colors"
                >
                  Print / Save as PDF
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}