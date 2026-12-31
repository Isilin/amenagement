import { useEffect, useEffectEvent, useRef } from 'react';

import styles from './Field.module.css';

/** A colour, applied when the palette closes rather than at every move. */
export const ColorInput = ({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) => {
  const input = useRef<HTMLInputElement>(null);
  const apply = useEffectEvent((next: string) => {
    if (next !== value) onChange(next);
  });
  useEffect(() => {
    const element = input.current;
    if (!element) return;
    // React's onChange is the native "input" event.
    const onNativeChange = () => apply(element.value);
    element.addEventListener('change', onNativeChange);
    return () => element.removeEventListener('change', onNativeChange);
  }, []);
  // Undo changes the colour from outside.
  useEffect(() => {
    if (input.current) input.current.value = value;
  }, [value]);
  return (
    <input
      ref={input}
      type="color"
      aria-label={label}
      title={label}
      className={styles.color}
      defaultValue={value}
    />
  );
};
