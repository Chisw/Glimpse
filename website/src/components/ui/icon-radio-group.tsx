"use client";
import { useId, type ReactNode } from "react";
import { Icon } from "@/components/icon";
type Option = { value: string; label: string; icon?: string };
export function IconRadioGroup({
  label,
  labelAside,
  value,
  options,
  onChange,
  showLabels = false,
}: {
  label: string;
  labelAside?: ReactNode;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  showLabels?: boolean;
}) {
  const name = useId();
  return (
    <div className="field" data-no-node-nudge>
      <span className={labelAside ? "field-label-with-hint" : undefined}>
        {label}
        {labelAside}
      </span>
      <div
        className={`icon-radio-group ${showLabels ? "with-labels" : ""}`}
        role="radiogroup"
        aria-label={label}
      >
        {options.map((option) => (
          <label key={option.value} className="icon-radio-option" title={option.label}>
            <input
              className="sr-only"
              type="radio"
              name={name}
              aria-label={option.label}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>
              {option.icon && <Icon name={option.icon} />}
              {showLabels && option.label}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
