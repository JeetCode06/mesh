import { BadRequestException } from '@nestjs/common';
import { validateKitItems, validateLetter } from './paperwork-kit';
import {
  buildLetterContext,
  renderLetterPdf,
  renderLetterText,
} from './paperwork-letter';

describe('validateKitItems', () => {
  it('normalises items and fills defaults', () => {
    expect(
      validateKitItems([{ title: ' Permission ', signer: ' HOD ' }]),
    ).toEqual([
      { title: 'Permission', signer: 'HOD', mandatory: true, lead_days: 3 },
    ]);
  });

  it('keeps optional items optional', () => {
    const [item] = validateKitItems([
      { title: 'A', signer: 'B', mandatory: false, lead_days: 0 },
    ]);
    expect(item).toMatchObject({ mandatory: false, lead_days: 0 });
  });

  it.each([
    [[{ signer: 'HOD' }], 'needs a title'],
    [[{ title: 'X' }], 'who signs it'],
    [[{ title: 'X', signer: 'Y', lead_days: -1 }], 'whole number'],
    [[{ title: 'X', signer: 'Y', lead_days: 2.5 }], 'whole number'],
    ['nope', 'must be a list'],
  ])('refuses %j', (input, message) => {
    expect(() => validateKitItems(input)).toThrow(message);
  });

  it('refuses letters that do not compile', () => {
    expect(() =>
      validateKitItems([{ title: 'X', signer: 'Y', letter: 'Hi {{#if}}' }]),
    ).toThrow(BadRequestException);
  });

  it('refuses unknown helpers in letters', () => {
    expect(() => validateLetter('{{shout club.name}}')).toThrow(
      'has a mistake',
    );
  });
});

describe('letters', () => {
  const ctx = buildLetterContext({
    college: {
      name: 'Example Institute',
      short_name: 'EI',
      timezone: 'Asia/Kolkata',
    },
    club: { name: 'Robotics Club' },
    event: {
      title: 'Line Follower Challenge',
      description: 'Build a robot & race it.',
      start_time: new Date('2026-11-20T04:30:00Z'),
      end_time: new Date('2026-11-20T10:30:00Z'),
      venue: 'Main Hall',
      is_online: false,
      capacity: 0,
      registered_count: 42,
      contacts: [{ name: 'Asha', phone: '+91 98765 43210' }, { name: 'Ravi' }],
    },
    signer: 'Faculty in-charge',
    sender: {
      name: 'Asha',
      email: 'asha@example.edu',
      phone: null,
      position: 'Secretary',
    },
    now: new Date('2026-11-01T06:00:00Z'),
  });

  it('formats dates and times in the college time zone', () => {
    expect(ctx.event.date).toBe('20 November 2026');
    expect(ctx.event.start_time).toMatch(/^10:00\s?am$/i);
    expect(ctx.today).toBe('1 November 2026');
  });

  it('falls back to registrations when there is no seat limit', () => {
    expect(ctx.event.expected_attendance).toBe('42');
  });

  it('fills a template without escaping and tidies blank lines', () => {
    const text = renderLetterText(
      'To the {{signer}},\n\n\n\n{{club.name}} will run "{{event.title}}": {{event.description}}\n{{#each organisers}}- {{name}}{{#if phone}} ({{phone}}){{/if}}\n{{/each}}',
      ctx,
    );
    expect(text).toContain('To the Faculty in-charge,\n\nRobotics Club');
    expect(text).toContain('Build a robot & race it.');
    expect(text).toContain('- Asha (+91 98765 43210)\n- Ravi');
  });

  it('cannot reach object internals from a template', () => {
    expect(renderLetterText('[{{constructor.name}}]', ctx)).toBe('[]');
  });

  it('renders a PDF', async () => {
    const pdf = await renderLetterPdf({
      text: 'Hello',
      today: ctx.today,
      signer: 'HOD',
      title: 'T',
      footer: 'F',
    });
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    // One page: the footer must not spill onto a second.
    expect(/\/Count (\d+)/.exec(pdf.toString('latin1'))?.[1]).toBe('1');
  });
});
