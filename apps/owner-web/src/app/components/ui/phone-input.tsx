import * as React from "react"
import { Input } from "./input"
import { cn } from "./utils"
import { nationalFromStored, normalizePhilippinePhone } from "@/lib/phone"

export interface PhoneInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange" | "maxLength"> {
  error?: boolean;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

const PhoneInput = React.forwardRef<HTMLInputElement, PhoneInputProps>(
  ({ className, error, onChange, value, disabled, ...props }, ref) => {
    const national = nationalFromStored(value);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      let suffix = e.target.value.replace(/\D/g, "");
      if (suffix.length > 10) {
        suffix = suffix.slice(0, 10);
      }

      const e164 = suffix ? normalizePhilippinePhone(suffix) ?? `+63${suffix}` : "";

      if (onChange) {
        const synthetic = {
          ...e,
          target: { ...e.target, value: e164 },
        } as React.ChangeEvent<HTMLInputElement>;
        onChange(synthetic);
      }
    };

    return (
      <div className="flex items-stretch gap-0 overflow-hidden rounded-xl border-2 border-gray-200 focus-within:ring-2 focus-within:ring-teal-500 focus-within:border-transparent">
        <span
          className={cn(
            "flex items-center px-3 bg-gray-50 border-r border-gray-200 font-mono font-bold text-gray-700 text-sm shrink-0",
            error && "border-red-300"
          )}
          aria-hidden
        >
          +63
        </span>
        <Input
          type="tel"
          inputMode="numeric"
          className={cn(
            "border-0 rounded-none focus-visible:ring-0 font-mono flex-1",
            error && "border-red-500",
            className
          )}
          ref={ref}
          value={national}
          onChange={handleChange}
          maxLength={10}
          placeholder="9XXXXXXXXX"
          disabled={disabled}
          {...props}
        />
      </div>
    )
  }
)
PhoneInput.displayName = "PhoneInput"

export { PhoneInput }
