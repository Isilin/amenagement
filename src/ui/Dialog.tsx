import { AlertDialog } from '@base-ui/react/alert-dialog';
import type { ReactNode } from 'react';

import { Button, buttonClass } from './Button';
import styles from './Dialog.module.css';

/** Asks before something that cannot be undone. */
export const ConfirmDialog = ({
  open,
  title,
  children,
  action,
  onConfirm,
  onClose,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly children: ReactNode;
  readonly action: string;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}) => (
  <AlertDialog.Root
    open={open}
    onOpenChange={(next) => {
      if (!next) onClose();
    }}
  >
    <AlertDialog.Portal>
      <AlertDialog.Backdrop className={styles.backdrop} />
      <AlertDialog.Popup className={styles.popup}>
        <AlertDialog.Title className={styles.title}>{title}</AlertDialog.Title>
        <AlertDialog.Description className={styles.text}>
          {children}
        </AlertDialog.Description>
        <div className={styles.actions}>
          <AlertDialog.Close className={buttonClass()}>
            Annuler
          </AlertDialog.Close>
          <Button variant="danger" onClick={onConfirm}>
            {action}
          </Button>
        </div>
      </AlertDialog.Popup>
    </AlertDialog.Portal>
  </AlertDialog.Root>
);
