/**
 * お知らせの表の権限とルート（issue #5143）。
 *
 * UpdateItem は行が無ければ作れるので、全員へのお知らせの本体（broadcast#all）を
 * この Lambda から書けないことを IAM の Deny でも守る。
 */
import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { ClassroomStack } from '../../lib/classroom-stack';
import { BROADCAST_PARTITION } from '../broadcast-lib';

const synth = () => {
  const saved = process.env.CLASSROOM_CUSTOM_DOMAIN;
  process.env.CLASSROOM_CUSTOM_DOMAIN = 'false';
  try {
    const app = new cdk.App({ context: { stage: 'stg', 'aws:cdk:bundling-stacks': [] } });
    return Template.fromStack(new ClassroomStack(app, 'NotificationsTestStack', {
      env: { account: '123456789012', region: 'ap-northeast-1' },
    }));
  } finally {
    if (saved === undefined) delete process.env.CLASSROOM_CUSTOM_DOMAIN;
    else process.env.CLASSROOM_CUSTOM_DOMAIN = saved;
  }
};

describe('お知らせの表の権限とルート (issue #5143)', () => {
  const template = synth();

  test('全員へのお知らせのパーティションへの UpdateItem を Deny する', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Deny',
            Action: 'dynamodb:UpdateItem',
            Condition: { 'ForAnyValue:StringEquals': { 'dynamodb:LeadingKeys': [BROADCAST_PARTITION] } },
          }),
        ]),
      },
    });
  });

  test('印を書くルートがある', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
      RouteKey: 'POST /notifications/broadcasts/mark',
    });
  });
});
