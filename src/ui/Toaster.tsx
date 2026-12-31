import { useEffect } from 'react';
import { create } from 'zustand';

import styles from './Toaster.module.css';

interface Toast {
  readonly id: number;
  readonly message: string;
  readonly action?: { readonly label: string; readonly run: () => void };
}

const useToast = create<{ readonly toast: Toast | null }>(() => ({
  toast: null,
}));

let last = 0;

/** Tells what just happened, with one way back if there is one. */
export const toast = (message: string, action?: Toast['action']) =>
  useToast.setState({ toast: { id: ++last, message, action } });

const close = () => useToast.setState({ toast: null });

export const Toaster = () => {
  const current = useToast((state) => state.toast);
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(close, current.action ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [current]);

  return (
    <output className={styles.region}>
      {current && (
        <div key={current.id} className={styles.toast}>
          <span>{current.message}</span>
          {current.action && (
            <button
              type="button"
              onClick={() => {
                current.action?.run();
                close();
              }}
            >
              {current.action.label}
            </button>
          )}
        </div>
      )}
    </output>
  );
};
