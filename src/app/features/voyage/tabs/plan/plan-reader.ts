import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import type {
  PlanDelta,
  PlanMark,
  PlanOutline,
  PlanRow,
} from '@domain/plan-outline';
import { Markdown } from '@ui/markdown/markdown';
import { PlanCode } from './plan-code';
import { PlanRef } from './plan-ref';
import { PlanRefs } from './plan-refs';
import { PlanText } from './plan-text';
import { buildPlanTree } from './plan-tree';

/** What each mark of "What changes" is called, for people who do not see its colour. */
const MARK_WORDS: Readonly<Record<PlanMark, string>> = {
  '+': 'new',
  '~': 'changed',
  '-': 'removed',
  '=': 'reused',
};

function folderKey(alias: string, folder: string): string {
  return `${alias}\u0000${folder}`;
}

function toggled(set: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(set);
  if (!next.delete(key)) next.add(key);
  return next;
}

/** What happens to the files of each mark, as the counts of a repository or folder say it. */
const COUNT_WORDS: Readonly<Record<PlanMark, string>> = {
  '+': 'added',
  '~': 'updated',
  '-': 'removed',
  '=': 'reused',
};

/** The anchor of a plan section in the page, which the nav links to. */
export function planAnchor(id: string): string {
  return `plan-${id}`;
}

/**
 * The plan the Cartographer wrote, drawn from its outline: the summary, what changes repository by repository, the
 * decisions with their reasons, what is left out, the criteria, the risks and the implementer's part, folded away.
 * Sections the app does not know are shown as markdown. A dot (and the word "changed" for a screen reader) marks what moved since the last
 * revision.
 */
@Component({
  selector: 'ah-plan-reader',
  imports: [Markdown, PlanCode, PlanRef, PlanText],
  providers: [PlanRefs],
  styleUrl: './plan-reader.scss',
  template: `
    @for (section of outline().sections; track section.id) {
      <section
        class="reader__section"
        [id]="anchor(section.id)"
        [attr.aria-labelledby]="anchor(section.id) + '-title'"
      >
        <h3 class="reader__title" [id]="anchor(section.id) + '-title'">
          {{ section.heading }}
          @if (sectionChanged(section.id)) {
            <span class="reader__dot" aria-hidden="true"></span>
            <span class="ah-sr">(changed)</span>
          }
        </h3>
        @switch (section.kind) {
          @case ('short') {
            @for (block of outline().summary; track $index) {
              @if (block.kind === 'code') {
                <ah-plan-code
                  [source]="block.text"
                  [language]="block.language ?? null"
                />
              } @else {
                <p class="reader__lede">
                  <ah-plan-text [text]="block.text" />
                </p>
              }
            }
          }
          @case ('changes') {
            @if (outline().repos.length > 0) {
              <div class="reader__tools">
                <button type="button" class="reader__all" (click)="toggleAll()">
                  {{ anyOpen() ? 'Collapse all' : 'Expand all' }}
                </button>
              </div>
            }
            @for (
              repo of outline().repos;
              track repo.alias;
              let repoIndex = $index
            ) {
              <div class="reader__repo">
                <div class="reader__repo-head">
                  <button
                    type="button"
                    class="reader__toggle"
                    [attr.aria-expanded]="!repoClosed(repo.alias)"
                    [attr.aria-controls]="'plan-repo-' + repoIndex"
                    (click)="toggleRepo(repo.alias)"
                  >
                    <span class="reader__chev" aria-hidden="true"></span>
                    <b class="ah-mono">{{ repo.alias }}</b>
                  </button>
                  @if (repo.branch) {
                    <span class="ah-api">{{ repo.branch }}</span>
                  }
                  @if (repo.workPackage) {
                    <span class="ah-tag">{{ repo.workPackage }}</span>
                  }
                  @if (repo.agent) {
                    <span class="ah-muted">{{ repo.agent }}</span>
                  }
                  @if (repo.after) {
                    <span class="ah-muted">after {{ repo.after }}</span>
                  }
                  <span class="reader__counts">
                    @for (c of counts(repo.rows); track c.mark) {
                      <span
                        class="reader__count reader__count--{{ words[c.mark] }}"
                        >{{ c.text }}</span
                      >
                    }
                  </span>
                </div>
                <ul
                  class="reader__rows"
                  [id]="'plan-repo-' + repoIndex"
                  [hidden]="repoClosed(repo.alias)"
                >
                  @for (node of trees()[repoIndex]; track node.key) {
                    @if (node.folder && node.row === null) {
                      <li
                        class="reader__row reader__row--folder"
                        [style.--depth]="node.depth"
                      >
                        <button
                          type="button"
                          class="reader__toggle"
                          [attr.aria-expanded]="
                            !folderClosed(repo.alias, node.group)
                          "
                          (click)="toggleFolder(repo.alias, node.group)"
                        >
                          <span class="reader__chev" aria-hidden="true"></span>
                          <span class="reader__name ah-mono"
                            >{{ node.label }}/</span
                          >
                        </button>
                        @if (folderClosed(repo.alias, node.group)) {
                          <span class="reader__counts ah-muted">{{
                            countsText(node.files)
                          }}</span>
                        }
                      </li>
                    } @else if (node.row; as row) {
                      @if (!folderClosed(repo.alias, node.group)) {
                        <li
                          class="reader__row reader__row--{{ words[row.mark] }}"
                          [style.--depth]="node.depth"
                        >
                          <span
                            class="reader__mark reader__mark--{{
                              words[row.mark]
                            }}"
                            ><span aria-hidden="true">{{ row.mark }}</span
                            ><span class="ah-sr"
                              >{{ words[row.mark] }}:
                            </span></span
                          >
                          <span class="reader__name ah-mono"
                            >{{ node.label }}{{ node.folder ? '/' : '' }}</span
                          >
                          @if (row.note) {
                            <span class="reader__note"
                              ><ah-plan-text [text]="row.note"
                            /></span>
                          }
                          @for (ref of row.refs; track ref) {
                            <ah-plan-ref [id]="ref" />
                          }
                        </li>
                      }
                    }
                  }
                </ul>
              </div>
            } @empty {
              <ah-markdown [source]="section.markdown" />
            }
          }
          @case ('decisions') {
            @for (d of outline().decisions; track d.id) {
              <div class="reader__decision">
                <b class="ah-mono reader__id">{{ d.id }}</b>
                <div class="reader__decision-body">
                  <div class="reader__decision-head">
                    <b class="reader__decision-title"
                      ><ah-plan-text [text]="d.title"
                    /></b>
                    @for (q of d.questions; track q) {
                      <span class="ah-tag">you decided · {{ q }}</span>
                    }
                    @if (itemChanged(d.id)) {
                      <span class="reader__dot" aria-hidden="true"></span>
                      <span class="ah-sr">(changed)</span>
                    }
                  </div>
                  <dl class="reader__why">
                    @if (d.why) {
                      <dt>Why</dt>
                      <dd><ah-plan-text [text]="d.why" /></dd>
                    }
                    @if (d.rejected) {
                      <dt>Rejected</dt>
                      <dd><ah-plan-text [text]="d.rejected" /></dd>
                    }
                    @for (note of d.notes; track $index) {
                      <dt>Note</dt>
                      <dd><ah-plan-text [text]="note" /></dd>
                    }
                  </dl>
                </div>
              </div>
            } @empty {
              <ah-markdown [source]="section.markdown" />
            }
          }
          @case ('not-in') {
            <ul class="reader__list">
              @for (item of outline().notIn; track $index) {
                <li><ah-plan-text [text]="item" /></li>
              } @empty {
                <li class="ah-muted">Nothing is left out.</li>
              }
            </ul>
          }
          @case ('criteria') {
            @if (outline().criteria.length > 0) {
              <table class="reader__table">
                <thead>
                  <tr>
                    <th scope="col">AC</th>
                    <th scope="col">Criterion</th>
                    <th scope="col" class="reader__wp">WP</th>
                    <th scope="col" class="reader__num">Tests</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of outline().criteria; track c.id) {
                    <tr>
                      <th scope="row" class="ah-mono reader__id">
                        {{ c.id }}
                        @if (itemChanged(c.id)) {
                          <span class="reader__dot" aria-hidden="true"></span>
                          <span class="ah-sr">(changed)</span>
                        }
                      </th>
                      <td><ah-plan-text [text]="c.text" /></td>
                      <td class="reader__wp">{{ c.workPackages }}</td>
                      <td class="reader__num">{{ c.tests }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            } @else {
              <ah-markdown [source]="section.markdown" />
            }
          }
          @case ('risks') {
            <ul class="reader__list">
              @for (risk of outline().risks; track $index) {
                <li>
                  @if (risk.id) {
                    <b class="ah-mono reader__id">{{ risk.id }}</b>
                    &ngsp;
                  }
                  <ah-plan-text [text]="risk.text" />
                  @if (risk.id && itemChanged(risk.id)) {
                    <span class="reader__dot" aria-hidden="true"></span
                    ><span class="ah-sr">(changed)</span>
                  }
                </li>
              }
            </ul>
          }
          @default {
            <ah-markdown [source]="section.markdown" />
          }
        }
      </section>
    }
    @if (outline().none; as none) {
      <p class="reader__none ah-muted">None: {{ none }}</p>
    }
    @if (outline().implementer; as impl) {
      <details class="reader__impl" [id]="anchor(impl.id)">
        <summary>
          <span class="reader__impl-title">{{ impl.heading }}</span>
          @if (impl.tests > 0) {
            <span class="ah-tag">{{ impl.tests }} tests</span>
          }
          @if (sectionChanged(impl.id)) {
            <span class="reader__dot" aria-hidden="true"></span>
            <span class="ah-sr">(changed)</span>
          }
        </summary>
        <ah-markdown [source]="impl.markdown" />
      </details>
    }
  `,
})
export class PlanReader {
  readonly outline = input.required<PlanOutline>();
  /** What changed since the last revision; null when there is nothing to compare. */
  readonly delta = input<PlanDelta | null>(null);

  private readonly refs = inject(PlanRefs);

  constructor() {
    effect(() => this.refs.use(this.outline()));
  }

  protected readonly words = MARK_WORDS;
  /** Each repository's lines as a file hierarchy, in the order of the outline's repositories. */
  protected readonly trees = computed(() =>
    this.outline().repos.map((repo) => buildPlanTree(repo.rows))
  );
  protected readonly anchor = planAnchor;

  private readonly changedSections = computed(
    () => this.delta()?.sections ?? new Set<string>()
  );
  private readonly changedItems = computed(
    () => this.delta()?.items ?? new Set<string>()
  );

  private readonly closedRepos = signal<ReadonlySet<string>>(new Set());
  private readonly closedFolders = signal<ReadonlySet<string>>(new Set());

  /** Whether any repository of "What changes" is open, which decides what the toggle for all offers. */
  protected readonly anyOpen = computed(() =>
    this.outline().repos.some((repo) => !this.closedRepos().has(repo.alias))
  );

  protected repoClosed(alias: string): boolean {
    return this.closedRepos().has(alias);
  }

  protected folderClosed(alias: string, folder: string): boolean {
    return folder !== '' && this.closedFolders().has(folderKey(alias, folder));
  }

  protected toggleRepo(alias: string): void {
    this.closedRepos.update((set) => toggled(set, alias));
  }

  protected toggleFolder(alias: string, folder: string): void {
    this.closedFolders.update((set) => toggled(set, folderKey(alias, folder)));
  }

  /** Folds every repository and folder away, or opens them all again. */
  protected toggleAll(): void {
    if (!this.anyOpen()) {
      this.closedRepos.set(new Set());
      this.closedFolders.set(new Set());
      return;
    }
    const repos = this.outline().repos;
    this.closedRepos.set(new Set(repos.map((repo) => repo.alias)));
    this.closedFolders.set(
      new Set(
        repos.flatMap((repo, i) =>
          (this.trees()[i] ?? [])
            .filter((node) => node.folder && node.row === null)
            .map((node) => folderKey(repo.alias, node.group))
        )
      )
    );
  }

  protected sectionChanged(id: string): boolean {
    return this.changedSections().has(id);
  }

  protected itemChanged(id: string): boolean {
    return this.changedItems().has(id);
  }

  /** The same counts as one plain line, "1 file added · 2 files updated", for where colour is too much. */
  protected countsText(rows: readonly PlanRow[]): string {
    return this.counts(rows)
      .map((c) => c.text)
      .join(' · ');
  }

  /** How the lines divide, in words: "2 files added", "1 file updated"; the marks nobody used are left out. */
  protected counts(
    rows: readonly PlanRow[]
  ): readonly { mark: PlanMark; text: string }[] {
    const order: readonly PlanMark[] = ['+', '~', '-', '='];
    return order
      .map((mark) => ({
        mark,
        n: rows.filter((row) => row.mark === mark).length,
      }))
      .filter(({ n }) => n > 0)
      .map(({ mark, n }) => ({
        mark,
        text: `${n} ${n === 1 ? 'file' : 'files'} ${COUNT_WORDS[mark]}`,
      }));
  }
}
