'use client';

import { motion } from 'framer-motion';
import { Target, Sparkles, Building2 } from 'lucide-react';

interface ThreeDHeaderProps {
  subtitle?: string;
  showTagline?: boolean;
  className?: string;
}

export function ThreeDHeader({ subtitle, showTagline = true, className = '' }: ThreeDHeaderProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      className={`relative ${className}`}
    >
      <div className="relative z-10">
        <div className="inline-flex items-center gap-3 px-5 py-3 rounded-2xl glass-morphism neon-border-emerald mb-5">
          <div className="p-2 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 shadow-lg shadow-emerald-500/30">
            <Building2 className="w-6 h-6 text-slate-950" />
          </div>
          <span className="text-3d-gold text-sm font-bold tracking-widest uppercase">
            MS TRADING COMPANY
          </span>
        </div>

        <h1 className="text-3d-emerald text-center">ATTENDANCE &amp; PAYROLL</h1>

        {showTagline && (
          <p className="text-3d-gold text-center mt-3 tracking-wide">
            Biometric Fingerprint &amp; Face ID System
          </p>
        )}

        {subtitle && (
          <p className="text-emerald-300/80 text-center mt-2 text-sm font-medium">{subtitle}</p>
        )}

        <div className="flex items-center justify-center gap-3 flex-wrap mt-5">
          <div className="flex items-center gap-2 px-3 py-2 rounded-full glass-morphism border border-emerald-500/20">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981]" />
            <span className="text-emerald-300 text-sm font-medium">System Online</span>
          </div>
          <div className="flex items-center gap-2 px-3 py-2 rounded-full glass-morphism border border-gold-500/20">
            <Target className="w-4 h-4 text-gold-400" />
            <span className="text-gold-300 text-sm font-medium">Precision Tracking</span>
          </div>
          <div className="flex items-center gap-2 px-3 py-2 rounded-full glass-morphism border border-emerald-500/20">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <span className="text-emerald-300 text-sm font-medium">Real-time Sync</span>
          </div>
        </div>
      </div>

      {/* Static ambient glow (no infinite rotation / 60px blur = no phone lag) */}
      <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none">
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[420px] h-[420px] rounded-full opacity-40"
          style={{ background: 'radial-gradient(circle, rgba(16,185,129,0.12) 0%, transparent 70%)' }}
        />
      </div>
    </motion.div>
  );
}

export function CompactHeader({ className = '' }: { className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className={`flex items-center justify-between gap-4 ${className}`}
    >
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 shadow-lg shadow-emerald-500/30">
          <Building2 className="w-5 h-5 text-slate-950" />
        </div>
        <div>
          <h1 className="text-3d-gold text-lg font-bold tracking-wider">MS TRADING COMPANY</h1>
          <p className="text-emerald-400/80 text-xs tracking-wide">Attendance &amp; Payroll System</p>
        </div>
      </div>
    </motion.div>
  );
}
