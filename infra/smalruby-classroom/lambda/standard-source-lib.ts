/**
 * 課題を作るもとにした標準課題（`standardSource`, issue #3035 / EPIC #2086）の純粋関数。
 *
 * 課題の item に任意の `standardSource: {id, version}` を残す。GUI は先生の画面だけで
 * これを使って標準課題の `assignment.json` を読み、先生用の資料と新しい版の知らせを出す。
 * 先生用の資料そのものは保存しない（生徒に返さないため）。サーバーは標準課題の中身を
 * 知らず、id と版の形だけを確かめる。
 */

/** 標準課題の id の形（`assignments/<id>/` のディレクトリ名。小文字のケバブケース）。 */
export const STANDARD_SOURCE_ID_REGEX = /^[a-z0-9][a-z0-9-]*$/;
export const MAX_STANDARD_SOURCE_ID_LENGTH = 128;
/** 標準課題の版の形（`assignment.json` の `version`。MAJOR.MINOR.PATCH）。 */
export const STANDARD_SOURCE_VERSION_REGEX = /^\d+\.\d+\.\d+$/;
export const MAX_STANDARD_SOURCE_VERSION_LENGTH = 32;

export interface StandardSource {
  id: string;
  version: string;
}

/** 入力の誤り。handler が 400 に変える。 */
export class StandardSourceInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StandardSourceInputError';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_STANDARD_SOURCE_ID_LENGTH &&
    STANDARD_SOURCE_ID_REGEX.test(value);
}

function isValidVersion(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_STANDARD_SOURCE_VERSION_LENGTH &&
    STANDARD_SOURCE_VERSION_REGEX.test(value);
}

/**
 * リクエストの `standardSource` を検証する。
 * undefined = 送られていない（古い画面。保存値を保つ）、null = 外す、
 * オブジェクト = `{id, version}` だけを返す（余計なキーは捨てる）。
 * @param value - リクエスト本文の `standardSource`
 */
export function validateStandardSource(value: unknown): StandardSource | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (!isPlainObject(value)) {
    throw new StandardSourceInputError('standardSource must be an object or null');
  }
  if (!isValidId(value.id)) {
    throw new StandardSourceInputError(
      `standardSource.id must be lowercase letters, digits and hyphens (at most ${MAX_STANDARD_SOURCE_ID_LENGTH} characters)`,
    );
  }
  if (!isValidVersion(value.version)) {
    throw new StandardSourceInputError(
      `standardSource.version must be MAJOR.MINOR.PATCH (at most ${MAX_STANDARD_SOURCE_VERSION_LENGTH} characters)`,
    );
  }
  return { id: value.id, version: value.version };
}

/**
 * 課題（Classrooms の item）またはみんなの課題の item の `standardSource`。
 * 値の無い課題（いままでの課題）と形の合わない値は null。
 * @param item - DynamoDB の item
 */
export function standardSourceOf(item: Record<string, unknown> | undefined): StandardSource | null {
  const source = item?.standardSource;
  if (!isPlainObject(source) || typeof source.id !== 'string' || typeof source.version !== 'string') {
    return null;
  }
  return { id: source.id, version: source.version };
}
