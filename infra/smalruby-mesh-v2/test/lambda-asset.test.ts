/**
 * Ruby の Lambda の資産（`lambda/`）に、infra/shared のテストのコピー（`lambda/tests`）を入れないこと。
 *
 * 入れると資産のハッシュが変わり、共有のテストを直すたびにメッシュの Lambda が出し直される (#2877)。
 */
import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib/core';
import { Template } from 'aws-cdk-lib/assertions';
import { MeshV2Stack } from '../lib/mesh-v2-stack';

const ENV_KEYS = ['API_BASE_DOMAIN', 'ROUTE53_ZONE_NAME', 'ROUTE53_MANAGE_VALIDATION_RECORD', 'APPSYNC_CUSTOM_DOMAIN', 'STAGE'];

describe('MeshV2Stack の Ruby の Lambda の資産', () => {
  test('lambda/tests を含めず、Ruby のコードだけを入れる', () => {
    const saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
    for (const k of ENV_KEYS) delete process.env[k];
    process.env.APPSYNC_CUSTOM_DOMAIN = 'false';
    try {
      const app = new cdk.App();
      const stack = new MeshV2Stack(app, 'MeshV2Stack-stg', {
        env: { account: '123456789012', region: 'ap-northeast-1' },
      });
      const template = Template.fromStack(stack);
      const assembly = app.synth();

      const rubyFunctions = Object.values(template.findResources('AWS::Lambda::Function')).filter(r =>
        String(r.Properties.Runtime).startsWith('ruby'),
      );
      expect(rubyFunctions).toHaveLength(1);
      const s3Key: string = rubyFunctions[0].Properties.Code.S3Key;
      const assetDir = path.join(assembly.directory, `asset.${s3Key.replace(/\.zip$/, '')}`);

      const entries = fs.readdirSync(assetDir);
      expect(entries).toContain('handlers');
      expect(entries).not.toContain('tests');
    } finally {
      for (const k of ENV_KEYS) {
        if (saved[k] === undefined) delete process.env[k];
        else process.env[k] = saved[k];
      }
    }
  });
});
