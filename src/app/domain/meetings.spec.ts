import {
  cadenceOf,
  cadenceWords,
  endsAtFrom,
  nextSessionAfter,
  repeatChoiceOf,
  repeatTag,
  rhythmLabel,
  seriesOverviews,
  sessionStarts,
  timeZoneOf,
} from './meetings';
import {
  acceptImages,
  authorLabel,
  bySeries,
  moveTargets,
  pastByMonth,
  seriesNeighbours,
  upcomingByWeek,
  carryOverCandidates,
  dateInputValue,
  decisionsAndActions,
  defaultMeeting,
  dueLabel,
  groupMeetings,
  imageFileRefusal,
  MAX_NOTE_IMAGE_BYTES,
  meetingToConfluence,
  confluencePagePath,
  confluencePageTitle,
  confluenceTitleProblem,
  MAX_CONFLUENCE_TITLE_CHARS,
  meetingDay,
  moveInOrder,
  moveToTop,
  noteKindFields,
  noteShortcut,
  hasNextMeeting,
  nextSlot,
  isClosed,
  normalizeStakeholders,
  parseStakeholders,
  raisedByLabel,
  DEFAULT_MEETING_LABELS,
  shortEmail,
  stakeholderLabel,
  stakeholderName,
  sniffImageType,
  startsAtFrom,
  suggestedCarryOver,
  topicWhen,
  type MeetingDoc,
  type MeetingLike,
  type NoteDoc,
  type TopicLike,
} from './meetings';

const meeting = (
  id: string,
  status: MeetingLike['status'],
  startsAt: string
): MeetingLike => ({ id, status, startsAt });

const topic = (over: Partial<TopicLike> & { id: string }): TopicLike => ({
  status: 'open',
  raisedBy: 'us',
  raisedByStakeholder: null,
  origin: 'planned',
  createdAt: '2026-10-06T10:24:00.000Z',
  notes: [],
  ...over,
});

describe('meetings', () => {
  const list = [
    meeting('past-1', 'ended', '2026-09-29T09:00:00.000Z'),
    meeting('next-2', 'planned', '2026-10-20T09:00:00.000Z'),
    meeting('now', 'in_progress', '2026-10-06T09:00:00.000Z'),
    meeting('past-2', 'ended', '2026-10-01T09:00:00.000Z'),
    meeting('next-1', 'planned', '2026-10-13T09:00:00.000Z'),
  ];

  it('lists the meeting running now, the planned ones soonest first and the ended ones latest first', () => {
    const groups = groupMeetings(list);
    expect(groups.now.map((m) => m.id)).toEqual(['now']);
    expect(groups.next.map((m) => m.id)).toEqual(['next-1', 'next-2']);
    expect(groups.past.map((m) => m.id)).toEqual(['past-2', 'past-1']);
  });

  it('lists a cancelled meeting with the past ones, and counts it as closed like an ended one', () => {
    const groups = groupMeetings([
      ...list,
      meeting('called-off', 'cancelled', '2026-10-02T09:00:00.000Z'),
    ]);
    expect(groups.past.map((m) => m.id)).toEqual([
      'called-off',
      'past-2',
      'past-1',
    ]);
    expect(groups.next.map((m) => m.id)).toEqual(['next-1', 'next-2']);
    expect(isClosed('cancelled')).toBe(true);
    expect(isClosed('ended')).toBe(true);
    expect(isClosed('planned')).toBe(false);
    expect(isClosed('in_progress')).toBe(false);
  });

  it('opens the meeting running now, else the next one, else the latest that ended, else none', () => {
    expect(defaultMeeting(list)?.id).toBe('now');
    expect(defaultMeeting(list.filter((m) => m.id !== 'now'))?.id).toBe(
      'next-1'
    );
    expect(defaultMeeting(list.filter((m) => m.status === 'ended'))?.id).toBe(
      'past-2'
    );
    expect(defaultMeeting([])).toBeNull();
  });

  it('says who raised a topic with the team’s names for the two sides, keeping a stakeholder short', () => {
    const labels = { us: 'Northwind', them: 'Contoso' };
    expect(raisedByLabel(topic({ id: 'a' }), labels)).toBe('Northwind');
    expect(raisedByLabel(topic({ id: 'b', raisedBy: 'them' }), labels)).toBe(
      'Contoso'
    );
    expect(
      raisedByLabel(
        topic({
          id: 'c',
          raisedBy: 'them',
          raisedByStakeholder: 'maria@example.com',
        }),
        labels
      )
    ).toBe('Contoso · maria@');
    expect(
      raisedByLabel(
        topic({ id: 'd', raisedBy: 'them', raisedByStakeholder: 'Ana Silva' }),
        labels
      )
    ).toBe('Contoso · Ana Silva');
    expect(
      raisedByLabel(
        topic({ id: 'e', raisedBy: 'them' }),
        DEFAULT_MEETING_LABELS
      )
    ).toBe('Stakeholders');
    expect(shortEmail('no-at-sign')).toBe('no-at-sign');
  });

  it('shows a stakeholder by name when there is one, and an e-mail shortened', () => {
    expect(stakeholderLabel('Ana Silva')).toBe('Ana Silva');
    expect(stakeholderLabel('Rui Costa <rui@example.com>')).toBe('Rui Costa');
    expect(stakeholderLabel('maria@example.com')).toBe('maria@');
    expect(stakeholderLabel('Ana')).toBe('Ana');
  });

  it('names the author by their name, and by the shortened actor while the name is not known', () => {
    expect(authorLabel('Q123456', 'Maria Silva')).toBe('Maria Silva');
    expect(authorLabel('alex@example.com', null)).toBe('alex@');
    expect(authorLabel('Q123456', null)).toBe('Q123456');
    expect(authorLabel('Q123456', '  ')).toBe('Q123456');
  });

  it('says a topic was planned, or when it was raised in the meeting', () => {
    expect(topicWhen(topic({ id: 'a' }))).toBe('planned');
    expect(topicWhen(topic({ id: 'b', origin: 'in_meeting' }))).toMatch(
      /^raised at \d{2}:\d{2}$/
    );
  });

  it('suggests carrying over the open topics nobody took a note on, and offers only open ones', () => {
    const topics = [
      topic({ id: 'noted', notes: [{}] }),
      topic({ id: 'silent' }),
      topic({ id: 'moved', status: 'moved' }),
    ];
    expect(suggestedCarryOver(topics)).toEqual(['silent']);
    expect(carryOverCandidates(topics).map((t) => t.id)).toEqual([
      'noted',
      'silent',
    ]);
  });

  it('knows a meeting has a next one to move topics to: a later planned one in its series, or a cadence', () => {
    const inSeries = (
      id: string,
      status: MeetingLike['status'],
      startsAt: string,
      seriesId: string | null = 's1'
    ) => ({ ...meeting(id, status, startsAt), seriesId });
    const now = inSeries('now', 'in_progress', '2026-10-06T09:00:00.000Z');
    const later = inSeries('later', 'planned', '2026-10-13T09:00:00.000Z');
    expect(hasNextMeeting(now, [now, later], null)).toBe(true);
    expect(hasNextMeeting(now, [now], 7)).toBe(true);
    expect(hasNextMeeting(now, [now], null)).toBe(false);
    expect(
      hasNextMeeting(
        now,
        [
          now,
          inSeries('other', 'planned', '2026-10-13T09:00:00.000Z', 's2'),
          inSeries('before', 'planned', '2026-10-01T09:00:00.000Z'),
          inSeries('done', 'ended', '2026-10-13T09:00:00.000Z'),
        ],
        null
      )
    ).toBe(false);
    expect(hasNextMeeting({ ...now, seriesId: null }, [now, later], 7)).toBe(
      false
    );
  });

  it('plans the next meeting of a series a cadence after the last, in the future, as long as the last', () => {
    // June has no daylight saving change, so the hours stay put in any time zone.
    const last = {
      startsAt: '2026-06-01T09:00:00.000Z',
      endsAt: '2026-06-01T10:00:00.000Z',
    };
    expect(nextSlot(last, 7, new Date('2026-06-02T12:00:00.000Z'))).toEqual({
      startsAt: '2026-06-08T09:00:00.000Z',
      endsAt: '2026-06-08T10:00:00.000Z',
    });
    expect(nextSlot(last, 7, new Date('2026-06-20T12:00:00.000Z'))).toEqual({
      startsAt: '2026-06-22T09:00:00.000Z',
      endsAt: '2026-06-22T10:00:00.000Z',
    });
    expect(
      nextSlot(
        { startsAt: last.startsAt, endsAt: null },
        14,
        new Date('2026-06-15T09:00:00.000Z')
      )
    ).toEqual({ startsAt: '2026-06-29T09:00:00.000Z', endsAt: null });
    expect(
      nextSlot(
        { startsAt: last.startsAt, endsAt: last.startsAt },
        0,
        new Date('2026-06-01T09:00:00.000Z')
      )
    ).toEqual({ startsAt: '2026-06-02T09:00:00.000Z', endsAt: null });
  });

  it('moves one topic up or down the order, and keeps the order at either end', () => {
    expect(moveInOrder(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveInOrder(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(moveInOrder(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveInOrder(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
    expect(moveInOrder(['a'], 'z', 1)).toEqual(['a']);
  });

  it('moves one topic to the top of the order, and keeps the order when it is already first or absent', () => {
    expect(moveToTop(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
    expect(moveToTop(['a', 'b', 'c'], 'a')).toEqual(['a', 'b', 'c']);
    expect(moveToTop(['a', 'b'], 'z')).toEqual(['a', 'b']);
  });

  describe('parseStakeholders', () => {
    it('splits names and e-mails on commas, semicolons and line breaks, and keeps each once, in order', () => {
      expect(
        parseStakeholders(
          ' Priya@example.com, Ana  Silva;priya@example.com\nRui Costa <rui@example.com>\n ana silva '
        )
      ).toEqual([
        'priya@example.com',
        'Ana Silva',
        'Rui Costa <rui@example.com>',
      ]);
    });

    it('splits e-mails separated only by spaces, but keeps a name with spaces whole', () => {
      expect(
        parseStakeholders('Priya@example.com jordan@example.com, Ana Silva')
      ).toEqual(['priya@example.com', 'jordan@example.com', 'Ana Silva']);
      expect(parseStakeholders('Ana Silva ana@example.com')).toEqual([
        'Ana Silva ana@example.com',
      ]);
    });

    it('answers nothing for an empty or blank list', () => {
      expect(parseStakeholders('')).toEqual([]);
      expect(parseStakeholders(' , ;\n')).toEqual([]);
    });

    it('stores a name with its case and inner spaces collapsed, and an e-mail lower-cased, as the API does', () => {
      expect(stakeholderName('  Ana   Silva ')).toBe('Ana Silva');
      expect(stakeholderName(' Maria@Example.com ')).toBe('maria@example.com');
      expect(
        normalizeStakeholders(['Ana Silva', 'ANA SILVA', ' ', 'jo@example.com'])
      ).toEqual(['Ana Silva', 'jo@example.com']);
    });
  });

  describe('dateInputValue and startsAtFrom', () => {
    it('writes a date as a date input takes it, in local time', () => {
      expect(dateInputValue(new Date(2026, 9, 6, 23, 30))).toBe('2026-10-06');
      expect(dateInputValue(new Date(2026, 0, 2, 0, 5))).toBe('2026-01-02');
    });

    it('turns a local day and time into the ISO instant the API takes', () => {
      expect(startsAtFrom('2026-10-22', '09:30')).toBe(
        new Date(2026, 9, 22, 9, 30).toISOString()
      );
    });

    it('answers null for a day or time it cannot read', () => {
      expect(startsAtFrom('', '09:30')).toBeNull();
      expect(startsAtFrom('2026-10-22', '')).toBeNull();
      expect(startsAtFrom('22/10/2026', '09:30')).toBeNull();
      expect(startsAtFrom('2026-13-40', '09:30')).toBeNull();
    });
  });
});

describe('note kinds', () => {
  const plain = { kind: 'note', owner: null, dueOn: null } as const;
  const action = { kind: 'action', owner: 'Sam', dueOn: '2026-10-30' } as const;

  it('gives an action an owner and a due day, trimming the owner and treating a blank one as none', () => {
    expect(
      noteKindFields(plain, {
        kind: 'action',
        owner: '  Sam ',
        dueOn: '2026-10-30',
      })
    ).toEqual(action);
    expect(noteKindFields(plain, { kind: 'action', owner: '   ' })).toEqual({
      kind: 'action',
      owner: null,
      dueOn: null,
    });
  });

  it('keeps an action owner and due day that a change does not name, and clears them on null', () => {
    expect(noteKindFields(action, {})).toEqual(action);
    expect(noteKindFields(action, { dueOn: null })).toEqual({
      ...action,
      dueOn: null,
    });
  });

  it('drops the owner and due day of a note that stops being an action', () => {
    expect(noteKindFields(action, { kind: 'decision' })).toEqual({
      kind: 'decision',
      owner: null,
      dueOn: null,
    });
  });

  it('refuses an owner or a due day on a note that is not an action', () => {
    expect(noteKindFields(plain, { owner: 'Sam' })).toBe(
      'owner and dueOn are only for a note of kind action'
    );
    expect(
      noteKindFields(action, { kind: 'question', dueOn: '2026-10-30' })
    ).toBe('owner and dueOn are only for a note of kind action');
  });

  it('reads a typed shortcut as the kind and the rest as the text', () => {
    expect(noteShortcut('/d Exports stay synchronous')).toEqual({
      kind: 'decision',
      text: 'Exports stay synchronous',
    });
    expect(noteShortcut('  /A  Profile the query ')).toEqual({
      kind: 'action',
      text: 'Profile the query',
    });
    expect(noteShortcut('/q who owns it?\nand when?')).toEqual({
      kind: 'question',
      text: 'who owns it?\nand when?',
    });
    expect(noteShortcut('/n back to a note')).toEqual({
      kind: 'note',
      text: 'back to a note',
    });
  });

  it('leaves text without a shortcut, or with an unknown one, as typed', () => {
    expect(noteShortcut('A plain note')).toBeNull();
    expect(noteShortcut('/x not a kind')).toBeNull();
    expect(noteShortcut('/decision spelled out')).toBeNull();
    expect(noteShortcut('and/or /d later')).toBeNull();
  });

  it('says when an action is due, today, or how long it is overdue', () => {
    expect(dueLabel(null, '2026-10-24')).toBeNull();
    expect(dueLabel('2026-10-24', '2026-10-24')).toEqual({
      text: 'due today',
      overdue: false,
    });
    expect(dueLabel('2026-10-30', '2026-10-24')).toEqual({
      text: 'due Fri 30 Oct',
      overdue: false,
    });
    expect(dueLabel('2026-10-22', '2026-10-24')).toEqual({
      text: 'overdue since Thu 22 Oct',
      overdue: true,
    });
  });

  it('collects the decisions and the actions of a meeting in topic order', () => {
    const note = (text: string, kind: NoteDoc['kind']): NoteDoc => ({
      text,
      ...(kind !== undefined ? { kind } : {}),
      createdBy: 'q123',
      createdByName: null,
      createdAt: '2026-10-13T09:00:00.000Z',
    });
    const found = decisionsAndActions({
      topics: [
        { notes: [note('said', 'note'), note('act 1', 'action')] },
        { notes: [note('agreed', 'decision'), note('old', undefined)] },
        { notes: [note('act 2', 'action'), note('open?', 'question')] },
      ],
    });
    expect(found.decisions.map((n) => n.text)).toEqual(['agreed']);
    expect(found.actions.map((n) => n.text)).toEqual(['act 1', 'act 2']);
  });
});

describe('a Confluence page of a meeting', () => {
  it('is titled with the meeting and its day by default, within what Confluence takes', () => {
    const startsAt = '2026-10-06T09:00:00.000Z';
    expect(confluencePageTitle({ title: ' Finance sync ', startsAt })).toBe(
      `Finance sync · ${meetingDay(startsAt)} 2026`
    );
    expect(
      confluencePageTitle({ title: 'x'.repeat(300), startsAt })
    ).toHaveLength(MAX_CONFLUENCE_TITLE_CHARS);
    expect(confluencePageTitle({ title: 'Retro', startsAt: 'soon' })).toBe(
      'Retro'
    );
  });

  it('refuses a blank, too long or multi-line title', () => {
    expect(confluenceTitleProblem('  Finance sync  ')).toBeNull();
    expect(confluenceTitleProblem(' ')).toBe('Give the page a title.');
    expect(
      confluenceTitleProblem('x'.repeat(MAX_CONFLUENCE_TITLE_CHARS + 1))
    ).toMatch(/at most 255/);
    expect(confluenceTitleProblem('Finance\nsync')).toBe(
      'A title is one line.'
    );
  });

  it('says where a parent page sits, without naming the space twice', () => {
    expect(
      confluencePagePath({
        spaceKey: 'PROJ',
        spaceName: 'Project',
        ancestors: ['Project', 'Meeting notes'],
      })
    ).toBe('Project › Meeting notes');
    expect(
      confluencePagePath({ spaceKey: 'PROJ', spaceName: null, ancestors: [] })
    ).toBe('PROJ');
  });
});

describe('meetingToConfluence', () => {
  const at = (h: number, m: number, d = 13) =>
    new Date(2026, 9, d, h, m).toISOString();
  const meetingDoc = (over: Partial<MeetingDoc> = {}): MeetingDoc => ({
    id: 'm1',
    status: 'ended',
    startsAt: at(9, 30),
    endsAt: at(10, 0),
    title: 'Billing sync',
    seriesName: 'Weekly billing',
    stakeholders: ['maria@example.com'],
    topics: [],
    ...over,
  });

  it('writes the heading, when, status, series and stakeholders', () => {
    expect(meetingToConfluence(meetingDoc())).toBe(
      [
        'h1. Billing sync',
        '*When:* Tue 13 Oct · 09:30–10:00',
        '*Status:* Ended',
        '*Series:* Weekly billing',
        '*With:* maria@example.com',
        '',
        'h2. Topics',
        '_No topics._',
        '',
      ].join('\n')
    );
  });

  it('says a meeting was cancelled, and lists stakeholders named or by e-mail', () => {
    const markup = meetingToConfluence(
      meetingDoc({
        status: 'cancelled',
        stakeholders: ['Ana Silva', 'maria@example.com'],
      })
    );
    expect(markup).toContain('*Status:* Cancelled');
    expect(markup).toContain('*With:* Ana Silva, maria@example.com');
  });

  it('writes each topic with who raised it, where it moved and its notes', () => {
    const markup = meetingToConfluence(
      meetingDoc({
        seriesName: null,
        stakeholders: [],
        topics: [
          {
            id: 't1',
            title: 'Late fees',
            status: 'moved',
            raisedBy: 'them',
            raisedByStakeholder: 'maria@example.com',
            origin: 'in_meeting',
            priority: true,
            createdAt: at(9, 45),
            movedTo: { meetingStartsAt: at(9, 30, 20) },
            notes: [
              {
                text: 'Agree a cap',
                createdBy: 'q123',
                createdByName: 'Alex Doe',
                createdAt: at(9, 50),
              },
            ],
          },
        ],
      })
    );
    expect(markup).toContain('h3. 1. Late fees');
    expect(markup).toContain(
      '_Priority · Stakeholders · maria@ · raised at 09:45 · moved to Tue 20 Oct_'
    );
    expect(markup).toContain('* Agree a cap _(Alex Doe, 09:50)_');
    expect(markup).not.toContain('*Series:*');
    expect(markup).not.toContain('*With:*');
  });

  it('lists the decisions and the actions first, and tags each kind of note in its topic', () => {
    const note = (over: Partial<NoteDoc>): NoteDoc => ({
      text: 'x',
      createdBy: 'q123',
      createdByName: 'Alex Doe',
      createdAt: at(9, 50),
      ...over,
    });
    const markup = meetingToConfluence(
      meetingDoc({
        topics: [
          {
            id: 't1',
            title: 'Exports',
            status: 'open',
            raisedBy: 'us',
            raisedByStakeholder: null,
            origin: 'planned',
            createdAt: at(9, 30),
            movedTo: null,
            notes: [
              note({ text: 'Stay synchronous', kind: 'decision' }),
              note({
                text: 'Profile the query',
                kind: 'action',
                owner: 'Sam',
                dueOn: '2026-10-16',
              }),
              note({
                text: 'Write the release note',
                kind: 'action',
                owner: null,
                dueOn: null,
                doneAt: at(9, 55),
              }),
              note({ text: 'Who signs off', kind: 'question' }),
              note({ text: 'Said in passing', kind: 'note' }),
            ],
          },
        ],
      })
    );
    const lines = markup.split('\n');
    const at_ = (line: string) => lines.indexOf(line);
    expect(at_('h2. Decisions')).toBeGreaterThan(-1);
    expect(at_('* Stay synchronous')).toBe(at_('h2. Decisions') + 1);
    expect(at_('h2. Actions')).toBeGreaterThan(at_('h2. Decisions'));
    expect(at_('* Profile the query — Sam, due Fri 16 Oct')).toBe(
      at_('h2. Actions') + 1
    );
    expect(at_('* Write the release note — done')).toBe(at_('h2. Actions') + 2);
    expect(at_('h2. Topics')).toBeGreaterThan(at_('h2. Actions'));
    expect(markup).toContain(
      '* *Decision:* Stay synchronous _(Alex Doe, 09:50)_'
    );
    expect(markup).toContain(
      '* *Action:* Profile the query — Sam, due Fri 16 Oct _(Alex Doe, 09:50)_'
    );
    expect(markup).toContain('* *Question:* Who signs off _(Alex Doe, 09:50)_');
    expect(markup).toContain('* Said in passing _(Alex Doe, 09:50)_');
  });

  it('writes the open questions before the topics, and the answers under their question, which says it is answered', () => {
    const note = (over: Partial<NoteDoc>): NoteDoc => ({
      text: 'x',
      createdBy: 'q123',
      createdByName: 'Alex Doe',
      createdAt: at(9, 50),
      ...over,
    });
    const markup = meetingToConfluence(
      meetingDoc({
        topics: [
          {
            id: 't1',
            title: 'Late fees',
            status: 'open',
            raisedBy: 'us',
            raisedByStakeholder: null,
            origin: 'planned',
            createdAt: at(9, 30),
            movedTo: null,
            notes: [
              note({
                id: 'q1',
                text: 'Do they apply to overdue invoices?',
                kind: 'question',
                doneAt: at(9, 55),
              }),
              note({ id: 'n1', text: 'Capped at 10%' }),
              note({
                id: 'a1',
                answerTo: 'q1',
                text: 'Only from 1 November',
                createdByName: 'Sam Lee',
                createdAt: at(9, 55),
              }),
              note({ id: 'a2', answerTo: 'gone', text: 'Lost answer' }),
            ],
          },
        ],
      }),
      [
        {
          text: 'Who approves refunds?',
          from: { topicTitle: 'Refunds', meetingStartsAt: at(9, 0, 6) },
        },
        { text: 'Is a VAT number needed?', from: null },
      ]
    );
    const lines = markup.split('\n');
    const at_ = (line: string) => lines.indexOf(line);
    expect(at_('h2. Open questions')).toBeGreaterThan(-1);
    expect(
      lines.slice(at_('h2. Open questions') + 1, at_('h2. Topics'))
    ).toEqual([
      '* Who approves refunds\\? _(Refunds, Tue 6 Oct)_',
      '* Is a VAT number needed\\?',
      '',
    ]);
    const question =
      '* *Question (answered):* Do they apply to overdue invoices\\? _(Alex Doe, 09:50)_';
    expect(at_(question)).toBeGreaterThan(at_('h2. Topics'));
    expect(lines[at_(question) + 1]).toBe(
      '** Only from 1 November _(Sam Lee, 09:55)_'
    );
    expect(lines[at_(question) + 2]).toBe(
      '* Capped at 10% _(Alex Doe, 09:50)_'
    );
    expect(markup).toContain('* Lost answer _(Alex Doe, 09:50)_');
  });

  it('leaves out the open questions when there are none', () => {
    expect(meetingToConfluence(meetingDoc(), [])).not.toContain(
      'Open questions'
    );
  });

  it("counts a note's images instead of copying them", () => {
    const image = { id: 'i' };
    const note = (text: string, images: readonly unknown[]): NoteDoc => ({
      text,
      images,
      createdBy: 'q123',
      createdByName: 'Alex Doe',
      createdAt: at(9, 50),
    });
    const markup = meetingToConfluence(
      meetingDoc({
        topics: [
          {
            id: 't1',
            title: 'Exports',
            status: 'open',
            raisedBy: 'us',
            raisedByStakeholder: null,
            origin: 'planned',
            createdAt: at(9, 30),
            movedTo: null,
            notes: [
              note('The old screen', [image]),
              note('Both mockups', [image, image]),
              note('No pictures', []),
            ],
          },
        ],
      })
    );
    expect(markup).toContain('* The old screen (1 image) _(Alex Doe, 09:50)_');
    expect(markup).toContain('* Both mockups (2 images) _(Alex Doe, 09:50)_');
    expect(markup).toContain('* No pictures _(Alex Doe, 09:50)_');
  });

  it('escapes markup and keeps line breaks in text people wrote', () => {
    const markup = meetingToConfluence(
      meetingDoc({
        title: '*Big* {panel}',
        topics: [
          {
            id: 't1',
            title: '[link]|x',
            status: 'open',
            raisedBy: 'us',
            raisedByStakeholder: null,
            origin: 'planned',
            createdAt: at(9, 0),
            movedTo: null,
            notes: [
              {
                text: 'one\ntwo',
                createdBy: 'q123',
                createdByName: null,
                createdAt: at(9, 5),
              },
            ],
          },
        ],
      })
    );
    expect(markup).toContain('h1. \\*Big\\* \\{panel\\}');
    expect(markup).toContain('h3. 1. \\[link\\]\\|x');
    expect(markup).toContain('* one \\\\ two');
  });
});

describe('note images', () => {
  const bytes = (...b: number[]) => new Uint8Array(b);

  it('recognises PNG, JPEG, GIF and WebP from their first bytes, and nothing else', () => {
    expect(
      sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))
    ).toBe('image/png');
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffImageType(new TextEncoder().encode('GIF89a...'))).toBe(
      'image/gif'
    );
    expect(sniffImageType(new TextEncoder().encode('GIF87a...'))).toBe(
      'image/gif'
    );
    expect(
      sniffImageType(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))
    ).toBe('image/webp');
    expect(
      sniffImageType(new TextEncoder().encode('RIFF\0\0\0\0WAVE'))
    ).toBeNull();
    expect(
      sniffImageType(new TextEncoder().encode('<svg xmlns="x"/>'))
    ).toBeNull();
    expect(sniffImageType(bytes(0x89, 0x50))).toBeNull();
    expect(sniffImageType(bytes())).toBeNull();
  });

  it('refuses a file that is not one of the four formats, is empty or is over 5 MB', () => {
    expect(imageFileRefusal({ type: 'image/png', size: 10 })).toBeNull();
    expect(
      imageFileRefusal({ type: 'image/webp', size: MAX_NOTE_IMAGE_BYTES })
    ).toBeNull();
    expect(imageFileRefusal({ type: 'image/svg+xml', size: 10 })).toBe(
      'Only PNG, JPEG, WebP and GIF images can be added.'
    );
    expect(imageFileRefusal({ type: 'application/pdf', size: 10 })).toBe(
      'Only PNG, JPEG, WebP and GIF images can be added.'
    );
    expect(imageFileRefusal({ type: 'image/gif', size: 0 })).toBe(
      'The image is empty.'
    );
    expect(
      imageFileRefusal({ type: 'image/jpeg', size: MAX_NOTE_IMAGE_BYTES + 1 })
    ).toBe('The image is larger than 5 MB.');
  });

  it('takes the images that fit, in order, and says why the first other one was left out', () => {
    const png = { type: 'image/png', size: 10, name: 'a' };
    const svg = { type: 'image/svg+xml', size: 10, name: 'b' };
    const jpg = { type: 'image/jpeg', size: 10, name: 'c' };
    expect(acceptImages([png, svg, jpg], 10)).toEqual({
      images: [png, jpg],
      refusal: 'Only PNG, JPEG, WebP and GIF images can be added.',
    });
    expect(acceptImages([png, jpg], 1)).toEqual({
      images: [png],
      refusal: 'A note takes at most 10 images.',
    });
    expect(acceptImages([png], 0)).toEqual({
      images: [],
      refusal: 'A note takes at most 10 images.',
    });
    expect(acceptImages([], 10)).toEqual({ images: [], refusal: null });
  });
});

describe('the left column and moving topics', () => {
  const at = (
    id: string,
    status: MeetingLike['status'],
    startsAt: string,
    seriesId: string | null = 's1'
  ) => ({
    id,
    status,
    startsAt,
    seriesId,
    seriesName:
      seriesId === null
        ? null
        : seriesId === 's1'
          ? 'Finance sync'
          : 'Ops review',
  });
  // Wednesday 7 October 2026, noon local time.
  const now = new Date(2026, 9, 7, 12, 0);
  const local = (d: number, h = 10) => new Date(2026, 9, d, h, 0).toISOString();

  it('groups the planned meetings by week from Monday, the ones never held first', () => {
    const sections = upcomingByWeek(
      [
        at('late', 'planned', local(1)),
        at('a', 'planned', local(9)),
        at('b', 'planned', local(13)),
        at('c', 'planned', local(28)),
        at('done', 'ended', local(6)),
      ],
      now
    );
    expect(sections.map((s) => [s.label, s.meetings.map((m) => m.id)])).toEqual(
      [
        ['Earlier', ['late']],
        ['This week', ['a']],
        ['Next week', ['b']],
        ['Week of 26 Oct', ['c']],
      ]
    );
  });

  it('groups the past meetings by month, latest first', () => {
    const sections = pastByMonth([
      at('sep', 'ended', new Date(2026, 8, 29, 10).toISOString()),
      at('oct', 'cancelled', local(6)),
      at('open', 'planned', local(13)),
    ]);
    expect(sections.map((s) => [s.label, s.meetings.map((m) => m.id)])).toEqual(
      [
        ['October 2026', ['oct']],
        ['September 2026', ['sep']],
      ]
    );
  });

  it('groups meetings by series name, one-offs last, the coming ones before the past ones', () => {
    const sections = bySeries([
      at('one', 'planned', local(9), null),
      at('old', 'ended', local(1)),
      at('next', 'planned', local(13)),
      at('ops', 'planned', local(14), 's2'),
      at('live', 'in_progress', local(7)),
    ]);
    expect(sections.map((s) => [s.label, s.meetings.map((m) => m.id)])).toEqual(
      [
        ['Finance sync', ['live', 'next', 'old']],
        ['Ops review', ['ops']],
        ['One-off meetings', ['one']],
      ]
    );
  });

  it('keeps two series of the same name apart, by their ids', () => {
    const sections = bySeries([
      { ...at('a', 'planned', local(9)), seriesName: 'Weekly sync' },
      { ...at('b', 'planned', local(10), 's2'), seriesName: 'Weekly sync' },
      at('c', 'planned', local(11), null),
    ]);
    expect(sections.map((s) => [s.key, s.label])).toEqual([
      ['s1', 'Weekly sync'],
      ['s2', 'Weekly sync'],
      ['one-off', 'One-off meetings'],
    ]);
  });

  it("offers every other open meeting to move a topic to, the series' next one first", () => {
    const from = at('from', 'in_progress', local(7));
    const targets = moveTargets(from, [
      from,
      at('ended', 'ended', local(1)),
      at('one', 'planned', local(8), null),
      at('later', 'planned', local(21)),
      at('next', 'planned', local(14)),
      at('live', 'in_progress', local(7, 9), 's2'),
    ]);
    expect(targets.map((t) => [t.meeting.id, t.nextOfSeries])).toEqual([
      ['next', true],
      ['live', false],
      ['one', false],
      ['later', false],
    ]);
    expect(
      moveTargets(at('x', 'planned', local(8), null), [from]).map(
        (t) => t.nextOfSeries
      )
    ).toEqual([false]);
  });

  it('finds the meetings before and after one in its series, none for a one-off', () => {
    const list = [
      at('a', 'ended', local(1)),
      at('b', 'in_progress', local(7)),
      at('c', 'planned', local(14)),
    ];
    const n = seriesNeighbours(list[1]!, list);
    expect([n.previous?.id, n.next?.id]).toEqual(['a', 'c']);
    expect(seriesNeighbours(list[0]!, list).previous).toBeNull();
    expect(seriesNeighbours(at('o', 'planned', local(9), null), list)).toEqual({
      previous: null,
      next: null,
    });
  });
});

describe('series rhythm', () => {
  const at = (local: string) => new Date(local).toISOString();

  it('finds the next session of a rhythm after a moment, as long as the anchor', () => {
    const next = nextSessionAfter(
      at('2026-10-06T10:00'),
      at('2026-10-06T11:30'),
      7,
      new Date(at('2026-10-21T09:00'))
    );
    expect(next).toEqual({
      startsAt: at('2026-10-27T10:00'),
      endsAt: at('2026-10-27T11:30'),
    });
    expect(
      nextSessionAfter(
        at('2026-10-06T10:00'),
        null,
        14,
        new Date(at('2026-10-06T10:00'))
      )
    ).toEqual({ startsAt: at('2026-10-20T10:00'), endsAt: null });
    expect(nextSessionAfter('not a date', null, 7, new Date())).toBeUndefined();
  });

  it('reads the repeat choice of a cadence, and the cadence of a choice', () => {
    expect([null, 7, 14, 10].map(repeatChoiceOf)).toEqual([
      'none',
      'week',
      'two-weeks',
      'other',
    ]);
    expect(cadenceOf('none', '')).toBeNull();
    expect(cadenceOf('week', '')).toBe(7);
    expect(cadenceOf('two-weeks', '')).toBe(14);
    expect(cadenceOf('other', ' 10 ')).toBe(10);
    expect(cadenceOf('other', '0')).toBeUndefined();
    expect(cadenceOf('other', '367')).toBeUndefined();
    expect(cadenceOf('other', '1.5')).toBeUndefined();
  });

  it('says a rhythm in words, with the day for a weekly series', () => {
    const thursday = at('2026-10-22T10:00');
    expect(rhythmLabel(7, thursday, at('2026-10-22T11:00'))).toBe(
      'Every Thursday, 10:00–11:00'
    );
    expect(rhythmLabel(14, thursday)).toBe('Every 2 weeks, Thu 10:00');
    expect(rhythmLabel(10, thursday)).toBe('Every 10 days, 10:00');
    expect(rhythmLabel(7, null)).toBe('Every week');
    expect(rhythmLabel(null, thursday)).toBe('No fixed rhythm');
    expect([1, 7, 21, 3].map(cadenceWords)).toEqual([
      'every day',
      'every week',
      'every 3 weeks',
      'every 3 days',
    ]);
    expect(repeatTag(7)).toBe('weekly');
    expect(repeatTag(14)).toBe('every 2 weeks');
  });

  it('lists the first sessions at the same local time, and reads an end time after the start', () => {
    expect(sessionStarts(at('2026-10-22T10:00'), 7, 3)).toEqual([
      at('2026-10-22T10:00'),
      at('2026-10-29T10:00'),
      at('2026-11-05T10:00'),
    ]);
    expect(endsAtFrom('2026-10-22', '10:00', '11:30')).toBe(
      at('2026-10-22T11:30')
    );
    expect(endsAtFrom('2026-10-22', '10:00', '')).toBeNull();
    expect(endsAtFrom('2026-10-22', '10:00', '09:00')).toBeUndefined();
    expect(timeZoneOf('Europe/Lisbon')).toBe('Europe/Lisbon');
    expect(timeZoneOf(undefined)).toBeNull();
  });

  it('gives each series its rhythm, its next session and how many sessions it had', () => {
    const series = [
      {
        id: 's2',
        name: 'vendor check-in',
        cadenceDays: null,
        startsAt: null,
        endsAt: null,
      },
      {
        id: 's1',
        name: 'Finance sync',
        cadenceDays: 7,
        startsAt: at('2026-10-15T10:00'),
        endsAt: null,
      },
    ];
    const meeting = (
      id: string,
      seriesId: string,
      status: 'planned' | 'in_progress' | 'ended' | 'cancelled',
      startsAt: string
    ) => ({ id, seriesId, status, startsAt: at(startsAt) });
    const meetings = [
      meeting('a', 's1', 'ended', '2026-10-15T10:00'),
      meeting('b', 's1', 'cancelled', '2026-10-22T10:00'),
      meeting('c', 's1', 'planned', '2026-10-29T10:00'),
      meeting('d', 's2', 'ended', '2026-10-01T10:00'),
    ];
    const overviews = seriesOverviews(series, meetings);
    expect(overviews.map((o) => o.series.id)).toEqual(['s1', 's2']);
    expect(overviews[0]).toMatchObject({
      rhythm: 'Every Thursday, 10:00',
      held: 2,
    });
    expect(overviews[0]!.next?.id).toBe('c');
    expect(overviews[0]!.sessions.map((m) => m.id)).toEqual(['c', 'b', 'a']);
    expect(overviews[1]).toMatchObject({
      rhythm: 'No fixed rhythm',
      next: null,
    });
  });
});
