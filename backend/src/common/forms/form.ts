import { BadRequestException } from '@nestjs/common';

/**
 * Forms clubs attach to event registration and to recruitment drives.
 * A form is a list of questions; answers are a map from question id to
 * value. Both are stored as JSON, and every registration keeps a snapshot of
 * the questions it answered so later edits never change what was asked.
 */
export enum QuestionType {
  SHORT_TEXT = 'short_text',
  LONG_TEXT = 'long_text',
  SINGLE_CHOICE = 'single_choice',
  MULTIPLE_CHOICE = 'multiple_choice',
  /** An uploaded file; the answer is the file's URL from /upload. */
  FILE = 'file',
}

export interface FormQuestion {
  /** Stable key for answers, unique within the form. */
  id: string;
  label: string;
  type: QuestionType;
  required: boolean;
  /** Choices, for the two choice types. */
  options?: string[];
  help?: string;
}

export type FormAnswers = Record<string, string | string[]>;

export const FORM_LIMITS = {
  questions: 30,
  label: 200,
  help: 300,
  options: 20,
  option: 100,
  shortText: 200,
  longText: 5000,
  url: 2048,
} as const;

const isChoice = (t: QuestionType) =>
  t === QuestionType.SINGLE_CHOICE || t === QuestionType.MULTIPLE_CHOICE;

const fail = (message: string): never => {
  throw new BadRequestException(message);
};

/** Checks a form definition and returns a normalised copy. */
export function validateForm(input: unknown): FormQuestion[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) fail('The form must be a list of questions.');
  const list = input as unknown[];
  if (list.length > FORM_LIMITS.questions) {
    fail(`A form can have at most ${FORM_LIMITS.questions} questions.`);
  }
  const ids = new Set<string>();
  return list.map((raw, i) => {
    const question = cleanQuestion(raw, i + 1);
    if (ids.has(question.id)) {
      fail(`Question ${i + 1} repeats the id "${question.id}".`);
    }
    ids.add(question.id);
    return question;
  });
}

/** One question of a form, checked and trimmed. `n` counts from 1. */
function cleanQuestion(raw: unknown, n: number): FormQuestion {
  const q = (raw ?? {}) as Partial<FormQuestion>;
  const id = typeof q.id === 'string' ? q.id.trim() : '';
  if (!/^[a-z0-9_-]{1,40}$/i.test(id)) fail(`Question ${n} needs an id.`);

  const label = typeof q.label === 'string' ? q.label.trim() : '';
  if (!label) fail(`Question ${n} needs a label.`);
  if (label.length > FORM_LIMITS.label) fail(`Question ${n} is too long.`);

  if (!Object.values(QuestionType).includes(q.type as QuestionType)) {
    fail(`Question ${n} has an unknown type.`);
  }
  const type = q.type as QuestionType;
  const question: FormQuestion = {
    id,
    label,
    type,
    required: q.required === true,
  };
  if (typeof q.help === 'string' && q.help.trim()) {
    question.help = q.help.trim().slice(0, FORM_LIMITS.help);
  }
  if (isChoice(type)) question.options = cleanOptions(q.options, n);
  return question;
}

function cleanOptions(raw: unknown, n: number): string[] {
  const options = Array.isArray(raw)
    ? raw
        .filter((o): o is string => typeof o === 'string')
        .map((o) => o.trim())
        .filter(Boolean)
    : [];
  if (options.length < 2) fail(`Question ${n} needs at least two choices.`);
  if (options.length > FORM_LIMITS.options) {
    fail(`Question ${n} has too many choices.`);
  }
  if (options.some((o) => o.length > FORM_LIMITS.option)) {
    fail(`A choice in question ${n} is too long.`);
  }
  if (new Set(options).size !== options.length) {
    fail(`Question ${n} repeats a choice.`);
  }
  return options;
}

/**
 * Checks answers against a form and returns only the answered questions,
 * trimmed. Unknown keys are dropped.
 */
export function validateAnswers(
  form: FormQuestion[],
  input: unknown,
): FormAnswers {
  const answers = (input ?? {}) as Record<string, unknown>;
  if (typeof answers !== 'object' || Array.isArray(answers)) {
    fail('Answers must be an object.');
  }
  const clean: FormAnswers = {};
  for (const q of form) {
    const value = answers[q.id];
    if (isBlank(value)) {
      if (q.required) fail(`"${q.label}" is required.`);
      continue;
    }
    clean[q.id] = cleanAnswer(q, value);
  }
  return clean;
}

function isBlank(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  );
}

/** One answer, checked against its question's type. */
function cleanAnswer(q: FormQuestion, value: unknown): string | string[] {
  switch (q.type) {
    case QuestionType.SHORT_TEXT:
    case QuestionType.LONG_TEXT: {
      if (typeof value !== 'string') fail(`"${q.label}" must be text.`);
      const text = (value as string).trim();
      const max =
        q.type === QuestionType.SHORT_TEXT
          ? FORM_LIMITS.shortText
          : FORM_LIMITS.longText;
      if (text.length > max) {
        fail(`"${q.label}" must be at most ${max} characters.`);
      }
      return text;
    }
    case QuestionType.SINGLE_CHOICE:
      if (typeof value !== 'string' || !q.options?.includes(value)) {
        fail(`Pick one of the choices for "${q.label}".`);
      }
      return value as string;
    case QuestionType.MULTIPLE_CHOICE: {
      const picked = Array.isArray(value) ? value : [value];
      const valid = picked.every(
        (v) => typeof v === 'string' && q.options?.includes(v),
      );
      if (!valid || new Set(picked).size !== picked.length) {
        fail(`Pick from the choices for "${q.label}".`);
      }
      return picked as string[];
    }
    case QuestionType.FILE:
      if (
        typeof value !== 'string' ||
        !/^https?:\/\//.test(value) ||
        value.length > FORM_LIMITS.url
      ) {
        fail(`Upload a file for "${q.label}".`);
      }
      return value as string;
  }
}
