import { type SelectHTMLAttributes } from "react";

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}

export function SelectField({ label, id, className = "", children, ...props }: SelectFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={id} className="text-xs font-normal text-text-secondary">
          {label}
        </label>
      )}
      <select
        id={id}
        className={`h-[52px] rounded-xl bg-surface-card px-4 text-sm text-text-primary outline-none
          border border-divider transition appearance-none
          focus:border-primary focus:ring-2 focus:ring-primary/20
          ${className}`}
        {...props}
      >
        {children}
      </select>
    </div>
  );
}
