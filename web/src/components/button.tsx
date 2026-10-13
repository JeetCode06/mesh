import { type ButtonHTMLAttributes } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "outline" | "text" | "destructive";
  loading?: boolean;
}

export function Button({
  variant = "primary",
  loading = false,
  disabled,
  className = "",
  children,
  ...props
}: ButtonProps) {
  const base =
    "h-[52px] w-full rounded-[14px] text-sm font-medium tracking-wide transition disabled:opacity-40 disabled:cursor-not-allowed";

  const styles = {
    primary: "bg-primary text-text-on-primary hover:opacity-90",
    outline: "border-2 border-text-primary text-text-primary bg-transparent hover:bg-text-primary/5",
    text: "bg-transparent text-primary hover:opacity-80 h-auto w-auto",
    destructive: "bg-[#D32F2F] text-white hover:opacity-90",
  }[variant];

  return (
    <button
      className={`${base} ${styles} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? "Please wait..." : children}
    </button>
  );
}
