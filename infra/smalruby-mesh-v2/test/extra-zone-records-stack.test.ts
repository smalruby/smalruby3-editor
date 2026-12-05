/**
 * mesh-v2 が、子のゾーン（api.smalruby.app）に加えて親のゾーン（smalruby.app）にも
 * カスタムドメインの ALIAS と証明書の検証 CNAME を書くこと (#2877)。
 *
 * 子のゾーンのレコードは消さない・変えない（後方互換）。AppSync の証明書は us-east-1 にあるので、
 * 検証 CNAME を読む DescribeCertificate も us-east-1 で呼ぶ。
 */
import * as cdk from 'aws-cdk-lib/core';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { MeshV2Stack } from '../lib/mesh-v2-stack';

const account = '123456789012';
const region = 'ap-northeast-1';

const ENV_KEYS = ['ROUTE53_EXTRA_ZONE_NAME', 'ROUTE53_PARENT_ZONE_NAME', 'APPSYNC_CUSTOM_DOMAIN', 'STAGE'];

const synth = (env: Record<string, string> = {}) => {
  const saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, env);
  try {
    const app = new cdk.App({
      context: {
        [`hosted-zone:account=${account}:domainName=api.smalruby.app:region=${region}`]: {
          Id: '/hostedzone/ZCHILD',
          Name: 'api.smalruby.app.',
        },
        [`hosted-zone:account=${account}:domainName=smalruby.app:region=${region}`]: {
          Id: '/hostedzone/ZPARENT',
          Name: 'smalruby.app.',
        },
      },
    });
    const stack = new MeshV2Stack(app, 'MeshV2Stack-stg', { env: { account, region } });
    return Template.fromStack(stack);
  } finally {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
};

const recordsIn = (template: Template, zoneId: string) =>
  Object.values(template.findResources('AWS::Route53::RecordSet')).filter(
    r => r.Properties.HostedZoneId === zoneId,
  );

describe('MeshV2Stack の親のゾーンのレコード', () => {
  test('子のゾーンの ALIAS はそのまま残す', () => {
    synth().hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'ZCHILD',
      Name: 'stg.graphql.api.smalruby.app.',
      Type: 'A',
    });
  });

  test('親のゾーンに同じ名前の ALIAS を FQDN で書く', () => {
    synth().hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'ZPARENT',
      Name: 'stg.graphql.api.smalruby.app.',
      Type: 'A',
      AliasTarget: Match.objectLike({
        DNSName: { 'Fn::GetAtt': [Match.anyValue(), 'AppSyncDomainName'] },
      }),
    });
  });

  test('証明書の検証 CNAME を、証明書のある us-east-1 で読んで親のゾーンに書く', () => {
    const template = synth();
    const calls = Object.values(template.findResources('Custom::AWS'));
    expect(calls).toHaveLength(1);
    const call = JSON.stringify(calls[0].Properties);
    expect(call).toContain('\\"action\\":\\"DescribeCertificate\\"');
    expect(call).toContain('\\"region\\":\\"us-east-1\\"');
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'ZPARENT',
      Type: 'CNAME',
    });
    expect(recordsIn(template, 'ZPARENT')).toHaveLength(2);
  });

  test('ROUTE53_EXTRA_ZONE_NAME=false なら親のゾーンに書かない', () => {
    const template = synth({ ROUTE53_EXTRA_ZONE_NAME: 'false' });
    expect(recordsIn(template, 'ZPARENT')).toHaveLength(0);
    expect(Object.values(template.findResources('Custom::AWS'))).toHaveLength(0);
  });

  test('カスタムドメインを使わなければ、どちらのゾーンにも書かない', () => {
    const template = synth({ APPSYNC_CUSTOM_DOMAIN: 'false' });
    expect(Object.values(template.findResources('AWS::Route53::RecordSet'))).toHaveLength(0);
    expect(Object.values(template.findResources('Custom::AWS'))).toHaveLength(0);
  });
});
