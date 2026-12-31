import type { ReactNode } from 'react';

import styles from './Message.module.css';

/** A page that only has something to say: missing, broken... */
export const Message = ({
  title,
  children,
  action,
}: {
  readonly title: string;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
}) => (
  <main className={styles.page}>
    <h1>{title}</h1>
    {children && <p>{children}</p>}
    {action}
  </main>
);
