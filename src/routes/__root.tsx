import { createRootRoute, Link, Outlet } from '@tanstack/react-router';

import { Button, buttonClass, Message, Toaster } from '@/ui';

const NotFound = () => (
  <Message
    title="Cette page n’existe pas"
    action={
      <Link to="/" className={buttonClass()}>
        Voir mes plans
      </Link>
    }
  />
);

const Failure = () => (
  <Message
    title="La page ne s’affiche pas"
    action={<Button onClick={() => window.location.reload()}>Recharger</Button>}
  >
    Une erreur est survenue. Vos dernières modifications restent dans ce
    navigateur.
  </Message>
);

export const Route = createRootRoute({
  notFoundComponent: NotFound,
  errorComponent: Failure,
  component: () => (
    <>
      <Outlet />
      <Toaster />
    </>
  ),
});
