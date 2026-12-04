// T39/T40: OpenAPI description of the health endpoints.
// Merged into the main spec by openapi.js.

const err = (description, example) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
      example: { message: example },
    },
  },
});
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (description, schema) => ({
  description,
  content: { 'application/json': { schema } },
});
const auth = [{ bearerAuth: [] }];
const R401 = err('Missing, invalid or expired token', 'Authentication required');
const petIdParam = {
  name: 'petId',
  in: 'path',
  required: true,
  description: 'ID of a pet that belongs to the logged-in user',
  schema: { type: 'integer', minimum: 1, example: 4 },
};
const R400Pet = err('Pet ID is not a positive integer', 'Invalid pet ID');
const R404Pet = err(
  "Pet does not exist, is deleted, or belongs to another user",
  'Pet not found'
);

const tags = [
  {
    name: 'Health',
    description: 'Weight change alert, health summary and a printable health record (PDF)',
  },
];

const paths = {
  '/api/pets/{petId}/weight-trend': {
    get: {
      tags: ['Health'],
      summary: 'Has the weight changed a lot since the last weighing?',
      description: [
        'Compares the two most recent weight records (rule R9).',
        '- `NOT_ENOUGH_DATA`: fewer than two records (`reason` = `NO_RECORDS` or `ONE_RECORD`), or the two records are more than 60 days apart (`FAR_APART`).',
        '- `STABLE`: the change is smaller than the threshold.',
        '- `CHANGED`: the change is at least `threshold` percent. `severity` is `NOTICE`, or `WARNING` from twice the threshold.',
        'Alert decisions use the unrounded percentage; change_percent is rounded to one decimal for display only.',
        '- `GROWING`: a pet younger than 12 months that gained weight (normal growth, no alert). Weight loss in a young pet is still `CHANGED`.',
        '',
        'This is only a hint to talk to a vet, not a diagnosis.',
      ].join('\n'),
      security: auth,
      parameters: [
        petIdParam,
        {
          name: 'threshold',
          in: 'query',
          required: false,
          description: 'Alert threshold in percent (1 to 100), default 10',
          schema: { type: 'number', minimum: 1, maximum: 100, example: 10 },
        },
      ],
      responses: {
        200: json('Weight trend', ref('WeightTrend')),
        400: err('Invalid pet ID or threshold', 'threshold must be a number from 1 to 100 (percent)'),
        401: R401,
        404: R404Pet,
      },
    },
  },
  '/api/pets/{petId}/health-summary': {
    get: {
      tags: ['Health'],
      summary: 'Health overview of one pet',
      description: [
        'One call for a pet detail page: latest weight and trend, vaccinations (counts, the next one due and the full list),',
        'last vet visit, follow-up visit and an `attention` list sorted from most to least urgent.',
        '',
        'Attention types: `VACCINATION_OVERDUE` and `FOLLOW_UP_OVERDUE` (HIGH), `VACCINATION_DUE_SOON` and `FOLLOW_UP_DUE_SOON` (MEDIUM),',
        '`WEIGHT_CHANGED` (HIGH for a warning, LOW for a notice; only while the latest weighing is at most 60 days old).',
        'The "due soon" window is the `remind_before_days` of the user profile.',
      ].join('\n'),
      security: auth,
      parameters: [petIdParam],
      responses: {
        200: json('Health summary', ref('HealthSummary')),
        400: R400Pet,
        401: R401,
        404: R404Pet,
      },
    },
  },
  '/api/pets/{petId}/health-report.pdf': {
    get: {
      tags: ['Health'],
      summary: 'Printable health record of a pet (PDF)',
      description: [
        'A PDF to take to the vet or leave with a pet sitter: attention list, weight history (latest 60),',
        'vaccinations and vet visits (up to 200 rows each). Costs are not printed. Long notes are shortened.',
        '',
        'The request needs the `Authorization` header, so a plain link or `<a href>` does not work.',
        'The frontend should call it with `fetch`, read the response as a blob and save it.',
        'Swagger UI cannot preview a PDF, use the download link in the response.',
      ].join('\n'),
      security: auth,
      parameters: [petIdParam],
      responses: {
        200: {
          description: 'The PDF file (`Content-Disposition: attachment`)',
          content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
        },
        400: R400Pet,
        401: R401,
        404: R404Pet,
      },
    },
  },
};

const attentionItem = {
  type: 'object',
  properties: {
    type: {
      type: 'string',
      enum: [
        'VACCINATION_OVERDUE', 'VACCINATION_DUE_SOON',
        'FOLLOW_UP_OVERDUE', 'FOLLOW_UP_DUE_SOON', 'WEIGHT_CHANGED',
      ],
    },
    severity: { type: 'string', enum: ['HIGH', 'MEDIUM', 'LOW'] },
    message: { type: 'string', example: 'Rabies was due on 2026-11-10' },
    date: { type: 'string', format: 'date' },
  },
};

const weightPoint = {
  type: 'object',
  nullable: true,
  properties: {
    weight_kg: { type: 'number', example: 8.5 },
    measured_date: { type: 'string', format: 'date' },
  },
};

const schemas = {
  WeightTrend: {
    type: 'object',
    properties: {
      status: { type: 'string', enum: ['NOT_ENOUGH_DATA', 'STABLE', 'CHANGED', 'GROWING'] },
      reason: {
        type: 'string',
        nullable: true,
        enum: ['NO_RECORDS', 'ONE_RECORD', 'FAR_APART', null],
        description: 'Only set when status is NOT_ENOUGH_DATA',
      },
      severity: { type: 'string', nullable: true, enum: ['NOTICE', 'WARNING', null] },
      direction: { type: 'string', nullable: true, enum: ['UP', 'DOWN', 'NONE', null] },
      threshold_percent: { type: 'number', example: 10 },
      change_kg: { type: 'number', nullable: true, example: -1.5 },
      change_percent: { type: 'number', nullable: true, example: -15 },
      gap_days: { type: 'integer', nullable: true, example: 7 },
      latest: weightPoint,
      previous: weightPoint,
    },
  },
  HealthSummary: {
    type: 'object',
    properties: {
      today: { type: 'string', format: 'date' },
      remind_before_days: { type: 'integer', example: 7 },
      pet: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 4 },
          name: { type: 'string', example: 'Milo' },
          species: { type: 'string', example: 'Dog' },
          breed: { type: 'string', nullable: true },
          gender: { type: 'string', enum: ['MALE', 'FEMALE', 'UNKNOWN'] },
          birth_date: { type: 'string', format: 'date', nullable: true },
          avatar_url: { type: 'string', nullable: true },
          age_months: { type: 'integer', nullable: true, example: 34 },
        },
      },
      weight: {
        type: 'object',
        properties: {
          latest: {
            type: 'object',
            nullable: true,
            properties: {
              weight_kg: { type: 'number', example: 8.5 },
              measured_date: { type: 'string', format: 'date' },
              days_since: { type: 'integer', example: 1 },
            },
          },
          trend: ref('WeightTrend'),
        },
      },
      vaccinations: {
        type: 'object',
        properties: {
          summary: {
            type: 'object',
            properties: {
              overdue: { type: 'integer' }, due_soon: { type: 'integer' },
              later: { type: 'integer' }, total: { type: 'integer' },
            },
          },
          next_due: { ...ref('ReminderItem'), nullable: true },
          items: { type: 'array', items: ref('ReminderItem') },
        },
      },
      vet: {
        type: 'object',
        properties: {
          last_visit: {
            type: 'object',
            nullable: true,
            properties: {
              id: { type: 'integer' },
              visit_date: { type: 'string', format: 'date' },
              clinic: { type: 'string', nullable: true },
              reason: { type: 'string', nullable: true },
              diagnosis: { type: 'string', nullable: true },
              next_visit_date: { type: 'string', format: 'date', nullable: true },
            },
          },
          follow_up: { ...ref('FollowUpItem'), nullable: true },
        },
      },
      attention: { type: 'array', items: attentionItem },
      needs_attention: { type: 'boolean' },
      disclaimer: { type: 'string' },
    },
  },
};

module.exports = { tags, paths, schemas };
