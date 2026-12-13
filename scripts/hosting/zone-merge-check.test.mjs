// node --test scripts/hosting/zone-merge-check.test.mjs
// No AWS: `aws` goes through a replaced runner.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
    checkZoneMerge,
    findHostedZoneId,
    formatProblems,
    loadZone,
    parseZoneSpec,
    zoneApexOf,
    zoneFromRoute53,
} from './zone-merge-check.mjs';

const r53 = sets => JSON.stringify({ResourceRecordSets: sets});

const CHILD = r53([
    {Name: 'api.example.com.', Type: 'SOA', TTL: 900, ResourceRecords: [{Value: 'ns-1.awsdns.example.org. h. 1 2 3 4 5'}]},
    {Name: 'api.example.com.', Type: 'NS', TTL: 172800, ResourceRecords: [{Value: 'ns-1.awsdns.example.org.'}]},
    {Name: 'api.example.com.', Type: 'A', AliasTarget: {HostedZoneId: 'Z1', DNSName: 'd-1.execute-api.example.'}},
    {Name: 'mesh.api.example.com.', Type: 'A', AliasTarget: {HostedZoneId: 'Z1', DNSName: 'd-2.execute-api.example.'}},
    {Name: '_abc.mesh.api.example.com.', Type: 'CNAME', TTL: 300, ResourceRecords: [{Value: '_def.acm-validations.aws.'}]},
    {Name: 'sub.api.example.com.', Type: 'NS', TTL: 300, ResourceRecords: [{Value: 'ns-9.awsdns.example.org.'}]},
]);

test('zoneApexOf reads the apex from the SOA', () => {
    assert.equal(zoneApexOf(CHILD), 'api.example.com');
    assert.throws(() => zoneApexOf(r53([])), /SOA/);
});

test('nothing is reported when the parent holds every record of the child', () => {
    const parent = r53([
        {Name: 'example.com.', Type: 'SOA', TTL: 900, ResourceRecords: [{Value: 'ns-5. h. 1 2 3 4 5'}]},
        {Name: 'example.com.', Type: 'NS', TTL: 172800, ResourceRecords: [{Value: 'ns-5.awsdns.example.org.'}]},
        // The delegation itself: differs from the child's apex NS, and must be ignored.
        {Name: 'api.example.com.', Type: 'NS', TTL: 3600, ResourceRecords: [{Value: 'ns-1.awsdns.example.org.'}]},
        {Name: 'api.example.com.', Type: 'A', AliasTarget: {HostedZoneId: 'Z1', DNSName: 'D-1.execute-api.example'}},
        {Name: 'mesh.api.example.com.', Type: 'A', AliasTarget: {HostedZoneId: 'Z1', DNSName: 'd-2.execute-api.example.'}},
        {Name: '_abc.mesh.api.example.com.', Type: 'CNAME', TTL: 300, ResourceRecords: [{Value: '_def.acm-validations.aws.'}]},
        {Name: 'sub.api.example.com.', Type: 'NS', TTL: 300, ResourceRecords: [{Value: 'ns-9.awsdns.example.org.'}]},
        {Name: 'www.example.com.', Type: 'CNAME', TTL: 300, ResourceRecords: [{Value: 'example.com.'}]},
    ]);
    const result = checkZoneMerge(zoneFromRoute53(CHILD), zoneFromRoute53(parent));
    assert.deepEqual(result.problems, []);
    assert.deepEqual(result.warnings, []);
    assert.equal(formatProblems(result), '');
});

test('missing and different record sets are reported; TTL is only a warning', () => {
    const parent = r53([
        {Name: 'example.com.', Type: 'SOA', TTL: 900, ResourceRecords: [{Value: 'ns-5. h. 1 2 3 4 5'}]},
        {Name: 'api.example.com.', Type: 'A', AliasTarget: {HostedZoneId: 'Z1', DNSName: 'd-1.execute-api.example.'}},
        {Name: 'mesh.api.example.com.', Type: 'A', AliasTarget: {HostedZoneId: 'Z1', DNSName: 'd-OLD.execute-api.example.'}},
        {Name: '_abc.mesh.api.example.com.', Type: 'CNAME', TTL: 60, ResourceRecords: [{Value: '_def.acm-validations.aws.'}]},
    ]);
    const result = checkZoneMerge(zoneFromRoute53(CHILD), zoneFromRoute53(parent));
    assert.deepEqual(result.problems.map(p => `${p.status} ${p.name} ${p.type}`), [
        'differ mesh.api.example.com A',
        'missing sub.api.example.com NS',
    ]);
    assert.deepEqual(result.warnings.map(w => `${w.name} ${w.type} ${w.ttlChild} ${w.ttlParent}`), [
        '_abc.mesh.api.example.com CNAME 300 60',
    ]);
    const text = formatProblems(result);
    assert.match(text, /^DIFF {4}mesh\.api\.example\.com A\n {8}child: {2}ALIAS d-2\.execute-api\.example\n {8}parent: ALIAS d-old\.execute-api\.example\n/);
    assert.match(text, /MISSING sub\.api\.example\.com NS\n {8}child: {2}ns-9\.awsdns\.example\.org\n/);
});

test('a child zone outside the parent is refused', () => {
    const other = r53([{Name: 'example.net.', Type: 'SOA', TTL: 900, ResourceRecords: [{Value: 'x. h. 1 2 3 4 5'}]}]);
    const parent = r53([{Name: 'example.com.', Type: 'SOA', TTL: 900, ResourceRecords: [{Value: 'x. h. 1 2 3 4 5'}]}]);
    assert.throws(() => checkZoneMerge(zoneFromRoute53(other), zoneFromRoute53(parent)), /not under/);
});

test('parseZoneSpec takes a zone name and an optional saved file', () => {
    assert.deepEqual(parseZoneSpec('API.example.com.'), {name: 'api.example.com', file: null});
    assert.deepEqual(parseZoneSpec('api.example.com=tmp/api.json'), {name: 'api.example.com', file: 'tmp/api.json'});
    assert.throws(() => parseZoneSpec(''));
});

test('findHostedZoneId picks the one public zone with exactly that name', () => {
    const list = JSON.stringify({HostedZones: [
        {Id: '/hostedzone/ZPRIV', Name: 'example.com.', Config: {PrivateZone: true}},
        {Id: '/hostedzone/ZPUB', Name: 'example.com.', Config: {PrivateZone: false}},
        {Id: '/hostedzone/ZNEXT', Name: 'example.net.', Config: {PrivateZone: false}},
    ]});
    assert.equal(findHostedZoneId(list, 'example.com'), 'ZPUB');
    assert.throws(() => findHostedZoneId(list, 'example.org'), /no public hosted zone/);
    const two = JSON.stringify({HostedZones: [
        {Id: '/hostedzone/Z1', Name: 'example.com.', Config: {PrivateZone: false}},
        {Id: '/hostedzone/Z2', Name: 'example.com.', Config: {PrivateZone: false}},
    ]});
    assert.throws(() => findHostedZoneId(two, 'example.com'), /2 public hosted zones/);
});

test('loadZone asks aws read-only commands with the profile, or reads a file', async () => {
    const calls = [];
    const run = async args => {
        calls.push(args);
        if (args[1] === 'list-hosted-zones-by-name') {
            return JSON.stringify({HostedZones: [{Id: '/hostedzone/ZAPI', Name: 'api.example.com.', Config: {}}]});
        }
        return CHILD;
    };
    const zone = await loadZone(parseZoneSpec('api.example.com'), {profile: 'p', run});
    assert.equal(zone.apex, 'api.example.com');
    assert.equal(zone.records.length, 5);
    assert.deepEqual(calls, [
        ['route53', 'list-hosted-zones-by-name', '--dns-name', 'api.example.com.', '--output', 'json', '--profile', 'p'],
        ['route53', 'list-resource-record-sets', '--hosted-zone-id', 'ZAPI', '--output', 'json', '--profile', 'p'],
    ]);
    assert.ok(calls.every(c => c[1].startsWith('list-')));

    const fromFile = await loadZone({name: 'api.example.com', file: 'x.json'}, {readFile: () => CHILD, run});
    assert.equal(fromFile.apex, 'api.example.com');
    await assert.rejects(loadZone({name: 'other.example.com', file: 'x.json'}, {readFile: () => CHILD}), /SOA says/);
});
