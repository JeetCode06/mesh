import { IsObject, ValidateBy } from 'class-validator';

/** Body for POST /recruitment/:id/apply: answers keyed by question id. */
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
