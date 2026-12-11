import {
  parsePlan,
  planDelta,
  planInline,
  splitTrailingRefs,
} from './plan-outline';

const PLAN = `# PROJ-1 — Show the due date

## In short
Each open invoice shows its due date.
Two repositories.

**Before you approve, check:**
- Dates use the customer's timezone (D1).
- A paid invoice shows no date (D2).

## What changes
\`\`\`
billing-api    branch feature/PROJ-1    WP1, api-implementer
  ~ src/InvoiceDto.java        gains dueDate (AC1)
  + src/Overdue.java           the overdue check (AC2, D1)
  = CustomerTimezone           gives the timezone
\`\`\`

\`\`\`
billing-web    branch feature/PROJ-1    WP2, web-implementer, after WP1
  ~ src/BillingPage.tsx        shows the date (AC1)
\`\`\`

## Decisions
**D1 — Use the customer's timezone \`(Q1)\`.**
- Why: the server's timezone is wrong for customers elsewhere.
- Rejected: the viewer's timezone.

**D2 — A paid invoice shows no date.**
- Why: it no longer applies.

## Not in this delivery
- Reminder emails — a separate story.

## Acceptance criteria
| AC  | Criterion                 | WP       | Tests |
|-----|---------------------------|----------|-------|
| AC1 | The page shows the date   | WP1, WP2 | 2     |
| AC2 | Overdue invoices are marked | WP1    | 1     |

## Risks
- R1 — No timezone saved → fall back to UTC.

None: flow, API contract.

---

## For the implementer and the reviewer
**WP1 — api-implementer**
- Tests drive: \`InvoiceService\`.

| AC  | Tests (\`test_ids\`)          |
|-----|---------------------------|
| AC1 | \`shows the date\`, \`returns dueDate\` |
| AC2 | \`marks an overdue invoice\` |
`;

describe('plan outline', () => {
  it('is not structured when there is no "In short" section', () => {
    expect(parsePlan(null).structured).toBe(false);
    expect(parsePlan('# Plan\n\n## Summary\nText').structured).toBe(false);
    expect(parsePlan('').sections).toEqual([]);
  });

  it('keeps a fenced block of the summary as code, lines and indentation as written', () => {
    const plan = parsePlan(
      '# K — t\n\n## In short\n\nBefore.\n\n```text\non(x)\n  if y\n```\n\n````typescript\nconst a = 1;\n````\n\n~~~~sql\nselect 1;\n~~~~\n\n```\nstep 1\n```\n\nAfter.\n\n---\n'
    );
    expect(plan.summary).toEqual([
      { kind: 'text', text: 'Before.' },
      { kind: 'code', text: 'on(x)\n  if y', language: 'text' },
      { kind: 'code', text: 'const a = 1;', language: 'typescript' },
      { kind: 'code', text: 'select 1;', language: 'sql' },
      { kind: 'code', text: 'step 1' },
      { kind: 'text', text: 'After.' },
    ]);
  });

  it('reads the approval part of the plan', () => {
    const plan = parsePlan(PLAN);
    expect(plan.structured).toBe(true);
    expect(plan.title).toBe('PROJ-1 — Show the due date');
    expect(plan.summary).toEqual([
      {
        kind: 'text',
        text: 'Each open invoice shows its due date. Two repositories.',
      },
    ]);
    expect(plan.checks).toEqual([
      { text: "Dates use the customer's timezone", refs: ['D1'] },
      { text: 'A paid invoice shows no date', refs: ['D2'] },
    ]);
    expect(plan.sections.map((section) => section.id)).toEqual([
      'in-short',
      'what-changes',
      'decisions',
      'not-in-this-delivery',
      'acceptance-criteria',
      'risks',
    ]);
    expect(plan.none).toBe('flow, API contract.');
    expect(plan.notIn).toEqual(['Reminder emails — a separate story.']);
    expect(plan.risks).toEqual([
      { id: 'R1', text: 'No timezone saved → fall back to UTC.' },
    ]);
  });

  it('reads what changes per repository', () => {
    const [api, web] = parsePlan(PLAN).repos;
    expect(api).toMatchObject({
      alias: 'billing-api',
      branch: 'feature/PROJ-1',
      workPackage: 'WP1',
      agent: 'api-implementer',
      after: null,
    });
    expect(api?.rows).toEqual([
      {
        mark: '~',
        name: 'src/InvoiceDto.java',
        note: 'gains dueDate',
        refs: ['AC1'],
      },
      {
        mark: '+',
        name: 'src/Overdue.java',
        note: 'the overdue check',
        refs: ['AC2', 'D1'],
      },
      {
        mark: '=',
        name: 'CustomerTimezone',
        note: 'gives the timezone',
        refs: [],
      },
    ]);
    expect(web).toMatchObject({ workPackage: 'WP2', after: 'WP1' });
  });

  it('reads decisions, criteria and the implementer part', () => {
    const plan = parsePlan(PLAN);
    expect(plan.decisions).toEqual([
      {
        id: 'D1',
        title: "Use the customer's timezone",
        questions: ['Q1'],
        why: "the server's timezone is wrong for customers elsewhere.",
        rejected: "the viewer's timezone.",
        notes: [],
      },
      {
        id: 'D2',
        title: 'A paid invoice shows no date',
        questions: [],
        why: 'it no longer applies.',
        rejected: null,
        notes: [],
      },
    ]);
    expect(plan.criteria).toEqual([
      {
        id: 'AC1',
        text: 'The page shows the date',
        workPackages: 'WP1, WP2',
        tests: '2',
      },
      {
        id: 'AC2',
        text: 'Overdue invoices are marked',
        workPackages: 'WP1',
        tests: '1',
      },
    ]);
    expect(plan.implementer).toMatchObject({
      heading: 'For the implementer and the reviewer',
      tests: 3,
    });
    expect(plan.workPackages).toEqual(['WP1', 'WP2']);
  });

  it('does not take a heading inside a code fence for a section', () => {
    const plan = parsePlan(
      '## In short\nText\n\n## What changes\n```\n## not a section\nrepo  WP1\n```\n'
    );
    expect(plan.sections.map((section) => section.heading)).toEqual([
      'In short',
      'What changes',
    ]);
  });

  it('splits trailing ids off a line', () => {
    expect(splitTrailingRefs('gains dueDate (AC1, D2).')).toEqual({
      text: 'gains dueDate',
      refs: ['AC1', 'D2'],
    });
    expect(splitTrailingRefs('no ids here')).toEqual({
      text: 'no ids here',
      refs: [],
    });
  });

  it('draws a line as text, code, bold and ids, never as markup', () => {
    expect(planInline('Run `go` **now** (AC1, D2) <b>x</b>')).toEqual([
      { kind: 'text', text: 'Run ' },
      { kind: 'code', text: 'go' },
      { kind: 'text', text: ' ' },
      { kind: 'bold', text: 'now' },
      { kind: 'text', text: ' ' },
      { kind: 'ref', text: 'AC1' },
      { kind: 'ref', text: 'D2' },
      { kind: 'text', text: ' <b>x</b>' },
    ]);
  });

  describe('delta', () => {
    const next = parsePlan(
      PLAN.replace(
        'A paid invoice shows no date.**',
        'A paid invoice shows nothing.**'
      )
        .replace('- Why: it no longer applies.', '- Why: it is paid.')
        .replace('## Risks', '## Risks\n- R2 — Slow query → add an index.')
        .replace('| AC2 | Overdue invoices are marked | WP1    | 1     |\n', '')
    );

    it('names what changed, is new or is gone', () => {
      const delta = planDelta(parsePlan(PLAN), next);
      expect(delta?.changes).toEqual([
        { kind: 'changed', id: 'D2', text: 'A paid invoice shows nothing' },
        { kind: 'new', id: 'R2', text: 'Slow query → add an index.' },
        { kind: 'removed', id: 'AC2', text: 'Overdue invoices are marked' },
      ]);
      expect([...(delta?.items ?? [])]).toEqual(['D2', 'R2']);
      expect([...(delta?.sections ?? [])]).toEqual(
        expect.arrayContaining(['decisions', 'risks', 'acceptance-criteria'])
      );
    });

    it('marks nothing when the plans are the same or not structured', () => {
      expect(planDelta(parsePlan(PLAN), parsePlan(PLAN))?.changes).toEqual([]);
      expect(planDelta(parsePlan('# Old'), parsePlan(PLAN))).toBeNull();
    });
  });
});
