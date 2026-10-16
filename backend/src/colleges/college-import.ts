import { parse } from 'yaml';
import { CollegeConfig, collegeConfigSchema } from './college-config.schema';

/** Thrown when a college config file is missing or invalid. */
export class CollegeConfigError extends Error {}

/**
 * Parses and validates a college config document (config/college.*.yaml).
 * Kept apart from the service so it can be tested without a database.
 */
export function parseCollegeConfig(source: string): CollegeConfig {
  let raw: unknown;
  try {
    raw = parse(source);
  } catch (err) {
    throw new CollegeConfigError(
      `College config is not valid YAML: ${(err as Error).message}`,
    );
  }
  const { value, error } = collegeConfigSchema.validate(raw, {
    abortEarly: false,
    convert: true,
  });
  if (error) {
    const problems = error.details.map((d) => `  - ${d.message}`).join('\n');
    throw new CollegeConfigError(`College config is invalid:\n${problems}`);
  }
  return value;
}
