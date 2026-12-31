import { queryOptions } from '@tanstack/react-query';

import { isStatus } from '@/api/fetcher';
import { getGetMeQueryKey, getMe } from '@/api/generated/auth/auth';
import type { Me } from '@/api/generated/model';

/** Who is signed in, null for nobody. */
export const sessionQuery = queryOptions({
  queryKey: getGetMeQueryKey(),
  queryFn: async (): Promise<Me | null> => {
    try {
      return (await getMe()).data as Me;
    } catch (error) {
      if (isStatus(error, 401)) return null;
      throw error;
    }
  },
  staleTime: 5 * 60 * 1000,
});
