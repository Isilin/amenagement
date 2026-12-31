import { decodeIdToken, Google } from 'arctic';

import type { GoogleConfig } from '../../platform/config.js';

/** Claims of Google's id_token that the app reads. */
export interface GoogleProfile {
  readonly email?: string;
  readonly email_verified?: boolean;
  readonly name?: string;
}

/** Google sign-in: Arctic in production, a fake in the tests. */
export interface GoogleOAuth {
  readonly authorizationUrl: (
    redirectUri: string,
    state: string,
    codeVerifier: string,
  ) => URL;
  readonly exchange: (
    redirectUri: string,
    code: string,
    codeVerifier: string,
  ) => Promise<GoogleProfile>;
}

export const makeGoogle = ({
  clientId,
  clientSecret,
}: GoogleConfig): GoogleOAuth => ({
  authorizationUrl: (redirectUri, state, codeVerifier) =>
    new Google(clientId, clientSecret, redirectUri).createAuthorizationURL(
      state,
      codeVerifier,
      ['openid', 'profile', 'email'],
    ),
  exchange: async (redirectUri, code, codeVerifier) => {
    const tokens = await new Google(
      clientId,
      clientSecret,
      redirectUri,
    ).validateAuthorizationCode(code, codeVerifier);
    // The id_token comes straight from Google over HTTPS, in exchange for the
    // code and the secret: no signature to check (OIDC Core, 3.1.3.7).
    return decodeIdToken(tokens.idToken()) as GoogleProfile;
  },
});
