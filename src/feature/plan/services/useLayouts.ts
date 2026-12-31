import { useEffect, useRef, useState } from 'react';

import type {
  OptimizeMessage,
  OptimizeRequest,
} from '../model/optimize.worker';
import { showLayouts, useEditor } from './editor';

/** Looks for better layouts of a room, away from the main thread. */
export const useLayouts = () => {
  const worker = useRef<Worker | null>(null);
  /** Between 0 and 1 while it looks. */
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    setProgress(null);
  };
  useEffect(() => () => worker.current?.terminate(), []);

  const start = (roomId: string) => {
    stop();
    setFailed(false);
    setProgress(0);
    showLayouts(null);
    const { doc } = useEditor.getState();
    const next = new Worker(
      new URL('../model/optimize.worker.ts', import.meta.url),
      { type: 'module' },
    );
    worker.current = next;
    next.onmessage = ({ data }: MessageEvent<OptimizeMessage>) => {
      if ('progress' in data) {
        setProgress(data.progress);
        return;
      }
      stop();
      // The plan changed meanwhile: these layouts are for another one.
      if (useEditor.getState().doc === doc) showLayouts(data.result);
    };
    next.onerror = () => {
      stop();
      setFailed(true);
    };
    next.postMessage({ doc, roomId } satisfies OptimizeRequest);
  };

  return { progress, failed, start, stop };
};
