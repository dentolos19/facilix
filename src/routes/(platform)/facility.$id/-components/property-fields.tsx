import { useId } from "react";

import { Field, FieldDescription, FieldLabel } from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "#/components/ui/select";
import { Switch } from "#/components/ui/switch";
import { Textarea } from "#/components/ui/textarea";

interface FieldProps {
  description?: string;
  label: string;
}

interface TextFieldProps extends FieldProps {
  maxLength?: number;
  onChange: (value: string) => void;
  /** Turns what was typed into what is saved. Return null to keep the saved value. */
  parse?: (value: string) => string | null;
  placeholder?: string;
  value: string;
}

/**
 * Text that is saved when the field loses focus.
 *
 * Saving on every keystroke would also clean up on every keystroke, which eats the space or comma before the next word.
 */
export function TextField({
  description,
  label,
  onChange,
  parse = (value) => value.trim(),
  value,
  ...props
}: TextFieldProps) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {/* The key starts the field over when the saved value changes, such as after Undo. */}
      <Input {...props} {...saveOnBlur({ onChange, parse, value })} id={id} key={value} />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  );
}

export function TextAreaField({
  description,
  label,
  onChange,
  parse = (value) => value.trim(),
  value,
  ...props
}: TextFieldProps) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        {...props}
        {...saveOnBlur({ onChange, parse, value })}
        className="text-xs md:text-xs"
        id={id}
        key={value}
      />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  );
}

function saveOnBlur({ onChange, parse, value }: Required<Pick<TextFieldProps, "onChange" | "parse" | "value">>) {
  return {
    defaultValue: value,
    onBlur: (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const next = parse(event.target.value);
      if (next === null || next === value) event.target.value = value;
      else onChange(next);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === "Enter" && event.currentTarget instanceof HTMLInputElement) event.currentTarget.blur();
    },
  };
}

interface NumberFieldProps extends FieldProps {
  max?: number;
  min?: number;
  onChange: (value: number) => void;
  step?: number;
  value: number | null;
}

/** A number that is saved, within its limits, when the field loses focus. An empty field keeps the saved number. */
export function NumberField({ max = Infinity, min = -Infinity, onChange, step, value, ...props }: NumberFieldProps) {
  const id = useId();
  const saved = value === null || !Number.isFinite(value) ? "" : String(value);
  return (
    <Field>
      <FieldLabel htmlFor={id}>{props.label}</FieldLabel>
      <Input
        {...saveOnBlur({
          onChange: (next) => onChange(Number(next)),
          parse: (typed) => {
            const number = Number(typed);
            if (!typed.trim() || !Number.isFinite(number)) return null;
            return String(Math.min(max, Math.max(min, number)));
          },
          value: saved,
        })}
        id={id}
        inputMode="decimal"
        key={saved}
        max={Number.isFinite(max) ? max : undefined}
        min={Number.isFinite(min) ? min : undefined}
        step={step ?? "any"}
        type="number"
      />
      {props.description ? <FieldDescription>{props.description}</FieldDescription> : null}
    </Field>
  );
}

interface SelectFieldProps extends FieldProps {
  onChange: (value: string) => void;
  options: readonly { disabled?: boolean; label: string; value: string }[];
  placeholder?: string;
  value: string;
}

export function SelectField({ description, label, onChange, options, placeholder, value }: SelectFieldProps) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select onValueChange={onChange} value={value}>
        <SelectTrigger className="w-full" id={id}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem disabled={option.disabled} key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  );
}

interface SwitchFieldProps extends FieldProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function SwitchField({ checked, description, label, onChange }: SwitchFieldProps) {
  const id = useId();
  return (
    <div className="flex min-h-8 items-center justify-between gap-3 pointer-coarse:min-h-11">
      <div className="min-w-0">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {description ? <FieldDescription>{description}</FieldDescription> : null}
      </div>
      <Switch checked={checked} id={id} onCheckedChange={onChange} size="sm" />
    </div>
  );
}
