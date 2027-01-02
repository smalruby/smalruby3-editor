import { defineMessages } from 'react-intl';

/** 見出しの名前。一覧の帯と、説明の札で使う。 */
const sectionMessages = defineMessages({
    important: {
        defaultMessage: 'Important',
        description: 'Heading of the important notices to every teacher in the notification center',
        id: 'gui.classroom.notifications.section.important',
    },
    news: {
        defaultMessage: "What's new",
        description: 'Heading of the news to every teacher in the notification center',
        id: 'gui.classroom.notifications.section.news',
    },
    personal: {
        defaultMessage: 'For you',
        description: 'Heading of the notices to this teacher only in the notification center',
        id: 'gui.classroom.notifications.section.personal',
    },
});

/** 青いボタン（行き先の種類ごと）。 */
const goMessages = defineMessages({
    classroom: {
        defaultMessage: 'Open the assignment',
        description: 'Button in a notification that opens the assignment it is about',
        id: 'gui.classroom.notifications.go.classroom',
    },
    share: {
        defaultMessage: 'Open the sharing screen',
        description: 'Button in a notification that opens the screen to share an assignment in みんなの課題',
        id: 'gui.classroom.notifications.go.share',
    },
    post: {
        defaultMessage: 'Open your post',
        description: 'Button in a notification that opens the teacher’s own posts in みんなの課題',
        id: 'gui.classroom.notifications.go.post',
    },
    guide: {
        defaultMessage: 'Open the guide page',
        description: 'Link in a notification that opens a page of the teacher guide in a new tab',
        id: 'gui.classroom.notifications.go.guide',
    },
});

/** 行き先が無い理由（青いボタンの代わり）。 */
const reasonMessages = defineMessages({
    notFound: {
        defaultMessage:
            'The assignment in this notification could not be found. ' +
            'It may have been deleted, or you may no longer manage it.',
        description: 'Shown when a notification links to an assignment the teacher does not have (#3860)',
        id: 'gui.classroom.notifications.classroomNotFound',
    },
    archived: {
        defaultMessage: 'The assignment in this notification is archived. Restore it from the archive to open it.',
        description: 'Shown when a notification links to an archived assignment (#3860)',
        id: 'gui.classroom.notifications.classroomArchived',
    },
    classArchived: {
        defaultMessage:
            'The class of the assignment in this notification is archived. ' +
            'Restore the class from the archive to open it.',
        description: 'Shown when a notification links to an assignment whose class is archived',
        id: 'gui.classroom.notifications.classArchived',
    },
    postNotFound: {
        defaultMessage: 'This post could not be found. It was deleted or is no longer public.',
        description: 'Shown when a notification links to a post of みんなの課題 that is gone',
        id: 'gui.classroom.notifications.postNotFound',
    },
    postNotMine: {
        defaultMessage: 'Only the teacher who shared this post can open it from here.',
        description: 'Shown when a notification links to a post of みんなの課題 shared by another teacher',
        id: 'gui.classroom.notifications.postNotMine',
    },
});

export { goMessages, reasonMessages, sectionMessages };
