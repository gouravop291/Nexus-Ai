import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";

interface DigitalClockProps {
  className?: string;
  showDate?: boolean;
  compact?: boolean;
  size?: "sm" | "md" | "lg";
}

export function DigitalClock({
  className = "",
  showDate = true,
  compact = false,
}: DigitalClockProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const rawHours = now.getHours();
  const ampm = rawHours >= 12 ? "PM" : "AM";
  const hours = String(rawHours % 12 || 12).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const seconds = String(now.getSeconds()).padStart(2, "0");
  const dateStr = now.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  if (compact) {
    return (
      <div className={`inline-flex items-baseline gap-1 font-mono font-bold text-emerald-400 ${className}`}>
        <span>{hours}:{minutes}</span>
        <span className="text-xs text-emerald-300/80">{seconds}</span>
        <span className="text-xs text-amber-400 ml-0.5">{ampm}</span>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex flex-col items-center justify-center ${className}`}
    >
      <div className="flex items-baseline gap-1 font-mono tracking-wider">
        <span className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 via-cyan-300 to-emerald-400 drop-shadow-[0_0_12px_rgba(16,185,129,0.45)]">
          {hours}:{minutes}
        </span>
        <span className="text-xl font-bold text-cyan-400 animate-pulse">
          :{seconds}
        </span>
        <span className="ml-1.5 px-2 py-0.5 text-xs font-bold rounded-md bg-emerald-500/15 border border-emerald-500/30 text-amber-300">
          {ampm}
        </span>
      </div>
      {showDate && (
        <div className="mt-1 text-xs font-medium tracking-wide text-slate-400 uppercase">
          {dateStr}
        </div>
      )}
    </motion.div>
  );
}

export default DigitalClock;

export function LiveDate({ className = "" }: { className?: string }) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  const dateStr = now.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return <span className={className}>{dateStr}</span>;
}
