import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeCdkDiff } from './normalize-cdk-diff.mjs';

const ESC = String.fromCharCode(27);

const diff = (progress = '') => `[WARNING] aws-cdk-lib.aws_certificatemanager.DnsValidatedCertificate is deprecated
  use {@link Certificate } instead
start: Building SmalrubyWebHostingStack-stg Template
success: Built SmalrubyWebHostingStack-stg Template
start: Publishing SmalrubyWebHostingStack-stg Template (123456789012-ap-northeast-1-34112d60)
success: Published SmalrubyWebHostingStack-stg Template (123456789012-ap-northeast-1-34112d60)
Hold on while we create a read-only change set to get a diff with accurate replacement information
${progress}
Stack SmalrubyWebHostingStack-stg (aws://123456789012/ap-northeast-1)
Resources
[-] AWS::Route53::RecordSet PreviewAliasA PreviewAliasA4B8B742E destroy   

✨  Number of stacks with differences: 1
`;

test('drops the progress before the first Stack line', () => {
    assert.equal(
        normalizeCdkDiff(diff()),
        'Stack SmalrubyWebHostingStack-stg (aws://123456789012/ap-northeast-1)\n' +
            'Resources\n' +
            '[-] AWS::Route53::RecordSet PreviewAliasA PreviewAliasA4B8B742E destroy\n' +
            '✨  Number of stacks with differences: 1\n',
    );
});

test('two runs with different progress and colours normalize to the same text', () => {
    const coloured = diff('start: Building Asset X').replace('[-]', `${ESC}[31m[-]${ESC}[39m`);
    assert.equal(normalizeCdkDiff(coloured), normalizeCdkDiff(diff()));
});

test('a different change gives a different text', () => {
    const other = diff().replace('PreviewAliasA ', 'PreviewAliasAAAA ');
    assert.notEqual(normalizeCdkDiff(other), normalizeCdkDiff(diff()));
});

test('returns an empty string when there is no Stack line', () => {
    assert.equal(normalizeCdkDiff('start: Building\nerror: something failed\n'), '');
});
