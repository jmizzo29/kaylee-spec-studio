import { defineBackend } from '@aws-amplify/backend';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { auth } from './auth/resource';
import { data } from './data/resource';

const backend = defineBackend({
  auth,
  data,
});

const { cfnIdentityPool } = backend.auth.resources.cfnResources;
cfnIdentityPool.allowUnauthenticatedIdentities = false;

// New AWS accounts can cap Lambda memory at 512 MB. Amplify's CDK bucket
// deployment defaults to 1536 MB, which fails the sandbox on those accounts.
const MAX_MEMORY_MB = 512;
for (const construct of backend.stack.node.findAll()) {
  if (construct instanceof lambda.CfnFunction) {
    if (typeof construct.memorySize === 'number' && construct.memorySize > MAX_MEMORY_MB) {
      construct.memorySize = MAX_MEMORY_MB;
    }
  }
}
