import { countGoogleStudents, listGoogleCourses } from '../handler';
import { googleClassroomMock } from '../google-classroom-mock';

// Google は、生徒を 1 回に 30 人・クラスを 100 個までしか返さない（本物の応答で確かめた）。続きを読まないと、
// 36 人のクラスが 30 席で取り込まれ、31 番以降の生徒の席が無くなる。

const callAs = (scenario: string) => {
  const paths: string[] = [];
  const call = async (path: string) => {
    paths.push(path);
    const response = googleClassroomMock(scenario, 'GET', path);
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  };
  return { call, paths };
};

describe('Google Classroom のクラスの一覧と人数', () => {
  test('30 人を超えるクラスは、続きを読んで数える', async () => {
    const { courses } = await listGoogleCourses(callAs('ok').call);
    const count = (section: string) => courses.find(c => c.name === '技術2027' && c.section === section)?.studentCount;
    expect(count('２年１組')).toBe(36);
    expect(count('２年３組')).toBe(30);
    expect(count('３年１組')).toBe(29);
    expect(count('３年２組')).toBe(0);
  });
  test('100 個を超えるクラスを全部返す', async () => {
    const { courses } = await listGoogleCourses(callAs('many').call);
    expect(courses).toHaveLength(120);
    expect(new Set(courses.map(c => c.courseId)).size).toBe(120);
  });
  test('1 クラスの名簿が読めなくても、一覧は返す', async () => {
    const { courses } = await listGoogleCourses(callAs('noroster').call);
    expect(courses).toHaveLength(11);
    expect(courses.every(c => c.studentCount === 0)).toBe(true);
  });
  test('クラスが無ければ空、一覧が断られたら失敗のまま伝える', async () => {
    expect((await listGoogleCourses(callAs('empty').call)).courses).toEqual([]);
    await expect(listGoogleCourses(callAs('denied').call)).rejects.toThrow('403');
  });
  test('クラスを作った日を渡す（同じ名前のクラスを見分けるため）', async () => {
    const call = async (path: string) => (path.includes('/students')
      ? {} : { courses: [{ id: 'c', name: '技術', creationTime: '2027-04-01T00:00:00Z' }] });
    expect((await listGoogleCourses(call)).courses[0]).toEqual({
      courseId: 'c', name: '技術', section: null, studentCount: 0, creationTime: '2027-04-01T00:00:00Z',
    });
  });
  test('続きの印が終わらなくても、読むのをやめる', async () => {
    let calls = 0;
    const call = async () => { calls++; return { students: [{}], nextPageToken: 'again' }; };
    await countGoogleStudents(call, 'c');
    expect(calls).toBeLessThanOrEqual(10);
  });
  test('同時に読む名簿は 10 クラスまで', async () => {
    let now = 0; let most = 0;
    const list = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, name: 'x' }));
    const call = async (path: string) => {
      if (!path.includes('/students')) return { courses: list };
      now++; most = Math.max(most, now);
      await new Promise(r => setTimeout(r, 1));
      now--;
      return {};
    };
    await listGoogleCourses(call);
    expect(most).toBe(10);
  });
});
