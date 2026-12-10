'use client';

import { Select, SelectContent, SelectItem, SelectItemText, SelectTrigger, SelectValue } from './select';

/** Radix reserves the empty string, so "no choice" needs a value of its own. */
export const NO_CHOICE = 'none';

export interface SelectOption {
  value: string;
  label: string;
}

/** A select for ordinary forms: `name` submits with the form, like any other field. */
export function FormSelect({
  name,
  options,
  defaultValue,
  value,
  onValueChange,
  placeholder = 'Choose…',
  noChoice,
  disabled,
  ...field
}: {
  name: string;
  options: readonly SelectOption[];
  defaultValue?: string | null;
  /**
   * Controlled value, for a select other fields depend on. An empty string shows the
   * placeholder: Radix treats '' as "nothing chosen".
   */
  value?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  /** Label for an explicit "no choice" option, submitted as `NO_CHOICE`. */
  noChoice?: string;
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  'aria-label'?: string;
}) {
  const all = noChoice ? [{ value: NO_CHOICE, label: noChoice }, ...options] : options;
  return (
    <Select
      name={name}
      disabled={disabled}
      {...(value === undefined
        ? { defaultValue: defaultValue ?? (noChoice ? NO_CHOICE : undefined) }
        : { value, onValueChange })}
    >
      <SelectTrigger {...field}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {all.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            <SelectItemText>{option.label}</SelectItemText>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
