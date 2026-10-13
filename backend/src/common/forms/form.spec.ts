import { BadRequestException } from '@nestjs/common';
import {
  FormQuestion,
  QuestionType,
  validateAnswers,
  validateForm,
} from './form';

const form: FormQuestion[] = validateForm([
  { id: 'why', label: 'Why join?', type: 'long_text', required: true },
  {
    id: 'year',
    label: 'Year',
    type: 'single_choice',
    required: true,
    options: ['1', '2', '3'],
  },
  {
    id: 'skills',
    label: 'Skills',
    type: 'multiple_choice',
    required: false,
    options: ['Design', 'Code'],
  },
  { id: 'cv', label: 'CV', type: 'file', required: false },
]);

describe('validateForm', () => {
  it('normalises a valid form', () => {
    expect(form.map((q) => q.type)).toEqual([
      QuestionType.LONG_TEXT,
      QuestionType.SINGLE_CHOICE,
      QuestionType.MULTIPLE_CHOICE,
      QuestionType.FILE,
    ]);
    expect(form[2].required).toBe(false);
  });

  it('treats no form as an empty form', () => {
    expect(validateForm(undefined)).toEqual([]);
  });

  it.each([
    [
      'repeated ids',
      [
        { id: 'a', label: 'A', type: 'short_text' },
        { id: 'a', label: 'B', type: 'short_text' },
      ],
    ],
    ['missing label', [{ id: 'a', label: ' ', type: 'short_text' }]],
    ['unknown type', [{ id: 'a', label: 'A', type: 'date' }]],
    [
      'one choice',
      [{ id: 'a', label: 'A', type: 'single_choice', options: ['x'] }],
    ],
    [
      'repeated choice',
      [{ id: 'a', label: 'A', type: 'single_choice', options: ['x', 'x'] }],
    ],
    [
      'too many questions',
      Array.from({ length: 31 }, (_, i) => ({
        id: `q${i}`,
        label: 'Q',
        type: 'short_text',
      })),
    ],
    ['not a list', { id: 'a' }],
  ])('rejects %s', (_label, input) => {
    expect(() => validateForm(input)).toThrow(BadRequestException);
  });
});

describe('validateAnswers', () => {
  it('keeps valid answers, trimmed, and drops unknown keys', () => {
    expect(
      validateAnswers(form, {
        why: '  I like robots  ',
        year: '2',
        skills: ['Code'],
        extra: 'ignored',
      }),
    ).toEqual({ why: 'I like robots', year: '2', skills: ['Code'] });
  });

  it.each([
    ['a missing required answer', { year: '1' }],
    ['a choice that is not offered', { why: 'x', year: '9' }],
    [
      'a repeated multiple choice',
      { why: 'x', year: '1', skills: ['Code', 'Code'] },
    ],
    ['a file that is not a link', { why: 'x', year: '1', cv: 'resume.pdf' }],
    ['text that is not text', { why: 42, year: '1' }],
  ])('rejects %s', (_label, answers) => {
    expect(() => validateAnswers(form, answers)).toThrow(BadRequestException);
  });

  it('accepts a single value for a multiple choice question', () => {
    expect(
      validateAnswers(form, { why: 'x', year: '1', skills: 'Design' }).skills,
    ).toEqual(['Design']);
  });
});
