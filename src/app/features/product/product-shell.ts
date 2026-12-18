import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
import { CONVERSATION_RECIPES, type ConversationRecipe } from '@core/api/types';
import { AccessControl } from '@core/auth/access-control';
import { CurrentUser } from '@core/auth/current-user';
import { SetupStore } from '@core/stores/setup-store';
import { normalizeQnumber } from '@domain/access';
import {
  conversationGroups,
  conversationSub,
  RECIPE_WORDS,
} from '@domain/conversations';
import { Banner } from '@ui/banner/banner';
import { Button } from '@ui/button/button';
import { DialogService } from '@ui/dialog/dialog';
import { Skeleton } from '@ui/skeleton/skeleton';
import { FeedbackStore } from './feedback-store';
import {
  NewConversationDialog,
  type NewConversationData,
} from './new-conversation-dialog';
import { conversationErrorView } from './product-errors';
import { ProductStore } from './product-store';

function onFeedbackUrl(url: string): boolean {
  const path = url.split('?')[0]?.split('#')[0] ?? '';
  return path === '/product/feedback' || path.startsWith('/product/feedback/');
}

/**
 * Product (`/product`): top underline tabs separating `Conversations` (admin-only agent workspace) and
 * `Stakeholder feedback` (shared feedback sections for stakeholders and Product). Provides both `ProductStore` and
 * `FeedbackStore` so the warm `N to look at` pill stays live across tabs and feedback items can be pinned directly
 * into Product conversations. Starting/reading here is 0 AIU; only asking in a conversation spends.
 */
@Component({
  selector: 'ah-product-shell',
  imports: [
    Banner,
    Button,
    NgTemplateOutlet,
    RouterLink,
    RouterOutlet,
    Skeleton,
  ],
  providers: [ProductStore, FeedbackStore],
  host: {
    '[class.feedback-mode]': 'isFeedbackTab()',
  },
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 14px;
      --product-top: 0px;
    }
    .lead {
      display: flex;
      align-items: baseline;
      gap: 10px;
      flex-wrap: wrap;
    }
    .lead h1 {
      margin: 0;
      font-size: 20px;
    }
    .tabs {
      display: flex;
      align-items: center;
      gap: 20px;
      border-bottom: 1px solid var(--line);
    }
    .tab {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 2px 10px;
      margin-bottom: -1px;
      border-bottom: 2px solid transparent;
      color: var(--ink-muted);
      font-size: 14px;
      font-weight: 500;
      text-decoration: none;
    }
    .tab:hover {
      color: var(--ink);
    }
    .tab[aria-current='page'] {
      color: var(--ink);
      font-weight: 600;
      border-bottom-color: var(--accent);
    }
    .tab-pill {
      display: inline-flex;
      align-items: center;
      padding: 1px 8px;
      border-radius: var(--radius-pill);
      background: var(--status-input-bg);
      color: var(--status-input-fg);
      font-size: 11px;
      font-weight: 600;
      line-height: 1.45;
    }
    .body {
      display: flex;
      gap: 16px;
      align-items: flex-start;
    }
    .feedback-outlet {
      display: block;
      min-width: 0;
    }
    aside {
      width: 270px;
      flex: none;
    }
    .group {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      color: var(--ink-muted);
      padding: 12px 10px 4px;
      margin: 0;
    }
    nav ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    nav {
      padding: 0 6px 6px;
    }
    a.line,
    button.recipe {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 8px 10px;
      border-radius: var(--radius-md);
      color: var(--ink);
      text-decoration: none;
      width: 100%;
      box-sizing: border-box;
      text-align: left;
      background: none;
      border: 0;
      font: inherit;
      cursor: pointer;
    }
    a.line:hover,
    button.recipe:hover {
      background: var(--surface-hover);
      color: var(--ink);
    }
    a.line[aria-current='page'] {
      background: var(--accent-soft);
    }
    .title {
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .loading {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 16px;
    }
    .status-line {
      padding: 4px 10px 8px;
      margin: 0;
    }
    /* The outlet is an empty element: as a flex item it would add a gap above the view and push it below the list. */
    router-outlet {
      display: none;
    }
    /* Not a <main>: the app shell already has the page's one main landmark. */
    .product-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    /* Wide enough for the two-column conversations workspace: panels scroll inside the viewport height. */
    @media (min-width: 761px) {
      :host(:not(.feedback-mode)) {
        height: max(30rem, calc(100dvh - var(--product-top) - 16px));
        /* The page leaves 36px under its content; only 16px of that stays, so the page itself does not scroll. */
        margin-block-end: -20px;
      }
      .body {
        flex: 1;
        min-height: 0;
        align-items: stretch;
      }
      aside {
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      aside nav {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
      }
      .product-main {
        min-height: 0;
      }
    }
    @media (max-width: 760px) {
      .body {
        flex-direction: column;
        align-items: stretch;
      }
      aside {
        width: auto;
        max-height: 45vh;
        overflow-y: auto;
      }
    }
  `,
  template: `
    <div class="lead">
      <h1>Product</h1>
      @if (isFeedbackTab()) {
        <span class="ah-muted"
          >Stakeholder topics, screenshots and review outcomes — organized by
          section.</span
        >
      } @else {
        <span class="ah-muted"
          >Product work with an agent: it reads the backlog, meetings, defects,
          designs and code, and proposes. Nothing changes until you press a
          button.</span
        >
      }
    </div>

    <nav class="tabs" aria-label="Product sections">
      @if (isAdmin()) {
        <a
          class="tab"
          routerLink="/product"
          [attr.aria-current]="!isFeedbackTab() ? 'page' : null"
        >
          <span>Conversations</span>
        </a>
      }
      <a
        class="tab"
        routerLink="/product/feedback"
        [attr.aria-current]="isFeedbackTab() ? 'page' : null"
      >
        <span>Stakeholder feedback</span>
        @if (feedback.totalToLookCount() > 0) {
          <span class="tab-pill">
            {{ feedback.totalToLookCount() }} to look at
          </span>
        }
      </a>
    </nav>

    @if (isFeedbackTab()) {
      <div class="feedback-outlet">
        <router-outlet />
      </div>
    } @else {
      <div class="body">
        <aside class="ah-panel" aria-labelledby="product-heading">
          <div class="ah-panel__head">
            <h2 class="ah-panel__title" id="product-heading">Conversations</h2>
            <div class="ah-panel__actions">
              <button
                ahButton="primary"
                size="sm"
                type="button"
                (click)="start(null)"
              >
                New conversation
              </button>
            </div>
          </div>
          <nav aria-label="Conversations">
            <h3 class="group">Recipes</h3>
            <ul>
              @for (r of recipes; track r) {
                <li>
                  <button type="button" class="recipe" (click)="start(r)">
                    <span class="title">{{ words[r].label }}</span>
                    <span class="ah-hint">{{ words[r].hint }}</span>
                  </button>
                </li>
              }
            </ul>
            @if (store.loading() && !store.loaded()) {
              <div class="loading" aria-label="Loading conversations">
                <ah-skeleton width="70%" />
                <ah-skeleton width="50%" />
              </div>
            } @else if (store.loaded()) {
              <h3 class="group">My conversations</h3>
              @if (groups().mine.length === 0) {
                <p class="status-line ah-hint">
                  None yet. Start one above, blank or from a recipe.
                </p>
              } @else {
                <ul>
                  @for (c of groups().mine; track c.id) {
                    <ng-container
                      *ngTemplateOutlet="
                        lineTpl;
                        context: { $implicit: c, mine: true }
                      "
                    />
                  }
                </ul>
              }
              @if (groups().shared.length > 0) {
                <h3 class="group">Shared with the team</h3>
                <ul>
                  @for (c of groups().shared; track c.id) {
                    <ng-container
                      *ngTemplateOutlet="
                        lineTpl;
                        context: { $implicit: c, mine: false }
                      "
                    />
                  }
                </ul>
              }
            }
          </nav>
          <ng-template #lineTpl let-c let-mine="mine">
            <li>
              <a
                class="line"
                [routerLink]="['/product', c.id]"
                [attr.aria-current]="c.id === store.openId() ? 'page' : null"
              >
                <span class="title">{{ c.title }}</span>
                <span class="ah-hint">{{ sub(c, mine) }}</span>
              </a>
            </li>
          </ng-template>
        </aside>
        <div class="product-main">
          @if (listFailure(); as problem) {
            <ah-banner
              [variant]="problem.variant"
              [heading]="problem.heading"
              [tech]="problem.tech ?? ''"
            >
              {{ problem.text }}
              <button ahButton size="sm" type="button" (click)="store.load()">
                Try again
              </button>
            </ah-banner>
          }
          <router-outlet />
        </div>
      </div>
    }
  `,
})
export class ProductShell {
  protected readonly store = inject(ProductStore);
  protected readonly feedback = inject(FeedbackStore);
  private readonly setup = inject(SetupStore);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);
  private readonly access = inject(AccessControl);
  private readonly user = inject(CurrentUser);

  protected readonly recipes = CONVERSATION_RECIPES;
  protected readonly words = RECIPE_WORDS;
  protected readonly sub = conversationSub;

  protected readonly isAdmin = computed(
    () => this.setup.setup()?.canEdit === true
  );
  protected readonly isFeedbackTab = signal(onFeedbackUrl(this.router.url));

  /** The person's own conversations (by the id the API records: an e-mail locally, the qnumber signed in) and the team's. */
  protected readonly groups = computed(() => {
    const me = this.access.qnumber();
    return conversationGroups(
      this.store.conversations(),
      (owner) =>
        this.user.is(owner) || (me !== null && normalizeQnumber(owner) === me)
    );
  });
  protected readonly listFailure = computed(() => {
    const error = this.store.loadError();
    return error === null ? null : conversationErrorView(error);
  });

  constructor() {
    if (this.setup.setup() === null) void this.setup.load();
    void this.feedback.load();

    let conversationsLoaded = false;
    effect(() => {
      if (conversationsLoaded || !this.isAdmin()) return;
      conversationsLoaded = true;
      untracked(() => {
        void this.store.load();
      });
    });

    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((e) => {
        this.isFeedbackTab.set(onFeedbackUrl(e.urlAfterRedirects));
      });

    this.measureTop();
  }

  /**
   * Puts the distance from the top of the page to this view in `--product-top`, so the view can be as tall as what is
   * left of the screen. The top bar can wrap and the setup banner comes and goes, so it follows the page's size.
   */
  private measureTop(): void {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const view = host.ownerDocument.defaultView;
    if (view === null) return;
    const measure = (): void => {
      const top = host.getBoundingClientRect().top + view.scrollY;
      host.style.setProperty(
        '--product-top',
        `${Math.max(0, Math.round(top))}px`
      );
    };
    measure();
    view.addEventListener('resize', measure);
    const observer =
      'ResizeObserver' in view ? new view.ResizeObserver(measure) : null;
    observer?.observe(host.ownerDocument.body);
    inject(DestroyRef).onDestroy(() => {
      view.removeEventListener('resize', measure);
      observer?.disconnect();
    });
  }

  /** Starts a conversation, blank or from a recipe, and opens it. */
  protected start(recipe: ConversationRecipe | null): void {
    this.store.dismissError();
    const ref = this.dialogs.open<string, NewConversationData>(
      NewConversationDialog,
      { data: { store: this.store, recipe }, width: '520px' }
    );
    ref.closed.subscribe((id) => {
      if (id !== undefined) void this.router.navigate(['/product', id]);
    });
  }
}
