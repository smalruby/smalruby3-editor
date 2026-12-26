/**
 * お知らせの表の権限とルート（issue #5144）。
 *
 * この Lambda はお知らせを書くだけで、先生の受信箱は読めない。読めるのは
 * 全員へのお知らせのパーティションだけ（一覧に要るため）。
 */
import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { SmalrubyAdminStack } from '../../lib/admin-stack';
import { BROADCAST_PARTITION } from '../notification-lib';

const synth = () => {
  const saved = process.env.ADMIN_CUSTOM_DOMAIN;
  process.env.ADMIN_CUSTOM_DOMAIN = 'false';
  try {
    const app = new cdk.App({ context: { stage: 'stg', 'aws:cdk:bundling-stacks': [] } });
    return Template.fromStack(new SmalrubyAdminStack(app, 'NotificationsTestStack', {
      env: { account: '123456789012', region: 'ap-northeast-1' },
    }));
  } finally {
    if (saved === undefined) delete process.env.ADMIN_CUSTOM_DOMAIN;
    else process.env.ADMIN_CUSTOM_DOMAIN = saved;
  }
};

interface Statement {
  Action: string | string[];
  Resource: unknown;
  Condition?: unknown;
}

describe('お知らせの表の権限とルート (issue #5144)', () => {
  const template = synth();

  test('お知らせの表を読めるのは、全員へのお知らせの Query だけ', () => {
    const statements = Object.values(template.findResources('AWS::IAM::Policy'))
      .flatMap(policy => policy.Properties.PolicyDocument.Statement as Statement[])
      .filter(statement => JSON.stringify(statement.Resource).includes('ClassroomNotifications'));
    const reads = statements.filter(statement =>
      [statement.Action].flat().some(action => /:(Get|BatchGet|Query|Scan)/.test(action)));
    expect(reads).toHaveLength(1);
    expect(reads[0]).toMatchObject({
      Action: 'dynamodb:Query',
      Condition: {
        'ForAllValues:StringEquals': { 'dynamodb:LeadingKeys': [BROADCAST_PARTITION] },
        Null: { 'dynamodb:LeadingKeys': 'false' },
      },
    });
  });

  test.each([
    'POST /admin/notifications/broadcasts',
    'GET /admin/notifications/broadcasts',
    'POST /admin/notifications/broadcasts/cancel',
  ])('ルート %s がある', (RouteKey) => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', Match.objectLike({ RouteKey }));
  });
});
