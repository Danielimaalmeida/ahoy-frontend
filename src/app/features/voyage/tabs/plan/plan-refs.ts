import { Injectable, computed, signal } from '@angular/core';
import type { PlanOutline } from '@domain/plan-outline';

/** What a cited id (`R1`, `D2`, `AC3`) stands for: a heading, the words, and what to do about it for a risk. */
export interface PlanRefDetail {
  readonly heading: string;
  readonly text: string;
  readonly action: string | null;
}

/**
 * Looks a cited id up in the outline of the plan being read, so a chip can say what it points to. Provided by the
 * reader; a chip outside one has nothing to look up and stays plain.
 */
@Injectable()
export class PlanRefs {
  private readonly outline = signal<PlanOutline | null>(null);

  private readonly details = computed(() => {
    const found = new Map<string, PlanRefDetail>();
    const outline = this.outline();
    if (outline === null) return found;
    for (const d of outline.decisions)
      found.set(d.id, {
        heading: `${d.id} · Decision`,
        text: d.title,
        action: null,
      });
    for (const c of outline.criteria)
      found.set(c.id, {
        heading: `${c.id} · Criterion`,
        text: c.text,
        action: null,
      });
    for (const r of outline.risks) {
      if (r.id === null) continue;
      const [text = '', ...rest] = r.text.split(/\s+→\s+/);
      found.set(r.id, {
        heading: `${r.id} · Risk`,
        text,
        action: rest.length > 0 ? rest.join(' → ') : null,
      });
    }
    return found;
  });

  /** Sets the plan the ids are looked up in. */
  use(outline: PlanOutline): void {
    this.outline.set(outline);
  }

  /** What `id` stands for in this plan; null when it is not a decision, criterion or risk of it. */
  find(id: string): PlanRefDetail | null {
    return this.details().get(id) ?? null;
  }
}
