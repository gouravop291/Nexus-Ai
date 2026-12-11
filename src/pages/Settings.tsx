import React from "react";
'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect } from 'react';
import { Save, Download, Upload, RefreshCw, Shield, Key, Calendar, Building2, Bell, Database, Lock, Eye, EyeOff, Fingerprint, UserCheck, Trash2, RotateCcw, Plus, X } from 'lucide-react';
import { db } from '../lib/db';
import { generateInitialBackup } from '../lib/seed';
import { exportToCSV, downloadFile } from '../lib/utils';
import { wipeAllBiometricData } from '../lib/biometric';
import { ThreeDHeader } from '../components/ThreeDHeader';
import type { Settings, Holiday, WeeklyOff, Employee } from '../types';

interface SettingsProps {
  settings: Settings | null;
  onSettingsChange: (settings: Settings) => void;
}

export function Settings({ settings: initialSettings, onSettingsChange }: SettingsProps) {
  const [settings, setSettings] = useState<Settings | null>(initialSettings);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [weeklyOffs, setWeeklyOffs] = useState<WeeklyOff[]>([]);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [adminAuthenticated, setAdminAuthenticated] = useState(false);
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [backupAction, setBackupAction] = useState<'export' | 'import'>('export');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importError, setImportError] = useState('');
  const [newHoliday, setNewHoliday] = useState({ date: '', name: '', isRecurring: false });
  const [showAddHoliday, setShowAddHoliday] = useState(false);
  const [showResetBiometric, setShowResetBiometric] = useState<Employee | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [showWipeModal, setShowWipeModal] = useState(false);
  const [wipeConfirm, setWipeConfirm] = useState('');

  useEffect(() => {
    if (initialSettings) {
      setSettings(initialSettings);
    }
    loadData();
  }, [initialSettings]);

  const loadData = async () => {
    const [holidaysData, weeklyOffsData, employeesData] = await Promise.all([
      db.holidays(),
      db.weeklyOffs(),
      db.employees(),
    ]);
    setHolidays(holidaysData);
    setWeeklyOffs(weeklyOffsData);
    setEmployees(employeesData);
  };

  const handleSaveSettings = async () => {
    if (!settings) return;
    await db.updateSettings(settings);
    onSettingsChange(settings);
    setPinError('Settings saved successfully!');
    setTimeout(() => setPinError(''), 3000);
  };

  const handlePinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPinInput(e.target.value);
    setPinError('');
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput === (settings?.adminPin || '1234')) {
      setAdminAuthenticated(true);
      setShowPinModal(false);
      setPinInput('');
    } else {
      setPinError('Incorrect PIN');
    }
  };

  const handleAddHoliday = async () => {
    if (!newHoliday.date || !newHoliday.name) return;
    const holiday: Holiday = {
      id: `hol-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      date: newHoliday.date,
      name: newHoliday.name,
      isRecurring: newHoliday.isRecurring,
      createdAt: new Date().toISOString(),
    };
    await db.addHoliday(holiday);
    setHolidays(prev => [...prev, holiday]);
    setNewHoliday({ date: '', name: '', isRecurring: false });
    setShowAddHoliday(false);
  };

  const handleDeleteHoliday = async (id: string) => {
    await db.deleteHoliday(id);
    setHolidays(prev => prev.filter(h => h.id !== id));
  };

  const handleToggleWeeklyOff = async (day: number) => {
    if (weeklyOffs.some(w => w.dayOfWeek === day)) {
      const off = weeklyOffs.find(w => w.dayOfWeek === day);
      if (off) {
        await db.deleteWeeklyOff(off.id);
        setWeeklyOffs(prev => prev.filter(w => w.dayOfWeek !== day));
      }
    } else {
      const newOff: WeeklyOff = {
        id: `wo-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        dayOfWeek: day,
        createdAt: new Date().toISOString(),
      };
      await db.addWeeklyOff(newOff);
      setWeeklyOffs(prev => [...prev, newOff]);
    }
  };

  const handleExportBackup = async () => {
    const backup = await db.exportBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ms-trading-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setShowBackupModal(false);
  };

  const handleImportBackup = async () => {
    if (!importFile) {
      setImportError('Please select a backup file');
      return;
    }

    try {
      const text = await importFile.text();
      const backup = JSON.parse(text);
      await db.importBackup(backup);
      setImportError('');
      setShowBackupModal(false);
      setImportFile(null);
      loadData();
      if (settings) onSettingsChange(settings);
      alert('Backup restored successfully! Page will reload.');
      window.location.reload();
    } catch (error) {
      setImportError('Invalid backup file');
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setImportFile(e.target.files[0]);
      setImportError('');
    }
  };

  const handleResetBiometric = async (emp: Employee) => {
    // In a real app, this would clear the biometric credentials
    // For now, just close modal - the actual reset would need admin PIN verification
    setShowResetBiometric(null);
  };

  // Factory reset: wipe all app data AND all registered fingerprint credentials,
  // so you can hand a clean unit to the client after testing your own fingers.
  const handleWipeAll = async () => {
    if (wipeConfirm.trim().toUpperCase() !== 'WIPE') return;
    try {
      await db.wipeAllData();
      wipeAllBiometricData();
      setShowWipeModal(false);
      setWipeConfirm('');
      alert('All data and fingerprints cleared. Reloading…');
      window.location.reload();
    } catch (err) {
      alert('Wipe failed: ' + String((err as Error)?.message || err));
    }
  };

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  if (!settings) {
    return <div className="flex items-center justify-center h-64">Loading settings...</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-6 max-w-4xl"
    >
      <ThreeDHeader subtitle="System Configuration & Administration" showTagline={false} />

      <motion.div className="card-elevated p-6">
        <div className="flex items-center gap-3 mb-6">
          <Building2 className="p-3 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-slate-950" />
          <div>
            <h2 className="text-3d-gold text-xl font-bold">Company Information</h2>
            <p className="text-slate-400 text-sm">Basic company details for salary slips and reports</p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Company Name</label>
            <input
              type="text"
              value={settings.companyName}
              onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Address</label>
            <textarea
              value={settings.companyAddress}
              onChange={(e) => setSettings({ ...settings, companyAddress: e.target.value })}
              className="input-field min-h-[100px] resize-y"
              rows={3}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Phone</label>
              <input
                type="tel"
                value={settings.companyPhone}
                onChange={(e) => setSettings({ ...settings, companyPhone: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Email</label>
              <input
                type="email"
                value={settings.companyEmail}
                onChange={(e) => setSettings({ ...settings, companyEmail: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
        </div>
      </motion.div>

      <motion.div className="card-elevated p-6">
        <div className="flex items-center gap-3 mb-6">
          <Shield className="p-3 rounded-xl bg-gradient-to-br from-gold-500 to-gold-700 text-slate-950" />
          <div>
            <h2 className="text-3d-gold text-xl font-bold">Admin Security</h2>
            <p className="text-slate-400 text-sm">Protect sensitive operations with Admin PIN</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between p-4 rounded-xl glass-morphism border border-slate-700/50">
            <div className="flex items-center gap-3">
              <Key className="w-5 h-5 text-slate-400" />
              <div>
                <p className="font-medium text-slate-100">Admin PIN</p>
                <p className="text-sm text-slate-500">Current: <span className="font-mono text-slate-300">{settings.adminPin}</span></p>
              </div>
            </div>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setShowPinModal(true)}
              disabled={adminAuthenticated}
              className={adminAuthenticated ? 'btn-secondary opacity-50' : 'btn-primary'}
            >
              {adminAuthenticated ? 'Authenticated' : 'Verify PIN'}
            </motion.button>
          </div>

          {adminAuthenticated && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20"
            >
              <p className="text-emerald-300 text-sm font-medium">Admin access granted. You can now:</p>
              <ul className="space-y-2 text-slate-300 text-sm">
                <li className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-400" /> Modify employee salaries</li>
                <li className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-400" /> Reset biometric registrations</li>
                <li className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-400" /> Manage payroll records</li>
                <li className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-400" /> Import/Export backups</li>
              </ul>
            </motion.div>
          )}
        </div>
      </motion.div>

      <motion.div className="card-elevated p-6">
        <div className="flex items-center gap-3 mb-6">
          <Calendar className="p-3 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-slate-950" />
          <div>
            <h2 className="text-3d-gold text-xl font-bold">Attendance Rules</h2>
            <p className="text-slate-400 text-sm">Configure cutoff times and weekly offs</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Work Start Time</label>
              <input
                type="time"
                value={settings.workStartTime}
                onChange={(e) => setSettings({ ...settings, workStartTime: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Full Day Cutoff (≤)</label>
              <input
                type="time"
                value={settings.fullDayCutoff}
                onChange={(e) => setSettings({ ...settings, fullDayCutoff: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Half Day Cutoff (≤)</label>
              <input
                type="time"
                value={settings.halfDayCutoff}
                onChange={(e) => setSettings({ ...settings, halfDayCutoff: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-3">Weekly Off Days</label>
            <div className="flex flex-wrap gap-2">
              {dayNames.map((day, index) => (
                <motion.button
                  key={index}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => handleToggleWeeklyOff(index)}
                  className={`px-4 py-2 rounded-xl font-medium transition-all ${
                    weeklyOffs.some(w => w.dayOfWeek === index)
                      ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                      : 'glass-morphism border border-slate-700/50 text-slate-300 hover:text-slate-100'
                  }`}
                >
                  {day.slice(0, 3)}
                </motion.button>
              ))}
            </div>
          </div>
        </div>
      </motion.div>

      <motion.div className="card-elevated p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Calendar className="p-3 rounded-xl bg-gradient-to-br from-purple-500 to-purple-700 text-slate-950" />
            <div>
              <h2 className="text-3d-gold text-xl font-bold">Holidays</h2>
              <p className="text-slate-400 text-sm">Configure company holidays</p>
            </div>
          </div>
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => setShowAddHoliday(true)}
            className="btn-primary"
          >
            <Plus className="w-4 h-4 mr-2" />
            Add Holiday
          </motion.button>
        </div>

        {holidays.length === 0 ? (
          <div className="text-center py-8 text-slate-500">
            <Calendar className="w-12 h-12 mx-auto mb-4 opacity-30" />
            <p>No holidays configured</p>
          </div>
        ) : (
          <div className="space-y-2">
            {holidays.map(holiday => (
              <motion.div
                key={holiday.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex items-center justify-between p-4 rounded-xl glass-morphism border border-slate-700/50"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-purple-500/20 flex items-center justify-center">
                    <Calendar className="w-6 h-6 text-purple-400" />
                  </div>
                  <div>
                    <p className="font-medium text-slate-100">{holiday.name}</p>
                    <p className="text-sm text-slate-400">{new Date(holiday.date).toLocaleDateString('en-IN')} {holiday.isRecurring ? '• Recurring' : ''}</p>
                  </div>
                </div>
                <motion.button
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={() => handleDeleteHoliday(holiday.id)}
                  className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-red-400 hover:border-red-500/50 transition-all"
                >
                  <Trash2 className="w-4 h-4" />
                </motion.button>
              </motion.div>
            ))}
          </div>
        )}
      </motion.div>

      <motion.div className="card-elevated p-6">
        <div className="flex items-center gap-3 mb-6">
          <Database className="p-3 rounded-xl bg-gradient-to-br from-orange-500 to-orange-700 text-slate-950" />
          <div>
            <h2 className="text-3d-gold text-xl font-bold">Data Management</h2>
            <p className="text-slate-400 text-sm">Backup and restore all system data</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleExportBackup}
            className="btn-secondary flex flex-col items-start gap-2 p-6"
          >
            <div className="flex items-center gap-2">
              <Download className="w-6 h-6" />
              <span className="font-medium text-lg">Export Backup</span>
            </div>
            <p className="text-slate-400 text-sm">Download complete system backup as JSON</p>
          </motion.button>

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => { setBackupAction('import'); setShowBackupModal(true); }}
            className="btn-secondary flex flex-col items-start gap-2 p-6"
          >
            <div className="flex items-center gap-2">
              <Upload className="w-6 h-6" />
              <span className="font-medium text-lg">Import Backup</span>
            </div>
            <p className="text-slate-400 text-sm">Restore from a previous backup file</p>
          </motion.button>
        </div>
      </motion.div>

      <motion.div className="card-elevated p-6">
        <div className="flex items-center gap-3 mb-6">
          <RotateCcw className="p-3 rounded-xl bg-gradient-to-br from-red-500 to-red-700 text-slate-950" />
          <div>
            <h2 className="text-3d-gold text-xl font-bold">Danger Zone</h2>
            <p className="text-slate-400 text-sm">Irreversible actions - use with caution</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => { setWipeConfirm(''); setShowWipeModal(true); }}
            className="btn-secondary flex flex-col items-start gap-2 p-6"
            style={{ background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.2) 0%, rgba(220, 38, 38, 0.1) 100%)', borderColor: 'rgba(239, 68, 68, 0.3)' }}
          >
            <div className="flex items-center gap-2">
              <Trash2 className="w-6 h-6" />
              <span className="font-medium text-lg">Wipe Everything</span>
            </div>
            <p className="text-slate-400 text-sm">Erase all data AND all registered fingerprints — factory reset</p>
          </motion.button>

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => { setShowBackupModal(true); setBackupAction('export'); }}
            className="btn-secondary flex flex-col items-start gap-2 p-6"
          >
            <div className="flex items-center gap-2">
              <Database className="w-6 h-6" />
              <span className="font-medium text-lg">View Audit Logs</span>
            </div>
            <p className="text-slate-400 text-sm">Review system activity and changes</p>
          </motion.button>
        </div>
      </motion.div>

      <motion.div className="flex justify-end gap-4 pt-4 border-t border-slate-800/50">
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={handleSaveSettings}
          className="btn-primary px-8"
        >
          <Save className="w-5 h-5 mr-2" />
          Save All Settings
        </motion.button>
      </motion.div>

      <AnimatePresence>
        {showPinModal && (
          <motion.div
            key="pin-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            onClick={() => { setShowPinModal(false); setPinInput(''); setPinError(''); }}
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
                <h3 className="text-3d-gold text-lg font-bold flex items-center gap-2">
                  <Shield className="w-5 h-5" />
                  Admin PIN Required
                </h3>
                <button
                  onClick={() => { setShowPinModal(false); setPinInput(''); setPinError(''); }}
                  className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-slate-100 hover:border-slate-600 transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handlePinSubmit} className="p-6 space-y-4">
                <p className="text-slate-300">Enter admin PIN to access sensitive settings</p>
                {pinError && (
                  <p className={`text-sm ${pinError.includes('success') ? 'text-emerald-400' : 'text-red-400'}`}>{pinError}</p>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">PIN</label>
                  <input
                    type="password"
                    value={pinInput}
                    onChange={handlePinChange}
                    placeholder="Enter 4-digit PIN"
                    className="input-field text-center text-2xl tracking-widest font-mono"
                    maxLength={4}
                    autoFocus
                    required
                  />
                </div>
                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => { setShowPinModal(false); setPinInput(''); setPinError(''); }}
                    className="flex-1 btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 btn-primary"
                  >
                    Verify
                  </button>
                </div>
                <p className="text-xs text-slate-500 text-center">Default PIN: 1234</p>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAddHoliday && (
          <motion.div
            key="add-holiday-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            onClick={() => setShowAddHoliday(false)}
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
                <h3 className="text-3d-gold text-lg font-bold">Add Holiday</h3>
                <button
                  onClick={() => setShowAddHoliday(false)}
                  className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-slate-100 hover:border-slate-600 transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={(e) => { e.preventDefault(); handleAddHoliday(); }} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Date</label>
                  <input
                    type="date"
                    value={newHoliday.date}
                    onChange={(e) => setNewHoliday({ ...newHoliday, date: e.target.value })}
                    className="input-field"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Name</label>
                  <input
                    type="text"
                    value={newHoliday.name}
                    onChange={(e) => setNewHoliday({ ...newHoliday, name: e.target.value })}
                    placeholder="e.g., Republic Day"
                    className="input-field"
                    required
                  />
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="recurring"
                    checked={newHoliday.isRecurring}
                    onChange={(e) => setNewHoliday({ ...newHoliday, isRecurring: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-600 text-emerald-500 focus:ring-emerald-500"
                  />
                  <label htmlFor="recurring" className="text-slate-300 text-sm font-medium cursor-pointer">
                    Recurring yearly
                  </label>
                </div>

                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowAddHoliday(false)}
                    className="flex-1 btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 btn-primary"
                  >
                    Add Holiday
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showWipeModal && (
          <motion.div
            key="wipe-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            onClick={() => { setShowWipeModal(false); setWipeConfirm(''); }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -20 }}
              transition={{ duration: 0.3 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-slate-900/95 backdrop-blur-xl rounded-2xl border border-red-500/40 overflow-hidden"
            >
              <div className="p-6 border-b border-red-500/20 flex items-center justify-between">
                <h3 className="text-3d-gold text-lg font-bold flex items-center gap-2">
                  <Trash2 className="w-5 h-5 text-red-400" />
                  Wipe Everything
                </h3>
                <button onClick={() => { setShowWipeModal(false); setWipeConfirm(''); }} className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-slate-100">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <p className="text-slate-300 text-sm">
                  This permanently deletes <b>all</b> employees, attendance, payroll, holidays, audit logs <b>and every registered fingerprint</b>.
                  Use this after testing your own fingers, right before handing the unit to the client.
                </p>
                <div>
                  <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Type <span className="text-red-400 font-mono">WIPE</span> to confirm</label>
                  <input
                    type="text"
                    value={wipeConfirm}
                    onChange={(e) => setWipeConfirm(e.target.value)}
                    placeholder="WIPE"
                    className="input-field text-center font-mono tracking-widest"
                    autoFocus
                  />
                </div>
                <div className="flex gap-3 pt-2">
                  <button onClick={() => { setShowWipeModal(false); setWipeConfirm(''); }} className="flex-1 btn-secondary">Cancel</button>
                  <button
                    onClick={handleWipeAll}
                    disabled={wipeConfirm.trim().toUpperCase() !== 'WIPE'}
                    className="flex-1 btn-primary disabled:opacity-40"
                    style={{ background: 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)' }}
                  >
                    Wipe Everything
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showBackupModal && (
          <motion.div
            key="backup-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            onClick={() => { setShowBackupModal(false); setImportFile(null); setImportError(''); }}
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
                <h3 className="text-3d-gold text-lg font-bold">
                  {backupAction === 'export' ? 'Export Backup' : 'Import Backup'}
                </h3>
                <button
                  onClick={() => { setShowBackupModal(false); setImportFile(null); setImportError(''); }}
                  className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-slate-100 hover:border-slate-600 transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {backupAction === 'export' ? (
                <div className="p-6 text-center">
                  <Download className="w-16 h-16 mx-auto mb-4 text-emerald-400/50" />
                  <h4 className="text-slate-100 font-medium mb-2">Export Complete Backup</h4>
                  <p className="text-slate-400 text-sm mb-6">Download a complete JSON backup of all employees, attendance, payroll, and settings.</p>
                  <button
                    onClick={handleExportBackup}
                    className="btn-primary w-full"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download Backup
                  </button>
                </div>
              ) : (
                <div className="p-6 space-y-4">
                  <Upload className="w-16 h-16 mx-auto mb-4 text-gold-400/50" />
                  <h4 className="text-slate-100 font-medium text-center mb-2">Import Backup</h4>
                  <p className="text-slate-400 text-sm text-center">Select a previously exported JSON backup file to restore all data.</p>
                  {importError && <p className="text-red-400 text-sm text-center">{importError}</p>}
                  <input
                    type="file"
                    accept=".json"
                    onChange={handleFileSelect}
                    className="input-field"
                  />
                  <button
                    onClick={handleImportBackup}
                    disabled={!importFile}
                    className="btn-gold w-full"
                  >
                    <Upload className="w-4 h-4 mr-2" />
                    Restore Backup
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}