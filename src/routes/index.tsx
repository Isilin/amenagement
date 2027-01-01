import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { sessionQuery, SignIn } from '@/feature/auth';
import { PlanList } from '@/feature/plan';
import { Button, Message } from '@/ui';

const Home = () => {
  const { data: user, isPending, isError, refetch } = useQuery(sessionQuery);
  if (isPending) return null;
  if (isError) {
    return (
      <Message
        title="Le serveur ne répond pas"
        action={<Button onClick={() => void refetch()}>Réessayer</Button>}
      />
    );
  }
  return user ? <PlanList email={user.email} /> : <SignIn />;
};

export const Route = createFileRoute('/')({ component: Home });
