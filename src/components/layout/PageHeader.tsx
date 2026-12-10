import React from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  eyebrow?: string;
  title: React.ReactNode;
  description?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  eyebrow,
  title,
  description,
  icon,
  actions,
  className,
}) => {
  return (
    <header className={cn("app-page-header sm:items-center", className)}>
      <div className="flex min-w-0 items-start gap-3.5">
        {icon && (
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-0.5 font-label text-label-sm uppercase tracking-[0.14em] text-primary-container">
              {eyebrow}
            </p>
          )}
          <h1 className="font-headline text-display-md-mobile tracking-tight text-on-surface sm:text-headline-lg">
            {title}
          </h1>
          {description && (
            <p className="mt-1 font-body text-body-md text-on-surface-variant">
              {description}
            </p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
};
