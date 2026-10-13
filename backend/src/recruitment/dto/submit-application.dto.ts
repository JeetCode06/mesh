import { IsObject, ValidateBy } from 'class-validator';

/**
 * Body for POST /recruitment/:id/apply.
 *
 * answers is a flat key-value map where each key is the form field name
 * defined in the period's application_form array, and each value is the
 * applicant's response (string, boolean, number — whatever the field type
 * requires).
 *
 * Example:
 *   {
 *     "Why do you want to join?": "I love competitive programming.",
 *     "Relevant experience": "Won ICPC regional 2024.",
 *     "Available weekends": true
 *   }
 *
 * Pass an empty object {} for periods with no form fields.
 */
export class SubmitApplicationDto {
  @IsObject()
  @ValidateBy({
    name: 'isAnswersWithinBounds',
    validator: (value: Record<string, unknown>) => {
      if (!value || typeof value !== 'object') return false;
      // Max 100 fields per application to prevent DOS
      if (Object.keys(value).length > 100) return false;
      // Max total size check to prevent memory issues
      const json = JSON.stringify(value);
      return json.length <= 50000; // 50KB max
    },
  })
  answers: Record<string, unknown>;
}
