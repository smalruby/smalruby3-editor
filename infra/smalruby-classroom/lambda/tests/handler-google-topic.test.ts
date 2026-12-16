import {
  GoogleAPIError,
  normalizeGoogleTopicName,
  postCourseWorkWithTopic,
  type GoogleClassroomCall,
} from '../handler';

// Issue #3823: post the assignment inside the unit's topic of the Google
// Classroom course. The Google API is replaced by a recording fake.

interface Recorded {
  path: string;
  method: string;
  body: unknown;
  operation: string;
}

type Responder = (req: Recorded) => unknown;

function fakeCall(responders: Record<string, Responder>): { call: GoogleClassroomCall; calls: Recorded[] } {
  const calls: Recorded[] = [];
  const call: GoogleClassroomCall = async (path, method = 'GET', body, operation = '') => {
    const req = { path, method, body, operation };
    calls.push(req);
    const key = `${method} ${path.split('?')[0]}`;
    const responder = responders[key];
    if (!responder) throw new Error(`unexpected call: ${key}`);
    return responder(req);
  };
  return { call, calls };
}

const COURSE_ID = 'course-1';
const COURSE_WORK = {
  title: 'ねこを動かそう',
  workType: 'ASSIGNMENT',
  state: 'PUBLISHED',
  materials: [{ link: { url: 'https://smalruby.app/', title: 'スモウルビーで開く' } }],
};
const POSTED = { id: 'cw-1', alternateLink: 'https://classroom.google.com/c/x/a/cw-1' };
const TOPICS = `GET courses/${COURSE_ID}/topics`;
const CREATE_TOPIC = `POST courses/${COURSE_ID}/topics`;
const POST_WORK = `POST courses/${COURSE_ID}/courseWork`;

describe('postCourseWorkWithTopic', () => {
  test('puts the course work into an existing topic with the same name', async () => {
    const { call, calls } = fakeCall({
      [TOPICS]: () => ({ topic: [{ topicId: 't-other', name: '別の単元' }, { topicId: 't-1', name: '単元 1' }] }),
      [POST_WORK]: () => POSTED,
    });
    const result = await postCourseWorkWithTopic(call, COURSE_ID, COURSE_WORK, '単元 1', 'postCourseWork');
    expect(result).toEqual({ courseWork: POSTED, topicApplied: true });
    expect(calls.map(c => `${c.method} ${c.path.split('?')[0]}`)).toEqual([TOPICS, POST_WORK]);
    expect(calls[1].body).toEqual({ ...COURSE_WORK, topicId: 't-1' });
    expect(calls[1].operation).toBe('postCourseWork');
  });

  test('creates the topic when the course has none with that name', async () => {
    const { call, calls } = fakeCall({
      [TOPICS]: () => ({ topic: [{ topicId: 't-other', name: '別の単元' }] }),
      [CREATE_TOPIC]: () => ({ topicId: 't-new', name: '単元 1' }),
      [POST_WORK]: () => POSTED,
    });
    const result = await postCourseWorkWithTopic(call, COURSE_ID, COURSE_WORK, '単元 1', 'postCourseWork');
    expect(result).toEqual({ courseWork: POSTED, topicApplied: true });
    expect(calls[1].body).toEqual({ name: '単元 1' });
    expect(calls[2].body).toEqual({ ...COURSE_WORK, topicId: 't-new' });
  });

  test('creates the topic when the course has no topics at all', async () => {
    const { call, calls } = fakeCall({
      [TOPICS]: () => ({}),
      [CREATE_TOPIC]: () => ({ topicId: 't-new', name: '単元 1' }),
      [POST_WORK]: () => POSTED,
    });
    const result = await postCourseWorkWithTopic(call, COURSE_ID, COURSE_WORK, '単元 1', 'postCourseWork');
    expect(result.topicApplied).toBe(true);
    expect(calls[2].body).toEqual({ ...COURSE_WORK, topicId: 't-new' });
  });

  test('follows nextPageToken to find a topic on a later page', async () => {
    const { call, calls } = fakeCall({
      [TOPICS]: (req) =>
        req.path.includes('pageToken=p2')
          ? { topic: [{ topicId: 't-2', name: '単元 1' }] }
          : { topic: [{ topicId: 't-other', name: '別の単元' }], nextPageToken: 'p2' },
      [POST_WORK]: () => POSTED,
    });
    const result = await postCourseWorkWithTopic(call, COURSE_ID, COURSE_WORK, '単元 1', 'postCourseWork');
    expect(result.topicApplied).toBe(true);
    expect(calls.filter(c => c.method === 'POST' && c.path.endsWith('/topics'))).toHaveLength(0);
    expect(calls[calls.length - 1].body).toEqual({ ...COURSE_WORK, topicId: 't-2' });
  });

  test('posts without a topic when listing topics is forbidden (scope not granted)', async () => {
    const { call, calls } = fakeCall({
      [TOPICS]: () => {
        throw new GoogleAPIError(403, 'Google Classroom API error: 403', 'PERMISSION_DENIED', 'scope');
      },
      [POST_WORK]: () => POSTED,
    });
    const result = await postCourseWorkWithTopic(call, COURSE_ID, COURSE_WORK, '単元 1', 'postCourseWork');
    expect(result).toEqual({ courseWork: POSTED, topicApplied: false });
    expect(calls[calls.length - 1].body).toEqual(COURSE_WORK);
  });

  test('posts without a topic when creating the topic is forbidden', async () => {
    const { call, calls } = fakeCall({
      [TOPICS]: () => ({ topic: [] }),
      [CREATE_TOPIC]: () => {
        throw new GoogleAPIError(403, 'Google Classroom API error: 403', 'PERMISSION_DENIED', 'scope');
      },
      [POST_WORK]: () => POSTED,
    });
    const result = await postCourseWorkWithTopic(call, COURSE_ID, COURSE_WORK, '単元 1', 'postCourseWork');
    expect(result).toEqual({ courseWork: POSTED, topicApplied: false });
    expect(calls[calls.length - 1].body).toEqual(COURSE_WORK);
  });

  test.each([
    [400, 'FAILED_PRECONDITION', 'the course hit its topic limit'],
    [409, 'ALREADY_EXISTS', 'a concurrent post created the same name first'],
    [503, 'UNAVAILABLE', 'Google hiccups'],
  ])('posts without a topic when creating the topic fails with %i (%s: %s)', async (status, googleStatus) => {
    const { call, calls } = fakeCall({
      [TOPICS]: () => ({ topic: [] }),
      [CREATE_TOPIC]: () => {
        throw new GoogleAPIError(status, `Google Classroom API error: ${status}`, googleStatus, '');
      },
      [POST_WORK]: () => POSTED,
    });
    const result = await postCourseWorkWithTopic(call, COURSE_ID, COURSE_WORK, '単元 1', 'postCourseWork');
    expect(result).toEqual({ courseWork: POSTED, topicApplied: false });
    expect(calls[calls.length - 1].body).toEqual(COURSE_WORK);
  });

  test('an expired token (401) is not swallowed (the course work post would fail the same way)', async () => {
    const { call } = fakeCall({
      [TOPICS]: () => {
        throw new GoogleAPIError(401, 'Google Classroom API error: 401', 'UNAUTHENTICATED', '', 'postCourseWork');
      },
      [POST_WORK]: () => POSTED,
    });
    await expect(
      postCourseWorkWithTopic(call, COURSE_ID, COURSE_WORK, '単元 1', 'postCourseWork'),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  test('a 404 is not swallowed (the course work post would fail the same way)', async () => {
    const { call } = fakeCall({
      [TOPICS]: () => {
        throw new GoogleAPIError(404, 'Google Classroom API error: 404', 'NOT_FOUND', '', 'postCourseWork');
      },
      [POST_WORK]: () => POSTED,
    });
    await expect(
      postCourseWorkWithTopic(call, COURSE_ID, COURSE_WORK, '単元 1', 'postCourseWork'),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test('topic calls carry the same operation so a 404 maps to the same reason', async () => {
    const { call, calls } = fakeCall({
      [TOPICS]: () => ({ topic: [] }),
      [CREATE_TOPIC]: () => ({ topicId: 't-new' }),
      [POST_WORK]: () => POSTED,
    });
    await postCourseWorkWithTopic(call, COURSE_ID, COURSE_WORK, '単元 1', 'postCourseWorkAsLinker');
    expect(calls.map(c => c.operation)).toEqual([
      'postCourseWorkAsLinker',
      'postCourseWorkAsLinker',
      'postCourseWorkAsLinker',
    ]);
  });

  test('without a topic name it posts exactly as before', async () => {
    const { call, calls } = fakeCall({ [POST_WORK]: () => POSTED });
    const result = await postCourseWorkWithTopic(call, COURSE_ID, COURSE_WORK, '', 'postCourseWork');
    expect(result).toEqual({ courseWork: POSTED, topicApplied: false });
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual(COURSE_WORK);
  });
});

describe('normalizeGoogleTopicName', () => {
  test('absent means no topic', () => {
    expect(normalizeGoogleTopicName(undefined)).toBe('');
    expect(normalizeGoogleTopicName(null)).toBe('');
  });

  test('trims the name and treats a blank one as no topic', () => {
    expect(normalizeGoogleTopicName('  単元 1  ')).toBe('単元 1');
    expect(normalizeGoogleTopicName('   ')).toBe('');
  });

  test('rejects a non-string', () => {
    expect(() => normalizeGoogleTopicName(42)).toThrow('topicName must be a string');
  });

  test('rejects a name over 100 characters', () => {
    expect(normalizeGoogleTopicName('あ'.repeat(100))).toBe('あ'.repeat(100));
    expect(() => normalizeGoogleTopicName('あ'.repeat(101))).toThrow('100 characters or less');
  });
});
