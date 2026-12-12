/**
 * 提出のバケットの保存期間（issue #3280）。
 *
 * - 控え（ddb-archive/）は、置いた日（= 行が消えた日）から 90 日で消す。
 * - 期限切れの印（タグ）の付いた作品のファイルは、印を付けた日（= 行が消えた日）から 90 日で消す。
 * - これまでの、置いた日から ARCHIVE_RETENTION_DAYS（455 日）の規則は、上限として残す。
 * - archiver は、課題の行の INSERT（復元）も受け取る。ファイルを置き直すので読む権限も持つ。
 */
import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { ClassroomStack } from '../../lib/classroom-stack';

const ENV_KEYS = ['CLASSROOM_CUSTOM_DOMAIN', 'STAGE', 'AFTER_EXPIRY_RETENTION_DAYS', 'ARCHIVE_RETENTION_DAYS', 'CLASSROOM_TTL_DAYS'];

const synth = (env: Record<string, string> = {}) => {
  const saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, { CLASSROOM_CUSTOM_DOMAIN: 'false', ...env });
  try {
    const app = new cdk.App({ context: { stage: 'stg', 'aws:cdk:bundling-stacks': [] } });
    const stack = new ClassroomStack(app, 'RetentionTestStack', {
      env: { account: '123456789012', region: 'ap-northeast-1' },
    });
    return Template.fromStack(stack);
  } finally {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
};

describe('ClassroomStack の保存期間 (issue #3280)', () => {
  const template = synth();

  test('提出のバケットに、控えと期限切れのファイルの 90 日の規則がある（455 日の規則も残す）', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      BucketName: 'smalruby-classroom-submissions-stg',
      LifecycleConfiguration: {
        Rules: Match.arrayWith([
          Match.objectLike({ ExpirationInDays: 455, Status: 'Enabled' }),
          Match.objectLike({ ExpirationInDays: 90, Prefix: 'ddb-archive/', Status: 'Enabled' }),
          Match.objectLike({
            ExpirationInDays: 90,
            Status: 'Enabled',
            TagFilters: [{ Key: 'classroom-retention', Value: 'expired' }],
          }),
        ]),
      },
    });
  });

  test('AFTER_EXPIRY_RETENTION_DAYS で日数を変えられる', () => {
    const t = synth({ AFTER_EXPIRY_RETENTION_DAYS: '30' });
    t.hasResourceProperties('AWS::S3::Bucket', {
      BucketName: 'smalruby-classroom-submissions-stg',
      LifecycleConfiguration: {
        Rules: Match.arrayWith([Match.objectLike({ ExpirationInDays: 30, Prefix: 'ddb-archive/' })]),
      },
    });
  });

  test('AFTER_EXPIRY_RETENTION_DAYS が正の整数でなければ落とす', () => {
    expect(() => synth({ AFTER_EXPIRY_RETENTION_DAYS: '0' })).toThrow();
  });

  test('Classrooms の archiver は REMOVE と INSERT を受け取る。ほかの表は REMOVE だけ', () => {
    const mappings = template.findResources('AWS::Lambda::EventSourceMapping');
    const patterns = Object.values(mappings).map(
      m => (m as { Properties: { FilterCriteria: { Filters: { Pattern: string }[] } } })
        .Properties.FilterCriteria.Filters.map(f => JSON.parse(f.Pattern).eventName[0]).sort().join(','),
    );
    expect(patterns.filter(p => p === 'INSERT,REMOVE')).toHaveLength(1);
    expect(patterns.filter(p => p === 'REMOVE')).toHaveLength(4);
  });

  test('archiver は提出のバケットを読める（ファイルを置き直すため）', () => {
    const policies = template.findResources('AWS::IAM::Policy');
    const archiverPolicy = Object.entries(policies).find(([id]) => id.startsWith('ClassroomArchiverServiceRoleDefaultPolicy'));
    expect(archiverPolicy).toBeDefined();
    const statements = JSON.stringify(archiverPolicy![1]);
    expect(statements).toContain('s3:GetObject*');
    expect(statements).toContain('s3:List*');
    expect(statements).toContain('s3:PutObjectTagging');
  });
});
