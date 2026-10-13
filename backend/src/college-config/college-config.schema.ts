import * as Joi from 'joi';
import { ActivityCategory } from '../activity-points/entities/activity-point-rule.entity';
import { KitItem, validateKitItems } from '../paperwork/paperwork-kit';

export interface ActivityPointRuleConfig {
  activity_type: string;
  label: string;
  category: ActivityCategory;
  points: number;
  max_points?: number;
  description?: string;
}

export interface CollegeConfig {
  name: string;
  short_name: string;
  location?: string;
  timezone: string;
  email_domains: string[];
  roll_number_pattern?: string;
  branding: {
    primary_color?: string;
    email_from_name?: string;
    logo_url?: string;
  };
  programmes: Record<string, string>;
  departments: Record<string, string>;
  event_categories: string[];
  venues: Array<{
    building: string;
    rooms: Array<{ name: string; capacity?: number }>;
  }>;
  /** Starter paperwork kits every club can apply to its events. */
  paperwork_kits: Array<{
    name: string;
    description?: string;
    items: KitItem[];
  }>;
  activity_points?: {
    minimums: { institute: number; department: number; total: number };
    /** Heading of the report students take to their advisor. */
    report_title: string;
    /** Rule credited once per event a student is checked in at. */
    attendance_rule?: string;
    /** Rules used when a student confirms a semester of club membership. */
    membership_rules?: { member?: string; office_bearer?: string };
    rules: ActivityPointRuleConfig[];
  };
}

const code = Joi.string().pattern(/^[A-Za-z0-9]{1,8}$/);

const validRegex = (value: string, helpers: Joi.CustomHelpers) => {
  try {
    new RegExp(value, 'i');
    return value;
  } catch {
    return helpers.error('any.invalid');
  }
};

/** A string that must name a rule defined under activity_points.rules. */
const ruleRef = (depth: number) =>
  Joi.string().custom((value: string, helpers) => {
    const section = helpers.state.ancestors[depth] as {
      rules?: { activity_type: string }[];
    };
    return (section.rules ?? []).some((r) => r.activity_type === value)
      ? value
      : helpers.error('any.invalid');
  });

const kitItems = (value: unknown, helpers: Joi.CustomHelpers) => {
  try {
    return validateKitItems(value);
  } catch (err) {
    return helpers.message({ custom: (err as Error).message });
  }
};

const validTimezone = (value: string, helpers: Joi.CustomHelpers) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return value;
  } catch {
    return helpers.error('any.invalid');
  }
};

export const collegeConfigSchema = Joi.object<CollegeConfig>({
  name: Joi.string().trim().min(2).required(),
  short_name: Joi.string().trim().min(1).max(20).required(),
  location: Joi.string().trim(),
  timezone: Joi.string().custom(validTimezone).default('UTC'),
  email_domains: Joi.array()
    .items(Joi.string().hostname().lowercase())
    .min(1)
    .unique()
    .required(),
  roll_number_pattern: Joi.string().custom(validRegex),
  branding: Joi.object({
    primary_color: Joi.string().pattern(/^#[0-9a-fA-F]{6}$/),
    email_from_name: Joi.string().max(100),
    logo_url: Joi.string().uri(),
  }).default({}),
  programmes: Joi.object().pattern(code, Joi.string()).default({}),
  departments: Joi.object().pattern(code, Joi.string()).default({}),
  venues: Joi.array()
    .items(
      Joi.object({
        building: Joi.string().trim().min(1).max(100).required(),
        rooms: Joi.array()
          .items(
            Joi.object({
              name: Joi.string().trim().min(1).max(100).required(),
              capacity: Joi.number().integer().min(1),
            }),
          )
          .unique('name')
          .min(1)
          .required(),
      }),
    )
    .unique('building')
    .default([]),
  event_categories: Joi.array()
    .items(Joi.string().trim().min(1).max(50))
    .unique((a: string, b: string) => a.toLowerCase() === b.toLowerCase())
    .default([]),
  paperwork_kits: Joi.array()
    .items(
      Joi.object({
        name: Joi.string().trim().min(1).max(120).required(),
        description: Joi.string().trim().max(500),
        items: Joi.array().min(1).custom(kitItems).required(),
      }),
    )
    .unique('name')
    .default([]),
  activity_points: Joi.object({
    minimums: Joi.object({
      institute: Joi.number().integer().min(0).required(),
      department: Joi.number().integer().min(0).required(),
      total: Joi.number().integer().min(0).required(),
    }).required(),
    rules: Joi.array()
      .items(
        Joi.object({
          activity_type: Joi.string()
            .pattern(/^[a-z][a-z0-9_]*$/)
            .max(64)
            .required(),
          label: Joi.string().max(200).required(),
          category: Joi.string()
            .valid(...Object.values(ActivityCategory))
            .required(),
          points: Joi.number().integer().min(0).required(),
          max_points: Joi.number().integer().min(0),
          description: Joi.string().max(500),
        }),
      )
      .unique('activity_type')
      .default([]),
    report_title: Joi.string().max(120).default('Activity Points Record'),
    attendance_rule: ruleRef(0),
    membership_rules: Joi.object({
      member: ruleRef(1),
      office_bearer: ruleRef(1),
    }),
  }),
});
