/**
 * smalruby-api が、カスタムドメインのレコードを smalruby.app のゾーンだけに書くこと (#2882)。
 *
 * - api.smalruby.app のゾーンは引かない・書かない（段 12 で smalruby.app にまとめた）。
 * - 段 1（#2878）で親のゾーンに作った ALIAS と検証 CNAME は、同じ論理 ID のまま引き継ぐ。
 * - カスタムドメインを import するとき（prod）は、証明書もレコードも CDK の外にあるので書かない。
 */
import * as cdk from 'aws-cdk-lib/core';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { SmalrubyApiStack } from '../../lib/smalruby-api-stack';

const account = '123456789012';
const region = 'ap-northeast-1';

const ENV_KEYS = [
    'API_BASE_DOMAIN',
    'ROUTE53_ZONE_NAME',
    'ROUTE53_MANAGE_VALIDATION_RECORD',
    'ROUTE53_PARENT_ZONE_NAME',
    'SMALRUBY_API_CUSTOM_DOMAIN',
    'IMPORT_EXISTING_CUSTOM_DOMAIN',
    'IMPORTED_REGIONAL_DOMAIN_NAME',
    'IMPORTED_REGIONAL_HOSTED_ZONE_ID',
    'MESH_ZONE_SECRET_KEY',
    'STAGE',
];

// Lambda の bundling（esbuild）を省いて合成を速くする。smalruby.app のゾーンだけを用意する
// （api.smalruby.app を引くと、ルックアップの控えが無くて落ちる）。
const context = {
    'aws:cdk:bundling-stacks': [],
    [`hosted-zone:account=${account}:domainName=smalruby.app:region=${region}`]: {
        Id: '/hostedzone/ZPARENT',
        Name: 'smalruby.app.',
    },
};

const synth = (env: Record<string, string> = {}, stage = 'stg') => {
    const saved = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
    for (const k of ENV_KEYS) delete process.env[k];
    Object.assign(process.env, { MESH_ZONE_SECRET_KEY: 'dummy-secret-for-test' }, env);
    try {
        const app = new cdk.App({ context: { ...context, stage } });
        const stack = new SmalrubyApiStack(app, `SmalrubyApiStack-${stage}`, {
            env: { account, region },
        });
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

describe('SmalrubyApiStack のゾーンのレコード', () => {
    test('stg の ALIAS を smalruby.app のゾーンに FQDN で書く（段 1 の論理 ID のまま）', () => {
        const template = synth();
        const aliases = template.findResources('AWS::Route53::RecordSet', { Properties: { Type: 'A' } });
        expect(Object.keys(aliases)).toHaveLength(1);
        expect(Object.keys(aliases)[0]).toMatch(/^ExtraZoneRecordsApiAliasRecord/);
        template.hasResourceProperties('AWS::Route53::RecordSet', {
            HostedZoneId: 'ZPARENT',
            Name: 'stg.api.smalruby.app.',
            Type: 'A',
            AliasTarget: Match.objectLike({
                DNSName: { 'Fn::GetAtt': [Match.anyValue(), 'RegionalDomainName'] },
            }),
        });
    });

    test('証明書は smalruby.app のゾーンで検証する', () => {
        synth().hasResourceProperties('AWS::CertificateManager::Certificate', {
            DomainName: 'stg.api.smalruby.app',
            DomainValidationOptions: [
                { DomainName: 'stg.api.smalruby.app', HostedZoneId: 'ZPARENT' },
            ],
        });
    });

    test('証明書の検証 CNAME を DescribeCertificate で読んで書く（段 1 の論理 ID のまま）', () => {
        const template = synth();
        const calls = Object.values(template.findResources('Custom::AWS'));
        expect(calls).toHaveLength(1);
        expect(JSON.stringify(calls[0].Properties)).toContain('\\"action\\":\\"DescribeCertificate\\"');
        const cnames = template.findResources('AWS::Route53::RecordSet', { Properties: { Type: 'CNAME' } });
        expect(Object.keys(cnames)).toHaveLength(1);
        expect(Object.keys(cnames)[0]).toMatch(/^ExtraZoneRecordsCertificateValidationRecord/);
        expect(recordsIn(template, 'ZPARENT')).toHaveLength(2);
    });

    test('ROUTE53_MANAGE_VALIDATION_RECORD=false なら検証 CNAME を書かない', () => {
        const template = synth({ ROUTE53_MANAGE_VALIDATION_RECORD: 'false' });
        expect(Object.values(template.findResources('Custom::AWS'))).toHaveLength(0);
        expect(recordsIn(template, 'ZPARENT')).toHaveLength(1);
    });

    test('import しない prod（新しく立てる）なら api.smalruby.app を smalruby.app のゾーンに書く', () => {
        // 委任の NS はもう無いので、ゾーンの中の api の A を作れる。
        synth({}, 'prod').hasResourceProperties('AWS::Route53::RecordSet', {
            HostedZoneId: 'ZPARENT',
            Name: 'api.smalruby.app.',
            Type: 'A',
        });
    });

    test('カスタムドメインを import するとき（prod）は、どのゾーンにも書かない', () => {
        const template = synth(
            {
                IMPORT_EXISTING_CUSTOM_DOMAIN: 'true',
                IMPORTED_REGIONAL_DOMAIN_NAME: 'd-example.execute-api.ap-northeast-1.amazonaws.com',
                IMPORTED_REGIONAL_HOSTED_ZONE_ID: 'ZEXAMPLE',
            },
            'prod',
        );
        expect(Object.values(template.findResources('AWS::Route53::RecordSet'))).toHaveLength(0);
        expect(Object.values(template.findResources('Custom::AWS'))).toHaveLength(0);
    });

    test('古い ROUTE53_PARENT_ZONE_NAME はもう読まない', () => {
        synth({ ROUTE53_PARENT_ZONE_NAME: 'example.com' }).hasResourceProperties(
            'AWS::Route53::RecordSet',
            { HostedZoneId: 'ZPARENT', Name: 'stg.api.smalruby.app.', Type: 'A' },
        );
    });

    test('カスタムドメインを使わなければ、どのゾーンにも書かない', () => {
        const template = synth({ SMALRUBY_API_CUSTOM_DOMAIN: 'false' });
        expect(Object.values(template.findResources('AWS::Route53::RecordSet'))).toHaveLength(0);
        expect(Object.values(template.findResources('Custom::AWS'))).toHaveLength(0);
    });
});
