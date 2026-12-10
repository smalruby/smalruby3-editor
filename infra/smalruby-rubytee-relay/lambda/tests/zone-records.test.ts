/**
 * API のカスタムドメインのレコードを `smalruby.app` のゾーンに書く部品 (#2876, #2882)。
 *
 * 名前がゾーンの後ろにさらに続く（`x.api.smalruby.app.smalruby.app.`）とドメインが引けなくなるので、
 * FQDN のまま書かれることを厚めに固定する。論理 ID（コンストラクトの id）を変えると、親のゾーンに
 * もうあるレコードを作り直そうとして「already exists」で落ちるので、id も固定する。
 *
 * 正本は `infra/shared/tests/zone-records.test.ts`。各プロジェクトの `lambda/tests/` にあるのは
 * コピーなので直接編集しない（`node infra/shared/sync.js` で配る）。
 */
import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as route53 from 'aws-cdk-lib/aws-route53';
import {
  DEFAULT_API_BASE_DOMAIN,
  DEFAULT_ZONE_NAME,
  VALIDATION_RECORD_NAME_PATH,
  VALIDATION_RECORD_VALUE_PATH,
  ZONE_RECORDS_ID,
  ZoneRecords,
  resolveApiBaseDomain,
  resolveManageValidationRecord,
  resolveZoneName,
} from '../../lib/zone-records';

describe('resolveApiBaseDomain', () => {
  test('未設定・空なら api.smalruby.app', () => {
    expect(DEFAULT_API_BASE_DOMAIN).toBe('api.smalruby.app');
    expect(resolveApiBaseDomain(undefined)).toBe('api.smalruby.app');
    expect(resolveApiBaseDomain('  ')).toBe('api.smalruby.app');
  });

  test('明示した値の末尾の . と大文字をならす', () => {
    expect(resolveApiBaseDomain('Api.Example.Com.')).toBe('api.example.com');
  });
});

describe('resolveZoneName', () => {
  test('未設定なら smalruby.app', () => {
    expect(DEFAULT_ZONE_NAME).toBe('smalruby.app');
    expect(resolveZoneName(undefined, 'stg.rubytee.api.smalruby.app')).toBe('smalruby.app');
    expect(resolveZoneName('', 'rubytee.api.smalruby.app')).toBe('smalruby.app');
  });

  test('明示したゾーンを使い、末尾の . と大文字をならす', () => {
    expect(resolveZoneName('Smalruby.App.', 'admin.api.smalruby.app')).toBe('smalruby.app');
  });

  test('カスタムドメインがゾーンの頂点そのものでもよい', () => {
    expect(resolveZoneName('api.example.com', 'api.example.com')).toBe('api.example.com');
  });

  test('カスタムドメインがゾーンの下に無ければ合成を止める', () => {
    expect(() => resolveZoneName(undefined, 'rubytee.example.com')).toThrow(/ROUTE53_ZONE_NAME/);
    // 末尾が似ているだけの別のドメイン
    expect(() => resolveZoneName(undefined, 'notsmalruby.app')).toThrow(/ROUTE53_ZONE_NAME/);
  });
});

describe('resolveManageValidationRecord', () => {
  test('未設定なら書く（いまのスタックはもう持っている）', () => {
    expect(resolveManageValidationRecord(undefined)).toBe(true);
    expect(resolveManageValidationRecord('')).toBe(true);
    expect(resolveManageValidationRecord('true')).toBe(true);
  });

  test('false なら書かない', () => {
    expect(resolveManageValidationRecord('false')).toBe(false);
    expect(resolveManageValidationRecord(' FALSE ')).toBe(false);
  });
});

describe('ZoneRecords', () => {
  const synth = (props: { certificateRegion?: string; manageValidationRecord?: boolean } = {}) => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack', {
      env: { account: '123456789012', region: 'ap-northeast-1' },
    });
    const zone = route53.HostedZone.fromHostedZoneAttributes(stack, 'Zone', {
      hostedZoneId: 'ZPARENT',
      zoneName: 'smalruby.app',
    });
    const certificate = new acm.Certificate(stack, 'ApiCertificate', {
      domainName: 'stg.rubytee.api.smalruby.app',
      validation: acm.CertificateValidation.fromDns(zone),
    });
    new ZoneRecords(stack, ZONE_RECORDS_ID, {
      zone,
      domainName: 'stg.rubytee.api.smalruby.app',
      target: route53.RecordTarget.fromValues('192.0.2.1'),
      certificate,
      ...props,
    });
    return Template.fromStack(stack);
  };

  test('段 1 で親に作ったレコードの論理 ID を引き継ぐ（id は ExtraZoneRecords のまま）', () => {
    expect(ZONE_RECORDS_ID).toBe('ExtraZoneRecords');
    const ids = Object.keys(synth().findResources('AWS::Route53::RecordSet'));
    expect(ids).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^ExtraZoneRecordsApiAliasRecord/),
        expect.stringMatching(/^ExtraZoneRecordsCertificateValidationRecord/),
      ]),
    );
  });

  test('ゾーンに ALIAS（A）を FQDN で書く', () => {
    synth().hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'ZPARENT',
      Name: 'stg.rubytee.api.smalruby.app.',
      Type: 'A',
    });
  });

  test('証明書の検証 CNAME を DescribeCertificate の値でゾーンに書く', () => {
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
    const calls = Object.values(synth({ certificateRegion: 'us-east-1' }).findResources('Custom::AWS'));
    expect(JSON.stringify(calls[0].Properties)).toContain('\\"region\\":\\"us-east-1\\"');
  });

  test('manageValidationRecord=false なら検証 CNAME を書かない（ALIAS だけ）', () => {
    const template = synth({ manageValidationRecord: false });
    expect(Object.values(template.findResources('Custom::AWS'))).toHaveLength(0);
    const records = Object.values(template.findResources('AWS::Route53::RecordSet'));
    expect(records).toHaveLength(1);
    expect(records[0].Properties.Type).toBe('A');
  });
});
