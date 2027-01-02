import { defineMessages } from 'react-intl';

/** スマホとのメッシュのお知らせの文。キーはお知らせの id（lib/alerts/index.jsx）。出すのは containers/use-play-mesh.js。 */
const playMeshMessages = defineMessages({
    playMeshJoined: {
        defaultMessage: 'Connected with a phone by mesh.',
        description: 'Told when the first phone that read the QR code was connected by mesh',
        id: 'gui.playShare.mesh.alert.joined',
    },
    playMeshTimeLimit: {
        defaultMessage: 'The mesh with the phones was disconnected because the time is up.',
        description: 'Told when the mesh with the phones ended by its time limit',
        id: 'gui.playShare.mesh.alert.timeLimit',
    },
    playMeshLost: {
        defaultMessage: 'The mesh with the phones was disconnected.',
        description: 'Told when the mesh with the phones was lost',
        id: 'gui.playShare.mesh.alert.lost',
    },
    playMeshFailed: {
        defaultMessage: 'Could not get ready to connect with phones by mesh.',
        description: 'Told when the mesh for the phones could not be started',
        id: 'gui.playShare.mesh.alert.failed',
    },
});

export { playMeshMessages };
