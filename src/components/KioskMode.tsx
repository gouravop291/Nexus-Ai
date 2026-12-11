'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, CheckCircle, AlertCircle, Clock, UserPlus, ArrowLeft, ShieldCheck,
  Video, VideoOff, Key, Hash, Lock, ScanLine, Loader2
} from 'lucide-react';
import type { Employee, AttendanceStatus, Settings } from '../types';
import { db } from '../lib/db';
import {
  getCurrentDateString, getCurrentTimeString, getCurrentCutoffStatus,
  formatTime, calculateWorkedMinutes, formatDuration, generateId
} from '../lib/utils';
import { DigitalClock, LiveDate } from './DigitalClock';
import { ThreeDHeader } from './ThreeDHeader';
import { loadFaceModels, extractFaceDescriptor, findBestMatch, averageDescriptors, captureSelfieThumbnail } from '../lib/faceRecognition';
import { addAuditLog } from '../lib/audit';

interface KioskModeProps {
  onExit: () => void;
}

type ScanMode = 'face' | 'pin';
type ScanState = 'loading' | 'ready' | 'scanning' | 'registering' | 'recognized' | 'unrecognized' | 'error';
type RegStep = 'select' | 'capturing' | 'done';

export function KioskMode({ onExit }: KioskModeProps) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [currentCutoff, setCurrentCutoff] = useState<AttendanceStatus>('full');
  const [attendanceToday, setAttendanceToday] = useState<Record<string, { status: AttendanceStatus; workedMinutes: number }>>({});

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [modelsReady, setModelsReady] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);

  const [scanMode, setScanMode] = useState<ScanMode>('face');
  const [scanState, setScanState] = useState<ScanState>('loading');
  const [scanMsg, setScanMsg] = useState('');
  const [recognized, setRecognized] = useState<Employee | null>(null);
  const [faceDescriptor, setFaceDescriptor] = useState<Float32Array | null>(null);

  const [showRegister, setShowRegister] = useState(false);
  const [regStep, setRegStep] = useState<RegStep>('select');
  const [regTarget, setRegTarget] = useState<Employee | null>(null);
  const [newEmpName, setNewEmpName] = useState('');
  const [newEmpRole, setNewEmpRole] = useState('Staff');
  const [newEmpSalary, setNewEmpSalary] = useState('');
  const [regDescriptors, setRegDescriptors] = useState<Float32Array[]>([]);
  const [regBusy, setRegBusy] = useState(false);
  const [regMsg, setRegMsg] = useState('');
  const [regOk, setRegOk] = useState(false);

  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraReady(true);
    } catch (err) {
      console.error('Camera start failed:', err);
      setScanMsg('Camera access denied — use PIN instead');
      setScanState('error');
    }
  }, [stopCamera]);

  const reload = useCallback(async () => {
    const [emps, settingsData, attendance] = await Promise.all([
      db.employees(),
      db.getSettings(),
      db.getAttendanceByDateRange(getCurrentDateString(), getCurrentDateString()),
    ]);
    setEmployees(emps);
    setSettings(settingsData ?? { id: 'main', adminPin: '1234', companyName: 'MS TRADING COMPANY', workStartTime: '09:00', fullDayCutoff: '12:30', halfDayCutoff: '14:00', holidayCutoff: '14:00', theme: 'dark', language: 'en' } as Settings);
    const map: Record<string, { status: AttendanceStatus; workedMinutes: number }> = {};
    attendance.forEach(a => { map[a.employeeId] = { status: a.status, workedMinutes: a.workedDuration || 0 }; });
    setAttendanceToday(map);
  }, []);

  useEffect(() => {
    reload();
    const interval = setInterval(() => {
      if (settings) setCurrentCutoff(getCurrentCutoffStatus(settings));
    }, 1000);
    return () => clearInterval(interval);
  }, [settings, reload]);

  useEffect(() => {
    let mounted = true;
    async function initModels() {
      try {
        setScanState('loading');
        setScanMsg('Loading AI Models…');
        await loadFaceModels();
        if (!mounted) return;
        setModelsReady(true);
        setScanMsg('Models ready — starting camera');
        await startCamera();
        if (!mounted) return;
        setScanState('ready');
        setScanMsg('Look at Camera to Punch In');
      } catch (err) {
        console.error('Model load failed:', err);
        if (!mounted) return;
        setModelsError(String(err));
        setScanState('error');
        setScanMsg('Face AI failed to load — use PIN');
      }
    }
    initModels();
    return () => { mounted = false; stopCamera(); };
  }, [startCamera, stopCamera]);

  const registeredFaceEmployees = employees.filter(e => e.faceDescriptor && e.faceDescriptor.length === 128);

  const statusLabel = (s: AttendanceStatus) => (s === 'full' ? 'Full Day' : s === 'half' ? 'Half Day' : s === 'holiday' ? 'Holiday' : 'Unknown');

  const punchInOut = async (employee: Employee, method: 'face' | 'pin', selfieDataUrl?: string) => {
    if (!settings) return 'Settings not loaded';
    const today = getCurrentDateString();
    const now = getCurrentTimeString();
    const existing = await db.getAttendanceByEmployeeDate(employee.id, today);
    let msg: string;
    if (!existing) {
      const status = getCurrentCutoffStatus(settings);
      const record = {
        id: `att-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        employeeId: employee.id,
        date: today,
        punchIn: now,
        status,
        method,
        isManualEntry: false,
        selfieDataUrl,
        authMethod: method === 'face' ? 'face' : 'pin',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any;
      await db.addAttendance(record);
      await addAuditLog({ action: 'PUNCH_IN', entityType: 'attendance', entityId: record.id, performedBy: 'kiosk', details: { employeeName: employee.name, status, method, selfie: !!selfieDataUrl } });
      msg = `${employee.name} punched IN at ${formatTime(now)} — ${statusLabel(status)}`;
      setAttendanceToday(prev => ({ ...prev, [employee.id]: { status, workedMinutes: 0 } }));
    } else if (!existing.punchOut) {
      const worked = calculateWorkedMinutes(existing.punchIn!, now);
      await db.updateAttendance({ ...existing, punchOut: now, workedDuration: worked, updatedAt: new Date().toISOString() });
      await addAuditLog({ action: 'PUNCH_OUT', entityType: 'attendance', entityId: existing.id, performedBy: 'kiosk', details: { employeeName: employee.name, workedMinutes: worked, method } });
      msg = `${employee.name} punched OUT at ${formatTime(now)} — Worked ${formatDuration(worked)}`;
      setAttendanceToday(prev => ({ ...prev, [employee.id]: { status: 'full', workedMinutes: worked } }));
    } else {
      msg = `${employee.name} is already marked for today`;
    }
    return msg;
  };

  const handleFaceScan = async () => {
    if (!cameraReady || !modelsReady) return;
    setScanState('scanning');
    setScanMsg('Scanning Face…');
    const desc = await extractFaceDescriptor(videoRef.current!);
    if (desc) {
      setFaceDescriptor(desc);
      const match = findBestMatch(desc, registeredFaceEmployees, 0.52);
      if (match) {
        const msg = await punchInOut(match.employee, 'face');
        setRecognized(match.employee);
        setScanMsg(msg);
        setScanState('recognized');
        await reload();
      } else {
        setScanMsg('Face not recognized — Please Try Again');
        setScanState('unrecognized');
      }
    } else {
      setScanMsg('No face detected — Please Try Again');
      setScanState('unrecognized');
    }
  };

  const handlePinSubmit = async () => {
    if (pinInput.length !== 4 || !/^\d{4}$/.test(pinInput)) {
      setPinError('Enter 4-digit PIN');
      return;
    }
    const emp = employees.find(e => e.pin === pinInput);
    if (!emp) {
      setPinError('Invalid PIN — not found');
      return;
    }
    const selfie = await captureSelfieThumbnail(videoRef.current!);
    const msg = await punchInOut(emp, 'pin', selfie || undefined);
    setScanMsg(msg);
    setScanState('recognized');
    setRecognized(emp);
    setPinInput('');
    setPinError('');
    await reload();
  };

  // Registration flow
  const startRegistration = () => {
    if (!regTarget) { setRegMsg('Select a person first'); return; }
    if (!regTarget.faceDescriptor) {
      // First-time registration
      setRegStep('capturing');
      setRegDescriptors([]);
      setRegMsg('Look at camera — capturing 3 frames…');
    } else {
      // Already registered - show locked
      setRegMsg('Face already registered & locked. Reset in Admin to re-register.');
      setRegOk(false);
    }
  };

  const captureRegFrame = async () => {
    if (regDescriptors.length >= 3) return;
    const desc = await extractFaceDescriptor(videoRef.current!);
    if (desc) {
      setRegDescriptors(prev => [...prev, desc]);
      setRegMsg(`Frame ${regDescriptors.length + 1}/3 captured…`);
    }
    if (regDescriptors.length + 1 >= 3) {
      // Auto-complete after 3 frames
      setTimeout(finishRegistration, 500);
    }
  };

  const finishRegistration = async () => {
    if (regDescriptors.length < 2) {
      setRegMsg('Need at least 2 frames — try again');
      setRegStep('select');
      return;
    }
    setRegBusy(true);
    setRegMsg('Computing average descriptor…');
    const avgDesc = averageDescriptors(regDescriptors);
    await db.updateEmployee({
      ...regTarget!,
      faceDescriptor: Array.from(avgDesc),
      faceRegisteredAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await addAuditLog({ action: 'FACE_REGISTERED', entityType: 'biometric', entityId: regTarget!.id, performedBy: 'kiosk', details: { employeeName: regTarget!.name, frames: regDescriptors.length } });
    const msg = await punchInOut(regTarget!, 'face');
    setRegMsg(`✓ ${regTarget!.name}: Face Registered & Locked — ${msg}`);
    setRegOk(true);
    setRegStep('done');
    setRegBusy(false);
    await reload();
    setTimeout(() => { setShowRegister(false); setRegTarget(null); setRegStep('select'); setRegMsg(''); setRegOk(false); }, 3000);
  };

  // Auto-capture during registration
  useEffect(() => {
    if (regStep === 'capturing' && cameraReady && modelsReady) {
      const interval = setInterval(() => {
        if (regDescriptors.length < 3) captureRegFrame();
      }, 600);
      return () => clearInterval(interval);
    }
  }, [regStep, regDescriptors.length, cameraReady, modelsReady]);

  return (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}
      className="fixed inset-0 z-50 bg-slate-950/98 backdrop-blur-xl flex flex-col min-h-screen"
      style={{ height: '100dvh' }}
    >
      {/* Header */}
      <div className="p-3 md:p-4 border-b border-slate-800/50 bg-slate-950/80 backdrop-blur-sm">
        <div className="flex items-center justify-between mb-2">
          <ThreeDHeader subtitle="Face ID Attendance Terminal" showTagline={false} />
          <motion.button whileTap={{ scale: 0.95 }} onClick={() => { stopCamera(); onExit(); }} className="p-3 rounded-xl glass-morphism border border-slate-700/50 text-slate-300 hover:text-emerald-400 transition-all" aria-label="Exit Kiosk">
            <X className="w-6 h-6" />
          </motion.button>
        </div>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <DigitalClock compact showSeconds />
            <LiveDate className="hidden sm:block" />
          </div>
          <CutoffChip cutoff={currentCutoff} />
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col p-3 md:p-4 overflow-hidden">
        {modelsError && (
          <div className="mb-3 p-3 rounded-xl bg-red-500/20 border border-red-500/40 text-red-300 text-sm">
            <strong>Face AI Error:</strong> {modelsError}. PIN fallback available below.
          </div>
        )}

        {showRegister ? (
          <RegisterPanel
            employees={employees}
            regTarget={regTarget} setRegTarget={setRegTarget}
            newEmpName={newEmpName} setNewEmpName={setNewEmpName}
            newEmpRole={newEmpRole} setNewEmpRole={setNewEmpRole}
            newEmpSalary={newEmpSalary} setNewEmpSalary={setNewEmpSalary}
            regStep={regStep} regDescriptors={regDescriptors.length}
            regBusy={regBusy} regMsg={regMsg} regOk={regOk}
            onStartReg={startRegistration}
            onBack={() => { setShowRegister(false); setRegTarget(null); setRegStep('select'); setRegMsg(''); setRegOk(false); setRegDescriptors([]); }}
          />
        ) : (
          <ScanPanel
            videoRef={videoRef}
            scanMode={scanMode} setScanMode={setScanMode}
            scanState={scanState} scanMsg={scanMsg} recognized={recognized}
            cameraReady={cameraReady} modelsReady={modelsReady}
            hasRegistered={registeredFaceEmployees.length > 0}
            onFaceScan={handleFaceScan}
            pinInput={pinInput} setPinInput={setPinInput}
            pinError={pinError} onPinSubmit={handlePinSubmit}
            onOpenRegister={() => { setShowRegister(true); setRegStep('select'); setRegTarget(null); setRegMsg(''); }}
          />
        )}
      </div>

      {/* Today strip */}
      <div className="border-t border-slate-800/50 bg-slate-950/80 backdrop-blur-sm p-3 md:p-4">
        <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2">
          <Clock className="w-3.5 h-3.5" /> Today · {Object.keys(attendanceToday).length} present
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {Object.keys(attendanceToday).length === 0 ? (
            <p className="text-slate-600 text-sm">No one has punched in yet.</p>
          ) : (
            Object.entries(attendanceToday).map(([id, d]) => {
              const emp = employees.find(e => e.id === id);
              return (
                <span key={id} className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border ${d.status === 'full' ? 'badge-full' : d.status === 'half' ? 'badge-half' : 'badge-holiday'}`}>
                  {emp?.name || id}
                </span>
              );
            })
          )}
        </div>
      </div>
    </motion.div>
  );
}

function CutoffChip({ cutoff }: { cutoff: AttendanceStatus }) {
  const c = cutoff === 'full' ? 'emerald' : cutoff === 'half' ? 'gold' : 'red';
  const map: Record<string, { cls: string; dot: string; text: string; sub: string }> = {
    emerald: { cls: 'border-emerald-500/50 bg-emerald-500/10', dot: 'bg-emerald-400', text: 'text-emerald-300', sub: 'text-emerald-400/70' },
    gold: { cls: 'border-gold-500/50 bg-gold-500/10', dot: 'bg-gold-400', text: 'text-gold-300', sub: 'text-gold-400/70' },
    red: { cls: 'border-red-500/50 bg-red-500/10', dot: 'bg-red-400', text: 'text-red-300', sub: 'text-red-400/70' },
  };
  const m = map[c];
  const label = cutoff === 'full' ? 'FULL DAY' : cutoff === 'half' ? 'HALF DAY' : 'HOLIDAY';
  return (
    <div className={`px-3 py-1.5 rounded-full glass-morphism border-2 flex items-center gap-2 ${m.cls}`}>
      <span className={`w-2 h-2 rounded-full ${m.dot}`} />
      <span className={`text-xs font-bold ${m.text}`}>{label}</span>
    </div>
  );
}

function ScanPanel(props: {
  videoRef: React.RefObject<HTMLVideoElement>;
  scanMode: ScanMode; setScanMode: (m: ScanMode) => void;
  scanState: ScanState; scanMsg: string; recognized: Employee | null;
  cameraReady: boolean; modelsReady: boolean; hasRegistered: boolean;
  onFaceScan: () => void;
  pinInput: string; setPinInput: (v: string) => void;
  pinError: string; onPinSubmit: () => void;
  onOpenRegister: () => void;
}) {
  const { videoRef, scanMode, setScanMode, scanState, scanMsg, recognized, cameraReady, modelsReady, hasRegistered, onFaceScan, pinInput, setPinInput, pinError, onPinSubmit, onOpenRegister } = props;
  const scanning = scanState === 'scanning';

  return (
    <div className="flex-1 flex flex-col items-center justify-center py-3">
      <div className="text-center mb-5">
        <div className="text-3d-emerald text-2xl md:text-3xl font-bold mb-1">MS Trading</div>
        <p className="text-slate-400 text-sm">
          {scanMode === 'face'
            ? 'Look at the camera — your face is recognized automatically.'
            : 'Enter your 4-digit PIN to punch in/out.'}
        </p>
      </div>

      {scanMode === 'face' ? (
        <>
        <div className="relative w-full max-w-xs mx-auto mb-5">
          {/* Video feed with overlay */}
          <div className="relative aspect-[9/16] rounded-2xl overflow-hidden bg-slate-900 border border-slate-700/50">
            <video
              ref={videoRef}
              autoPlay muted playsInline
              className="w-full h-full object-cover"
              style={{ transform: 'scaleX(-1)' }} // Mirror for selfie view
            />
            {/* Face alignment reticle */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative w-48 h-48">
                <svg className="w-full h-full" viewBox="0 0 192 192">
                  <defs>
                    <filter id="scan-glow" x="-50%" y="-50%" width="200%" height="200%">
                      <feGaussianBlur stdDeviation="2" result="blur" />
                      <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                    </filter>
                  </defs>
                  {/* Hexagon frame */}
                  <path
                    d="M96,8 L180,40 L180,152 L96,184 L12,152 L12,40 Z"
                    fill="none" stroke="#10b981" strokeWidth="2.5" filter="url(#scan-glow)" opacity={0.9}
                  />
                  {/* Inner hexagon pulsing */}
                  <motion.path
                    d="M96,24 L160,64 L160,128 L96,168 L32,128 L32,64 Z"
                    fill="none" stroke="#06b6d4" strokeWidth="1.5" opacity={0.6}
                    animate={{ scale: [1, 1.04, 1] }}
                    transition={{ duration: 2, repeat: Infinity }}
                    style={{ transformOrigin: '96px 96px' }}
                  />
                  {/* Scanline sweep */}
                  {scanning && (
                    <motion.line
                      x1="12" y1="96" x2="180" y2="96"
                      stroke="#10b981" strokeWidth="2" strokeLinecap="round" opacity={0.8} filter="url(#scan-glow)"
                      animate={{ y1: [12, 180], y2: [12, 180] }}
                      transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}
                    />
                  )}
                  {/* Corner brackets */}
                  {[0, 1].map(i => (
                    <g key={i} style={{ transform: i === 1 ? 'rotate(180 96 96)' : '' }}>
                      <path d="M24,24 L56,24 M24,24 L24,56" stroke="#10b981" strokeWidth="3" strokeLinecap="round" opacity={0.7} />
                    </g>
                  ))}
                </svg>
              </div>
            </div>
            {/* Status badge */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-full glass-morphism border border-slate-700/50 text-xs font-medium">
              {scanning && <Loader2 className="w-3 h-3 animate-spin text-emerald-400" />}
              <span className={scanning ? 'text-emerald-300' : modelsReady && cameraReady ? 'text-emerald-300' : 'text-slate-500'}>
                {scanMsg}
              </span>
            </div>
          </div>

          {/* Result card */}
          <AnimatePresence mode="wait">
            {scanState === 'recognized' && recognized && (
              <motion.div key="ok" initial={{ opacity: 0, y: 16, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="mt-4 w-full max-w-sm">
                <div className="card-elevated p-5 flex items-start gap-3 animate-bounce-in">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0">
                    <CheckCircle className="w-6 h-6 text-emerald-400" />
                  </div>
                  <div>
                    <p className="text-xl font-bold text-slate-100">{recognized.name}</p>
                    <p className="text-emerald-300/90 text-sm mt-1">{scanMsg}</p>
                    <p className="text-3d-gold text-sm mt-2 font-semibold">Well done !!!</p>
                  </div>
                </div>
              </motion.div>
            )}
            {scanState === 'unrecognized' && (
              <motion.div key="no" initial={{ opacity: 0, y: 16, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} className="mt-4 w-full max-w-sm space-y-2">
                <div className="card-elevated p-5 flex items-start gap-3 border-red-500/30 animate-shake">
                  <div className="w-10 h-10 rounded-xl bg-red-500/20 flex items-center justify-center shrink-0">
                    <AlertCircle className="w-6 h-6 text-red-400" />
                  </div>
                  <div>
                    <p className="text-base font-semibold text-red-300">Face Not Recognized</p>
                    <p className="text-slate-400 text-sm mt-1">Please Try Again</p>
                  </div>
                </div>
                <button onClick={onFaceScan} className="btn-gold w-full justify-center">
                  <ScanLine className="w-4 h-4" /> Scan Again
                </button>
              </motion.div>
            )}
          </AnimatePresence>

        </div>

        {/* Mode toggle */}
        <div className="flex items-center justify-center gap-2 mt-3">
          <button onClick={() => setScanMode('face')} className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${scanMode === 'face' ? 'btn-primary' : 'btn-secondary'}`}>
            <Video className="w-4 h-4 mr-1" /> Face ID
          </button>
          <button onClick={() => setScanMode('pin')} className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${scanMode === 'pin' ? 'btn-gold' : 'btn-secondary'}`}>
            <Key className="w-4 h-4 mr-1" /> 4-Digit PIN
          </button>
        </div>

        {/* Register entry */}
        <div className="mt-4">
          <button onClick={onOpenRegister} className="text-slate-400 hover:text-emerald-300 text-sm font-medium flex items-center gap-1.5 transition-colors">
            <UserPlus className="w-4 h-4" /> Register Face <span aria-hidden>→</span>
          </button>
        </div>
        </>

      ) : (
        /* PIN Mode */
        <div className="w-full max-w-xs mx-auto space-y-4">
          <div className="card-elevated p-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-gold-500 to-gold-700 flex items-center justify-center mx-auto mb-4">
              <Hash className="w-8 h-8 text-slate-950" />
            </div>
            <h3 className="text-3d-gold text-lg font-bold mb-2">Enter 4-Digit PIN</h3>
            <p className="text-slate-400 text-sm mb-4">A selfie will be captured automatically for audit.</p>
            <div className="flex items-center justify-center gap-3 mb-4">
              {[0,1,2,3].map(i => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="w-12 h-16 rounded-xl glass-morphism border-2 font-mono text-2xl font-bold flex items-center justify-center"
                  style={{ borderColor: pinInput[i] ? 'rgba(16,185,129,0.6)' : 'rgba(148,163,184,0.2)' }}
                >
                  {pinInput[i] ? '●' : <span className="text-slate-500">−</span>}
                </motion.div>
              ))}
            </div>
            {pinError && <p className="text-red-400 text-sm mb-3">{pinError}</p>}
            <div className="grid grid-cols-3 gap-2">
              {[1,2,3,4,5,6,7,8,9,'',0,'⌫'].map((k, i) => (
                <motion.button
                  key={i}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => {
                    if (k === '⌫') setPinInput(p => p.slice(0, -1));
                    else if (k !== '') setPinInput(p => (p.length < 4 ? p + k : p));
                  }}
                  className={`p-4 rounded-xl font-bold text-lg transition-all ${k === '' ? 'opacity-0 pointer-events-none' : k === '⌫' ? 'bg-red-500/20 text-red-300 border border-red-500/30' : 'btn-secondary'}`}
                >
                  {k === '⌫' ? <ArrowLeft className="w-6 h-6 mx-auto" /> : k}
                </motion.button>
              ))}
            </div>
            <motion.button
              whileTap={{ scale: 0.97 }}
              onClick={onPinSubmit}
              disabled={pinInput.length !== 4}
              className="btn-gold w-full justify-center mt-4"
            >
              <Lock className="w-4 h-4 mr-2" /> Punch In/Out
            </motion.button>
          </div>

          <div className="text-center">
            <button onClick={() => setScanMode('face')} className="text-slate-400 hover:text-emerald-300 text-sm font-medium flex items-center justify-center gap-1.5">
              <Video className="w-4 h-4" /> Switch to Face ID
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function RegisterPanel(props: {
  employees: Employee[];
  regTarget: Employee | null; setRegTarget: (e: Employee | null) => void;
  newEmpName: string; setNewEmpName: (v: string) => void;
  newEmpRole: string; setNewEmpRole: (v: string) => void;
  newEmpSalary: string; setNewEmpSalary: (v: string) => void;
  regStep: RegStep; regDescriptors: number;
  regBusy: boolean; regMsg: string; regOk: boolean;
  onStartReg: () => void; onBack: () => void;
}) {
  const { employees, regTarget, setRegTarget, newEmpName, setNewEmpName, newEmpRole, setNewEmpRole, newEmpSalary, setNewEmpSalary, regStep, regDescriptors, regBusy, regMsg, regOk, onStartReg, onBack } = props;

  return (
    <div className="flex-1 flex flex-col py-3">
      <button onClick={onBack} className="self-start mb-3 text-slate-400 hover:text-emerald-300 text-sm font-medium flex items-center gap-1.5">
        <ArrowLeft className="w-4 h-4" /> Back to scanner
      </button>

      <div className="text-center mb-4">
        <h2 className="text-3d-gold text-xl font-bold">Register Face</h2>
        <p className="text-slate-400 text-sm mt-1">Select a person, then look at the camera. We'll capture 3 frames automatically.</p>
      </div>

      {regStep === 'select' && (
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {/* New employee */}
          <div className="card-elevated p-4">
            <button
              onClick={() => setRegTarget({ id: 'new', name: '', role: 'Staff', phone: '', monthlySalary: 0, fingerprintRegistered: false, faceIdRegistered: false, createdAt: '', updatedAt: '' } as any)}
              className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border transition-all ${!regTarget || regTarget.id === 'new' ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-slate-700/50 hover:border-slate-600'}`}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 flex items-center justify-center"><UserPlus className="w-5 h-5 text-slate-950" /></div>
                <div className="text-left">
                  <p className="font-semibold text-slate-100">New Employee</p>
                  <p className="text-xs text-slate-400">Add a person, then enroll their face</p>
                </div>
              </div>
              {!regTarget || regTarget.id === 'new' ? <CheckCircle className="w-5 h-5 text-emerald-400" /> : null}
            </button>

            {(regTarget?.id === 'new') && (
              <div className="mt-4 space-y-3">
                <input className="input-field" placeholder="Full name *" value={newEmpName} onChange={e => setNewEmpName(e.target.value)} autoFocus />
                <div className="grid grid-cols-2 gap-3">
                  <input className="input-field" placeholder="Role" value={newEmpRole} onChange={e => setNewEmpRole(e.target.value)} />
                  <input className="input-field" placeholder="Monthly ₹" inputMode="numeric" value={newEmpSalary} onChange={e => setNewEmpSalary(e.target.value)} />
                </div>
              </div>
            )}
          </div>

          {/* Existing employees */}
          <div className="card-elevated p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">Existing Employees</p>
            <div className="max-h-64 overflow-y-auto space-y-2">
              {employees.length === 0 ? (
                <p className="text-slate-500 text-sm">No employees yet — add one above.</p>
              ) : (
                employees.map(e => {
                  const active = regTarget?.id === e.id;
                  const hasFace = e.faceDescriptor && e.faceDescriptor.length === 128;
                  return (
                    <button
                      key={e.id}
                      onClick={() => setRegTarget(e)}
                      className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border transition-all text-left ${active ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-slate-700/40 hover:border-slate-600'}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${hasFace ? 'bg-emerald-500/20' : 'bg-slate-700/50'}`}>
                          <Video className={`w-5 h-5 ${hasFace ? 'text-emerald-400' : 'text-slate-500'}`} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-slate-100 truncate">{e.name}</p>
                          <p className="text-xs text-slate-500">{hasFace ? '✓ Face Registered & Locked' : 'Face not registered'}</p>
                        </div>
                      </div>
                      {active && <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" />}
                      {hasFace && <span className="px-2 py-0.5 rounded text-xs font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">LOCKED</span>}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {regStep === 'capturing' && (
        <div className="flex-1 flex flex-col items-center justify-center space-y-4">
          <div className="text-center">
            <h3 className="text-3d-emerald text-lg font-bold mb-1">Registering {regTarget?.name}</h3>
            <p className="text-slate-400 text-sm">Frame {Math.min(regDescriptors, 3)}/3</p>
          </div>
          <div className="flex gap-3">
            {[0,1,2].map(i => (
              <motion.div key={i} className="w-16 h-16 rounded-xl border-2 flex items-center justify-center" style={{
                borderColor: i < regDescriptors ? 'rgba(16,185,129,0.8)' : 'rgba(148,163,184,0.2)',
                backgroundColor: i < regDescriptors ? 'rgba(16,185,129,0.1)' : 'transparent'
              }}>
                {i < regDescriptors && <CheckCircle className="w-8 h-8 text-emerald-400" />}
                {i === regDescriptors && i < 3 && <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />}
              </motion.div>
            ))}
          </div>
          <p className="text-emerald-300/80 text-sm font-medium">{regMsg}</p>
        </div>
      )}

      {regStep === 'done' && (
        <div className="flex-1 flex flex-col items-center justify-center space-y-4">
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 15 }} className="w-24 h-24 rounded-full bg-emerald-500/20 flex items-center justify-center">
            <CheckCircle className="w-12 h-12 text-emerald-400" />
          </motion.div>
          <h3 className="text-3d-emerald text-xl font-bold">Successfully Registered</h3>
          <p className="text-emerald-300 text-center max-w-xs">{regMsg}</p>
        </div>
      )}

      {regStep === 'select' && (
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={onStartReg}
          disabled={!regTarget || regBusy}
          className="btn-primary w-full justify-center mt-4"
        >
          <Video className="w-4 h-4 mr-2" /> Start Face Capture
        </motion.button>
      )}

      {(regMsg || regOk) && regStep !== 'capturing' && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`mt-4 p-4 rounded-xl text-sm flex items-start gap-2 border ${regOk ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-red-500/30 bg-red-500/10 text-red-300'}`}>
          {regOk ? <ShieldCheck className="w-5 h-5 shrink-0" /> : <AlertCircle className="w-5 h-5 shrink-0" />}
          <span>{regMsg}</span>
        </motion.div>
      )}
    </div>
  );
}
