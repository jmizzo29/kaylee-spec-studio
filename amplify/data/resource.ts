import { type ClientSchema, a, defineData } from '@aws-amplify/backend';

const schema = a.schema({
  SpecContract: a
    .model({
      title: a.string().required(),
      kleSource: a.string().required(),
      specCard: a.string().required(),
      checkReport: a.string().required(),
      status: a.enum(['draft', 'checked', 'approved']),
      approver: a.string(),
      approvedAt: a.datetime(),
      starterId: a.string(),
      verificationRuns: a.hasMany('VerificationRun', 'specContractId'),
    })
    .authorization((allow) => [allow.owner()]),

  VerificationRun: a
    .model({
      specContractId: a.id().required(),
      specContract: a.belongsTo('SpecContract', 'specContractId'),
      targetUrl: a.string().required(),
      passed: a.boolean().required(),
      passedCount: a.integer().required(),
      failedCount: a.integer().required(),
      skippedCount: a.integer().required(),
      summary: a.string().required(),
      results: a.json().required(),
      ranAt: a.datetime().required(),
    })
    .authorization((allow) => [allow.owner()]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
