/**
 * RubyteeRelayStack の Lambda が Node.js 24 で動くこと (#5773)。
 *
 * 名前を付けた関数だけを見る（CDK が自分で作る補助の関数のランタイムは CDK が決める）。
 */
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { RubyteeRelayStack } from '../../lib/rubytee-relay-stack';

const TEST_ENV: Record<string, string> = {
  RUBYTEE_CUSTOM_DOMAIN: 'false',
};

const synth = () => {
  const saved = Object.fromEntries(Object.keys(TEST_ENV).map(k => [k, process.env[k]]));
  Object.assign(process.env, TEST_ENV);
  try {
    const app = new cdk.App({ context: { stage: 'stg', 'aws:cdk:bundling-stacks': [] } });
    return Template.fromStack(new RubyteeRelayStack(app, 'RuntimeTestStack', {
      env: { account: '123456789012', region: 'ap-northeast-1' },
    }));
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
};

describe('RubyteeRelayStack の Lambda のランタイム (#5773)', () => {
  test('名前を付けた関数は、全部 Node.js 24 で動く', () => {
    const runtimes = Object.fromEntries(
      Object.values(synth().findResources('AWS::Lambda::Function'))
        .filter(fn => fn.Properties.FunctionName)
        .map(fn => [fn.Properties.FunctionName, fn.Properties.Runtime]),
    );
    expect(runtimes).toEqual({
      'RubyteeRelayHandler-stg': 'nodejs24.x',
      'RubyteeRelayTakeoverWorker-stg': 'nodejs24.x',
    });
  });
});
