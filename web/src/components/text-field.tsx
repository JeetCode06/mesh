import { type InputHTMLAttributes } from "react";

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export function TextField({ label, id, className = "", ...props }: TextFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={id} className="text-xs font-normal text-text-secondary">
          {label}
        </label>
      )}
      <input
        id={id}
        className={`h-[52px] rounded-xl bg-surface-card px-4 text-sm text-text-primary outline-none
          border border-divider transition
          focus:border-primary focus:ring-2 focus:ring-primary/20
          placeholder:text-text-secondary ${className}`}
        {...props}
      />
    </div>
  );
}
