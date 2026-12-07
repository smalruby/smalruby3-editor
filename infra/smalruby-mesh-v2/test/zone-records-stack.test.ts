/**
 * mesh-v2 が、カスタムドメインのレコードを smalruby.app のゾーンだけに書くこと (#2882)。
 *
 * - api.smalruby.app のゾーンにはレコードを書かない（段 12 で smalruby.app にまとめた）。
 * - 証明書だけは、作ったときのゾーン（api.smalruby.app）で検証したまま変えない。カスタムリソースの
 *   HostedZoneId が変わると新しい証明書になり、AppSync の DomainName が置き換えになって落ちる。
 * - 段 1（#2877）で親のゾーンに作った ALIAS と検証 CNAME は、同じ論理 ID のまま引き継ぐ
 *   （id を変えると同じ名前のレコードを作り直そうとして「already exists」で落ちる）。
 * - AppSync の証明書は us-east-1 にあるので、検証 CNAME を読む DescribeCertificate も us-east-1 で呼ぶ。
 */
import * as cdk from 'aws-cdk-lib/core';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { MeshV2Stack } from '../lib/mesh-v2-stack';

const account = '123456789012';
const region = 'ap-northeast-1';

const ENV_KEYS = [
  'API_BASE_DOMAIN',
  'ROUTE53_ZONE_NAME',
  'ROUTE53_MANAGE_VALIDATION_RECORD',
  'ROUTE53_PARENT_ZONE_NAME',
  'APPSYNC_CUSTOM_DOMAIN',
  'STAGE',
];

const synth = (env: Record<string, string> = {}, stage = 'stg') => {
  const saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, env);
  try {
    // レコードは smalruby.app、証明書の検証は api.smalruby.app（cdk.context.json の控えと同じ形）。
    const app = new cdk.App({
      context: {
        stage,
        [`hosted-zone:account=${account}:domainName=smalruby.app:region=${region}`]: {
          Id: '/hostedzone/ZPARENT',
          Name: 'smalruby.app.',
        },
        [`hosted-zone:account=${account}:domainName=api.smalruby.app:region=${region}`]: {
          Id: '/hostedzone/ZCHILD',
          Name: 'api.smalruby.app.',
        },
      },
    });
    const stack = new MeshV2Stack(app, `MeshV2Stack-${stage}`, { env: { account, region } });
    return Template.fromStack(stack);
  } finally {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
};

describe('MeshV2Stack のゾーンのレコード', () => {
  test('ALIAS を smalruby.app のゾーンに FQDN で書く（段 1 の論理 ID のまま）', () => {
    const template = synth();
    const aliases = template.findResources('AWS::Route53::RecordSet', {
      Properties: { Type: 'A' },
    });
    expect(Object.keys(aliases)).toHaveLength(1);
    expect(Object.keys(aliases)[0]).toMatch(/^ExtraZoneRecordsApiAliasRecord/);
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'ZPARENT',
      Name: 'stg.graphql.api.smalruby.app.',
      Type: 'A',
      AliasTarget: Match.objectLike({
        DNSName: { 'Fn::GetAtt': [Match.anyValue(), 'AppSyncDomainName'] },
      }),
    });
  });

  test('すべてのレコードが smalruby.app のゾーンにある', () => {
    const records = Object.values(synth().findResources('AWS::Route53::RecordSet'));
    expect(records).toHaveLength(2);
    for (const record of records) expect(record.Properties.HostedZoneId).toBe('ZPARENT');
  });

  test('証明書は作ったときのゾーン（api.smalruby.app）で検証したまま（証明書と AppSync の DomainName を変えない）', () => {
    synth().hasResourceProperties('AWS::CloudFormation::CustomResource', {
      DomainName: 'stg.graphql.api.smalruby.app',
      HostedZoneId: 'ZCHILD',
      Region: 'us-east-1',
    });
  });

  test('証明書のカスタムリソースを消しても証明書は残す（RETAIN）', () => {
    synth().hasResourceProperties('AWS::CloudFormation::CustomResource', {
      DomainName: 'stg.graphql.api.smalruby.app',
      RemovalPolicy: 'retain',
    });
  });

  test('証明書の検証 CNAME を、証明書のある us-east-1 で読んで書く（段 1 の論理 ID のまま）', () => {
    const template = synth();
    const calls = Object.values(template.findResources('Custom::AWS'));
    expect(calls).toHaveLength(1);
    const call = JSON.stringify(calls[0].Properties);
    expect(call).toContain('\\"action\\":\\"DescribeCertificate\\"');
    expect(call).toContain('\\"region\\":\\"us-east-1\\"');
    const cnames = template.findResources('AWS::Route53::RecordSet', { Properties: { Type: 'CNAME' } });
    expect(Object.keys(cnames)).toHaveLength(1);
    expect(Object.keys(cnames)[0]).toMatch(/^ExtraZoneRecordsCertificateValidationRecord/);
  });

  test('prod は graphql.api.smalruby.app', () => {
    synth({}, 'prod').hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'ZPARENT',
      Name: 'graphql.api.smalruby.app.',
      Type: 'A',
    });
  });

  test('古い ROUTE53_PARENT_ZONE_NAME はもう読まない', () => {
    synth({ ROUTE53_PARENT_ZONE_NAME: 'example.com' }).hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'ZPARENT',
      Name: 'stg.graphql.api.smalruby.app.',
      Type: 'A',
    });
  });

  test('ROUTE53_MANAGE_VALIDATION_RECORD=false なら検証 CNAME を書かない', () => {
    const template = synth({ ROUTE53_MANAGE_VALIDATION_RECORD: 'false' });
    expect(Object.values(template.findResources('Custom::AWS'))).toHaveLength(0);
    const records = Object.values(template.findResources('AWS::Route53::RecordSet'));
    expect(records.map(r => r.Properties.Type)).toEqual(['A']);
  });

  test('カスタムドメインがゾーンの下に無ければ合成を止める', () => {
    expect(() => synth({ API_BASE_DOMAIN: 'api.example.com' })).toThrow(/ROUTE53_ZONE_NAME/);
  });

  test('カスタムドメインを使わなければ、どのゾーンにも書かない', () => {
    const template = synth({ APPSYNC_CUSTOM_DOMAIN: 'false' });
    expect(Object.values(template.findResources('AWS::Route53::RecordSet'))).toHaveLength(0);
    expect(Object.values(template.findResources('Custom::AWS'))).toHaveLength(0);
  });
});
