import {
  type ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideHttpClient,
  withFetch,
  withInterceptors,
} from '@angular/common/http';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { authInterceptor } from '@core/auth/auth.interceptor';
import { AUTH_STRATEGY } from '@core/auth/auth-strategy';
import { FedevAuthStrategy } from '@core/auth/fedev-auth-strategy';
import {
  initAppConfig,
  PRELOADED_APP_CONFIG,
  type PreloadedAppConfig,
} from '@core/config/app-config';
import { FETCH } from '@core/realtime/fetch';
import { routes } from './app.routes';

import {
  FEDEV_AUTH_INIT_OPTIONS,
  FedevAuthService,
  provideFedevAuth,
  provideFedevAuthInitializer,
  type IFedevAuthMockUserProfile,
} from '@acme-fedev/auth';
import type { environment } from '../environments/environment';

/**
 * Who `npm run start:local` signs in, through the auth library's mock (`env.mockAuth`): no WebEAM, and the library
 * refuses it in a production environment. The local API ignores its token and takes the actor from the dev proxy's
 * `X-Ahoy-Actor` (`AHOY_AUTH=dev`).
 */
export const LOCAL_USER: IFedevAuthMockUserProfile = {
  given_name: 'Local',
  family_name: 'Developer',
  departmentnumber: 'LOCAL',
  email: 'dev-user@localhost',
  sub: 'dev-user',
};

/** The build's environment, or the one `loadRuntimeEnvironment` made from it with the team's sign-in. */
export type AppEnvironment = typeof environment;

/**
 * Sets up silent access-token renewal once auth is ready. Renewal is best effort: a failure is logged and the app
 * still starts, since the user can sign in again when the token expires.
 *
 * `FedevAuthService.initialize()` is memoized, so awaiting it here does not initialize auth a second time next to
 * `provideFedevAuthInitializer()`. It is still called because that initializer skips it when `loginRequired` is off.
 */
export async function initializeSilentTokenRefresh(
  authService: Pick<
    FedevAuthService,
    'initialize' | 'isUserAuthenticated' | 'setupAutomaticSilentRefresh'
  >,
  enabled: boolean
): Promise<void> {
  if (!enabled) return;

  try {
    await authService.initialize();
    if (authService.isUserAuthenticated()) {
      authService.setupAutomaticSilentRefresh(undefined, 'access_token', true);
    }
  } catch (error) {
    console.warn('Silent token renewal is not set up:', error);
  }
}

/**
 * The application's providers for an environment: `main.ts` passes the one with the team's sign-in, and the
 * `/config.json` it already read so that start-up does not fetch it again.
 */
export function createAppConfig(
  env: AppEnvironment,
  preloaded?: PreloadedAppConfig
): ApplicationConfig {
  return {
    providers: [
      ...(preloaded !== undefined
        ? [{ provide: PRELOADED_APP_CONFIG, useValue: preloaded }]
        : []),
      provideFedevAuth({
        env,
        includeAccessTokenInBackendRequests: true,
        ...(env.mockAuth ? { mock: true, mockUser: LOCAL_USER } : {}),
      }),
      {
        provide: FEDEV_AUTH_INIT_OPTIONS,
        useValue: {
          config: { ...env },
        },
      },
      provideHttpClient(withInterceptors([authInterceptor])),
      provideAppInitializer(initAppConfig),
      provideFedevAuthInitializer(),
      provideAppInitializer(() =>
        initializeSilentTokenRefresh(
          inject(FedevAuthService),
          env.setupAutomaticSilentRefresh
        )
      ),
      {
        provide: AUTH_STRATEGY,
        useFactory: () => new FedevAuthStrategy(inject(FedevAuthService)),
      },
      provideBrowserGlobalErrorListeners(),
      provideRouter(routes, withComponentInputBinding()),
      provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
      { provide: FETCH, useFactory: () => globalThis.fetch.bind(globalThis) },
    ],
  };
}
