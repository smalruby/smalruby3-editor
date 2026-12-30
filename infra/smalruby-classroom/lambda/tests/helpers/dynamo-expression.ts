/**
 * テストの偽の DynamoDB のための、式の評価。ConditionExpression と UpdateExpression を、
 * handler が使う形だけ、実 DynamoDB と同じ意味で評価する（知らない形は投げる）。
 */
type Row = Record<string, any>;
type Input = Record<string, any>;

export const conditionFailed = () => Object.assign(new Error('The conditional request failed'), {
  name: 'ConditionalCheckFailedException',
});

const nameOf = (token: string, input: Input): string =>
  (token.startsWith('#') ? input.ExpressionAttributeNames[token] : token);

/** 条件（AND でつないだ attribute_exists / attribute_not_exists / 等しい）を満たすか。無い属性との比較は偽。 */
export const meetsCondition = (input: Input, row: Row | undefined): boolean => {
  if (!input.ConditionExpression) return true;
  return String(input.ConditionExpression).split(' AND ').every((raw) => {
    const part = raw.trim();
    const fn = /^(attribute_exists|attribute_not_exists)\(([#\w]+)\)$/.exec(part);
    if (fn) return (row?.[nameOf(fn[2], input)] !== undefined) === (fn[1] === 'attribute_exists');
    const eq = /^([#\w]+) = (:\w+)$/.exec(part);
    if (!eq) throw new Error(`unsupported condition: ${part}`);
    const value = row?.[nameOf(eq[1], input)];
    return value !== undefined
      && JSON.stringify(value) === JSON.stringify(input.ExpressionAttributeValues[eq[2]]);
  });
};

/** `SET a = :a, #b = :b REMOVE c` を行に当てた新しい行を返す。 */
export const applyUpdate = (input: Input, row: Row): Row => {
  const next = { ...row };
  const [set, remove] = String(input.UpdateExpression).split(/\s*REMOVE /);
  for (const part of set.replace(/^SET /, '').split(',').map(s => s.trim()).filter(Boolean)) {
    const m = /^([#\w]+) = (:\w+)$/.exec(part);
    if (!m) throw new Error(`unsupported update: ${part}`);
    next[nameOf(m[1], input)] = input.ExpressionAttributeValues[m[2]];
  }
  for (const part of (remove || '').split(',').map(s => s.trim()).filter(Boolean)) delete next[nameOf(part, input)];
  return next;
};
