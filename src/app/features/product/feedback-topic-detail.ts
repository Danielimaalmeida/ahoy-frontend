import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FeedbackTopic } from '@core/api/types';
import {
  FEEDBACK_TYPE_LABELS,
  outcomePillView,
  shortFeedbackDate,
} from '@domain/feedback';

/**
 * The in-place expanded body of a stakeholder feedback row (Option B): full description and `IMAGES · N` gallery on
 * the left, the chronological `SO FAR` timeline on the right.
 */
@Component({
  selector: 'ah-feedback-topic-detail',
  imports: [RouterLink],
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1.55fr) minmax(240px, 0.95fr);
      gap: 22px;
      padding: 0 16px 16px 50px;
    }
    .desc {
      margin: 0 0 14px;
      font-size: 13px;
      line-height: 1.55;
      color: var(--ink);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      max-width: 70ch;
    }
    .empty {
      color: var(--ink-muted);
      font-style: italic;
    }
    .label {
      margin: 0 0 8px;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--ink-muted);
    }
    .gallery {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 10px;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      text-align: left;
      cursor: zoom-in;
    }
    .frame {
      display: block;
      height: 92px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--line);
      background: var(--surface-sunken);
      overflow: hidden;
    }
    .card:hover .frame {
      border-color: var(--accent);
    }
    .frame img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .name {
      font-size: 11px;
      color: var(--ink-muted);
    }
    .sofar {
      border-left: 1px solid var(--line-soft);
      padding-left: 18px;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    li {
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 12px;
      line-height: 1.45;
      color: var(--ink-soft);
    }
    .head {
      display: flex;
      align-items: flex-start;
      gap: 7px;
    }
    .dot {
      flex: none;
      width: 7px;
      height: 7px;
      margin-top: 5px;
      border-radius: var(--radius-pill);
      background: var(--ink-muted);
    }
    .dot.agent {
      background: var(--status-running-fg);
    }
    .dot.meeting {
      background: var(--status-decision-fg);
    }
    .dot.done {
      background: var(--status-done-fg);
    }
    .quote {
      margin-left: 14px;
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--line);
      background: var(--surface-raised);
      color: var(--ink);
    }
    strong {
      color: var(--ink);
      font-weight: 600;
    }
    a {
      color: var(--accent-text);
      font-weight: 600;
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
    }
    @media (max-width: 780px) {
      :host {
        grid-template-columns: 1fr;
        padding-left: 16px;
      }
      .sofar {
        border-left: 0;
        padding-left: 0;
      }
    }
  `,
  template: `
    <div>
      @if (topic().description.trim() !== '') {
        <p class="desc">{{ topic().description }}</p>
      } @else {
        <p class="desc empty">No description added yet.</p>
      }

      @if (topic().images.length > 0) {
        <h4 class="label">Images · {{ topic().images.length }}</h4>
        <div class="gallery">
          @for (img of topic().images; track img.id; let idx = $index) {
            <button
              type="button"
              class="card"
              [attr.aria-label]="'View screenshot ' + (idx + 1)"
              (click)="openImage.emit(idx)"
            >
              <span class="frame">
                @if (imageUrls().get(img.id); as url) {
                  <img [src]="url" alt="" />
                }
              </span>
              <span class="name">Screenshot {{ idx + 1 }}</span>
            </button>
          }
        </div>
      }
    </div>

    <div class="sofar">
      <h4 class="label">So far</h4>
      <ul>
        <li>
          <span class="head">
            <span class="dot" aria-hidden="true"></span>
            <span>
              Added by <strong>{{ authorName() }}</strong> ·
              {{ shortDate(topic().createdAt) }}
              @if (topic().type !== topic().stakeholderType) {
                · marked {{ typeLabels[topic().stakeholderType] }}
              }
            </span>
          </span>
        </li>

        @if (isAdmin()) {
          @for (conv of topic().conversations; track conv.id) {
            <li>
              <span class="head">
                <span class="dot agent" aria-hidden="true"></span>
                <span>
                  Asked the agent in
                  <a [routerLink]="['/product', conv.id]">{{ conv.key }}</a>
                  · {{ shortDate(conv.updatedAt) }}
                </span>
              </span>
              @if (conv.summary) {
                <span class="quote">{{ conv.summary }}</span>
              }
            </li>
          }
        }

        @for (meeting of topic().meetings; track meeting.meetingId) {
          <li>
            <span class="head">
              <span class="dot meeting" aria-hidden="true"></span>
              <span>
                On the agenda of
                <a [routerLink]="['/meetings', meeting.meetingId]">{{
                  meeting.meetingTitle
                }}</a>
                · {{ shortDate(meeting.meetingStartsAt) }}
              </span>
            </span>
          </li>
        }

        @if (topic().outcome; as out) {
          <li>
            <span class="head">
              <span class="dot done" aria-hidden="true"></span>
              <span>
                Moved to <strong>Looked at</strong> ({{ outcomeLabel() }}) ·
                {{ out.decidedByName ?? out.decidedBy }},
                {{ shortDate(out.decidedAt) }}
              </span>
            </span>
          </li>
        }
      </ul>
    </div>
  `,
})
export class FeedbackTopicDetail {
  readonly topic = input.required<FeedbackTopic>();
  readonly authorName = input.required<string>();
  readonly imageUrls = input.required<ReadonlyMap<string, string>>();
  readonly isAdmin = input(false);

  readonly openImage = output<number>();

  protected readonly typeLabels = FEEDBACK_TYPE_LABELS;
  protected readonly shortDate = shortFeedbackDate;

  protected readonly outcomeLabel = computed(() => {
    const outcome = this.topic().outcome;
    return outcome === null ? '' : outcomePillView(outcome).label;
  });
}
