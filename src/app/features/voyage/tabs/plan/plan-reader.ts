import { Component, computed, effect, inject, input } from '@angular/core';
import type {
  PlanDelta,
  PlanMark,
  PlanOutline,
  PlanRepo,
} from '@domain/plan-outline';
import { Markdown } from '@ui/markdown/markdown';
import { PlanCode } from './plan-code';
import { PlanRef } from './plan-ref';
import { PlanRefs } from './plan-refs';
import { PlanText } from './plan-text';

/** What each mark of "What changes" is called, for people who do not see its colour. */
const MARK_WORDS: Readonly<Record<PlanMark, string>> = {
  '+': 'new',
  '~': 'changed',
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
            @for (repo of outline().repos; track repo.alias) {
              <div class="reader__repo">
                <div class="reader__repo-head">
                  <b class="ah-mono">{{ repo.alias }}</b>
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
                  <span class="reader__counts ah-muted">{{
                    counts(repo)
                  }}</span>
                </div>
                <ul class="reader__rows">
                  @for (row of repo.rows; track $index) {
                    <li class="reader__row">
                      <span
                        class="reader__mark reader__mark--{{ words[row.mark] }}"
                        ><span aria-hidden="true">{{ row.mark }}</span
                        ><span class="ah-sr"
                          >{{ words[row.mark] }}:
                        </span></span
                      >
                      <span class="reader__name ah-mono">{{ row.name }}</span>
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
  protected readonly anchor = planAnchor;

  private readonly changedSections = computed(
    () => this.delta()?.sections ?? new Set<string>()
  );
  private readonly changedItems = computed(
    () => this.delta()?.items ?? new Set<string>()
  );

  protected sectionChanged(id: string): boolean {
    return this.changedSections().has(id);
  }

  protected itemChanged(id: string): boolean {
    return this.changedItems().has(id);
  }

  /** "2 new · 1 changed · 1 reused": how the repository's lines divide, leaving out the empty ones. */
  protected counts(repo: PlanRepo): string {
    const order: readonly PlanMark[] = ['+', '~', '-', '='];
    return order
      .map((mark) => ({
        mark,
        n: repo.rows.filter((row) => row.mark === mark).length,
      }))
      .filter(({ n }) => n > 0)
      .map(({ mark, n }) => `${n} ${MARK_WORDS[mark]}`)
      .join(' · ');
  }
}
