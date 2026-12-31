import type { PlanDocument } from '../model/types';

/** Gives a plan as a file, to keep it or open it elsewhere. */
export const downloadPlan = (name: string, document: PlanDocument) => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(document, null, 1)], { type: 'application/json' }),
  );
  const link = window.document.createElement('a');
  link.href = url;
  link.download = `${name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'plan'}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
