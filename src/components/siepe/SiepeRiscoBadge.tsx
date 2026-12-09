import React from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { RiscoSiepeResultado } from "@/domains/siepe";

interface SiepeRiscoBadgeProps {
  risco: RiscoSiepeResultado;
  compact?: boolean;
  className?: string;
}

const STYLE_BY_LEVEL = {
  critico: {
    icon: ShieldAlert,
    className: "border-red-300 bg-red-50 text-red-700",
  },
  alerta_frequencia: {
    icon: AlertTriangle,
    className: "border-orange-300 bg-orange-50 text-orange-800",
  },
  alerta_pedagogico: {
    icon: BookOpen,
    className: "border-amber-300 bg-amber-50 text-amber-800",
  },
  regular: {
    icon: CheckCircle2,
    className: "border-emerald-300 bg-emerald-50 text-emerald-700",
  },
  sem_dados: {
    icon: HelpCircle,
    className: "border-slate-200 bg-slate-50 text-slate-500",
  },
};

export function SiepeRiscoBadge({
  risco,
  compact = false,
  className,
}: SiepeRiscoBadgeProps) {
  const cfg = STYLE_BY_LEVEL[risco.nivel] || STYLE_BY_LEVEL.sem_dados;
  const Icon = cfg.icon;
  const tooltipText =
    risco.motivos.length > 0 ? risco.motivos.join(" • ") : risco.descricao;

  return (
    <Badge
      variant="outline"
      title={tooltipText}
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap font-medium",
        compact ? "px-1.5 py-0 text-[11px]" : "px-2.5 py-0.5 text-xs",
        cfg.className,
        className,
      )}
    >
      <Icon className={compact ? "h-3 w-3 shrink-0" : "h-3.5 w-3.5 shrink-0"} />
      <span>{risco.label}</span>
    </Badge>
  );
}
