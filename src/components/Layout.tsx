import React from "react";
'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { useState } from 'react';
import { LayoutDashboard, Users, Calendar, DollarSign, Settings, Monitor, X, Menu, ChevronRight, Building2 } from 'lucide-react';
import { ThreeDHeader, CompactHeader } from './ThreeDHeader';
import { DigitalClock, LiveDate } from './DigitalClock';
import type { Settings as SettingsType } from '../types';

interface LayoutProps {
  children: React.ReactNode;
  currentPage: string;
  onNavigate: (page: string) => void;
  settings: SettingsType | null;
  showKiosk: boolean;
  onCloseKiosk: () => void;
}

const navigation = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, href: '#' },
  { id: 'employees', label: 'Employees', icon: Users, href: '#' },
  { id: 'attendance', label: 'Attendance', icon: Calendar, href: '#' },
  { id: 'payroll', label: 'Payroll', icon: DollarSign, href: '#' },
  { id: 'settings', label: 'Settings', icon: Settings, href: '#' },
];

export function Layout({ children, currentPage, onNavigate, settings, showKiosk, onCloseKiosk }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [compactSidebar, setCompactSidebar] = useState(false);

  const handleNavigate = (page: string) => {
    onNavigate(page);
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex">
      <AnimatePresence>
        {showKiosk && (
          <motion.div
            key="kiosk-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-sm"
            onClick={onCloseKiosk}
          />
        )}
      </AnimatePresence>

      <motion.aside
        initial={{ x: -280 }}
        animate={{ x: sidebarOpen ? 0 : -280 }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        className={`fixed inset-y-0 left-0 z-50 flex flex-col transition-all duration-300 w-72 bg-slate-950/95 backdrop-blur-xl border-r border-slate-800/50 lg:translate-x-0 lg:w-72 ${
          compactSidebar && 'lg:w-20'
        }`}
        style={{ height: '100dvh' }}
      >
        <div className="flex flex-col h-full">
          <div className="p-4 md:p-6 border-b border-slate-800/50 flex-shrink-0">
            {compactSidebar ? (
              <div className="flex items-center justify-center">
                <Building2 className="w-8 h-8 text-emerald-400" />
              </div>
            ) : (
              <ThreeDHeader subtitle="" showTagline={false} />
            )}
          </div>

          <nav className="flex-1 overflow-y-auto p-4 space-y-1" role="navigation" aria-label="Main navigation">
            {navigation.map((item, index) => (
              <motion.button
                key={item.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.05, duration: 0.3 }}
                whileHover={{ x: compactSidebar ? 0 : 4 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => handleNavigate(item.id)}
                className={`relative w-full flex items-center gap-3 px-3 py-3 rounded-xl transition-all duration-200 ${
                  currentPage === item.id
                    ? 'bg-gradient-to-r from-emerald-500/20 to-emerald-700/10 border border-emerald-500/30 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                }`}
                aria-current={currentPage === item.id ? 'page' : undefined}
              >
                <item.icon className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
                {!compactSidebar && <span className="font-medium">{item.label}</span>}
                {currentPage === item.id && !compactSidebar && (
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="absolute right-3 w-1.5 h-1.5 rounded-full bg-emerald-400"
                  />
                )}
              </motion.button>
            ))}

            <motion.button
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: navigation.length * 0.05, duration: 0.3 }}
              whileHover={{ x: compactSidebar ? 0 : 4 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => handleNavigate('kiosk')}
              className="relative w-full flex items-center gap-3 px-3 py-3 rounded-xl transition-all duration-200 bg-gradient-to-r from-blue-500/20 to-blue-700/10 border border-blue-500/30 text-blue-300 hover:from-blue-500/30 hover:to-blue-700/20"
            >
              <Monitor className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
              {!compactSidebar && <span className="font-medium">Kiosk Mode</span>}
            </motion.button>
          </nav>

          <div className="p-4 border-t border-slate-800/50 flex-shrink-0">
            {!compactSidebar && settings && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-morphism p-3 rounded-xl border border-slate-700/50"
              >
                <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">Company</p>
                <p className="text-sm font-medium text-slate-100 truncate">{settings.companyName}</p>
              </motion.div>
            )}
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setCompactSidebar(!compactSidebar)}
              className="w-full p-2 rounded-xl glass-morphism border border-slate-700/50 text-slate-400 hover:text-slate-100 hover:border-slate-600 transition-all flex items-center justify-center gap-2"
              aria-label={compactSidebar ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {compactSidebar ? (
                <ChevronRight className="w-5 h-5" />
              ) : (
                <>
                  <Menu className="w-5 h-5" />
                  <span className="font-medium">Collapse</span>
                </>
              )}
            </motion.button>
          </div>
        </div>
      </motion.aside>

      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            key="sidebar-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      <main className={`flex-1 flex flex-col min-w-0 transition-[margin] duration-300 ${
        compactSidebar ? 'lg:ml-20 ml-0' : 'lg:ml-72 ml-0'
      }`}>
        <header className="sticky top-0 z-30 bg-slate-950/80 backdrop-blur-xl border-b border-slate-800/50 flex-shrink-0">
          <div className="flex items-center justify-between h-16 px-4 md:px-6">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-slate-100 hover:border-slate-600 transition-all"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              {compactSidebar && !showKiosk && (
                <CompactHeader />
              )}
            </div>

            <div className="flex items-center gap-4">
              <DigitalClock compact showSeconds />
              <LiveDate className="hidden md:block" />
            </div>
          </div>
        </header>

        <div className="flex-1 overflow-auto p-4 md:p-6 lg:p-8">
          {children}
        </div>
      </main>
    </div>
  );
}