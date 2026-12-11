'use client';

import { useState, useEffect, Suspense, lazy } from 'react';
import { AnimatePresence } from 'framer-motion';
import { useVisitorData } from '@fingerprint/react';
import { initDB } from './lib/db';
import { generateInitialBackup } from './lib/seed';
import { db } from './lib/db';
import type { Settings } from './types';
import { Layout } from './components/Layout';
import { LoadingScreen } from './components/LoadingScreen';

const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const Employees = lazy(() => import('./pages/Employees').then(m => ({ default: m.Employees })));
const Attendance = lazy(() => import('./pages/Attendance').then(m => ({ default: m.Attendance })));
const Payroll = lazy(() => import('./pages/Payroll').then(m => ({ default: m.Payroll })));
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const KioskMode = lazy(() => import('./components/KioskMode').then(m => ({ default: m.KioskMode })));
const EmployeeDetail = lazy(() => import('./pages/EmployeeDetail').then(m => ({ default: m.EmployeeDetail })));

type Page = 'dashboard' | 'employees' | 'attendance' | 'payroll' | 'settings' | 'kiosk' | 'employee-detail';

function AppContent() {
  const [initialized, setInitialized] = useState(false);
  const { getData } = useVisitorData();

  // Fire one identification event on load so a visitor_id/event_id is recorded.
  useEffect(() => {
    let active = true;
    getData().then((data) => {
      if (active) console.log('Fingerprint visitor_id:', data?.visitor_id, 'event_id:', data?.event_id);
    }).catch((e) => {
      if (active) console.warn('Fingerprint identification unavailable:', e);
    });
    return () => { active = false; };
  }, [getData]);
  const [currentPage, setCurrentPage] = useState<Page>('dashboard');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [showKiosk, setShowKiosk] = useState(false);

  useEffect(() => {
    async function initialize() {
      try {
        await initDB();
        const existingSettings = await db.getSettings();
        if (!existingSettings) {
          const backup = generateInitialBackup();
          await db.importBackup(backup);
          const newSettings = await db.getSettings();
          setSettings(newSettings!);
        } else {
          setSettings(existingSettings);
        }
      } catch (error) {
        console.error('Initialization error:', error);
      } finally {
        setInitialized(true);
      }
    }
    initialize();
  }, []);

  if (!initialized) {
    return <LoadingScreen />;
  }

  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <Dashboard onNavigate={setCurrentPage} onOpenKiosk={() => setShowKiosk(true)} />;
      case 'employees':
        return <Employees onNavigate={setCurrentPage} onSelectEmployee={setSelectedEmployeeId} />;
      case 'attendance':
        return <Attendance />;
      case 'payroll':
        return <Payroll />;
      case 'settings':
        return <Settings settings={settings} onSettingsChange={setSettings} />;
      case 'employee-detail':
        return selectedEmployeeId ? (
          <EmployeeDetail employeeId={selectedEmployeeId} onClose={() => setSelectedEmployeeId(null)} />
        ) : (
          <Dashboard onNavigate={setCurrentPage} onOpenKiosk={() => setShowKiosk(true)} />
        );
      default:
        return <Dashboard onNavigate={setCurrentPage} onOpenKiosk={() => setShowKiosk(true)} />;
    }
  };

  return (
    <AnimatePresence mode="wait">
      <Layout
        key={currentPage}
        currentPage={currentPage}
        onNavigate={setCurrentPage}
        settings={settings}
        showKiosk={showKiosk}
        onCloseKiosk={() => setShowKiosk(false)}
      >
        {showKiosk ? (
          <KioskMode onExit={() => setShowKiosk(false)} />
        ) : (
          <Suspense fallback={<LoadingScreen />}>
            {renderPage()}
          </Suspense>
        )}
      </Layout>
    </AnimatePresence>
  );
}

export default function App() {
  return <AppContent />;
}