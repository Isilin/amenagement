import type { ComponentProps } from 'react';

import styles from './Button.module.css';

interface Props extends ComponentProps<'button'> {
  readonly variant?: 'plain' | 'primary' | 'danger' | 'quiet';
  /** A square button: give it an aria-label. */
  readonly icon?: boolean;
}

export const buttonClass = ({
  variant = 'plain',
  icon = false,
  className = '',
}: Pick<Props, 'variant' | 'icon' | 'className'> = {}) =>
  [styles.button, styles[variant], icon && styles.icon, className]
    .filter(Boolean)
    .join(' ');

export const Button = ({
  variant,
  icon,
  className,
  type = 'button',
  ...props
}: Props) => (
  <button
    // oxlint-disable-next-line react/button-has-type -- "button" by default
    type={type}
    className={buttonClass({ variant, icon, className })}
    title={icon ? props['aria-label'] : undefined}
    {...props}
  />
);
