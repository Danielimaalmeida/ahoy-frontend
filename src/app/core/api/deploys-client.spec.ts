import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { requestViolations } from '@testing/fixtures/contract';
import extendSlotLease from '@testing/fixtures/extendSlotLease.json';
import getSlotSettings from '@testing/fixtures/getSlotSettings.json';
import getStoryDeployTargets from '@testing/fixtures/getStoryDeployTargets.json';
import getStoryDeploys from '@testing/fixtures/getStoryDeploys.json';
import { withField, withoutField } from '@testing/fixtures/mutate';
import releaseSlotLease from '@testing/fixtures/releaseSlotLease.json';
import requestDeploy from '@testing/fixtures/requestDeploy.json';
import saveSlotSettings from '@testing/fixtures/saveSlotSettings.json';
import setEnvironmentDeploy from '@testing/fixtures/setEnvironmentDeploy.json';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_BASE } from './api-base';
import { ApiClient } from './api-client';
import {
  isEnvironment,
  isSlotLease,
  isSlotSettings,
  isSlotSettingsPage,
  isStoryDeployTargets,
  isStoryDeploys,
} from './guards';

const BASE = '/api/v1';
const LEASE = getStoryDeploys.leases[0]!;
const SLOT = getStoryDeployTargets.slots[0]!;

describe("the deploys' guards", () => {
  it('accept every fixture', () => {
    expect(isStoryDeployTargets(getStoryDeployTargets)).toBe(true);
    expect(isStoryDeploys(getStoryDeploys)).toBe(true);
    expect(isSlotLease(requestDeploy)).toBe(true);
    expect(isSlotLease(releaseSlotLease)).toBe(true);
    expect(isSlotLease(extendSlotLease)).toBe(true);
    expect(isEnvironment(setEnvironmentDeploy)).toBe(true);
    expect(isSlotSettingsPage(getSlotSettings)).toBe(true);
    expect(isSlotSettings(saveSlotSettings)).toBe(true);
    expect(
      isSlotSettingsPage(withField(getSlotSettings, 'settings', null))
    ).toBe(true);
  });

  it('refuse an unknown lease state, an unknown standing and a lease without its repositories', () => {
    expect(isSlotLease(withField(LEASE, 'state', 'paused'))).toBe(false);
    expect(isSlotLease(withoutField(LEASE, 'repositories'))).toBe(false);
    expect(
      isStoryDeployTargets(
        withField(getStoryDeployTargets, 'slots', [
          withField(SLOT, 'standing', { ...SLOT.standing, kind: 'maybe' }),
        ])
      )
    ).toBe(false);
  });

  it('refuse an environment whose deploy is of an unknown kind or a slot without its key', () => {
    expect(
      isEnvironment(withField(setEnvironmentDeploy, 'deploy', { kind: 'pool' }))
    ).toBe(false);
    expect(
      isEnvironment(
        withField(setEnvironmentDeploy, 'deploy', {
          kind: 'slot',
          checkUrls: {},
        })
      )
    ).toBe(false);
    expect(isEnvironment(withoutField(setEnvironmentDeploy, 'deploy'))).toBe(
      false
    );
  });
});

describe("ApiClient's deploys and slots", () => {
  let http: HttpTestingController;
  let api: ApiClient;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE, useValue: BASE },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiClient);
  });

  afterEach(() => http.verify());

  it("reads a story's Deploy menu and leases on their own paths", async () => {
    const targets = api.getStoryDeployTargets('PROJ-123');
    http
      .expectOne({
        method: 'GET',
        url: `${BASE}/stories/PROJ-123/deploy-targets`,
      })
      .flush(getStoryDeployTargets);
    expect(await targets).toEqual({ ok: true, value: getStoryDeployTargets });

    const leases = api.getStoryDeploys('PROJ-123');
    http
      .expectOne({ method: 'GET', url: `${BASE}/stories/PROJ-123/deploys` })
      .flush(getStoryDeploys);
    expect(await leases).toEqual({ ok: true, value: getStoryDeploys });
  });

  it('asks for a deploy, confirmed, as the contract takes it, and reads the 202 lease', async () => {
    const body = { target: 'any', confirm: true };
    const deploy = api.requestDeploy('PROJ-123', body);
    const post = http.expectOne({
      method: 'POST',
      url: `${BASE}/stories/PROJ-123/deploys`,
    });
    expect(post.request.body).toEqual(body);
    expect(requestViolations('requestDeploy', post.request.body)).toEqual([]);
    post.flush(requestDeploy, { status: 202, statusText: 'Accepted' });
    expect(await deploy).toEqual({ ok: true, value: requestDeploy });
  });

  it('releases and extends a lease with an empty POST on its path', async () => {
    const release = api.releaseSlotLease(LEASE.id);
    const post = http.expectOne({
      method: 'POST',
      url: `${BASE}/slot-leases/${LEASE.id}/release`,
    });
    expect(post.request.body).toBeNull();
    post.flush(releaseSlotLease);
    expect(await release).toEqual({ ok: true, value: releaseSlotLease });

    const extend = api.extendSlotLease(LEASE.id);
    http
      .expectOne({
        method: 'POST',
        url: `${BASE}/slot-leases/${LEASE.id}/extend`,
      })
      .flush(extendSlotLease);
    expect(await extend).toEqual({ ok: true, value: extendSlotLease });
  });

  it("sets an environment's deploy and saves the Slots block with PUT, as the contract takes them", async () => {
    const deployBody = {
      version: 3,
      kind: 'slot' as const,
      slotKey: 'slot-1',
      checkUrls: { 'example-api': 'https://slot-1.example.com/api/info' },
    };
    const set = api.setEnvironmentDeploy(setEnvironmentDeploy.id, deployBody);
    const put = http.expectOne({
      method: 'PUT',
      url: `${BASE}/settings/environments/${setEnvironmentDeploy.id}/deploy`,
    });
    expect(requestViolations('setEnvironmentDeploy', put.request.body)).toEqual(
      []
    );
    put.flush(setEnvironmentDeploy);
    expect(await set).toEqual({ ok: true, value: setEnvironmentDeploy });

    const read = api.getSlotSettings();
    http
      .expectOne({ method: 'GET', url: `${BASE}/settings/slots` })
      .flush(getSlotSettings);
    expect(await read).toEqual({ ok: true, value: getSlotSettings });

    const slotsBody = {
      version: 1,
      repository: 'example/ops',
      workflow: 'slot-deploy.yaml',
      ref: 'main',
      inputs: {
        slot: '{{slot}}',
        lease: '{{lease}}',
        versions: '{{versions}}',
      },
      leaseMinutes: 60,
      deployTimeoutMinutes: 20,
      dailyEnd: { time: '19:00', zone: 'Europe/Lisbon' },
    };
    const save = api.saveSlotSettings(slotsBody);
    const putSlots = http.expectOne({
      method: 'PUT',
      url: `${BASE}/settings/slots`,
    });
    expect(
      requestViolations('saveSlotSettings', putSlots.request.body)
    ).toEqual([]);
    putSlots.flush(saveSlotSettings);
    expect(await save).toEqual({ ok: true, value: saveSlotSettings });
  });
});
