import * as React from "react"
import { Input } from "./input"
import { cn } from "./utils"

export interface PhoneInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  error?: boolean;
}

const PhoneInput = React.forwardRef<HTMLInputElement, PhoneInputProps>(
  ({ className, error, onChange, value, ...props }, ref) => {
    
    // Controlled value handling to enforce +639
    const displayValue = value ? String(value) : "+639";

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      let val = e.target.value;
      
      // Ensure it always starts with +639
      if (!val.startsWith("+639")) {
        // If user tries to delete the prefix, reset it
        val = "+639";
      }

      // Restrict to digits after the prefix and max length 13 (+639 + 9 digits)
      const prefix = "+639";
      let suffix = val.slice(4).replace(/\D/g, ""); // strip non-digits
      if (suffix.length > 9) {
        suffix = suffix.slice(0, 9);
      }
      
      const finalValue = prefix + suffix;
      
      // Call standard onChange with modified event
      if (onChange) {
        e.target.value = finalValue;
        onChange(e);
      }
    };

    return (
      <div className="relative">
        <Input
          type="tel"
          className={cn(
            "pl-3 font-mono",
            error && "border-red-500 focus-visible:ring-red-500",
            className
          )}
          ref={ref}
          value={displayValue}
          onChange={handleChange}
          maxLength={13}
          placeholder="+639XXXXXXXXX"
          {...props}
        />
      </div>
    )
  }
)
PhoneInput.displayName = "PhoneInput"

export { PhoneInput }
