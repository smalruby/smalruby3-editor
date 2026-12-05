/**
 * smalruby-api が、子のゾーン（api.smalruby.app）に加えて親のゾーン（smalruby.app）にも
 * カスタムドメインの ALIAS と証明書の検証 CNAME を書くこと (#2878)。
 *
 * - 子のゾーンのレコードは消さない・変えない（後方互換）。
 * - prod の `api.smalruby.app` は委任の名前そのもの。親に同じ名前の NS があるあいだは A を置けないので、
 *   委任の名前と同じカスタムドメインでは親に書かない（委任を消す段で、NS の削除と同じ変更で作る）。
 * - カスタムドメインを import するとき（prod）は、証明書もレコードも CDK の外にあるので書かない。
 */
import * as cdk from 'aws-cdk-lib/core';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { SmalrubyApiStack } from '../../lib/smalruby-api-stack';

const account = '123456789012';
const region = 'ap-northeast-1';

const ENV_KEYS = [
    'ROUTE53_EXTRA_ZONE_NAME',
    'ROUTE53_PARENT_ZONE_NAME',
    'SMALRUBY_API_CUSTOM_DOMAIN',
    'IMPORT_EXISTING_CUSTOM_DOMAIN',
    'IMPORTED_REGIONAL_DOMAIN_NAME',
    'IMPORTED_REGIONAL_HOSTED_ZONE_ID',
    'MESH_ZONE_SECRET_KEY',
    'STAGE',
];

// Lambda の bundling（esbuild）を省いて合成を速くする。
const context = {
    'aws:cdk:bundling-stacks': [],
    [`hosted-zone:account=${account}:domainName=api.smalruby.app:region=${region}`]: {
        Id: '/hostedzone/ZCHILD',
        Name: 'api.smalruby.app.',
    },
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

describe('SmalrubyApiStack の親のゾーンのレコード', () => {
    test('子のゾーンの ALIAS はそのまま残す', () => {
        synth().hasResourceProperties('AWS::Route53::RecordSet', {
            HostedZoneId: 'ZCHILD',
            Name: 'stg.api.smalruby.app.',
            Type: 'A',
        });
    });

    test('親のゾーンに同じ名前の ALIAS を FQDN で書く', () => {
        synth().hasResourceProperties('AWS::Route53::RecordSet', {
            HostedZoneId: 'ZPARENT',
            Name: 'stg.api.smalruby.app.',
            Type: 'A',
            AliasTarget: Match.objectLike({
                DNSName: { 'Fn::GetAtt': [Match.anyValue(), 'RegionalDomainName'] },
            }),
        });
    });

    test('証明書の検証 CNAME を DescribeCertificate で読んで親のゾーンに書く', () => {
        const template = synth();
        const calls = Object.values(template.findResources('Custom::AWS'));
        expect(calls).toHaveLength(1);
        expect(JSON.stringify(calls[0].Properties)).toContain('\\"action\\":\\"DescribeCertificate\\"');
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
        expect(recordsIn(template, 'ZCHILD')).toHaveLength(1);
    });

    test('カスタムドメインが委任の名前そのもの（api.smalruby.app）なら親のゾーンに書かない', () => {
        // 親に同じ名前の NS（委任）があるあいだは A を作れない（Route 53 が拒む）。
        const template = synth({}, 'prod');
        expect(recordsIn(template, 'ZCHILD')).toHaveLength(1);
        expect(recordsIn(template, 'ZPARENT')).toHaveLength(0);
        expect(Object.values(template.findResources('Custom::AWS'))).toHaveLength(0);
    });

    test('カスタムドメインを import するとき（prod）は、どちらのゾーンにも書かない', () => {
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

    test('カスタムドメインを使わなければ、どちらのゾーンにも書かない', () => {
        const template = synth({ SMALRUBY_API_CUSTOM_DOMAIN: 'false' });
        expect(Object.values(template.findResources('AWS::Route53::RecordSet'))).toHaveLength(0);
        expect(Object.values(template.findResources('Custom::AWS'))).toHaveLength(0);
    });
});
