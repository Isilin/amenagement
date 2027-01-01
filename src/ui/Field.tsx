import {
  useId,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import styles from './Field.module.css';

export const Field = ({
  label,
  children,
}: {
  readonly label: string;
  readonly children: (id: string) => ReactNode;
}) => {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
};

const show = (value: number) =>
  (Math.round(value * 10) / 10).toLocaleString('fr-FR', { useGrouping: false });

const read = (text: string): number | null => {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) ? value : null;
};

interface NumberInputProps extends Omit<
  ComponentProps<'input'>,
  'value' | 'onChange' | 'min' | 'max' | 'step'
> {
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
}

/** A number, applied on Enter or when leaving the field. */
export const NumberInput = ({
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  className = '',
  ...props
}: NumberInputProps) => {
  const [draft, setDraft] = useState<string | null>(null);

  const apply = (next: number | null) => {
    setDraft(null);
    if (next === null) return;
    const kept = Math.max(min, Math.min(max, next));
    if (show(kept) !== show(value)) onChange(kept);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      apply(read(event.currentTarget.value));
      event.currentTarget.select();
    } else if (event.key === 'Escape') {
      setDraft(null);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const by =
        (event.key === 'ArrowUp' ? step : -step) * (event.shiftKey ? 10 : 1);
      apply((read(event.currentTarget.value) ?? value) + by);
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      data-edited={draft !== null || undefined}
      className={`${styles.input} ${styles.number} ${className}`}
      {...props}
      value={draft ?? show(value)}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={(event) => event.target.select()}
      onBlur={() => {
        if (draft !== null) apply(read(draft));
      }}
      onKeyDown={onKeyDown}
    />
  );
};

export const NumberField = ({
  label,
  ...props
}: NumberInputProps & { readonly label: string }) => (
  <Field label={label}>{(id) => <NumberInput id={id} {...props} />}</Field>
);

interface TextInputProps extends Omit<
  ComponentProps<'input'>,
  'value' | 'onChange'
> {
  readonly value: string;
  readonly onChange: (value: string) => void;
}

/** A name, applied on Enter or when leaving the field; never empty. */
export const TextInput = ({
  value,
  onChange,
  className = '',
  ...props
}: TextInputProps) => {
  const [draft, setDraft] = useState<string | null>(null);
  const apply = () => {
    const next = draft?.trim();
    setDraft(null);
    if (next && next !== value) onChange(next);
  };
  return (
    <input
      type="text"
      autoComplete="off"
      data-edited={draft !== null || undefined}
      className={`${styles.input} ${className}`}
      {...props}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={apply}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') setDraft(null);
      }}
    />
  );
};

export const PasswordInput = ({
  className = '',
  ...props
}: ComponentProps<'input'>) => (
  <input
    {...props}
    type="password"
    className={`${styles.input} ${className}`}
  />
);

export const SelectField = <T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: T;
  readonly options: ReadonlyArray<readonly [value: T, label: string]>;
  readonly onChange: (value: T) => void;
}) => (
  <Field label={label}>
    {(id) => (
      <select
        id={id}
        className={`${styles.input} ${styles.select}`}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    )}
  </Field>
);

export const CheckField = ({
  label,
  checked,
  onChange,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}) => (
  <label className={styles.check}>
    <input
      type="checkbox"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
    {label}
  </label>
);

/** Fields side by side. */
export const FieldRow = ({ children }: { readonly children: ReactNode }) => (
  <div className={styles.row}>{children}</div>
);
