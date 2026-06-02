"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";

export type DashboardSelectOption = {
  value: string;
  label: string;
};

type DashboardSelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: DashboardSelectOption[];
  className?: string;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  "aria-label"?: string;
};

const sizeClasses = {
  sm: "px-3 py-2 text-[11px] rounded-lg",
  md: "px-3 py-2 text-sm rounded-xl",
  lg: "px-5 py-4 text-sm rounded-2xl",
};

export default function DashboardSelect({
  value,
  onChange,
  options,
  className = "",
  size = "md",
  disabled = false,
  "aria-label": ariaLabel,
}: DashboardSelectProps) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    placement: "above" | "below";
  } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const selected = options.find((o) => o.value === value) ?? options[0];

  const updateMenuPosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 4;
    const spaceBelow = window.innerHeight - rect.bottom - gap;
    const spaceAbove = rect.top - gap;
    const preferBelow = spaceBelow >= 120 || spaceBelow >= spaceAbove;
    const maxHeight = Math.min(224, preferBelow ? spaceBelow - 8 : spaceAbove - 8);

    setMenuPos({
      top: preferBelow ? rect.bottom + gap : rect.top - gap,
      left: rect.left,
      width: rect.width,
      maxHeight: Math.max(120, maxHeight),
      placement: preferBelow ? "below" : "above",
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    updateMenuPosition();
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [open, updateMenuPosition, options.length]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target)) return;
      const menu = document.getElementById(listId);
      if (menu?.contains(target)) return;
      setOpen(false);
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEscape);
    };
  }, [listId]);

  const menu =
    open && menuPos ? (
      <ul
        id={listId}
        role="listbox"
        className="dashboard-select-menu fixed z-[9999] overflow-y-auto py-1"
        style={{
          top: menuPos.top,
          left: menuPos.left,
          width: menuPos.width,
          maxHeight: menuPos.maxHeight,
          transform: menuPos.placement === "above" ? "translateY(-100%)" : undefined,
        }}
      >
        {options.map((opt) => {
          const isSelected = opt.value === value;
          return (
            <li key={opt.value || "__empty"} role="option" aria-selected={isSelected}>
              <button
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`dashboard-select-option w-full text-left ${isSelected ? "is-selected" : ""}`}
              >
                {opt.label}
              </button>
            </li>
          );
        })}
      </ul>
    ) : null;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => !disabled && setOpen((o) => !o)}
        className={`dashboard-select-trigger w-full flex items-center justify-between gap-2 font-bold text-white transition-all disabled:opacity-40 disabled:pointer-events-none ${sizeClasses[size]}`}
      >
        <span className="truncate text-left">{selected?.label ?? "—"}</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-white/40 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {typeof document !== "undefined" && menu
        ? createPortal(menu, document.body)
        : null}
    </div>
  );
}
