'use client';

import { motion } from 'framer-motion';
import { useState, useEffect } from 'react';
import { Users, Clock, DollarSign, TrendingUp, Monitor, Building2, Activity, Target } from 'lucide-react';
import { db } from '../lib/db';
import { getCurrentDateString, getCurrentTimeString, getWorkingDaysInMonth, formatCurrency, formatDuration, calculateLiveStats } from '../lib/utils';
import { ThreeDHeader } from '../components/ThreeDHeader';
import { DigitalClock, LiveDate } from '../components/DigitalClock';
import { AnimatedCounter, StaggeredCounters } from '../components/AnimatedCounter';
import { EmployeeCard } from '../components/EmployeeCard';
import type { Employee, AttendanceRecord, AttendanceStatus, Settings } from '../types';

interface DashboardProps {
  onNavigate: (page: string) => void;
  onOpenKiosk: () => void;
}

export function Dashboard({ onNavigate, onOpenKiosk }: DashboardProps) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendanceToday, setAttendanceToday] = useState<Record<string, { status: AttendanceStatus; workedMinutes: number }>>({});
  const [settings, setSettings] = useState<Settings | null>(null);
  const [currentCutoff, setCurrentCutoff] = useState<AttendanceStatus>('full');
  const [stats, setStats] = useState({
    totalEmployees: 0,
    presentToday: 0,
    fullDayCount: 0,
    halfDayCount: 0,
    holidayCount: 0,
    totalHoursThisMonth: 0,
    totalSalaryAccrued: 0,
  });

  useEffect(() => {
    loadData();
    const interval = setInterval(updateCutoffStatus, 1000);
    return () => clearInterval(interval);
  }, []);

  const loadData = async () => {
    const [emps, settingsData, todayAttendance] = await Promise.all([
      db.employees(),
      db.getSettings(),
      db.getAttendanceByDateRange(getCurrentDateString(), getCurrentDateString()),
    ]);
    setEmployees(emps);
    setSettings(settingsData ?? { id: 'main', adminPin: '1234', companyName: 'MS TRADING COMPANY', workStartTime: '09:00', fullDayCutoff: '12:30', halfDayCutoff: '14:00', holidayCutoff: '14:00', theme: 'dark', language: 'en' });

    const attendanceMap: Record<string, { status: AttendanceStatus; workedMinutes: number }> = {};
    todayAttendance.forEach(a => {
      attendanceMap[a.employeeId] = { status: a.status, workedMinutes: a.workedDuration || 0 };
    });
    setAttendanceToday(attendanceMap);

    calculateStats(emps, attendanceMap, settingsData!);
  };

  const updateCutoffStatus = () => {
    if (settings) {
      const now = new Date();
      const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
      const fullDayCutoff = settings.fullDayCutoff;
      const halfDayCutoff = settings.halfDayCutoff;

      if (currentTime <= fullDayCutoff) setCurrentCutoff('full');
      else if (currentTime <= halfDayCutoff) setCurrentCutoff('half');
      else setCurrentCutoff('holiday');
    }
  };

  const calculateStats = async (emps: Employee[], todayAtt: Record<string, { status: AttendanceStatus; workedMinutes: number }>, settingsData: Settings) => {
    const presentToday = Object.keys(todayAtt).length;
    const fullDayCount = Object.values(todayAtt).filter(a => a.status === 'full').length;
    const halfDayCount = Object.values(todayAtt).filter(a => a.status === 'half').length;
    const holidayCount = Object.values(todayAtt).filter(a => a.status === 'holiday').length;

    const now = new Date();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();
    const totalWorkingDays = getWorkingDaysInMonth(year, month, settingsData);

    let totalHoursThisMonth = 0;
    let totalSalaryAccrued = 0;

    for (const emp of emps) {
      const liveStats = await calculateLiveStats(emp, await db.getAttendanceByEmployee(emp.id), await db.getAdvancesByEmployee(emp.id), settingsData);
      totalHoursThisMonth += liveStats.totalMinutes;
      totalSalaryAccrued += liveStats.earnedSalary;
    }

    setStats({
      totalEmployees: emps.length,
      presentToday,
      fullDayCount,
      halfDayCount,
      holidayCount,
      totalHoursThisMonth: Math.round(totalHoursThisMonth / 60),
      totalSalaryAccrued: Math.round(totalSalaryAccrued),
    });
  };

  const handleViewEmployee = (employeeId: string) => {
    onNavigate('employee-detail');
  };

  const statCards = [
    {
      icon: Users, label: 'Total Employees', value: stats.totalEmployees, prefix: '', suffix: '',
      chip: 'from-emerald-400 to-emerald-600', value: 'text-emerald-300', shadow: 'shadow-emerald-500/30',
    },
    {
      icon: Activity, label: 'Present Today', value: stats.presentToday, prefix: '', suffix: '',
      chip: 'from-cyan-400 to-blue-500', value: 'text-cyan-300', shadow: 'shadow-cyan-500/30',
    },
    {
      icon: Clock, label: 'Hours This Month', value: stats.totalHoursThisMonth, prefix: '', suffix: 'h',
      chip: 'from-gold-400 to-gold-600', value: 'text-gold-300', shadow: 'shadow-gold-500/30',
    },
    {
      icon: DollarSign, label: 'Salary Accrued', value: stats.totalSalaryAccrued, prefix: '₹', suffix: '',
      chip: 'from-violet-400 to-fuchsia-600', value: 'text-violet-300', shadow: 'shadow-violet-500/30',
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-8"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
        <div>
          <ThreeDHeader subtitle="Real-time Overview & Quick Actions" showTagline={false} />
        </div>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={onOpenKiosk}
          className="btn-primary flex items-center gap-2 px-6 py-3 whitespace-nowrap"
        >
          <Monitor className="w-5 h-5" />
          Launch Kiosk Mode
        </motion.button>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.4 }}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {statCards.map((stat, index) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: index * 0.08, duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] }}
            className="card-elevated p-6"
          >
            <div className="flex items-start justify-between mb-4">
              <div className={`p-3 rounded-xl bg-gradient-to-br ${stat.chip} shadow-lg ${stat.shadow}`}>
                <stat.icon className="w-6 h-6 text-slate-950" />
              </div>
              <div className={`text-3xl md:text-4xl font-extrabold ${stat.value} drop-shadow-[0_2px_10px_rgba(0,0,0,0.4)]`}>
                <AnimatedCounter value={stat.value} delay={index * 100} duration={1200} prefix={stat.prefix} suffix={stat.suffix} />
              </div>
            </div>
            <p className="text-slate-400 text-sm font-medium">{stat.label}</p>
          </motion.div>
        ))}
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2, duration: 0.4 }}
        className="grid grid-cols-1 lg:grid-cols-3 gap-6"
      >
        <motion.div className="lg:col-span-2 card-elevated p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-3d-gold text-xl font-bold">Today's Attendance</h2>
            <div className="flex items-center gap-3">
              <DigitalClock compact showSeconds />
              <div className={`px-3 py-1.5 rounded-full glass-morphism border-2 flex items-center gap-2 ${
                currentCutoff === 'full'
                  ? 'border-emerald-500/50 bg-emerald-500/10'
                  : currentCutoff === 'half'
                  ? 'border-gold-500/50 bg-gold-500/10'
                  : 'border-red-500/50 bg-red-500/10'
              }`}>
                <span className={`w-2 h-2 rounded-full ${
                  currentCutoff === 'full' ? 'bg-emerald-400' :
                  currentCutoff === 'half' ? 'bg-gold-400' : 'bg-red-400'
                }`} />
                <span className={`text-xs font-bold ${
                  currentCutoff === 'full' ? 'text-emerald-300' :
                  currentCutoff === 'half' ? 'text-gold-300' : 'text-red-300'
                }`}>
                  {currentCutoff === 'full' ? 'FULL DAY' : currentCutoff === 'half' ? 'HALF DAY' : 'HOLIDAY'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-center">
              <p className="text-3d-emerald text-3xl font-bold">{stats.fullDayCount}</p>
              <p className="text-emerald-300/80 text-sm font-medium">Full Day</p>
            </div>
            <div className="p-4 rounded-xl bg-gold-500/10 border border-gold-500/20 text-center">
              <p className="text-gold-400 text-3xl font-bold">{stats.halfDayCount}</p>
              <p className="text-gold-300/80 text-sm font-medium">Half Day</p>
            </div>
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-center">
              <p className="text-red-400 text-3xl font-bold">{stats.holidayCount}</p>
              <p className="text-red-300/80 text-sm font-medium">After 2PM</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-700/50 border border-slate-600/50 text-center">
              <p className="text-slate-300 text-3xl font-bold">{stats.totalEmployees - stats.presentToday}</p>
              <p className="text-slate-400 text-sm font-medium">Absent</p>
            </div>
          </div>

          <div className="space-y-3 max-h-[400px] overflow-y-auto">
            {employees.length === 0 ? (
              <div className="text-center py-12 text-slate-500">
                <Building2 className="w-12 h-12 mx-auto mb-4 opacity-30" />
                <p>No employees added yet</p>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onNavigate('employees')}
                  className="mt-4 btn-primary mx-auto"
                >
                  Add Employees
                </motion.button>
              </div>
            ) : (
              employees.slice(0, 10).map((emp, index) => {
                const todayData = attendanceToday[emp.id];
                return (
                  <EmployeeCard
                    key={emp.id}
                    employee={emp}
                    todayStatus={todayData?.status}
                    todayWorkedMinutes={todayData?.workedMinutes}
                    onClick={() => handleViewEmployee(emp.id)}
                    onEdit={(e) => { e.stopPropagation(); onNavigate('employees'); }}
                    onDelete={(e) => { e.stopPropagation(); }}
                    onViewDetails={(e) => { e.stopPropagation(); handleViewEmployee(emp.id); }}
                  />
                );
              })
            )}
          </div>

          {employees.length > 10 && (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onNavigate('employees')}
              className="w-full mt-4 btn-secondary"
            >
              View All {employees.length} Employees
            </motion.button>
          )}
        </motion.div>

        <motion.div className="card-elevated p-6">
          <h2 className="text-3d-gold text-xl font-bold mb-6">Quick Actions</h2>
          <div className="space-y-3">
            <motion.button
              whileHover={{ x: 4 }}
              whileTap={{ scale: 0.98 }}
              onClick={onOpenKiosk}
              className="w-full btn-primary flex items-center gap-3 justify-start"
            >
              <Monitor className="w-5 h-5" />
              <span>Launch Kiosk Mode</span>
            </motion.button>

            <motion.button
              whileHover={{ x: 4 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onNavigate('employees')}
              className="w-full btn-secondary flex items-center gap-3 justify-start"
            >
              <Users className="w-5 h-5" />
              <span>Manage Employees</span>
            </motion.button>

            <motion.button
              whileHover={{ x: 4 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onNavigate('attendance')}
              className="w-full btn-secondary flex items-center gap-3 justify-start"
            >
              <Clock className="w-5 h-5" />
              <span>View Attendance</span>
            </motion.button>

            <motion.button
              whileHover={{ x: 4 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onNavigate('payroll')}
              className="w-full btn-gold flex items-center gap-3 justify-start"
            >
              <DollarSign className="w-5 h-5" />
              <span>Run Payroll</span>
            </motion.button>

            <motion.button
              whileHover={{ x: 4 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onNavigate('settings')}
              className="w-full btn-secondary flex items-center gap-3 justify-start"
            >
              <Target className="w-5 h-5" />
              <span>Settings</span>
            </motion.button>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800/50">
            <h3 className="text-slate-400 text-sm font-medium uppercase tracking-wider mb-4">System Status</h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 text-sm">Database</span>
                <span className="flex items-center gap-2 text-emerald-300 text-sm font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Connected
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300 text-sm">Biometric API</span>
                <span className="flex items-center gap-2 text-emerald-300 text-sm font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Ready
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300 text-sm">PWA Status</span>
                <span className="flex items-center gap-2 text-gold-300 text-sm font-medium">
                  <span className="w-2 h-2 rounded-full bg-gold-400 animate-pulse" />
                  Installable
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300 text-sm">Offline Mode</span>
                <span className="flex items-center gap-2 text-emerald-300 text-sm font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Active
                </span>
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}