'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { Fingerprint, CheckCircle, XCircle, Loader, User } from 'lucide-react';
import { useState, useEffect, useRef, useCallback } from 'react';
import type { BiometricType } from '../types';

interface BiometricScannerProps {
  type: BiometricType;
  employeeName: string;
  onComplete: (success: boolean, credentialId?: string, faceTemplate?: string) => void;
  onCancel: () => void;
  isRegistration: boolean;
}

const SCANNER_RADIUS = 90;
const STROKE_WIDTH = 6;
const CIRCUMFERENCE = 2 * Math.PI * (SCANNER_RADIUS - STROKE_WIDTH);

export function BiometricScanner({
  type,
  employeeName,
  onComplete,
  onCancel,
  isRegistration,
}: BiometricScannerProps) {
  const [stage, setStage] = useState<'idle' | 'scanning' | 'processing' | 'success' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [scanProgress, setScanProgress] = useState(0);
  const animationRef = useRef<number>();
  const scanLineRef = useRef<number>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const startScanning = useCallback(async () => {
    setStage('scanning');
    setProgress(0);
    setError(null);

    if (type === 'faceid' && isRegistration) {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const hasCamera = devices.some(d => d.kind === 'videoinput');
        if (!hasCamera) {
          setError('No camera detected on this device');
          setStage('error');
          return;
        }
        streamRef.current = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 360 }, height: { ideal: 640 } },
        });
        if (videoRef.current) {
          videoRef.current.srcObject = streamRef.current;
          await videoRef.current.play();
        }
      } catch (err) {
        console.error('Camera access error:', err);
        setError('Camera permission denied or unavailable');
        setStage('error');
        return;
      }
    }

    animateProgress();
    animateScanLine();
  }, [type, isRegistration]);

  const animateProgress = () => {
    let currentProgress = 0;
    const duration = 1500;
    const startTime = performance.now();

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      currentProgress = Math.min(elapsed / duration, 1);
      setProgress(currentProgress * 100);
      if (currentProgress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      } else {
        setStage('processing');
        setTimeout(() => handleComplete(), 500);
      }
    };
    animationRef.current = requestAnimationFrame(animate);
  };

  const animateScanLine = () => {
    let rotation = 0;
    const animate = () => {
      rotation = (rotation + 2) % 360;
      setScanProgress(rotation);
      if (stage === 'scanning') {
        scanLineRef.current = requestAnimationFrame(animate);
      }
    };
    animate();
  };

  const handleComplete = async () => {
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    if (scanLineRef.current) cancelAnimationFrame(scanLineRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setStage('success');
    setTimeout(() => onComplete(true), 800);
  };

  useEffect(() => {
    startScanning();
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      if (scanLineRef.current) cancelAnimationFrame(scanLineRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, [startScanning]);

  const getScannerIcon = () => {
    switch (type) {
      case 'fingerprint': return <Fingerprint className="w-14 h-14 text-emerald-400" />;
      case 'faceid': return <User className="w-14 h-14 text-emerald-400" />;
    }
  };

  const getScannerLabel = () => {
    return type === 'fingerprint' ? 'Fingerprint Scanner' : 'Face ID Scanner';
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] }}
      className="relative flex flex-col items-center justify-center min-h-[420px] p-4 w-full"
    >
      <div className="relative w-full max-w-sm flex flex-col items-center">
        <div className="relative mb-6 w-48 h-48 md:w-56 md:h-56">
          <svg className="w-full h-full transform -rotate-90" viewBox="0 0 180 180">
            <defs>
              <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="3" result="coloredBlur" />
                <feMerge>
                  <feMergeNode in="coloredBlur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <circle
              cx="90" cy="90"
              r={SCANNER_RADIUS - STROKE_WIDTH}
              fill="none"
              stroke="rgba(16, 185, 129, 0.15)"
              strokeWidth={STROKE_WIDTH}
            />

            <circle
              cx="90" cy="90"
              r={SCANNER_RADIUS - STROKE_WIDTH}
              fill="none"
              stroke="#10b981"
              strokeWidth={STROKE_WIDTH}
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - progress / 100)}
              filter="url(#glow)"
              style={{
                transition: stage === 'scanning' ? 'stroke-dashoffset 0.1s linear' : 'stroke-dashoffset 0.5s ease-out',
              }}
            />

            {stage === 'scanning' && (
              <motion.line
                x1="90" y1="10" x2="90" y2="170"
                stroke="#10b981" strokeWidth={2.5}
                strokeLinecap="round" opacity={0.8}
                filter="url(#glow)"
                style={{ transformOrigin: '90px 90px', transform: `rotate(${scanProgress}deg)` }}
                animate={{ rotate: [0, 360] }}
                transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}
              />
            )}

            {stage === 'scanning' && (
              <motion.circle
                cx="90" cy="90"
                r={SCANNER_RADIUS - STROKE_WIDTH + 3}
                fill="none" stroke="#10b981" strokeWidth={1} opacity={0.35}
                animate={{ scale: [1, 1.12], opacity: [0.4, 0] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
              />
            )}

            {stage === 'success' && (
              <motion.circle
                cx="90" cy="90"
                r={SCANNER_RADIUS - STROKE_WIDTH + 12}
                fill="none" stroke="#10b981" strokeWidth={2.5} opacity={0.8}
                animate={{ scale: [0, 1.4], opacity: [1, 0] }}
                transition={{ duration: 0.8, ease: 'easeOut' }}
              />
            )}
          </svg>

          <motion.div
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.2, duration: 0.4, ease: [0.34, 1.56, 0.64, 1] }}
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
          >
            {stage === 'success' ? (
              <motion.div
                initial={{ scale: 0, rotate: -180 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ delay: 0.3, duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
                className="flex flex-col items-center gap-2"
              >
                <CheckCircle className="w-16 h-16 text-emerald-400 drop-shadow-[0_0_15px_rgba(16,185,129,0.5)]" />
                <motion.span
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.5, duration: 0.3 }}
                  className="text-sm font-bold tracking-wider uppercase text-emerald-300"
                >
                  REGISTERED
                </motion.span>
              </motion.div>
            ) : stage === 'error' ? (
              <motion.div
                initial={{ scale: 0, rotate: 180 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ delay: 0.3, duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
                className="flex flex-col items-center gap-2"
              >
                <XCircle className="w-16 h-16 text-red-400 drop-shadow-[0_0_15px_rgba(239,68,68,0.5)]" />
                <motion.span
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.5, duration: 0.3 }}
                  className="text-red-300 text-sm font-medium"
                >
                  {error || 'Authentication Failed'}
                </motion.span>
              </motion.div>
            ) : (
              <motion.div
                key={type}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.4 }}
                className="flex flex-col items-center gap-4"
              >
                <motion.div
                  animate={{ scale: [1, 1.03, 1] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                  className="p-3 rounded-full bg-gradient-to-br from-emerald-500/15 to-emerald-700/15 border border-emerald-500/20 shadow-[0_0_20px_rgba(16,185,129,0.15)]"
                >
                  {getScannerIcon()}
                </motion.div>

                {type === 'faceid' && isRegistration && videoRef.current && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="relative rounded-lg overflow-hidden border border-emerald-500/20 shadow-[0_0_20px_rgba(16,185,129,0.1)]"
                    style={{ width: '200px', height: '150px' }}
                  >
                    <video
                      ref={videoRef}
                      autoPlay muted playsInline
                      className="w-full h-full object-cover"
                    />
                    <motion.div
                      animate={{ opacity: [0.3, 1, 0.3] }}
                      transition={{ duration: 1.2, repeat: Infinity }}
                      className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/20 text-emerald-300 text-xs font-medium whitespace-nowrap"
                    >
                      Analyzing...
                    </motion.div>
                  </motion.div>
                )}
              </motion.div>
            )}
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4, duration: 0.4 }}
          className="text-center w-full"
        >
          <motion.h3
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-lg font-bold tracking-wider uppercase text-slate-100 mb-1"
          >
            {getScannerLabel()}
          </motion.h3>
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="text-emerald-300/70 text-sm"
          >
            {isRegistration
              ? `Registering ${type === 'fingerprint' ? 'Fingerprint' : 'Face ID'} for ${employeeName}`
              : `Verifying ${type === 'fingerprint' ? 'Fingerprint' : 'Face ID'} for ${employeeName}`}
          </motion.p>

          {(stage === 'scanning' || stage === 'processing') && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="mt-4 flex items-center justify-center gap-3"
            >
              <div className="flex items-center gap-2">
                <motion.div
                  animate={{ scale: [1, 1.25, 1] }}
                  transition={{ duration: 0.6, repeat: Infinity }}
                  className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#10b981]"
                />
                <span className="text-emerald-300 text-sm font-medium">
                  {stage === 'scanning' ? 'Scanning' : 'Processing...'}
                </span>
              </div>
              <div className="px-3 py-1 rounded-full glass-morphism border border-emerald-500/15">
                <span className="text-emerald-400 font-mono text-lg tabular-nums">{Math.round(progress)}%</span>
              </div>
            </motion.div>
          )}

          {stage === 'processing' && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="mt-4 flex items-center justify-center gap-3"
            >
              <Loader className="w-4 h-4 text-emerald-400 animate-spin" />
            </motion.div>
          )}

          {stage === 'error' && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="mt-4 flex items-center justify-center gap-2 text-red-300"
            >
              <XCircle className="w-4 h-4" />
              <span className="text-sm">{error}</span>
            </motion.div>
          )}
        </motion.div>

        <AnimatePresence mode="wait">
          {(stage === 'success' || stage === 'error') && (
            <motion.button
              initial={{ opacity: 0, y: 16, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.9 }}
              transition={{ duration: 0.3 }}
              onClick={onCancel}
              className={`mt-5 px-5 py-2.5 rounded-xl font-medium text-sm transition-all duration-200 flex items-center gap-2 ${
                stage === 'success'
                  ? 'btn-primary'
                  : 'btn-secondary'
              }`}
            >
              {stage === 'success' ? 'Done' : 'Try Again'}
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <motion.button
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5, duration: 0.4 }}
        onClick={onCancel}
        className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-xl glass-morphism border border-slate-700 text-slate-300 text-sm font-medium hover:border-emerald-500/40 hover:text-emerald-300 transition-all duration-200 px-5 py-2.5 flex items-center gap-1"
      >
        <XCircle className="w-3 h-3" /> Cancel
      </motion.button>
    </motion.div>
  );
}

export function BiometricScanButton({
  type,
  label,
  onClick,
  disabled = false,
  className = '',
}: {
  type: BiometricType;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <motion.button
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      whileHover={!disabled && { scale: 1.02, y: -2 }}
      whileTap={!disabled && { scale: 0.98 }}
      className={`relative overflow-hidden rounded-xl font-semibold transition-all duration-200 flex items-center justify-center gap-3 px-5 py-3.5 ${className} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
      style={{
        background: type === 'fingerprint'
          ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
          : 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
        boxShadow: type === 'fingerprint'
          ? '0 3px 12px rgba(16, 185, 129, 0.35), 0 0 0 1px rgba(16, 185, 129, 0.15) inset'
          : '0 3px 12px rgba(59, 130, 246, 0.35), 0 0 0 1px rgba(59, 130, 246, 0.15) inset',
      }}
    >
      <motion.span
        animate={hovered && !disabled ? { scale: [1, 1.12, 1] } : {}}
        transition={{ duration: 0.4 }}
        className="flex items-center gap-2"
      >
        {type === 'fingerprint' ? (
          <Fingerprint className="w-4 h-4 text-slate-950" />
        ) : (
          <User className="w-4 h-4 text-slate-950" />
        )}
        <span className="text-slate-950">{label}</span>
      </motion.span>

      <motion.div
        className="absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent"
        animate={{ x: hovered && !disabled ? ['-100%', '100%'] : '-100%' }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
      />
    </motion.button>
  );
}
