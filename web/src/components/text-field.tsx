import { type InputHTMLAttributes } from "react";

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export function TextField({ label, id, className = "", onChange, ...props }: TextFieldProps) {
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
        onChange={(e) => {
          // "0500" → "500" (a lone 0 and decimals like 0.5 stay).
          if (props.type === "number") e.target.value = e.target.value.replace(/^0+(?=\d)/, "");
          onChange?.(e);
        }}
      />
    </div>
  );
}
