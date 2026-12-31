import { Menu as Base } from '@base-ui/react/menu';
import type { ReactNode } from 'react';

import { buttonClass } from './Button';
import { CheckIcon } from './icons';
import styles from './Menu.module.css';

export const Menu = ({
  label,
  trigger,
  text,
  variant,
  children,
}: {
  readonly label: string;
  readonly trigger: ReactNode;
  /** Shown beside the icon. */
  readonly text?: string;
  readonly variant?: 'plain' | 'quiet';
  readonly children: ReactNode;
}) => (
  <Base.Root modal={false}>
    <Base.Trigger
      className={buttonClass({ variant, icon: !text })}
      aria-label={label}
      title={label}
    >
      {trigger}
      {text}
    </Base.Trigger>
    <Base.Portal>
      <Base.Positioner sideOffset={6} align="end" className={styles.positioner}>
        <Base.Popup className={styles.popup}>{children}</Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  </Base.Root>
);

export const MenuItem = ({
  icon,
  danger = false,
  onClick,
  children,
}: {
  readonly icon?: ReactNode;
  readonly danger?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) => (
  <Base.Item
    className={`${styles.item} ${danger ? styles.danger : ''}`}
    onClick={onClick}
  >
    <span className={styles.icon}>{icon}</span>
    {children}
  </Base.Item>
);

export const MenuCheck = ({
  checked,
  onChange,
  children,
}: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly children: ReactNode;
}) => (
  <Base.CheckboxItem
    className={styles.item}
    checked={checked}
    onCheckedChange={onChange}
    closeOnClick={false}
  >
    <span className={styles.icon}>
      <Base.CheckboxItemIndicator>
        <CheckIcon />
      </Base.CheckboxItemIndicator>
    </span>
    {children}
  </Base.CheckboxItem>
);
