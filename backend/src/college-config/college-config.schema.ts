import * as Joi from 'joi';
import { ActivityCategory } from '../activity-points/entities/activity-point-rule.entity';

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
  activity_points?: {
    minimums: { institute: number; department: number; total: number };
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
  }),
});
