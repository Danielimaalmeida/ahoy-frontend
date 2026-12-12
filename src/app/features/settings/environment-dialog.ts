import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
} from '@angular/forms';
import { map } from 'rxjs';
import type {
  EnvironmentAccount,
  EnvironmentAccountRequest,
  EnvironmentChange,
  EnvironmentRequest,
  EnvironmentRow,
  SignInRequest,
} from '@core/api/types';
import {
  MAX_ACCOUNT_DESCRIPTION_CHARS,
  MAX_ACCOUNT_NAME_CHARS,
  MAX_ENVIRONMENT_ACCOUNTS,
  MAX_ENVIRONMENT_NAME_CHARS,
  MAX_SELECTOR_CHARS,
  MAX_SIGN_IN_STEPS,
  MAX_STEP_VALUE_CHARS,
  SIGN_IN_STEP_ACTIONS,
  type SignInStep,
  type SignInStepAction,
  accountNameProblem,
  environmentUrlOf,
  originOfUrl,
  originsOutside,
  otherOriginsOf,
  selectorOf,
  signInStepsOf,
} from '@domain/environments';
import { Button } from '@ui/button/button';
import { DialogShell } from '@ui/dialog/dialog';
import { Field, FieldControl } from '@ui/field/field';
import { ToastService } from '@ui/toast/toast';
import { DialogSend } from './dialog-send';
import type { EnvironmentsSettingsStore } from './environments-settings-store';

/** What the dialog is opened with: the page's store, the hosts Team settings › Defects allows, and the row to edit or null. */
export interface EnvironmentDialogData {
  readonly store: EnvironmentsSettingsStore;
  readonly allowedHosts: readonly string[];
  readonly environment: EnvironmentRow | null;
}

type FormSignIn = Extract<EnvironmentRow['signIn'], { readonly kind: 'form' }>;

/** The saved form sign-in of an environment, or null when it signs in to nothing. */
function formSignInOf(environment: EnvironmentRow | null): FormSignIn | null {
  return environment?.signIn.kind === 'form' ? environment.signIn : null;
}

/**
 * Adds an environment a defect may be reproduced in, or changes or removes one: where its app opens, the other
 * origins its browser may load, how the browser signs in and whether its account may change data. Every origin must
 * be on the hosts Team settings › Defects allows, and the login page and the version URL on an allowed origin; the API checks
 * all of it again. A form sign-in may have named accounts besides its own, such as an admin and a user without roles,
 * each with its own user and password, so an evaluation can test as each. A password is typed, never shown: left empty
 * on an edit, the saved one is kept. Closes with true once something was saved.
 */
@Component({
  selector: 'ah-environment-dialog',
  imports: [Button, DialogShell, Field, FieldControl, ReactiveFormsModule],
  styles: `
    form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    fieldset {
      margin: 0;
      padding: 12px;
      border: 1px solid var(--line-soft);
      border-radius: var(--radius-md);
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }
    legend {
      padding: 0 6px;
      font-weight: 600;
    }
    details {
      display: flex;
      flex-direction: column;
    }
    summary {
      cursor: pointer;
      font-weight: 600;
    }
    details > div {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-top: 12px;
    }
    .check {
      display: flex;
      gap: 8px;
      align-items: flex-start;
    }
    .steps {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .steps li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
      gap: 8px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--line-soft);
    }
    .step-actions {
      grid-column: 1 / -1;
      display: flex;
      gap: 8px;
    }
    .accounts {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .accounts li {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--line-soft);
    }
    .accounts h3 {
      margin: 0;
      font-size: inherit;
      font-weight: 600;
    }
    .remove {
      margin-top: 16px;
      padding-top: 12px;
      border-top: 1px solid var(--line-soft);
    }
  `,
  template: `
    <ah-dialog
      icon="compass"
      [heading]="
        environment ? 'Edit ' + environment.name : 'Add an environment'
      "
      subtitle="Where a browser opens your app to reproduce a defect"
      [confirmLabel]="environment ? 'Save' : 'Add environment'"
      busyLabel="Saving…"
      [busy]="send.busy()"
      [confirmDisabled]="invalid()"
      [error]="send.error()"
      (confirm)="submit()"
    >
      <form [formGroup]="form" (submit)="$event.preventDefault(); submit()">
        <ah-field
          label="Name"
          required
          hint="As the team calls it, such as TEST."
          [errorText]="touched('name') ? nameProblem() : ''"
        >
          <input
            ahInput
            formControlName="name"
            autocomplete="off"
            [attr.maxlength]="maxName"
          />
        </ah-field>
        <ah-field
          label="Base URL"
          required
          hint="Where the app opens, such as https://test.example.com/app. Its origin is always allowed."
          [errorText]="touched('baseUrl') ? baseUrlProblem() : ''"
        >
          <input
            ahInput
            mono
            formControlName="baseUrl"
            autocomplete="off"
            spellcheck="false"
            maxlength="500"
            placeholder="https://test.example.com"
          />
        </ah-field>
        <ah-field
          label="Other allowed origins"
          optional
          [hint]="originsHint"
          [errorText]="originsProblem()"
        >
          <textarea
            ahInput
            mono
            rows="2"
            formControlName="origins"
            spellcheck="false"
          ></textarea>
        </ah-field>

        <fieldset>
          <legend>Sign-in</legend>
          <ah-field
            label="How the browser signs in"
            hint="A form: a user, a password and a button, on one page or, in steps, over several. A sign-in with a second factor cannot be automated."
          >
            <select ahInput formControlName="kind">
              <option value="none">No sign-in</option>
              <option value="form">A form (user and password)</option>
            </select>
          </ah-field>
          @if (value().kind === 'form') {
            <ah-field
              label="Login page"
              required
              hint="The URL of the page with the form, on an allowed origin."
              [errorText]="touched('loginUrl') ? loginUrlProblem() : ''"
            >
              <input
                ahInput
                mono
                formControlName="loginUrl"
                autocomplete="off"
                spellcheck="false"
                maxlength="500"
                placeholder="https://test.example.com/login"
              />
            </ah-field>
            <ah-field
              label="User"
              required
              hint="An account made for Ahoy, read-only where the app allows it."
              [errorText]="touched('username') ? usernameProblem() : ''"
            >
              <input
                ahInput
                formControlName="username"
                autocomplete="off"
                spellcheck="false"
                maxlength="200"
              />
            </ah-field>
            <ah-field
              label="Password"
              [required]="passwordNeeded()"
              [optional]="!passwordNeeded()"
              [hint]="passwordHint()"
              [errorText]="touched('password') ? passwordProblem() : ''"
            >
              <input
                ahInput
                type="password"
                formControlName="password"
                autocomplete="new-password"
                maxlength="500"
              />
            </ah-field>
            <ah-field
              label="Signed-in URL"
              [optional]="value().signedInSelector.trim() !== ''"
              hint="The URL of a page after signing in; * stands for any characters, such as https://test.example.com/app/*."
              [errorText]="
                touched('signedInUrlPattern') || touched('signedInSelector')
                  ? signedInProblem()
                  : ''
              "
            >
              <input
                ahInput
                mono
                formControlName="signedInUrlPattern"
                autocomplete="off"
                spellcheck="false"
                [attr.maxlength]="maxSelector"
              />
            </ah-field>
            <ah-field
              label="Signed-in element"
              [optional]="value().signedInUrlPattern.trim() !== ''"
              hint="A CSS selector only a signed-in page has, such as #account-menu. This or the URL above is needed."
            >
              <input
                ahInput
                mono
                formControlName="signedInSelector"
                autocomplete="off"
                spellcheck="false"
                [attr.maxlength]="maxSelector"
              />
            </ah-field>
            <details>
              <summary>The form's fields, when Ahoy does not find them</summary>
              <div>
                <ah-field
                  label="User field"
                  optional
                  hint="A CSS selector. Empty: the first user, email or text field."
                >
                  <input
                    ahInput
                    mono
                    formControlName="userSelector"
                    autocomplete="off"
                    spellcheck="false"
                    [attr.maxlength]="maxSelector"
                  />
                </ah-field>
                <ah-field
                  label="Password field"
                  optional
                  hint="A CSS selector. Empty: the first password field."
                >
                  <input
                    ahInput
                    mono
                    formControlName="passwordSelector"
                    autocomplete="off"
                    spellcheck="false"
                    [attr.maxlength]="maxSelector"
                  />
                </ah-field>
                <ah-field
                  label="Submit button"
                  optional
                  hint="A CSS selector. Empty: the form's submit button."
                >
                  <input
                    ahInput
                    mono
                    formControlName="submitSelector"
                    autocomplete="off"
                    spellcheck="false"
                    [attr.maxlength]="maxSelector"
                  />
                </ah-field>
              </div>
            </details>
            <details [attr.open]="savedSteps.length > 0 ? '' : null">
              <summary>A login over several pages</summary>
              <div>
                <p class="ah-hint">
                  For a login that asks for the user, a choice and the password
                  on separate pages, such as a single sign-on. The steps run in
                  order, each waiting for its element; with steps, the form's
                  fields above are not used.
                </p>
                @if (form.controls.steps.length > 0) {
                  <ol class="steps" formArrayName="steps">
                    @for (
                      step of form.controls.steps.controls;
                      track step;
                      let i = $index, last = $last
                    ) {
                      <li [formGroupName]="i">
                        <ah-field [label]="'Step ' + (i + 1)">
                          <select ahInput formControlName="action">
                            @for (choice of stepActions; track choice.action) {
                              <option [value]="choice.action">
                                {{ choice.label }}
                              </option>
                            }
                          </select>
                        </ah-field>
                        <ah-field
                          [label]="'Step ' + (i + 1) + ' element'"
                          hint="A CSS selector, such as input[value='NEXT']."
                        >
                          <input
                            ahInput
                            mono
                            formControlName="selector"
                            autocomplete="off"
                            spellcheck="false"
                            [attr.maxlength]="maxSelector"
                          />
                        </ah-field>
                        @if (step.controls.action.value === 'select') {
                          <ah-field
                            [label]="'Step ' + (i + 1) + ' option'"
                            hint="The value of the option it picks."
                          >
                            <input
                              ahInput
                              mono
                              formControlName="value"
                              autocomplete="off"
                              spellcheck="false"
                              [attr.maxlength]="maxStepValue"
                            />
                          </ah-field>
                        }
                        <div class="step-actions">
                          <button
                            ahButton="ghost"
                            size="sm"
                            type="button"
                            [disabled]="i === 0"
                            [attr.aria-label]="'Move step ' + (i + 1) + ' up'"
                            (click)="moveStep(i, -1)"
                          >
                            Up
                          </button>
                          <button
                            ahButton="ghost"
                            size="sm"
                            type="button"
                            [disabled]="last"
                            [attr.aria-label]="'Move step ' + (i + 1) + ' down'"
                            (click)="moveStep(i, 1)"
                          >
                            Down
                          </button>
                          <button
                            ahButton="ghost"
                            size="sm"
                            type="button"
                            [attr.aria-label]="'Remove step ' + (i + 1)"
                            (click)="removeStep(i)"
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    }
                  </ol>
                }
                @if (touched('steps') && stepsProblem() !== '') {
                  <p class="ah-field__error" role="alert">
                    {{ stepsProblem() }}
                  </p>
                }
                <div>
                  <button
                    ahButton
                    size="sm"
                    type="button"
                    [disabled]="form.controls.steps.length >= maxSteps"
                    (click)="addStep()"
                  >
                    Add step
                  </button>
                </div>
              </div>
            </details>
          }
        </fieldset>

        @if (value().kind !== 'form' && savedAccounts > 0) {
          <p class="ah-hint">
            Without a sign-in, its other accounts are removed when you save.
          </p>
        }
        @if (value().kind === 'form') {
          <fieldset>
            <legend>Other accounts</legend>
            <p class="ah-hint">
              Accounts besides the user above, such as an admin and a user
              without roles, for criteria that need them. Each signs in with the
              same login page and gets its own browser; the agent picks one by
              what you say it is.
            </p>
            @if (form.controls.accounts.length > 0) {
              <ol class="accounts" formArrayName="accounts">
                @for (
                  account of form.controls.accounts.controls;
                  track account;
                  let i = $index
                ) {
                  <li [formGroupName]="i">
                    <h3>Account {{ i + 2 }}</h3>
                    <ah-field
                      [label]="'Account ' + (i + 2) + ' name'"
                      required
                      hint="Lower-case, such as admin or no-roles."
                      [errorText]="accountError(i, 'name')"
                    >
                      <input
                        ahInput
                        mono
                        formControlName="name"
                        autocomplete="off"
                        spellcheck="false"
                        [attr.maxlength]="maxAccountName"
                      />
                    </ah-field>
                    <ah-field
                      [label]="'Who account ' + (i + 2) + ' is'"
                      required
                      hint="Who it is, for the agent to choose it, such as: an admin of every project."
                      [errorText]="accountError(i, 'description')"
                    >
                      <input
                        ahInput
                        formControlName="description"
                        autocomplete="off"
                        [attr.maxlength]="maxAccountDescription"
                      />
                    </ah-field>
                    <ah-field
                      [label]="'Account ' + (i + 2) + ' user'"
                      required
                      [errorText]="accountError(i, 'username')"
                    >
                      <input
                        ahInput
                        formControlName="username"
                        autocomplete="off"
                        spellcheck="false"
                        [attr.maxlength]="maxUsername"
                      />
                    </ah-field>
                    <ah-field
                      [label]="'Account ' + (i + 2) + ' password'"
                      [required]="accountPasswordNeeded(i)"
                      [optional]="!accountPasswordNeeded(i)"
                      [hint]="accountPasswordHint(i)"
                      [errorText]="accountError(i, 'password')"
                    >
                      <input
                        ahInput
                        type="password"
                        formControlName="password"
                        autocomplete="new-password"
                        [attr.maxlength]="maxPassword"
                      />
                    </ah-field>
                    <div>
                      <button
                        ahButton="ghost"
                        size="sm"
                        type="button"
                        [attr.aria-label]="'Remove account ' + (i + 2)"
                        (click)="removeAccount(i)"
                      >
                        Remove account
                      </button>
                    </div>
                  </li>
                }
              </ol>
            }
            <div class="add-account">
              <button
                ahButton
                size="sm"
                type="button"
                [disabled]="form.controls.accounts.length >= maxAccounts"
                (click)="addAccount()"
              >
                Add account
              </button>
            </div>
          </fieldset>
        }

        <label class="check">
          <input type="checkbox" formControlName="writes" />
          <span
            >The account may change data.
            <span class="ah-hint"
              >Off: the agent is told to read only, and the account should be
              read-only too.</span
            ></span
          >
        </label>
        <ah-field
          label="Version URL"
          optional
          hint="A URL on an allowed origin that says which build is deployed; the verdict names it."
          [errorText]="touched('versionUrl') ? versionUrlProblem() : ''"
        >
          <input
            ahInput
            mono
            formControlName="versionUrl"
            autocomplete="off"
            spellcheck="false"
            maxlength="500"
          />
        </ah-field>
      </form>
      @if (environment) {
        <div class="remove">
          @if (environment.inUse) {
            <p class="ah-muted">
              Defects are reproduced in {{ environment.name }}: choose another
              environment in Team settings › Defects before removing it.
            </p>
          } @else if (confirmingRemove()) {
            <p>
              Remove {{ environment.name }} and its password? No defect can be
              reproduced in it afterwards.
            </p>
            <button
              ahButton="danger-outline"
              size="sm"
              type="button"
              [disabled]="send.busy()"
              (click)="remove()"
            >
              Remove it
            </button>
          } @else {
            <button
              ahButton="ghost"
              size="sm"
              type="button"
              (click)="confirmingRemove.set(true)"
            >
              Remove this environment…
            </button>
          }
        </div>
      }
    </ah-dialog>
  `,
})
export class EnvironmentDialog {
  private readonly data = inject<EnvironmentDialogData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<boolean>>(DialogRef);

  protected readonly send = new DialogSend(this.ref, inject(ToastService));
  protected readonly environment = this.data.environment;
  private readonly savedSignIn = formSignInOf(this.environment);
  protected readonly maxName = MAX_ENVIRONMENT_NAME_CHARS;
  protected readonly maxSelector = MAX_SELECTOR_CHARS;
  protected readonly maxStepValue = MAX_STEP_VALUE_CHARS;
  protected readonly maxSteps = MAX_SIGN_IN_STEPS;
  protected readonly stepActions = SIGN_IN_STEP_ACTIONS;
  protected readonly savedSteps = this.savedSignIn?.steps ?? [];
  protected readonly savedAccounts = this.savedSignIn?.accounts.length ?? 0;
  protected readonly maxAccounts = MAX_ENVIRONMENT_ACCOUNTS;
  protected readonly maxAccountName = MAX_ACCOUNT_NAME_CHARS;
  protected readonly maxAccountDescription = MAX_ACCOUNT_DESCRIPTION_CHARS;
  protected readonly maxUsername = MAX_USERNAME_CHARS;
  protected readonly maxPassword = MAX_PASSWORD_CHARS;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly originsHint =
    this.data.allowedHosts.length === 0
      ? 'One per line: other origins the app loads, such as its API.'
      : `One per line: other origins the app loads, such as its API. Team settings › Defects allows: ${this.data.allowedHosts.join(', ')}.`;

  protected readonly form = new FormGroup({
    name: text(this.environment?.name ?? ''),
    baseUrl: text(this.environment?.baseUrl ?? ''),
    origins: text((this.environment?.allowedOrigins ?? []).slice(1).join('\n')),
    kind: new FormControl<'none' | 'form'>(
      this.savedSignIn === null ? 'none' : 'form',
      { nonNullable: true }
    ),
    loginUrl: text(this.savedSignIn?.loginUrl ?? ''),
    username: text(this.savedSignIn?.username ?? ''),
    password: text(''),
    signedInUrlPattern: text(this.savedSignIn?.signedInUrlPattern ?? ''),
    signedInSelector: text(this.savedSignIn?.signedInSelector ?? ''),
    userSelector: text(this.savedSignIn?.userSelector ?? ''),
    passwordSelector: text(this.savedSignIn?.passwordSelector ?? ''),
    submitSelector: text(this.savedSignIn?.submitSelector ?? ''),
    steps: new FormArray(this.savedSteps.map((step) => stepGroup(step))),
    accounts: new FormArray(
      (this.savedSignIn?.accounts ?? []).map((account) => accountGroup(account))
    ),
    writes: new FormControl(this.environment?.writes ?? false, {
      nonNullable: true,
    }),
    versionUrl: text(this.environment?.versionUrl ?? ''),
  });
  /** The form's whole value as a signal. */
  protected readonly value = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue())),
    { initialValue: this.form.getRawValue() }
  );
  /** Moves on whenever a control is touched or changed, so a field's problem shows once the admin has been there. */
  private readonly formEvents = toSignal(
    this.form.events.pipe(map(() => ({}))),
    { initialValue: {} }
  );
  protected readonly confirmingRemove = signal(false);

  private readonly baseUrl = computed(() =>
    environmentUrlOf(this.value().baseUrl)
  );
  private readonly baseOrigin = computed(() => {
    const url = this.baseUrl();
    return url === undefined ? null : originOfUrl(url);
  });
  private readonly others = computed(() =>
    otherOriginsOf(this.value().origins, this.baseOrigin())
  );
  /** Every origin the browser may open: the base URL's first; null while one of them cannot be read. */
  private readonly origins = computed((): readonly string[] | null => {
    const base = this.baseOrigin();
    const others = this.others();
    return base === null || 'problem' in others
      ? null
      : [base, ...others.value];
  });
  private readonly loginUrl = computed(() =>
    environmentUrlOf(this.value().loginUrl)
  );
  /** The version URL: null when left empty, undefined when it is not a URL. */
  private readonly versionUrl = computed(() =>
    this.value().versionUrl.trim() === ''
      ? null
      : environmentUrlOf(this.value().versionUrl)
  );

  protected readonly nameProblem = computed(() =>
    this.value().name.trim() === '' ? 'Give the environment a name.' : ''
  );
  protected readonly baseUrlProblem = computed(() => {
    if (this.value().baseUrl.trim() === '') return 'Say where the app opens.';
    const origin = this.baseOrigin();
    if (origin === null)
      return 'An https URL without a query, such as https://test.example.com/app.';
    return this.outsideText([origin]);
  });
  protected readonly originsProblem = computed(() => {
    const others = this.others();
    if ('problem' in others) return others.problem;
    return this.outsideText(others.value);
  });
  protected readonly loginUrlProblem = computed(() => {
    if (this.value().kind !== 'form') return '';
    if (this.value().loginUrl.trim() === '')
      return 'Say where the login form is.';
    return this.onAllowedOrigin(this.loginUrl(), 'The login page');
  });
  protected readonly usernameProblem = computed(() =>
    this.value().kind === 'form' && this.value().username.trim() === ''
      ? 'Name the account that signs in.'
      : ''
  );
  /**
   * Whether the password must be typed: for a new form sign-in, when the login page moves to another origin (a saved
   * password never goes to a new host), or when the saved one no longer opens with the server's key.
   */
  protected readonly passwordNeeded = computed(() => {
    if (this.value().kind !== 'form') return false;
    if (
      this.savedSignIn === null ||
      this.environment?.passwordReadable === false
    )
      return true;
    return this.loginMoved();
  });
  protected readonly passwordHint = computed(() => {
    if (this.savedSignIn === null) return KEPT_ENCRYPTED;
    if (this.environment?.passwordReadable === false)
      return PASSWORD_UNREADABLE;
    return this.passwordNeeded() ? LOGIN_MOVED : KEEP_SAVED;
  });
  /**
   * Whether the login page moves to another origin than the saved one: a saved password never goes to a new host, so
   * every account's is needed again.
   */
  private readonly loginMoved = computed(() => {
    const saved = this.savedSignIn;
    const login = this.loginUrl();
    return (
      saved !== null &&
      login !== undefined &&
      originOfUrl(login) !== originOfUrl(saved.loginUrl)
    );
  });
  /** What is wrong with each named account as typed, field by field; '' for a field that is fine. */
  protected readonly accountProblems = computed(() => {
    const accounts = this.value().accounts;
    return accounts.map((account, i): AccountProblems => ({
      name: accountNameProblem(
        account.name,
        accounts.filter((_, j) => j !== i).map((other) => other.name.trim())
      ),
      description:
        account.description.trim() === ''
          ? 'Say who the account is, so the agent can choose it.'
          : '',
      username:
        account.username.trim() === '' ? 'Name the user it signs in as.' : '',
      password:
        account.password === '' && this.passwordNeededFor(account.id)
          ? TYPE_PASSWORD
          : '',
    }));
  });
  protected readonly passwordProblem = computed(() =>
    this.passwordNeeded() && this.value().password === '' ? TYPE_PASSWORD : ''
  );
  protected readonly signedInProblem = computed(() => {
    const value = this.value();
    if (value.kind !== 'form') return '';
    const pattern = selectorOf(value.signedInUrlPattern);
    const selector = selectorOf(value.signedInSelector);
    if ('problem' in pattern) return pattern.problem;
    if ('problem' in selector) return selector.problem;
    return pattern.value === null && selector.value === null
      ? 'Say how a signed-in page is told: its URL or an element only it has.'
      : '';
  });
  /** The sign-in steps as typed, read: null when there are none. */
  private readonly steps = computed(() => signInStepsOf(this.value().steps));
  protected readonly stepsProblem = computed(() => {
    const steps = this.steps();
    return this.value().kind === 'form' && 'problem' in steps
      ? steps.problem
      : '';
  });
  protected readonly versionUrlProblem = computed(() => {
    const url = this.versionUrl();
    return url === null ? '' : this.onAllowedOrigin(url, 'The version URL');
  });
  protected readonly invalid = computed(
    () =>
      this.nameProblem() !== '' ||
      this.baseUrlProblem() !== '' ||
      this.originsProblem() !== '' ||
      this.loginUrlProblem() !== '' ||
      this.usernameProblem() !== '' ||
      this.passwordProblem() !== '' ||
      this.signedInProblem() !== '' ||
      this.stepsProblem() !== '' ||
      this.versionUrlProblem() !== '' ||
      (this.value().kind === 'form' &&
        this.accountProblems().some((p) =>
          ACCOUNT_FIELDS.some((field) => p[field] !== '')
        ))
  );

  /** Whether a field was left, so its problem shows: nothing is in red before the admin typed there. */
  protected touched(name: keyof typeof this.form.controls): boolean {
    this.formEvents();
    const control = this.form.controls[name];
    return control.touched || control.dirty;
  }

  /** What is wrong with a field of account `index`, once the admin has been there; '' before. */
  protected accountError(index: number, field: AccountField): string {
    this.formEvents();
    const control = this.form.controls.accounts.at(index).controls[field];
    if (!control.touched && !control.dirty) return '';
    return this.accountProblems()[index]?.[field] ?? '';
  }

  /** Whether an account's password must be typed: new, unreadable, or moving to another login origin. */
  private passwordNeededFor(id: string | null): boolean {
    return (
      id === null ||
      this.environment?.passwordReadable === false ||
      this.loginMoved()
    );
  }

  protected accountPasswordNeeded(index: number): boolean {
    return this.passwordNeededFor(this.accountIdAt(index));
  }

  protected accountPasswordHint(index: number): string {
    if (this.accountIdAt(index) === null) return KEPT_ENCRYPTED;
    if (this.environment?.passwordReadable === false)
      return PASSWORD_UNREADABLE;
    return this.loginMoved() ? LOGIN_MOVED : KEEP_SAVED;
  }

  /** The id of account `index` as the environment has it, or null for one added here. */
  private accountIdAt(index: number): string | null {
    return this.value().accounts[index]?.id ?? null;
  }

  /** Adds an empty account at the end and takes the focus to its name. */
  protected addAccount(): void {
    const accounts = this.form.controls.accounts;
    if (accounts.length >= MAX_ENVIRONMENT_ACCOUNTS) return;
    accounts.push(accountGroup(null));
    accounts.markAsDirty();
    this.focusAfterRender(
      `.accounts li:nth-child(${accounts.length}) input[formcontrolname="name"]`
    );
  }

  /** Removes account `index`; the focus goes to Add account, as the button that had it is gone. */
  protected removeAccount(index: number): void {
    const accounts = this.form.controls.accounts;
    accounts.removeAt(index);
    accounts.markAsDirty();
    this.focusAfterRender('.add-account button');
  }

  /** Focuses the dialog's element `selector` matches once the change is drawn. */
  private focusAfterRender(selector: string): void {
    afterNextRender(
      () =>
        this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector }
    );
  }

  /** Adds an empty step at the end: a click, the most common. */
  protected addStep(): void {
    const steps = this.form.controls.steps;
    if (steps.length >= MAX_SIGN_IN_STEPS) return;
    steps.push(stepGroup({ action: 'click', selector: '' }));
    steps.markAsDirty();
  }

  /** Moves step `index` one place up (-1) or down (1). */
  protected moveStep(index: number, by: -1 | 1): void {
    const steps = this.form.controls.steps;
    const step = steps.at(index);
    steps.removeAt(index, { emitEvent: false });
    steps.insert(index + by, step);
    steps.markAsDirty();
  }

  protected removeStep(index: number): void {
    const steps = this.form.controls.steps;
    steps.removeAt(index);
    steps.markAsDirty();
  }

  /** "Not on the hosts Team settings › Defects allows: https://other.example.org." for origins outside them, else ''. */
  private outsideText(origins: readonly string[]): string {
    const outside = originsOutside(origins, this.data.allowedHosts);
    return outside.length === 0
      ? ''
      : `Not on the hosts Team settings › Defects allows: ${outside.join(', ')}.`;
  }

  /** Why `url` cannot be used: it is not a URL, or its origin is not one of the environment's. */
  private onAllowedOrigin(url: string | undefined, what: string): string {
    if (url === undefined) return 'An https URL without a query.';
    const origins = this.origins();
    return origins === null || origins.includes(originOfUrl(url))
      ? ''
      : `${what} must be on the base URL's origin or another allowed origin.`;
  }

  /** How the environment signs in, as the request names it; the password only when one was typed. */
  private signIn(): SignInRequest {
    const value = this.value();
    const loginUrl = this.loginUrl();
    if (value.kind !== 'form' || loginUrl === undefined)
      return { kind: 'none' };
    const selector = (typed: string): string | null => {
      const read = selectorOf(typed);
      return 'value' in read ? read.value : null;
    };
    const steps = this.steps();
    return {
      kind: 'form',
      loginUrl,
      username: value.username.trim(),
      ...(value.password !== '' ? { password: value.password } : {}),
      userSelector: selector(value.userSelector),
      passwordSelector: selector(value.passwordSelector),
      submitSelector: selector(value.submitSelector),
      ...('value' in steps && steps.value !== null
        ? { steps: [...steps.value] }
        : {}),
      signedInUrlPattern: selector(value.signedInUrlPattern),
      signedInSelector: selector(value.signedInSelector),
      accounts: value.accounts.map((account): EnvironmentAccountRequest => ({
        ...(account.id !== null ? { id: account.id } : {}),
        name: account.name.trim(),
        description: account.description.trim(),
        username: account.username.trim(),
        ...(account.password !== '' ? { password: account.password } : {}),
      })),
    };
  }

  /** Adds or saves the environment and closes; a refusal keeps the dialog open with the reason. */
  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    const baseUrl = this.baseUrl();
    const others = this.others();
    const versionUrl = this.versionUrl();
    if (
      this.invalid() ||
      baseUrl === undefined ||
      'problem' in others ||
      versionUrl === undefined
    )
      return;
    const value = this.value();
    const name = value.name.trim().replace(/\s+/g, ' ');
    const body: EnvironmentRequest = {
      name,
      baseUrl,
      allowedOrigins: [...others.value],
      signIn: this.signIn(),
      writes: value.writes,
      versionUrl,
    };
    if (this.environment === null) {
      await this.send.run(
        () => this.data.store.add(body),
        `${name} added. Test its sign-in before reproducing a defect in it.`
      );
      return;
    }
    const { id, version } = this.environment;
    const change: EnvironmentChange = { version, ...body };
    await this.send.run(
      () => this.data.store.update(id, change),
      `${name} saved.`
    );
  }

  /** Removes the environment and closes. */
  protected async remove(): Promise<void> {
    if (!this.environment || this.environment.inUse) return;
    const { id, name } = this.environment;
    await this.send.run(() => this.data.store.remove(id), `${name} removed.`);
  }
}

/** The controls of one sign-in step; the option is kept while another action is chosen, and only sent for `select`. */
function stepGroup(step: SignInStep) {
  return new FormGroup({
    action: new FormControl<SignInStepAction>(step.action, {
      nonNullable: true,
    }),
    selector: text(step.selector),
    value: text(step.value ?? ''),
  });
}

/** The fields of a named account the admin types. */
const ACCOUNT_FIELDS = ['name', 'description', 'username', 'password'] as const;
type AccountField = (typeof ACCOUNT_FIELDS)[number];
/** What is wrong with each field of an account as typed; '' for a field that is fine. */
type AccountProblems = Readonly<Record<AccountField, string>>;

/** The longest user and password the API keeps. */
const MAX_USERNAME_CHARS = 200;
const MAX_PASSWORD_CHARS = 500;

const KEPT_ENCRYPTED = 'Kept encrypted; never shown again, not even in part.';
const LOGIN_MOVED =
  'The login page moves to another origin, so the password is needed again.';
const KEEP_SAVED = 'Leave empty to keep the saved password.';
const PASSWORD_UNREADABLE =
  'The saved password no longer opens with this server’s key: type it again.';
const TYPE_PASSWORD = 'Type the account’s password.';

/** The controls of one named account: its id when the environment has it, which keeps its saved password. */
function accountGroup(account: EnvironmentAccount | null) {
  return new FormGroup({
    id: new FormControl<string | null>(account?.id ?? null),
    name: text(account?.name ?? ''),
    description: text(account?.description ?? ''),
    username: text(account?.username ?? ''),
    password: text(''),
  });
}

/** A text control that is never null. */
function text(value: string): FormControl<string> {
  return new FormControl(value, { nonNullable: true });
}
