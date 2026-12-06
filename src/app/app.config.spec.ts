import { TestBed } from '@angular/core/testing';
import { FedevAuthService, MockAuthService } from '@acme-fedev/auth';
import { environment } from '../environments/environment';
import {
  createAppConfig,
  initializeSilentTokenRefresh,
  LOCAL_USER,
} from './app.config';

describe('createAppConfig', () => {
  it('signs in the local user through the auth library mock when the environment asks for it', () => {
    TestBed.configureTestingModule({
      providers: createAppConfig({ ...environment, mockAuth: true }).providers,
    });
    const auth = TestBed.inject(FedevAuthService);
    expect(auth).toBeInstanceOf(MockAuthService);
    expect(auth.isUserAuthenticated()).toBe(true);
    expect(auth.userProfile()?.['given_name']).toBe(LOCAL_USER.given_name);
  });

  it('refuses the mock sign-in in a production environment', () => {
    expect(() =>
      createAppConfig({ ...environment, production: true, mockAuth: true })
    ).toThrow('MOCK_AUTH_IN_PRODUCTION');
  });

  it('keeps the real sign-in otherwise', () => {
    TestBed.configureTestingModule({
      providers: createAppConfig({ ...environment, mockAuth: false }).providers,
    });
    expect(TestBed.inject(FedevAuthService)).not.toBeInstanceOf(
      MockAuthService
    );
  });

  it('sets up silent access-token refresh after authentication initializes', async () => {
    const calls: string[] = [];
    const auth = {
      initialize: vi.fn(async () => {
        calls.push('initialize');
      }),
      isUserAuthenticated: vi.fn(() => true),
      setupAutomaticSilentRefresh: vi.fn(() => {
        calls.push('setup');
      }),
    };

    await initializeSilentTokenRefresh(auth, true);

    expect(auth.setupAutomaticSilentRefresh).toHaveBeenCalledWith(
      undefined,
      'access_token',
      true
    );
    expect(calls).toEqual(['initialize', 'setup']);
  });

  it('does not set up silent refresh when disabled', async () => {
    const auth = {
      initialize: vi.fn(async () => undefined),
      isUserAuthenticated: vi.fn(() => true),
      setupAutomaticSilentRefresh: vi.fn(),
    };

    await initializeSilentTokenRefresh(auth, false);

    expect(auth.initialize).not.toHaveBeenCalled();
    expect(auth.setupAutomaticSilentRefresh).not.toHaveBeenCalled();
  });

  it('still lets the app start when silent refresh fails to set up', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const auth = {
      initialize: vi.fn(async () => undefined),
      isUserAuthenticated: vi.fn(() => true),
      setupAutomaticSilentRefresh: vi.fn(() => {
        throw new Error('no discovery document');
      }),
    };

    await expect(initializeSilentTokenRefresh(auth, true)).resolves.toBe(
      undefined
    );
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('does not set up silent refresh when the user is unauthenticated', async () => {
    const auth = {
      initialize: vi.fn(async () => undefined),
      isUserAuthenticated: vi.fn(() => false),
      setupAutomaticSilentRefresh: vi.fn(),
    };

    await initializeSilentTokenRefresh(auth, true);

    expect(auth.initialize).toHaveBeenCalledOnce();
    expect(auth.setupAutomaticSilentRefresh).not.toHaveBeenCalled();
  });
});
