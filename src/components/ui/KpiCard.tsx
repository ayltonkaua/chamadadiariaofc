import React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type KpiTone = "primary" | "success" | "warning" | "error" | "neutral";

interface KpiCardProps {
  label: string;
  value: React.ReactNode;
  subtitle?: string;
  icon?: LucideIcon;
  tone?: KpiTone;
  loading?: boolean;
  className?: string;
}

const iconToneClasses: Record<KpiTone, string> = {
  primary: "bg-primary-soft text-on-primary-soft",
  success: "bg-success-container text-on-success-container",
  warning: "bg-warning-container text-on-warning-container",
  error: "bg-error-container text-on-error-container",
  neutral: "bg-surface-container-low text-on-surface-variant",
};

const valueToneClasses: Record<KpiTone, string> = {
  primary: "text-on-surface",
  success: "text-success",
  warning: "text-warning",
  error: "text-error",
  neutral: "text-on-surface",
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  subtitle,
  icon: Icon,
  tone = "primary",
  loading = false,
  className,
}) => {
  return (
    <div
      className={cn(
        "flex h-full items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-surface-container-lowest p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors duration-state-change hover:border-slate-300/90 sm:p-5",
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <p className="truncate font-label text-label-md text-on-surface-variant">{label}</p>
        <div className="flex items-baseline gap-1.5">
          {loading ? (
            <div className="h-8 w-16 animate-pulse rounded-md bg-surface-container" />
          ) : (
            <p className={cn("font-headline text-headline-lg tracking-tight tabular-nums", valueToneClasses[tone])}>
              {value}
            </p>
          )}
          {subtitle && !loading && (
            <span className="truncate font-body text-label-md text-on-surface-variant">
              {subtitle}
            </span>
          )}
        </div>
      </div>
      {Icon && (
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", iconToneClasses[tone])}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
    </div>
  );
};
