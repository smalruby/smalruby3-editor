/**
 * SmalrubyBugReportStack が、カスタムドメインのレコードを smalruby.app のゾーンだけに書くこと (#2882)。
 *
 * - api.smalruby.app のゾーンは引かない・書かない（docs/hosting/README.md の段 12 で smalruby.app にまとめた）。
 * - 段 1（#2876）で親のゾーンに作った ALIAS と検証 CNAME は、同じ論理 ID のまま引き継ぐ
 *   （id を変えると同じ名前のレコードを作り直そうとして「already exists」で落ちる）。
 */
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { SmalrubyBugReportStack } from '../../lib/smalruby-bug-report-stack';

const account = '123456789012';
const region = 'ap-northeast-1';
const ENV_KEYS = [
  'API_BASE_DOMAIN',
  'ROUTE53_ZONE_NAME',
  'ROUTE53_MANAGE_VALIDATION_RECORD',
  'ROUTE53_PARENT_ZONE_NAME',
  'BUG_REPORT_CUSTOM_DOMAIN',
  'STAGE',
];

const synth = (env: Record<string, string> = {}) => {
  const saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, env);
  try {
    // Lambda の bundling（esbuild）を省く。smalruby.app のゾーンだけを用意する
    // （api.smalruby.app を引くと、ルックアップの控えが無くて落ちる）。
    const app = new cdk.App({
      context: {
        stage: 'stg',
        'aws:cdk:bundling-stacks': [],
        [`hosted-zone:account=${account}:domainName=smalruby.app:region=${region}`]: {
          Id: '/hostedzone/ZPARENT',
          Name: 'smalruby.app.',
        },
      },
    });
    const stack = new SmalrubyBugReportStack(app, 'ZoneRecordsTestStack', { env: { account, region } });
    return Template.fromStack(stack);
  } finally {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
};

describe('SmalrubyBugReportStack のゾーンのレコード', () => {
  const template = synth();

  test('ALIAS を smalruby.app のゾーンに FQDN で書く（段 1 の論理 ID のまま）', () => {
    const aliases = template.findResources('AWS::Route53::RecordSet', { Properties: { Type: 'A' } });
    expect(Object.keys(aliases)).toHaveLength(1);
    expect(Object.keys(aliases)[0]).toMatch(/^ExtraZoneRecordsApiAliasRecord/);
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'ZPARENT',
      Name: 'stg.bug-report.api.smalruby.app.',
      Type: 'A',
    });
  });

  test('検証 CNAME も段 1 の論理 ID のまま。すべて smalruby.app のゾーンにある', () => {
    const cnames = template.findResources('AWS::Route53::RecordSet', { Properties: { Type: 'CNAME' } });
    expect(Object.keys(cnames)).toHaveLength(1);
    expect(Object.keys(cnames)[0]).toMatch(/^ExtraZoneRecordsCertificateValidationRecord/);
    const records = Object.values(template.findResources('AWS::Route53::RecordSet'));
    expect(records).toHaveLength(2);
    for (const record of records) expect(record.Properties.HostedZoneId).toBe('ZPARENT');
  });

  test('証明書は smalruby.app のゾーンで検証する', () => {
    template.hasResourceProperties('AWS::CertificateManager::Certificate', {
      DomainName: 'stg.bug-report.api.smalruby.app',
      DomainValidationOptions: [
        { DomainName: 'stg.bug-report.api.smalruby.app', HostedZoneId: 'ZPARENT' },
      ],
    });
  });

  test('古い ROUTE53_PARENT_ZONE_NAME はもう読まない', () => {
    synth({ ROUTE53_PARENT_ZONE_NAME: 'example.com' }).hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'ZPARENT',
      Name: 'stg.bug-report.api.smalruby.app.',
      Type: 'A',
    });
  });

  test('ROUTE53_MANAGE_VALIDATION_RECORD=false なら検証 CNAME を書かない', () => {
    const t = synth({ ROUTE53_MANAGE_VALIDATION_RECORD: 'false' });
    expect(Object.values(t.findResources('Custom::AWS'))).toHaveLength(0);
    expect(Object.values(t.findResources('AWS::Route53::RecordSet')).map(r => r.Properties.Type)).toEqual(['A']);
  });

  test('カスタムドメインを使わなければ、どのゾーンにも書かない', () => {
    const t = synth({ BUG_REPORT_CUSTOM_DOMAIN: 'false' });
    expect(Object.values(t.findResources('AWS::Route53::RecordSet'))).toHaveLength(0);
    expect(Object.values(t.findResources('AWS::CertificateManager::Certificate'))).toHaveLength(0);
  });
});
