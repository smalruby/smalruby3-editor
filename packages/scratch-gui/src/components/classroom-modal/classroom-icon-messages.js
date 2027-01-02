import { defineMessages } from 'react-intl';

// Names of the icon buttons of class management (#1924 C11), defined once:
// ↻ is named「読み込み直す」everywhere (members tab, welcome back, the status
// and classmates' work panels).
const classroomIconMessages = defineMessages({
    refresh: {
        defaultMessage: 'Reload',
        description: 'Name of the ↻ button that reads the class status again',
        id: 'gui.classroom.refresh',
    },
});

export default classroomIconMessages;
