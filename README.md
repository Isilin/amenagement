# Aménagement

Dessiner le plan de son logement, y placer ses meubles à leurs vraies dimensions, et le visiter en 3D.

- **Le plan** : pièces rectangulaires ou de forme libre, murs que l'on tire ou dont on tape la longueur, portes, fenêtres, porte-fenêtres et passages.
- **Les meubles** : un catalogue, ou un meuble à ses propres dimensions. Ils s'alignent sur les murs.
- **L'analyse** : circulation, dégagements, lumière, répartition, feng shui et confort, avec une note et des conseils par pièce.
- **Les propositions** : l'app essaie des milliers de dispositions d'une pièce et garde les trois meilleures.

**En ligne** : <https://amenagement.isilinbn.fr>, pour les seules adresses autorisées. Chacun ne voit que ses plans.

## Lancer en local

Node 26 et pnpm. Aucune base à installer, aucun secret : l'API locale tourne sur un Postgres intégré, gardé dans `.data/`.

```sh
pnpm install
pnpm dev:api   # l'API, port 3001
pnpm dev       # l'interface, http://localhost:5173
```

« Se connecter » ouvre directement une session de test, sans passer par Google.

## Vérifier

| Commande            | Rôle                                                        |
| ------------------- | ----------------------------------------------------------- |
| `pnpm check`        | Format, lint et types (`pnpm check:fix` corrige)            |
| `pnpm test`         | Tests du modèle, de l'enregistrement et de l'API            |
| `pnpm e2e`          | Tests de bout en bout, sur ordinateur et téléphone          |
| `pnpm build`        | L'interface, dans `dist/`                                   |
| `pnpm build:server` | Le serveur de production en un fichier, dans `dist-server/` |

Les tests de bout en bout demandent un navigateur : `pnpm exec playwright install chromium`, ou `PLAYWRIGHT_CHANNEL=msedge` pour prendre celui de la machine.

## Organisation

React, TanStack Router et Query, Base UI, CSS Modules, three.js, Hono, Drizzle et Postgres, le tout avec Vite+.

```
src/feature/plan/model/     le document, la géométrie, l'analyse, les propositions (sans React)
src/feature/plan/services/  l'état de l'éditeur, l'enregistrement, l'API
src/feature/plan/ui/        le plan, la 3D, les panneaux, la liste des plans
src/ui/                     composants communs
server/feature/             connexion Google, plans
server/db/                  schéma et migrations
e2e/                        tests de bout en bout
```

- **Les mesures** sont en centimètres. Une pièce est une suite de coins, une ouverture est posée sur l'un de ses murs.
- **L'enregistrement** est automatique. Chaque sauvegarde dit de quelle révision elle part : si un autre appareil a enregistré entre-temps, l'app demande quelle version garder. Hors ligne, les modifications restent dans le navigateur.
- **Le client de l'API** (`src/api/generated/`) vient des routes du serveur : après un changement de route, lancer `pnpm api:generate`.
- **Une table changée** dans `server/db/schema.ts` demande une migration : `pnpm db:generate --name <changement>`.

## Production

L'application tourne sur forge, dans le projet Coolify `amenagement` : image `ghcr.io/isilin/amenagement:latest`, port 3000, contrôle de santé sur `/api/health`, 256 Mo. L'image est construite par GitHub Actions. Les migrations s'appliquent au démarrage du conteneur.

| Variable             | Rôle                                                               |
| -------------------- | ------------------------------------------------------------------ |
| `DATABASE_URL`       | Connexion Postgres (base `amenagement`, rôle `amenagement_app`)    |
| `APP_ORIGIN`         | `https://amenagement.isilinbn.fr`                                  |
| `ALLOWED_EMAILS`     | Adresses qui peuvent se connecter, séparées par des virgules       |
| `AUTH_GOOGLE_ID`     | Client OAuth de Google ; sans lui, la connexion dit qu'elle manque |
| `AUTH_GOOGLE_SECRET` | Son secret                                                         |

Le client OAuth se crée dans la [console Google Cloud](https://console.cloud.google.com/auth/clients), de type « Application Web », avec l'URI de redirection `https://amenagement.isilinbn.fr/api/auth/callback/google`.

- **Une version** : fusionner la PR de release sur `develop` pose le tag, avance `main` et déploie.
- **À la main, ou pour revenir en arrière** : Actions > Deploy prod, avec un tag ou une branche. Les migrations ne vont qu'en avant : elles doivent rester compatibles avec la version précédente.
