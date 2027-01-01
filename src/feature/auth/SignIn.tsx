import { useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';

import styles from './SignIn.module.css';

import { isStatus } from '@/api/fetcher';
import { useSignIn } from '@/api/generated/auth/auth';
import { Button, Field, PasswordInput } from '@/ui';

const reasonOf = (error: unknown) => {
  if (isStatus(error, 401)) return 'Mot de passe incorrect.';
  if (isStatus(error, 429)) return 'Trop d’essais. Réessayez dans 15 minutes.';
  return 'Le serveur ne répond pas. Réessayez dans un instant.';
};

const PasswordForm = () => {
  const client = useQueryClient();
  const [password, setPassword] = useState('');
  const { mutate, error, isPending } = useSignIn({
    // The page behind was refused: it asks again, now signed in.
    mutation: { onSuccess: () => client.invalidateQueries() },
  });
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    mutate({ data: { password } });
  };
  return (
    <form className={styles.form} onSubmit={submit}>
      <Field label="Mot de passe">
        {(id) => (
          <PasswordInput
            id={id}
            name="password"
            autoComplete="current-password"
            required
            maxLength={200}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        )}
      </Field>
      {error !== null && (
        <p className={styles.error} role="alert">
          {reasonOf(error)}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={isPending}>
        Se connecter
      </Button>
    </form>
  );
};

export const SignIn = () => (
  <main className={styles.page}>
    <svg
      viewBox="-24 -24 528 408"
      className={styles.drawing}
      aria-hidden="true"
    >
      <path className={styles.floor} d="M0 0H300V210H480V360H0Z" />
      <path
        className={styles.walls}
        d="M90 0H0V360H60M140 360H480V320M480 240V210H300V120M300 40V0H210"
      />
      <path className={styles.thin} d="M90 -6H210M90 6H210M480 240V320" />
      <path
        className={styles.swing}
        d="M60 360V280A80 80 0 01140 360M300 40H220A80 80 0 00300 120"
      />
      <rect
        className={styles.sofa}
        x="24"
        y="96"
        width="70"
        height="150"
        rx="6"
      />
      <path className={styles.seam} d="M46 96V246M46 146H94M46 196H94" />
    </svg>
    <div className={styles.text}>
      <h1>Aménagement</h1>
      <p>
        Dessinez le plan de votre logement, placez-y vos meubles à leurs vraies
        dimensions et visitez-le en 3D.
      </p>
      <PasswordForm />
    </div>
  </main>
);
