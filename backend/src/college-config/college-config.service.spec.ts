import { readFileSync } from 'fs';
import { join } from 'path';
import {
  CollegeConfigError,
  parseCollegeConfig,
} from './college-config.service';

const configDir = join(__dirname, '..', '..', '..', 'config');
const read = (name: string) => readFileSync(join(configDir, name), 'utf8');

const minimal = `
name: Test College
short_name: TC
email_domains: [test.edu]
`;

describe('parseCollegeConfig', () => {
  it.each(['college.example.yaml', 'college.nitc.yaml'])(
    'accepts the shipped %s',
    (file) => {
      const config = parseCollegeConfig(read(file));
      expect(config.email_domains.length).toBeGreaterThan(0);
      if (config.roll_number_pattern) {
        expect(() => new RegExp(config.roll_number_pattern!)).not.toThrow();
      }
    },
  );

  it('fills defaults for optional sections', () => {
    const config = parseCollegeConfig(minimal);
    expect(config.timezone).toBe('UTC');
    expect(config.programmes).toEqual({});
    expect(config.departments).toEqual({});
    expect(config.branding).toEqual({});
    expect(config.activity_points).toBeUndefined();
  });

  it('lower-cases email domains', () => {
    const config = parseCollegeConfig(minimal.replace('test.edu', 'Test.EDU'));
    expect(config.email_domains).toEqual(['test.edu']);
  });

  it.each([
    ['missing domains', 'name: X College\nshort_name: X\n'],
    ['bad regex', minimal + "roll_number_pattern: '(unclosed'\n"],
    ['bad timezone', minimal + 'timezone: Mars/Olympus\n'],
    ['bad colour', minimal + 'branding: { primary_color: orange }\n'],
    [
      'duplicate rule types',
      minimal +
        `activity_points:
  minimums: { institute: 1, department: 1, total: 2 }
  rules:
    - { activity_type: a, label: A, category: INSTITUTE, points: 1 }
    - { activity_type: a, label: B, category: INSTITUTE, points: 1 }
`,
    ],
    [
      'attendance rule that is not a rule',
      minimal +
        `activity_points:
  minimums: { institute: 1, department: 1, total: 2 }
  attendance_rule: missing
  rules:
    - { activity_type: a, label: A, category: INSTITUTE, points: 1 }
`,
    ],
    [
      'membership rule that is not a rule',
      minimal +
        `activity_points:
  minimums: { institute: 1, department: 1, total: 2 }
  membership_rules: { member: missing }
  rules:
    - { activity_type: a, label: A, category: INSTITUTE, points: 1 }
`,
    ],
    [
      'duplicate event categories',
      minimal + 'event_categories: [Sports, sports]\n',
    ],
    [
      'unknown rule category',
      minimal +
        `activity_points:
  minimums: { institute: 1, department: 1, total: 2 }
  rules:
    - { activity_type: a, label: A, category: CAMPUS, points: 1 }
`,
    ],
  ])('rejects %s', (_label, source) => {
    expect(() => parseCollegeConfig(source)).toThrow(CollegeConfigError);
  });

  it('names every problem at once', () => {
    let message = '';
    try {
      parseCollegeConfig('name: X\nemail_domains: []\ntimezone: Nowhere\n');
    } catch (err) {
      message = (err as Error).message;
    }
    for (const field of ['short_name', 'email_domains', 'timezone']) {
      expect(message).toContain(`"${field}"`);
    }
  });

  it('reports YAML syntax errors', () => {
    expect(() => parseCollegeConfig('name: [unclosed')).toThrow(
      /not valid YAML/,
    );
  });
});
