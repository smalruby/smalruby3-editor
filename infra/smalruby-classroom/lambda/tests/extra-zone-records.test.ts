/**
 * 親のゾーン（smalruby.app）にもカスタムドメインのレコードを書く部品 (#2876)。
 *
 * 子のゾーン（api.smalruby.app）をやめる前に、同じ名前の ALIAS と証明書の検証 CNAME を親にそろえて
 * おくための物。名前が親のゾーンの後ろにさらに続く（`x.api.smalruby.app.smalruby.app.`）と、
 * 委任を消した日にドメインが引けなくなるので、FQDN のまま書かれることを厚めに固定する。
 *
 * 正本は `infra/shared/tests/extra-zone-records.test.ts`。各プロジェクトの `lambda/tests/` にあるのは
 * コピーなので直接編集しない（`node infra/shared/sync.js` で配る）。
 */
import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as route53 from 'aws-cdk-lib/aws-route53';
import {
  DEFAULT_EXTRA_ZONE_NAME,
  ExtraZoneRecords,
  VALIDATION_RECORD_NAME_PATH,
  VALIDATION_RECORD_VALUE_PATH,
  resolveExtraZoneName,
} from '../../lib/extra-zone-records';

describe('resolveExtraZoneName', () => {
  test('未設定なら smalruby.app', () => {
    expect(DEFAULT_EXTRA_ZONE_NAME).toBe('smalruby.app');
    expect(resolveExtraZoneName(undefined, 'api.smalruby.app', 'rubytee.api.smalruby.app')).toBe(
      'smalruby.app',
    );
    expect(resolveExtraZoneName('', 'api.smalruby.app', 'stg.rubytee.api.smalruby.app')).toBe(
      'smalruby.app',
    );
  });

  test('false なら足さない', () => {
    expect(resolveExtraZoneName('false', 'api.smalruby.app', 'rubytee.api.smalruby.app')).toBeUndefined();
  });

  test('明示したゾーンを使い、末尾の . と大文字をならす', () => {
    expect(resolveExtraZoneName('Smalruby.App.', 'api.smalruby.app', 'admin.api.smalruby.app')).toBe(
      'smalruby.app',
    );
  });

  test('子のゾーンと同じなら足さない（もう書いてある）', () => {
    expect(resolveExtraZoneName('smalruby.app', 'smalruby.app', 'rubytee.smalruby.app')).toBeUndefined();
    expect(
      resolveExtraZoneName('api.smalruby.app', 'api.smalruby.app.', 'rubytee.api.smalruby.app'),
    ).toBeUndefined();
  });

  test('カスタムドメインがそのゾーンの下に無ければ足さない', () => {
    expect(resolveExtraZoneName(undefined, 'api.smalruby.app', 'rubytee.example.com')).toBeUndefined();
    // 末尾が似ているだけの別のドメイン
    expect(resolveExtraZoneName(undefined, 'api.smalruby.app', 'notsmalruby.app')).toBeUndefined();
  });
});

describe('ExtraZoneRecords', () => {
  const account = '123456789012';
  const region = 'ap-northeast-1';

  const synth = (certificateRegion?: string) => {
    const app = new cdk.App({
      context: {
        [`hosted-zone:account=${account}:domainName=smalruby.app:region=${region}`]: {
          Id: '/hostedzone/ZPARENT',
          Name: 'smalruby.app.',
        },
      },
    });
    const stack = new cdk.Stack(app, 'TestStack', { env: { account, region } });
    const childZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'ChildZone', {
      hostedZoneId: 'ZCHILD',
      zoneName: 'api.smalruby.app',
    });
    const certificate = new acm.Certificate(stack, 'ApiCertificate', {
      domainName: 'stg.rubytee.api.smalruby.app',
      validation: acm.CertificateValidation.fromDns(childZone),
    });
    new ExtraZoneRecords(stack, 'ExtraZoneRecords', {
      zoneName: 'smalruby.app',
      domainName: 'stg.rubytee.api.smalruby.app',
      target: route53.RecordTarget.fromValues('192.0.2.1'),
      certificate,
      certificateRegion,
    });
    return Template.fromStack(stack);
  };

  test('親のゾーンに同じ名前の ALIAS（A）を FQDN で書く', () => {
    synth().hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'ZPARENT',
      Name: 'stg.rubytee.api.smalruby.app.',
      Type: 'A',
    });
  });

  test('証明書の検証 CNAME を DescribeCertificate の値で親のゾーンに書く', () => {
    const template = synth();
    // 呼び出しは証明書の ARN（トークン）を含むので Fn::Join になる。文字列として中身を見る。
    const calls = Object.values(template.findResources('Custom::AWS'));
    expect(calls).toHaveLength(1);
    const call = JSON.stringify(calls[0].Properties);
    expect(call).toContain('\\"service\\":\\"ACM\\"');
    expect(call).toContain('\\"action\\":\\"DescribeCertificate\\"');
    expect(call).toContain(VALIDATION_RECORD_NAME_PATH);
    expect(call).toContain(VALIDATION_RECORD_VALUE_PATH);
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'ZPARENT',
      Type: 'CNAME',
      Name: { 'Fn::GetAtt': [Match.anyValue(), VALIDATION_RECORD_NAME_PATH] },
      ResourceRecords: [{ 'Fn::GetAtt': [Match.anyValue(), VALIDATION_RECORD_VALUE_PATH] }],
    });
  });

  test('カスタムリソースは証明書の ARN だけを読める', () => {
    synth().hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: [
          Match.objectLike({
            Action: 'acm:DescribeCertificate',
            Effect: 'Allow',
            Resource: { Ref: Match.stringLikeRegexp('ApiCertificate') },
          }),
        ],
      },
    });
  });

  test('証明書のリージョンを省けば、スタックのリージョンで DescribeCertificate を呼ぶ', () => {
    const calls = Object.values(synth().findResources('Custom::AWS'));
    expect(JSON.stringify(calls[0].Properties)).not.toContain('\\"region\\"');
  });

  test('証明書が別のリージョン（us-east-1）にあれば、そのリージョンで DescribeCertificate を呼ぶ', () => {
    // AppSync・CloudFront のカスタムドメインの証明書は us-east-1 に作る（mesh-v2 の DnsValidatedCertificate）。
    const calls = Object.values(synth('us-east-1').findResources('Custom::AWS'));
    expect(JSON.stringify(calls[0].Properties)).toContain('\\"region\\":\\"us-east-1\\"');
  });

  test('子のゾーンのレコードには手を付けない（親にだけ書く）', () => {
    const records = synth().findResources('AWS::Route53::RecordSet');
    for (const record of Object.values(records)) {
      expect(record.Properties.HostedZoneId).toBe('ZPARENT');
    }
  });
});
