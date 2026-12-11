import React, { useEffect, useState } from "react";
import { useMotionValue, useSpring } from "framer-motion";

interface AnimatedCounterProps {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  className?: string;
  duration?: number;
  format?: (val: number) => string;
}

export function AnimatedCounter({
  value = 0,
  prefix = "",
  suffix = "",
  decimals = 0,
  className = "",
  format,
}: AnimatedCounterProps) {
  const safeValue = Number.isFinite(Number(value)) ? Number(value) : 0;
  const motionValue = useMotionValue(0);
  const springValue = useSpring(motionValue, { damping: 30, stiffness: 120 });
  const [display, setDisplay] = useState<string>(() =>
    format ? format(safeValue) : safeValue.toFixed(decimals)
  );

  useEffect(() => {
    motionValue.set(safeValue);
  }, [motionValue, safeValue]);

  useEffect(() => {
    const unsubscribe = springValue.on("change", (latest) => {
      const num = Number.isFinite(latest) ? latest : safeValue;
      setDisplay(format ? format(num) : num.toFixed(decimals));
    });
    return () => unsubscribe();
  }, [springValue, decimals, format, safeValue]);

  return (
    <span className={className}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}

export default AnimatedCounter;

export function StaggeredCounters({
  items,
  children,
  className = "",
}: {
  items?: Array<{ label: string; value: number; prefix?: string; suffix?: string; decimals?: number }>;
  children?: React.ReactNode;
  className?: string;
}) {
  if (children) {
    return <div className={className}>{children}</div>;
  }
  return (
    <div className={className || "grid grid-cols-2 gap-3"}>
      {(items || []).map((item, idx) => (
        <div key={idx} className="rounded-xl bg-slate-900/60 border border-emerald-500/20 p-3">
          <div className="text-xs text-slate-400">{item.label}</div>
          <div className="text-lg font-bold text-white">
            <AnimatedCounter
              value={item.value}
              prefix={item.prefix}
              suffix={item.suffix}
              decimals={item.decimals}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
