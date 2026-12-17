import { buildGooglePostedUpdate, googlePostedOf } from '../handler';

// Recording that an assignment was posted to Google Classroom (#3813), so the
// teacher's screen can show "posted" and keep the button from posting twice.

describe('buildGooglePostedUpdate', () => {
  test('records the courseWork id, its link and when it was posted', () => {
    const update = buildGooglePostedUpdate(
      { id: 'cw-1', alternateLink: 'https://classroom.google.com/c/x/a/cw-1' },
      '2026-12-14T03:00:00.000Z',
    );
    expect(update.UpdateExpression).toBe(
      'SET googleClassroomCourseWorkId = :cwId, googleClassroomAlternateLink = :link, googlePostedAt = :postedAt',
    );
    expect(update.ExpressionAttributeValues).toEqual({
      ':cwId': 'cw-1',
      ':link': 'https://classroom.google.com/c/x/a/cw-1',
      ':postedAt': '2026-12-14T03:00:00.000Z',
    });
  });
});

describe('googlePostedOf', () => {
  test('exposes the posted time and the courseWork id of a posted assignment', () => {
    expect(
      googlePostedOf({
        googleClassroomCourseWorkId: 'cw-1',
        googlePostedAt: '2026-12-14T03:00:00.000Z',
      }),
    ).toEqual({ googlePostedAt: '2026-12-14T03:00:00.000Z', googleClassroomCourseWorkId: 'cw-1' });
  });

  test('an assignment never posted reads as null', () => {
    expect(googlePostedOf({})).toEqual({ googlePostedAt: null, googleClassroomCourseWorkId: null });
    expect(googlePostedOf(undefined)).toEqual({ googlePostedAt: null, googleClassroomCourseWorkId: null });
  });

  // Rows posted before googlePostedAt existed keep only the courseWork id and
  // link. The time is unknown, so it stays null rather than being made up; the
  // id (and the existing googleClassroomAlternateLink) still mark it as posted.
  test('a row posted before the time was recorded keeps its id and no time', () => {
    expect(googlePostedOf({ googleClassroomCourseWorkId: 'cw-old' })).toEqual({
      googlePostedAt: null,
      googleClassroomCourseWorkId: 'cw-old',
    });
  });

  test('ignores malformed stored values', () => {
    expect(googlePostedOf({ googleClassroomCourseWorkId: 42, googlePostedAt: '' })).toEqual({
      googlePostedAt: null,
      googleClassroomCourseWorkId: null,
    });
  });
});
