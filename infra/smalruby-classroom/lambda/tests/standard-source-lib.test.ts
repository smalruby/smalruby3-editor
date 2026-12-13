/**
 * 課題を作るもとにした標準課題（`standardSource`, issue #3035 / EPIC #2086）の純粋関数。
 *
 * 守る性質:
 *
 * 1. 任意の項目。undefined = 送られていない（古い画面。保存値を保つ）、null = 外す、
 *    オブジェクト = 検証して `{id, version}` だけを保存する（余計なキーは捨てる）。
 * 2. `id` は標準課題の id の形（小文字のケバブケース・128 文字まで）、
 *    `version` は `MAJOR.MINOR.PATCH`（32 文字まで）。それ以外は入力の誤り。
 * 3. item から読むときは、形の合わない値（古い・壊れた値）を null として扱う。
 */
import {
  MAX_STANDARD_SOURCE_ID_LENGTH,
  MAX_STANDARD_SOURCE_VERSION_LENGTH,
  StandardSourceInputError,
  standardSourceOf,
  validateStandardSource,
} from '../standard-source-lib';

const ID = 'jhs-tech-d3-control-03-auto-light';

describe('validateStandardSource', () => {
  test('undefined は undefined（送られていない）、null は null（外す）', () => {
    expect(validateStandardSource(undefined)).toBeUndefined();
    expect(validateStandardSource(null)).toBeNull();
  });

  test('id と version だけを返す（余計なキーは捨てる）', () => {
    expect(validateStandardSource({ id: ID, version: '0.1.2', title: '自動点灯', extra: 1 }))
      .toEqual({ id: ID, version: '0.1.2' });
  });

  test('オブジェクト以外は入力の誤り', () => {
    for (const value of ['x', 1, true, [ID, '0.1.0']]) {
      expect(() => validateStandardSource(value)).toThrow(StandardSourceInputError);
    }
  });

  test('id は小文字のケバブケース', () => {
    expect(validateStandardSource({ id: 'a', version: '1.0.0' })).toEqual({ id: 'a', version: '1.0.0' });
    for (const id of [undefined, '', 1, 'Upper-Case', '-lead', 'has space', 'a/b', 'a_b', 'あ']) {
      expect(() => validateStandardSource({ id, version: '0.1.0' })).toThrow('standardSource.id');
    }
  });

  test('id の長さの上限', () => {
    const max = 'a'.repeat(MAX_STANDARD_SOURCE_ID_LENGTH);
    expect(validateStandardSource({ id: max, version: '0.1.0' })?.id).toBe(max);
    expect(() => validateStandardSource({ id: `${max}a`, version: '0.1.0' })).toThrow('standardSource.id');
  });

  test('version は MAJOR.MINOR.PATCH', () => {
    expect(validateStandardSource({ id: ID, version: '10.20.300' })?.version).toBe('10.20.300');
    for (const version of [undefined, '', 1, '1', '1.0', 'v1.0.0', '1.0.0-beta', '1.0.0.0', ' 1.0.0', '01.0.0x']) {
      expect(() => validateStandardSource({ id: ID, version })).toThrow('standardSource.version');
    }
  });

  test('version の長さの上限', () => {
    const long = `${'1'.repeat(MAX_STANDARD_SOURCE_VERSION_LENGTH)}.0.0`;
    expect(() => validateStandardSource({ id: ID, version: long })).toThrow('standardSource.version');
  });
});

describe('standardSourceOf', () => {
  test('item の値を {id, version} で返す', () => {
    expect(standardSourceOf({ standardSource: { id: ID, version: '0.1.0' } })).toEqual({ id: ID, version: '0.1.0' });
  });

  test('値の無い item（いままでの課題）は null', () => {
    expect(standardSourceOf({})).toBeNull();
    expect(standardSourceOf(undefined)).toBeNull();
  });

  test('形の合わない値は null', () => {
    expect(standardSourceOf({ standardSource: 'x' })).toBeNull();
    expect(standardSourceOf({ standardSource: { id: ID } })).toBeNull();
    expect(standardSourceOf({ standardSource: { id: 1, version: '0.1.0' } })).toBeNull();
  });
});
