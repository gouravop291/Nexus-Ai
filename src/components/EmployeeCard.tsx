import React from "react";
'use client';

import { motion } from 'framer-motion';
import { User, Fingerprint, UserCheck, Eye, Clock, Lock, Edit2, Trash2, CheckCircle } from 'lucide-react';
import { useState } from 'react';
import type { Employee, AttendanceStatus } from '../types';
import { getStatusBadgeClass, getStatusLabel, formatCurrency, formatDuration } from '../lib/utils';

interface EmployeeCardProps {
  employee: Employee;
  todayStatus?: AttendanceStatus;
  todayWorkedMinutes?: number;
  onClick: () => void;
  onEdit: (e: React.MouseEvent) => void;
  onDelete: (e: React.MouseEvent) => void;
  onViewDetails: (e: React.MouseEvent) => void;
  selected?: boolean;
}

export function EmployeeCard({
  employee,
  todayStatus,
  todayWorkedMinutes,
  onClick,
  onEdit,
  onDelete,
  onViewDetails,
  selected = false,
}: EmployeeCardProps) {
  const [hovered, setHovered] = useState(false);

  const hasFingerprint = employee.fingerprintRegistered;
  const hasFaceId = employee.faceIdRegistered;

  return (
    <motion.button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      whileHover={{ y: -4, scale: 1.01 }}
      whileTap={{ scale: 0.99 }}
      className={`relative group w-full text-left p-5 rounded-2xl transition-all duration-300 ${
        selected
          ? 'ring-2 ring-emerald-500/50 bg-gradient-to-br from-emerald-500/10 to-emerald-700/5'
          : 'card-elevated'
      }`}
      style={{
        background: selected
          ? 'linear-gradient(145deg, rgba(16, 185, 129, 0.1) 0%, rgba(5, 150, 105, 0.05) 100%)'
          : undefined,
      }}
    >
      <motion.div
        className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        initial={{ x: 10 }}
        animate={{ x: 0 }}
      >
        <div className="flex items-center gap-1">
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={onViewDetails}
            className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-emerald-300 hover:border-emerald-500/50 transition-all"
            aria-label="View details"
          >
            <Eye className="w-4 h-4" />
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={onEdit}
            className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-gold-300 hover:border-gold-500/50 transition-all"
            aria-label="Edit employee"
          >
            <Edit2 className="w-4 h-4" />
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={onDelete}
            className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-red-400 hover:border-red-500/50 transition-all"
            aria-label="Delete employee"
          >
            <Trash2 className="w-4 h-4" />
          </motion.button>
        </div>
      </motion.div>

      <div className="flex items-start gap-4">
        <motion.div
          whileHover={{ scale: [1, 1.05, 1] }}
          transition={{ duration: 0.5 }}
          className="relative flex-shrink-0"
        >
          <div className={`w-16 h-16 rounded-2xl flex items-center justify-center font-bold text-xl ${
            hasFingerprint || hasFaceId
              ? 'bg-gradient-to-br from-emerald-500 to-emerald-700 text-slate-950'
              : 'bg-gradient-to-br from-slate-700 to-slate-800 text-slate-400'
          } shadow-lg`}>
            {employee.name.charAt(0).toUpperCase()}
          </div>

          {(hasFingerprint || hasFaceId) && (
            <motion.div
              initial={{ scale: 0, rotate: -180 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ delay: 0.2, duration: 0.4, ease: [0.34, 1.56, 0.64, 1] }}
              className="absolute -bottom-2 -right-2 w-7 h-7 rounded-full bg-emerald-500 border-3 border-slate-950 flex items-center justify-center shadow-lg"
            >
              <CheckCircle className="w-4 h-4 text-slate-950" />
            </motion.div>
          )}
        </motion.div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-3 mb-2">
            <motion.h3
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-3d-gold text-lg font-bold truncate pr-4"
            >
              {employee.name}
            </motion.h3>

            {todayStatus && (
              <motion.span
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                className={`${getStatusBadgeClass(todayStatus)} whitespace-nowrap flex-shrink-0`}
              >
                {getStatusLabel(todayStatus)}
              </motion.span>
            )}
          </div>

          <div className="flex items-center gap-4 text-sm text-slate-400 mb-3">
            <span className="flex items-center gap-1">
              <User className="w-3.5 h-3.5" />
              {employee.role}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {formatCurrency(employee.monthlySalary)}/month
            </span>
          </div>

          <div className="flex items-center gap-3">
            <motion.div
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1 }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg glass-morphism border border-slate-700/50"
            >
              <Fingerprint className={`w-4 h-4 ${hasFingerprint ? 'text-emerald-400' : 'text-slate-600'}`} />
              <span className={`text-xs font-medium ${hasFingerprint ? 'text-emerald-300' : 'text-slate-500'}`}>
                {hasFingerprint ? 'Registered' : 'Not Registered'}
              </span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.15 }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg glass-morphism border border-slate-700/50"
            >
              <UserCheck className={`w-4 h-4 ${hasFaceId ? 'text-blue-400' : 'text-slate-600'}`} />
              <span className={`text-xs font-medium ${hasFaceId ? 'text-blue-300' : 'text-slate-500'}`}>
                {hasFaceId ? 'Registered' : 'Not Registered'}
              </span>
            </motion.div>

            {todayWorkedMinutes !== undefined && todayWorkedMinutes > 0 && (
              <motion.div
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg glass-morphism border border-emerald-500/30 bg-emerald-500/10"
              >
                <Clock className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-medium text-emerald-300">
                  {formatDuration(todayWorkedMinutes)}
                </span>
              </motion.div>
            )}
          </div>

          {(hasFingerprint || hasFaceId) && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="mt-3 flex items-center gap-2 text-xs text-emerald-400/80"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="font-medium">Biometric Locked</span>
              {(employee.fingerprintRegisteredAt || employee.faceIdRegisteredAt) && (
                <>
                  <span>•</span>
                  <span>Registered: {new Date(employee.fingerprintRegisteredAt || employee.faceIdRegisteredAt!).toLocaleDateString('en-IN')}</span>
                </>
              )}
            </motion.div>
          )}
        </div>
      </div>

      <motion.div
        className="absolute bottom-0 left-0 right-0 h-0.5"
        style={{
          background: 'linear-gradient(90deg, transparent, #10b981, transparent)',
          backgroundSize: '200% 100%',
        }}
        initial={{ opacity: 0, scaleX: 0 }}
        animate={{ opacity: selected ? 1 : 0, scaleX: selected ? 1 : 0 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
      />
    </motion.button>
  );
}