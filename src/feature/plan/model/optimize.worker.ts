import { optimizeRoom, type Optimization } from './optimize';
import type { PlanDocument } from './types';

export interface OptimizeRequest {
  readonly doc: PlanDocument;
  readonly roomId: string;
}

export type OptimizeMessage =
  | { readonly progress: number }
  | { readonly result: Optimization };

const send = (message: OptimizeMessage) => self.postMessage(message);

self.onmessage = ({ data }: MessageEvent<OptimizeRequest>) => {
  const result = optimizeRoom(data.doc, data.roomId, {
    onProgress: (progress) => send({ progress }),
  });
  send({ result });
};
