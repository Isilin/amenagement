import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';

import type { PlanDocument } from '../model/types';
import type { PlanApi } from './autosave';

import type { Plan } from '@/api/generated/model';
import {
  createPlan,
  deletePlan,
  getGetPlanQueryKey,
  getListPlansQueryKey,
  getPlan,
  listPlans,
  savePlan,
} from '@/api/generated/plans/plans';

// The client throws on errors: what comes back is always the plan.
const loadPlan = async (id: string): Promise<Plan> =>
  (await getPlan(id)).data as Plan;

export const planApi: PlanApi = {
  load: loadPlan,
  save: async (id, change) => (await savePlan(id, change)).data as Plan,
};

export const plansQuery = queryOptions({
  queryKey: getListPlansQueryKey(),
  queryFn: async ({ signal }) => {
    const { data } = await listPlans({ signal });
    return Array.isArray(data) ? data : [];
  },
});

export const planQuery = (id: string) =>
  queryOptions({
    queryKey: getGetPlanQueryKey(id),
    queryFn: () => loadPlan(id),
    // The editor holds the plan from here on, and asks again by itself.
    staleTime: Infinity,
    gcTime: 0,
  });

/** What one does with a plan from the list. */
export const usePlanActions = () => {
  const client = useQueryClient();
  const refresh = () =>
    client.invalidateQueries({ queryKey: plansQuery.queryKey });
  const create = useMutation({
    mutationFn: async (plan: { name: string; document: PlanDocument }) =>
      (await createPlan(plan)).data as Plan,
    onSuccess: refresh,
  });
  const rename = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { revision } = await loadPlan(id);
      await savePlan(id, { revision, name });
    },
    onSuccess: refresh,
  });
  const duplicate = useMutation({
    mutationFn: async (id: string) => {
      const { name, document } = await loadPlan(id);
      await createPlan({ name: `${name} (copie)`.slice(0, 80), document });
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deletePlan(id),
    onSuccess: refresh,
  });
  return { create, rename, duplicate, remove };
};
