/**
 * Delete-snapshot archiver tests (issue #1053).
 *
 * The decision matrix (which stream records become S3 snapshots, and where)
 * is pure — snapshotPlanForRecord / tableSpecFromArn — so it is pinned
 * exhaustively here. The handler is exercised with the S3 client mocked to
 * prove the retry contract: malformed records are skipped, S3 failures throw.
 */

const mockS3Send = jest.fn();
jest.mock('@aws-sdk/client-s3', () => {
  const actual = jest.requireActual('@aws-sdk/client-s3');
  return {
    ...actual,
    S3Client: jest.fn(() => ({ send: mockS3Send })),
  };
});

import { filesPlanForRecord, handler, snapshotPlanForRecord, tableSpecFromArn } from '../archiver';

const arn = (tableName: string) =>
  `arn:aws:dynamodb:ap-northeast-1:123456789012:table/${tableName}/stream/2026-07-17T00:00:00.000`;

const removeRecord = (tableName: string, oldImage: Record<string, unknown>) => ({
  eventID: 'evt-1',
  eventName: 'REMOVE' as const,
  eventSourceARN: arn(tableName),
  dynamodb: {
    ApproximateCreationDateTime: 1789000000,
    OldImage: oldImage,
  },
});

const classroomImage = {
  classroomId: { S: 'c1' },
  className: { S: '2年1組' },
  studentCount: { N: '30' },
  ttl: { N: '1790000000' },
};

describe('tableSpecFromArn', () => {
  test('resolves stage-suffixed and prod table names', () => {
    expect(tableSpecFromArn(arn('Classrooms-stg'))?.kind).toBe('classrooms');
    expect(tableSpecFromArn(arn('Classrooms'))?.kind).toBe('classrooms');
    expect(tableSpecFromArn(arn('ClassroomMemberships-stg'))?.kind).toBe('memberships');
    expect(tableSpecFromArn(arn('ClassroomSubmissions'))?.kind).toBe('submissions');
    expect(tableSpecFromArn(arn('ClassroomGroups-stg'))?.kind).toBe('groups');
    expect(tableSpecFromArn(arn('ClassroomLessonProgress-stg'))?.kind).toBe('lesson-progress');
    expect(tableSpecFromArn(arn('ClassroomLessonProgress'))?.kind).toBe('lesson-progress');
  });

  test('ignores unknown tables and malformed ARNs', () => {
    expect(tableSpecFromArn(arn('ClassroomKickRequests-stg'))).toBeNull();
    expect(tableSpecFromArn('not-an-arn')).toBeNull();
    expect(tableSpecFromArn(undefined)).toBeNull();
  });
});

describe('snapshotPlanForRecord', () => {
  test('archives a removed classroom with metadata', () => {
    const plan = snapshotPlanForRecord(removeRecord('Classrooms-stg', classroomImage) as never);
    expect(plan?.key).toBe('ddb-archive/classrooms/c1.json');
    const body = JSON.parse(plan!.body);
    expect(body.table).toBe('classrooms');
    expect(body.deletedAt).toBe(new Date(1789000000 * 1000).toISOString());
    expect(body.eventId).toBe('evt-1');
    expect(body.item).toEqual({
      classroomId: 'c1',
      className: '2年1組',
      studentCount: 30,
      ttl: 1790000000,
    });
  });

  test('uses pk/sk two-level keys for memberships and submissions', () => {
    const membership = snapshotPlanForRecord(removeRecord('ClassroomMemberships-stg', {
      classroomId: { S: 'c1' },
      memberId: { S: 'seat-05' },
      displayName: { S: 'たろう' },
    }) as never);
    expect(membership?.key).toBe('ddb-archive/memberships/c1/seat-05.json');

    const submission = snapshotPlanForRecord(removeRecord('ClassroomSubmissions', {
      classroomId: { S: 'c1' },
      submissionId: { S: 'sub-1' },
      s3Key: { S: 'c1/sub-1/project.sb3' },
    }) as never);
    expect(submission?.key).toBe('ddb-archive/submissions/c1/sub-1.json');
  });

  test('snapshots lesson progress per assignment and seat (#1597)', () => {
    const plan = snapshotPlanForRecord(removeRecord('ClassroomLessonProgress-stg', {
      classroomId: { S: 'c1' },
      memberId: { S: 'seat-07' },
    }) as never);
    expect(plan?.key).toBe('ddb-archive/lesson-progress/c1/seat-07.json');
  });

  test('skips eval-quota counter rows in the Classrooms table', () => {
    const plan = snapshotPlanForRecord(removeRecord('Classrooms-stg', {
      classroomId: { S: 'eval-quota#teacher#2026-07-17' },
      count: { N: '3' },
    }) as never);
    expect(plan).toBeNull();
  });

  test('skips kick markers in the Memberships table (issue #1821)', () => {
    const plan = snapshotPlanForRecord(removeRecord('ClassroomMemberships-stg', {
      classroomId: { S: 'kicked#c1' },
      memberId: { S: 'seat-03#0123456789abcdef' },
      kicked: { BOOL: true },
    }) as never);
    expect(plan).toBeNull();
  });

  test('skips non-REMOVE events, unknown tables, and missing images', () => {
    const insert = { ...removeRecord('Classrooms-stg', classroomImage), eventName: 'INSERT' as const };
    expect(snapshotPlanForRecord(insert as never)).toBeNull();

    expect(snapshotPlanForRecord(removeRecord('ClassroomKickRequests-stg', {
      classroomId: { S: 'c1' },
      requestId: { S: 'r1' },
    }) as never)).toBeNull();

    const noImage = { eventName: 'REMOVE' as const, eventSourceARN: arn('Classrooms-stg'), dynamodb: {} };
    expect(snapshotPlanForRecord(noImage as never)).toBeNull();
  });

  test('sanitizes path separators in key values', () => {
    const plan = snapshotPlanForRecord(removeRecord('Classrooms-stg', {
      classroomId: { S: 'a/b' },
    }) as never);
    expect(plan?.key).toBe('ddb-archive/classrooms/a_b.json');
  });
});

describe('handler', () => {
  beforeEach(() => {
    mockS3Send.mockReset();
  });

  test('writes one snapshot per archivable record and skips the rest', async () => {
    mockS3Send.mockResolvedValue({});
    await handler({
      Records: [
        removeRecord('Classrooms-stg', classroomImage),
        { ...removeRecord('Classrooms-stg', classroomImage), eventName: 'INSERT' },
        removeRecord('ClassroomKickRequests-stg', { classroomId: { S: 'c1' }, requestId: { S: 'r1' } }),
      ],
    } as never);

    expect(mockS3Send).toHaveBeenCalledTimes(1);
    const putInput = mockS3Send.mock.calls[0][0].input;
    expect(putInput.Key).toBe('ddb-archive/classrooms/c1.json');
    expect(putInput.ContentType).toBe('application/json');
  });

  test('throws when an S3 write fails so the stream retries', async () => {
    mockS3Send.mockRejectedValue(new Error('boom'));
    await expect(handler({
      Records: [removeRecord('Classrooms-stg', classroomImage)],
    } as never)).rejects.toThrow('1 snapshot write(s) or file mark(s) failed');
  });
});

describe('filesPlanForRecord (issue #3280)', () => {
  const insertRecord = (tableName: string, keys: Record<string, unknown>) => ({
    eventID: 'evt-2',
    eventName: 'INSERT' as const,
    eventSourceARN: arn(tableName),
    dynamodb: { Keys: keys },
  });

  test('消えた提出の行は、その提出のファイルに期限切れの印を付ける', () => {
    expect(filesPlanForRecord(removeRecord('ClassroomSubmissions-stg', {
      classroomId: { S: 'c1' },
      submissionId: { S: 'sub-1' },
    }) as never)).toEqual({ action: 'mark', prefix: 'c1/sub-1/' });
  });

  test('消えた課題の行は、課題のファイル（assignment/）に印を付ける', () => {
    expect(filesPlanForRecord(removeRecord('Classrooms', {
      ...classroomImage,
      joinCode: { S: 'abc234' },
    }) as never)).toEqual({ action: 'mark', prefix: 'c1/assignment/' });
  });

  test('採点・数の行・課題でない行は印を付けない', () => {
    expect(filesPlanForRecord(removeRecord('Classrooms', {
      classroomId: { S: 'grading#c1' },
      joinCode: { S: 'abc234' },
    }) as never)).toBeNull();
    expect(filesPlanForRecord(removeRecord('Classrooms', {
      classroomId: { S: 'eval-quota#t#2026-07-17' },
    }) as never)).toBeNull();
    expect(filesPlanForRecord(removeRecord('Classrooms', classroomImage) as never)).toBeNull();
  });

  test('席・クラス・レッスンの行は、ファイルを持たないので何もしない', () => {
    expect(filesPlanForRecord(removeRecord('ClassroomMemberships', {
      classroomId: { S: 'c1' },
      memberId: { S: 'seat-01' },
    }) as never)).toBeNull();
    expect(filesPlanForRecord(removeRecord('ClassroomGroups', { groupId: { S: 'g1' } }) as never)).toBeNull();
  });

  test('キーにパスの区切りがあれば、ほかのファイルに触れないよう何もしない', () => {
    expect(filesPlanForRecord(removeRecord('ClassroomSubmissions', {
      classroomId: { S: 'c1/x' },
      submissionId: { S: 'sub-1' },
    }) as never)).toBeNull();
    expect(filesPlanForRecord(removeRecord('ClassroomSubmissions', {
      classroomId: { S: 'c1' },
      submissionId: { S: '' },
    }) as never)).toBeNull();
  });

  test('課題の行が戻った（復元の INSERT）ときは、課題の下のファイルの印を外す', () => {
    expect(filesPlanForRecord(insertRecord('Classrooms-stg', { classroomId: { S: 'c1' } }) as never))
      .toEqual({ action: 'unmark', prefix: 'c1/' });
    expect(filesPlanForRecord(insertRecord('Classrooms-stg', { classroomId: { S: 'grading#c1' } }) as never))
      .toBeNull();
    expect(filesPlanForRecord(insertRecord('ClassroomSubmissions-stg', {
      classroomId: { S: 'c1' },
      submissionId: { S: 'sub-1' },
    }) as never)).toBeNull();
  });

  test('MODIFY は何もしない', () => {
    const modify = { ...removeRecord('Classrooms', { ...classroomImage, joinCode: { S: 'abc234' } }), eventName: 'MODIFY' };
    expect(filesPlanForRecord(modify as never)).toBeNull();
  });
});

describe('handler — 期限切れの印 (issue #3280)', () => {
  beforeEach(() => {
    mockS3Send.mockReset();
  });

  const submissionRemove = removeRecord('ClassroomSubmissions-stg', {
    classroomId: { S: 'c1' },
    submissionId: { S: 'sub-1' },
  });

  const s3With = (objects: Record<string, Record<string, unknown>>) =>
    async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      const name = command.constructor.name;
      if (name === 'ListObjectsV2Command') {
        const prefix = command.input.Prefix as string;
        return { Contents: Object.keys(objects).filter(k => k.startsWith(prefix)).map(Key => ({ Key })) };
      }
      if (name === 'HeadObjectCommand') {
        const head = objects[command.input.Key as string];
        if (!head) {
          const err = new Error('NotFound') as Error & { $metadata?: { httpStatusCode: number } };
          err.name = 'NotFound';
          err.$metadata = { httpStatusCode: 404 };
          throw err;
        }
        return head;
      }
      return {};
    };

  const copies = () => mockS3Send.mock.calls
    .map(c => c[0])
    .filter((c: { constructor: { name: string } }) => c.constructor.name === 'CopyObjectCommand')
    .map((c: { input: Record<string, unknown> }) => c.input);

  test('提出のファイルを置き直して、期限切れのタグと印を付ける', async () => {
    mockS3Send.mockImplementation(s3With({
      'c1/sub-1/project.sb3': { ContentType: 'application/octet-stream', Metadata: {} },
      'c1/sub-1/thumbnail.png': { ContentType: 'image/png', Metadata: { a: 'b' } },
      'c1/sub-2/project.sb3': { ContentType: 'application/octet-stream', Metadata: {} },
    }));

    await handler({ Records: [submissionRemove] } as never);

    const list = mockS3Send.mock.calls.map(c => c[0]).find(
      (c: { constructor: { name: string } }) => c.constructor.name === 'ListObjectsV2Command');
    expect(list.input.Prefix).toBe('c1/sub-1/');
    const done = copies();
    expect(done.map(c => c.Key).sort()).toEqual(['c1/sub-1/project.sb3', 'c1/sub-1/thumbnail.png']);
    const thumb = done.find(c => c.Key === 'c1/sub-1/thumbnail.png')!;
    expect(thumb.CopySource).toMatch(/\/c1\/sub-1\/thumbnail\.png$/);
    expect(thumb.MetadataDirective).toBe('REPLACE');
    expect(thumb.ContentType).toBe('image/png');
    expect(thumb.TaggingDirective).toBe('REPLACE');
    expect(thumb.Tagging).toBe('classroom-retention=expired');
    expect((thumb.Metadata as Record<string, string>).a).toBe('b');
    expect((thumb.Metadata as Record<string, string>)['expired-at']).toBe(new Date(1789000000 * 1000).toISOString());
  });

  test('印がもう付いているファイルは置き直さない（再試行で期限を延ばさない）', async () => {
    mockS3Send.mockImplementation(s3With({
      'c1/sub-1/project.sb3': { ContentType: 'application/octet-stream', Metadata: { 'expired-at': '2026-01-01T00:00:00.000Z' } },
    }));
    await handler({ Records: [submissionRemove] } as never);
    expect(copies()).toHaveLength(0);
  });

  test('ファイルが無い（差し替えで先に消えた）ときは何もしない', async () => {
    mockS3Send.mockImplementation(s3With({}));
    await handler({ Records: [submissionRemove] } as never);
    expect(copies()).toHaveLength(0);
  });

  test('一覧と調べるあいだに消えたファイルは飛ばす', async () => {
    mockS3Send.mockImplementation(async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      if (command.constructor.name === 'ListObjectsV2Command') return { Contents: [{ Key: 'c1/sub-1/project.sb3' }] };
      return s3With({})(command);
    });
    await handler({ Records: [submissionRemove] } as never);
    expect(copies()).toHaveLength(0);
  });

  test('復元で課題の行が戻ったら、印を外して置き直す', async () => {
    mockS3Send.mockImplementation(s3With({
      'c1/sub-1/project.sb3': { ContentType: 'application/octet-stream', Metadata: { 'expired-at': '2026-01-01T00:00:00.000Z', a: 'b' } },
      'c1/assignment/starter-x.sb3': { ContentType: 'application/octet-stream', Metadata: {} },
    }));
    await handler({
      Records: [{
        eventID: 'evt-3',
        eventName: 'INSERT',
        eventSourceARN: arn('Classrooms-stg'),
        dynamodb: { Keys: { classroomId: { S: 'c1' } } },
      }],
    } as never);
    const done = copies();
    expect(done).toHaveLength(1);
    expect(done[0].Key).toBe('c1/sub-1/project.sb3');
    expect(done[0].MetadataDirective).toBe('REPLACE');
    expect(done[0].TaggingDirective).toBe('REPLACE');
    expect(done[0].Tagging).toBeUndefined();
    expect(done[0].Metadata).toEqual({ a: 'b' });
    // 復元の INSERT は控えを書かない
    const puts = mockS3Send.mock.calls.filter(c => c[0].constructor.name === 'PutObjectCommand');
    expect(puts).toHaveLength(0);
  });

  test('一覧が続くとき（1000 件より多い）は続きも読む', async () => {
    let listCalls = 0;
    mockS3Send.mockImplementation(async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      if (command.constructor.name === 'ListObjectsV2Command') {
        listCalls++;
        return command.input.ContinuationToken
          ? { Contents: [{ Key: 'c1/sub-1/b' }] }
          : { Contents: [{ Key: 'c1/sub-1/a' }], IsTruncated: true, NextContinuationToken: 't' };
      }
      if (command.constructor.name === 'HeadObjectCommand') return { Metadata: {} };
      return {};
    });
    await handler({ Records: [submissionRemove] } as never);
    expect(listCalls).toBe(2);
    expect(copies().map(c => c.Key)).toEqual(['c1/sub-1/a', 'c1/sub-1/b']);
  });

  test('調べたあと、置き直す前に消えたファイルは飛ばす（バッチを失敗にしない）', async () => {
    mockS3Send.mockImplementation(async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      if (command.constructor.name === 'CopyObjectCommand') {
        const err = new Error('NoSuchKey') as Error & { $metadata?: { httpStatusCode: number } };
        err.name = 'NoSuchKey';
        err.$metadata = { httpStatusCode: 404 };
        throw err;
      }
      return s3With({ 'c1/sub-1/project.sb3': { Metadata: {} } })(command);
    });
    await expect(handler({ Records: [submissionRemove] } as never)).resolves.toBeUndefined();
  });

  test('置き直しに失敗したら投げて、ストリームに再試行させる', async () => {
    mockS3Send.mockImplementation(async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      if (command.constructor.name === 'CopyObjectCommand') throw new Error('boom');
      return s3With({ 'c1/sub-1/project.sb3': { Metadata: {} } })(command);
    });
    await expect(handler({ Records: [submissionRemove] } as never)).rejects.toThrow('failed');
  });
});
