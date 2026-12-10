import React from "react";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  subtitle?: string;
  inverted?: boolean;
  showText?: boolean;
  className?: string;
}

const sizeMap = {
  sm: { box: "h-8 w-8 rounded-lg", img: "h-6 w-6", title: "text-sm", sub: "text-[10px]" },
  md: { box: "h-10 w-10 rounded-xl", img: "h-7 w-7", title: "text-title-md", sub: "text-[11px]" },
  lg: { box: "h-11 w-11 rounded-xl", img: "h-8 w-8", title: "text-title-md", sub: "text-label-md" },
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = "md",
  subtitle = "Gestão Escolar",
  inverted = false,
  showText = true,
  className,
}) => {
  const s = sizeMap[size];

  return (
    <div className={cn("flex shrink-0 items-center gap-2.5", className)}>
      <div
        className={cn(
          "flex shrink-0 items-center justify-center overflow-hidden shadow-sm",
          s.box,
          inverted
            ? "border border-white/20 bg-white/95"
            : "border border-slate-200/80 bg-white",
        )}
      >
        <img
          src="/pwa-192x192.png"
          alt="Logo Chamada Diária"
          className={cn("object-contain", s.img)}
        />
      </div>

      {showText && (
        <div className="flex min-w-0 flex-col">
          <span
            className={cn(
              "truncate font-headline font-bold leading-tight",
              s.title,
              inverted ? "text-white" : "text-on-surface",
            )}
          >
            Chamada Diária
          </span>
          {subtitle && (
            <span
              className={cn(
                "truncate font-label",
                s.sub,
                inverted ? "text-white/75" : "text-on-surface-variant",
              )}
            >
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
