/** 「作品をスマホで見せる」の判断（#5778）。 */
import {
  createRateLimiter,
  isPlayShareId,
  isPlayShareOpenable,
  nextPlayShareSetting,
  normalizePlayCode,
  playShareOwnerKeyOfSeat,
  playShareSeconds,
  playShareSettingOf,
  requestedPlayShareSeconds,
} from '../play-share-lib';

describe('合言葉の読み取り', () => {
  test.each([
    ['abcd2345', 'abcd2345'],
    ['ABCD2345', 'abcd2345'],
    [' abcd 2345 ', 'abcd2345'],
    ['ABCD-2345', 'abcd2345'],
    ['ａｂｃｄ　２３４５', 'abcd2345'],
  ])('%s を読める', (input, expected) => {
    expect(normalizePlayCode(input)).toBe(expected);
  });

  test.each(['abcd234', 'abcd23456', 'abcd2340', 'abcdi345', '', null, undefined, 12345678, {}])(
    '%p は合言葉でない', (input) => {
      expect(normalizePlayCode(input)).toBeNull();
    },
  );
});

test('QR の値の形だけを通す', () => {
  expect(isPlayShareId('A'.repeat(22))).toBe(true);
  for (const bad of ['A'.repeat(21), 'A'.repeat(23), `${'A'.repeat(21)}#`, null, 1]) {
    expect(isPlayShareId(bad)).toBe(false);
  }
});

test('設定は、無い・形がちがうときは切', () => {
  expect(playShareSettingOf({ playShare: { enabled: true } })).toEqual({ enabled: true });
  for (const group of [undefined, {}, { playShare: null }, { playShare: true }, { playShare: [] },
    { playShare: { enabled: 'true' } }]) {
    expect(playShareSettingOf(group as Record<string, unknown> | undefined)).toEqual({ enabled: false });
  }
});

test('切から入にした時刻だけを残し、入のままなら変えない', () => {
  expect(nextPlayShareSetting({}, true, 5)).toEqual({ enabled: true, enabledAt: 5 });
  expect(nextPlayShareSetting({ playShare: { enabled: true, enabledAt: 5 } }, true, 9)).toEqual({ enabled: true, enabledAt: 5 });
  expect(nextPlayShareSetting({ playShare: { enabled: true, enabledAt: 5 } }, false, 9)).toEqual({ enabled: false });
  expect(nextPlayShareSetting({ playShare: { enabled: false } }, true, 12)).toEqual({ enabled: true, enabledAt: 12 });
});

test('期限は分で受け取り、無い・おかしい値は 60 分、作品が消える 1 日を超えない', () => {
  expect(playShareSeconds('30')).toBe(1800);
  for (const bad of [undefined, '', 'abc', '0', '-5']) expect(playShareSeconds(bad)).toBe(3600);
  expect(playShareSeconds('99999')).toBe(86400);
});

test('短い期限の指定は prod では効かず、ほかでも短くすることしかできない', () => {
  expect(requestedPlayShareSeconds('stg', 3600, 5)).toBe(5);
  expect(requestedPlayShareSeconds('prod', 3600, 5)).toBe(3600);
  for (const bad of [7200, 0, -1, 1.5, '5', null, undefined]) {
    expect(requestedPlayShareSeconds('stg', 3600, bad)).toBe(3600);
  }
});

test('印の無い古い席の行は、席そのものを鍵にする', () => {
  expect(playShareOwnerKeyOfSeat({ classroomId: 'c1', memberId: 'seat-01', classSeatId: 'x' })).toBe('seat:x');
  expect(playShareOwnerKeyOfSeat({ classroomId: 'c1', memberId: 'seat-01' })).toBe('seat:c1#seat-01');
});

test('回数の制限は、鍵ごとに数え、窓がすぎれば戻る', () => {
  let now = 0;
  const allow = createRateLimiter({ windowMs: 1000, max: 2, now: () => now });
  expect([allow('a'), allow('a'), allow('a'), allow('b')]).toEqual([true, true, false, true]);
  now = 1000;
  expect(allow('a')).toBe(true);
});

describe('開けるか', () => {
  const now = Date.parse('2026-12-30T00:00:00Z');
  const sec = now / 1000;
  const base = () => ({
    share: {
      shareId: 's', status: 'ready', expiresAt: now + 1, role: 'student', classroomId: 'c1', memberId: 'seat-01',
      classSeatId: 'x', joinedAt: 'j1',
    } as Record<string, unknown>,
    shareId: 's',
    classroom: { status: 'active', ttl: sec + 10 } as Record<string, unknown> | undefined,
    group: { status: 'active', ttl: sec + 10, playShare: { enabled: true } } as Record<string, unknown> | undefined,
    membership: { classSeatId: 'x', joinedAt: 'j1', sessionToken: 'other', movedAt: 'm' } as Record<string, unknown> | undefined,
    nowMs: now,
  });

  test('そろっていれば開ける（移った印とセッションは見ない）', () => {
    expect(isPlayShareOpenable(base())).toBe(true);
  });

  const cases: [string, (a: ReturnType<typeof base>) => void][] = [
    ['期限ちょうど', a => { a.share.expiresAt = now; }],
    ['確定の前', a => { a.share.status = 'uploading'; delete a.share.expiresAt; }],
    ['出し直された', a => { a.shareId = 'old'; }],
    ['課題が無い', a => { a.classroom = undefined; }],
    ['課題が終わった', a => { a.classroom!.status = 'archived'; }],
    ['課題の保存期限が切れた', a => { a.classroom!.ttl = sec - 1; }],
    ['クラスが無い', a => { a.group = undefined; }],
    ['クラスが終わった', a => { a.group!.status = 'archived'; }],
    ['クラスの保存期限が切れた', a => { a.group!.ttl = sec - 1; }],
    ['設定が切', a => { a.group!.playShare = { enabled: false }; }],
    ['出したあとに、設定を切にして入に戻した', a => { a.group!.playShare = { enabled: true, enabledAt: now }; a.share.issuedAt = now - 1; }],
    ['印の無い席に、課題を移って印が付いた', a => { delete a.share.classSeatId; }],
    ['席の行が無い', a => { a.membership = undefined; }],
    ['席を空けられた', a => { a.membership!.kicked = true; }],
    ['入り直した', a => { a.membership!.joinedAt = 'j2'; }],
    ['別の端末が引き継いだ', a => { a.membership!.classSeatId = 'y'; }],
    ['どちらの行にも参加の時刻が無い', a => { delete a.share.joinedAt; delete a.membership!.joinedAt; }],
  ];
  test.each(cases)('%s → 開けない', (_name, change) => {
    const args = base();
    change(args);
    expect(isPlayShareOpenable(args)).toBe(false);
  });

  test('先生が出したものは、席の行を見ない', () => {
    const args = base();
    args.share.role = 'teacher';
    args.membership = undefined;
    expect(isPlayShareOpenable(args)).toBe(true);
  });
});
