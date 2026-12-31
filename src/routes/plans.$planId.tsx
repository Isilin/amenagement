import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';

import { isStatus } from '@/api/fetcher';
import { SignIn } from '@/feature/auth';
import { Editor, planQuery } from '@/feature/plan';
import { Button, buttonClass, Message } from '@/ui';

const PlanPage = () => {
  const { planId } = Route.useParams();
  const { data: plan, error, refetch } = useQuery(planQuery(planId));
  if (plan) return <Editor key={plan.id} plan={plan} />;
  if (isStatus(error, 401)) return <SignIn />;
  if (isStatus(error, 404) || isStatus(error, 400)) {
    return (
      <Message
        title="Ce plan n’existe pas"
        action={
          <Link to="/" className={buttonClass()}>
            Voir mes plans
          </Link>
        }
      >
        Il a peut-être été supprimé depuis un autre appareil.
      </Message>
    );
  }
  if (error) {
    return (
      <Message
        title="Le plan ne s’ouvre pas"
        action={<Button onClick={() => void refetch()}>Réessayer</Button>}
      >
        Le serveur ne répond pas.
      </Message>
    );
  }
  return <Message title="Ouverture du plan…" />;
};

export const Route = createFileRoute('/plans/$planId')({ component: PlanPage });
