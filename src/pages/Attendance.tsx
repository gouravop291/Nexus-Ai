'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Download, Filter, Eye, Building2 } from 'lucide-react';
import { db } from '../lib/db';
import { format, parseISO, startOfMonth, endOfMonth, eachDayOfInterval, getDay, addMonths, subMonths } from 'date-fns';
import { formatDate, formatTime, getStatusBadgeClass, getStatusLabel, formatDuration, formatCurrency, exportToCSV, exportToExcel } from '../lib/utils';
import { ThreeDHeader } from '../components/ThreeDHeader';
import { AnimatedCounter } from '../components/AnimatedCounter';
import type { Employee, AttendanceRecord, AttendanceStatus, Settings } from '../types';

export function Attendance() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [settings, setSettings] = useState<Settings | null>(null);
  const [viewMode, setViewMode] = useState<'month' | 'list'>('month');
  const [showExportMenu, setShowExportMenu] = useState(false);

  useEffect(() => {
    loadData();
  }, [currentMonth, selectedEmployeeId]);

  const loadData = async () => {
    const [emps, settingsData] = await Promise.all([db.employees(), db.getSettings()]);
    setEmployees(emps);
    setSettings(settingsData ?? { id: 'main', adminPin: '1234', companyName: 'MS TRADING COMPANY', workStartTime: '09:00', fullDayCutoff: '12:30', halfDayCutoff: '14:00', holidayCutoff: '14:00', theme: 'dark', language: 'en' });

    const start = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
    const end = format(endOfMonth(currentMonth), 'yyyy-MM-dd');

    let records: AttendanceRecord[];
    if (selectedEmployeeId) {
      records = await db.getAttendanceByEmployee(selectedEmployeeId);
      records = records.filter(r => r.date >= start && r.date <= end);
    } else {
      records = await db.getAttendanceByDateRange(start, end);
    }
    setAttendanceRecords(records);
  };

  const handlePrevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
  const handleNextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));

  const getMonthDays = () => {
    const start = startOfMonth(currentMonth);
    const end = endOfMonth(currentMonth);
    return eachDayOfInterval({ start, end });
  };

  const getDayStatus = (date: Date, empId: string): AttendanceStatus | null => {
    const dateStr = format(date, 'yyyy-MM-dd');
    const record = attendanceRecords.find(r => r.employeeId === empId && r.date === dateStr);
    return record?.status || null;
  };

  const getDayRecord = (date: Date, empId: string): AttendanceRecord | undefined => {
    const dateStr = format(date, 'yyyy-MM-dd');
    return attendanceRecords.find(r => r.employeeId === empId && r.date === dateStr);
  };

  const filteredEmployees = selectedEmployeeId
    ? employees.filter(e => e.id === selectedEmployeeId)
    : employees;

  const exportData = () => {
    const data = attendanceRecords.map(r => {
      const emp = employees.find(e => e.id === r.employeeId);
      return {
        Date: r.date,
        Employee: emp?.name || 'Unknown',
        Role: emp?.role || '',
        'Punch In': r.punchIn ? formatTime(r.punchIn) : '',
        'Punch Out': r.punchOut ? formatTime(r.punchOut) : '',
        'Worked': r.workedDuration ? formatDuration(r.workedDuration) : '',
        Status: getStatusLabel(r.status),
        Method: r.method,
      };
    });
    exportToExcel(data, `attendance-${format(currentMonth, 'yyyy-MM')}.xlsx`, 'Attendance');
    setShowExportMenu(false);
  };

  const exportCSVData = () => {
    const data = attendanceRecords.map(r => {
      const emp = employees.find(e => e.id === r.employeeId);
      return {
        Date: r.date,
        Employee: emp?.name || 'Unknown',
        Role: emp?.role || '',
        'Punch In': r.punchIn ? formatTime(r.punchIn) : '',
        'Punch Out': r.punchOut ? formatTime(r.punchOut) : '',
        'Worked': r.workedDuration ? formatDuration(r.workedDuration) : '',
        Status: getStatusLabel(r.status),
        Method: r.method,
      };
    });
    exportToCSV(data, `attendance-${format(currentMonth, 'yyyy-MM')}.csv`);
    setShowExportMenu(false);
  };

  if (viewMode === 'month') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <ThreeDHeader subtitle={`Attendance for ${format(currentMonth, 'MMMM yyyy')}`} showTagline={false} />
          <div className="flex items-center gap-2">
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handlePrevMonth}
              className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-300 hover:text-slate-100 hover:border-slate-600 transition-all"
            >
              <ChevronLeft className="w-5 h-5" />
            </motion.button>
            <span className="text-3d-gold text-lg font-bold min-w-[180px] text-center">{format(currentMonth, 'MMMM yyyy')}</span>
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

        <motion.div className="card-elevated p-4">
          <div className="flex flex-col sm:flex-row gap-4 mb-4">
            <div className="relative flex-1">
              <label className="sr-only">Filter Employee</label>
              <select
                value={selectedEmployeeId || ''}
                onChange={(e) => setSelectedEmployeeId(e.target.value || null)}
                className="input-field pr-10 appearance-none"
              >
                <option value="">All Employees</option>
                {employees.map(emp => (
                  <option key={emp.id} value={emp.id}>{emp.name} ({emp.role})</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => setViewMode('list')}
                className={`px-4 py-2 rounded-xl font-medium transition-all ${
                  viewMode === 'list'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'glass-morphism border border-slate-700 text-slate-300 hover:text-slate-100'
                }`}
              >
                List View
              </motion.button>
              <div className="relative" onMouseEnter={() => setShowExportMenu(true)} onMouseLeave={() => setShowExportMenu(false)}>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="btn-gold flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  Export
                </motion.button>
                <AnimatePresence>
                  {showExportMenu && (
                    <motion.div
                      initial={{ opacity: 0, y: -10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -10, scale: 0.95 }}
                      className="absolute bottom-full left-0 mb-2 w-40 glass-morphism border border-slate-700/50 rounded-xl overflow-hidden shadow-lg"
                    >
                      <button onClick={exportData} className="w-full px-4 py-2 text-left text-slate-300 hover:bg-emerald-500/10 hover:text-emerald-300 transition-colors flex items-center gap-2">
                        <Download className="w-4 h-4" />
                        Excel (.xlsx)
                      </button>
                      <button onClick={exportCSVData} className="w-full px-4 py-2 text-left text-slate-300 hover:bg-emerald-500/10 hover:text-emerald-300 transition-colors flex items-center gap-2 border-t border-slate-700/50">
                        <Download className="w-4 h-4" />
                        CSV (.csv)
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </motion.div>

        <motion.div className="card-elevated overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-800/50 bg-slate-900/50">
                  <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Employee</th>
                  {getMonthDays().map(day => (
                    <th key={day.toISOString()} className="px-2 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider border-l border-slate-800/50 min-w-[50px]">
                      {format(day, 'd')}<br />
                      <span className={`text-xs ${getDay(day) === 0 ? 'text-red-400' : 'text-slate-500'}`}>
                        {format(day, 'EEE')}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={getMonthDays().length + 1} className="px-4 py-12 text-center text-slate-500">
                      <Building2 className="w-12 h-12 mx-auto mb-4 opacity-30" />
                      <p>No employees found</p>
                    </td>
                  </tr>
                ) : (
                  filteredEmployees.map((emp, rowIndex) => (
                    <motion.tr
                      key={emp.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: rowIndex * 0.03, duration: 0.3 }}
                      className="border-b border-slate-800/30 hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3 font-medium text-slate-100 whitespace-nowrap">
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
                      {getMonthDays().map(day => {
                        const status = getDayStatus(day, emp.id);
                        const record = getDayRecord(day, emp.id);
                        const isWeekend = getDay(day) === 0;
                        const isFuture = day > new Date();

                        if (isFuture) {
                          return (
                            <td key={day.toISOString()} className="px-1 py-2 text-center">
                              <div className="w-8 h-8 mx-auto rounded-lg bg-slate-800/50 border border-slate-700/50 flex items-center justify-center">
                                <span className="text-slate-600 text-xs">—</span>
                              </div>
                            </td>
                          );
                        }

                        if (isWeekend && !status) {
                          return (
                            <td key={day.toISOString()} className="px-1 py-2 text-center">
                              <div className="w-8 h-8 mx-auto rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center">
                                <span className="text-red-400 text-xs font-bold">OFF</span>
                              </div>
                            </td>
                          );
                        }

                        if (!status) {
                          return (
                            <td key={day.toISOString()} className="px-1 py-2 text-center">
                              <div className="w-8 h-8 mx-auto rounded-lg bg-slate-800/50 border border-slate-700/50 flex items-center justify-center">
                                <span className="text-slate-500 text-xs">—</span>
                              </div>
                            </td>
                          );
                        }

                        const badgeClass = getStatusBadgeClass(status);
                        return (
                          <td key={day.toISOString()} className="px-1 py-2 text-center">
                            <motion.div
                              whileHover={{ scale: 1.1 }}
                              className={`${badgeClass} mx-auto w-auto min-w-[50px] px-2 py-1 cursor-pointer`}
                              title={record ? `${formatTime(record.punchIn!)} - ${record.punchOut ? formatTime(record.punchOut) : 'Active'} (${formatDuration(record.workedDuration || 0)})` : ''}
                            >
                              {status === 'full' ? '1.0' : status === 'half' ? '0.5' : '0.0'}
                            </motion.div>
                          </td>
                        );
                      })}
                    </motion.tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </motion.div>

        <motion.div className="card-elevated p-4">
          <h3 className="text-3d-gold text-lg font-bold mb-4">Legend</h3>
          <div className="flex flex-wrap gap-4">
            <div className="flex items-center gap-2">
              <span className="badge-full px-3 py-1">1.0</span>
              <span className="text-slate-300 text-sm">Full Day (≤ 12:30 PM)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge-half px-3 py-1">0.5</span>
              <span className="text-slate-300 text-sm">Half Day (12:31 PM – 2:00 PM)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge-holiday px-3 py-1">0.0</span>
              <span className="text-slate-300 text-sm">Holiday/After 2:00 PM</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 text-xs font-bold">OFF</span>
              <span className="text-slate-300 text-sm">Weekly Off</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-slate-800/50 border border-slate-700/50 flex items-center justify-center text-slate-600 text-xs">—</span>
              <span className="text-slate-300 text-sm">No Data / Future</span>
            </div>
          </div>
        </motion.div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <ThreeDHeader subtitle={`Attendance List for ${format(currentMonth, 'MMMM yyyy')}`} showTagline={false} />
        <div className="flex items-center gap-2">
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => setViewMode('month')}
            className="btn-secondary flex items-center gap-2"
          >
            Calendar View
          </motion.button>
        </div>
      </div>

      <motion.div className="card-elevated p-4">
        <div className="flex flex-col sm:flex-row gap-4 mb-4">
          <div className="relative flex-1">
            <label className="sr-only">Filter Employee</label>
            <select
              value={selectedEmployeeId || ''}
              onChange={(e) => setSelectedEmployeeId(e.target.value || null)}
              className="input-field pr-10 appearance-none"
            >
              <option value="">All Employees</option>
              {employees.map(emp => (
                <option key={emp.id} value={emp.id}>{emp.name} ({emp.role})</option>
              ))}
            </select>
          </div>
        </div>
      </motion.div>

      <motion.div className="card-elevated overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-800/50 bg-slate-900/50">
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Date</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Employee</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Role</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">Punch In</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">Punch Out</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">Worked</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">Method</th>
              </tr>
            </thead>
            <tbody>
              {attendanceRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    <Calendar className="w-12 h-12 mx-auto mb-4 opacity-30" />
                    <p>No attendance records for this period</p>
                  </td>
                </tr>
              ) : (
                attendanceRecords
                  .sort((a, b) => b.date.localeCompare(a.date) || a.employeeId.localeCompare(b.employeeId))
                  .map((record, index) => {
                    const emp = employees.find(e => e.id === record.employeeId);
                    return (
                      <motion.tr
                        key={record.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: index * 0.02, duration: 0.2 }}
                        className="border-b border-slate-800/30 hover:bg-slate-800/30"
                      >
                        <td className="px-4 py-3 text-slate-300 font-mono">{formatDateShort(record.date)}</td>
                        <td className="px-4 py-3 font-medium text-slate-100">{emp?.name || 'Unknown'}</td>
                        <td className="px-4 py-3 text-slate-400 text-sm">{emp?.role || ''}</td>
                        <td className="px-4 py-3 text-center font-mono text-slate-300">{record.punchIn ? formatTime(record.punchIn) : '—'}</td>
                        <td className="px-4 py-3 text-center font-mono text-slate-300">{record.punchOut ? formatTime(record.punchOut) : '<span class="text-emerald-400">Active</span>'}</td>
                        <td className="px-4 py-3 text-center font-mono text-emerald-300">{record.workedDuration ? formatDuration(record.workedDuration) : '—'}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={getStatusBadgeClass(record.status)}>{getStatusLabel(record.status)}</span>
                        </td>
                        <td className="px-4 py-3 text-center text-slate-400 capitalize">{record.method}</td>
                      </motion.tr>
                    );
                  })
              )}
            </tbody>
          </table>
        </div>
      </motion.div>
    </motion.div>
  );
}

import { formatDateShort } from '../lib/utils';