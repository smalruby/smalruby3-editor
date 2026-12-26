import { defineMessages } from 'react-intl';

/**
 * The names of the practice game's rival AIs, by the value kept in the settings (RIVAL_STRATEGIES of
 * koshien-mock-config.js). The practice settings and the practice game both show these; the journal has the
 * same names in the translations of the koshien extension of scratch-vm (`koshien.journal.rival*`, #4735).
 */
const rivalMessages = defineMessages({
    goal: {
        defaultMessage: 'Heads for the goal',
        description: 'Rival AI option: goes straight for the goal',
        id: 'gui.koshienSettingsModal.rivalGoal',
    },
    item: {
        defaultMessage: 'Hunts for items',
        description: 'Rival AI option: prioritizes items',
        id: 'gui.koshienSettingsModal.rivalItem',
    },
    stop: {
        defaultMessage: 'Stands still',
        description: 'Rival AI option: never moves',
        id: 'gui.koshienSettingsModal.rivalStop',
    },
    random: {
        defaultMessage: 'Moves randomly',
        description: 'Rival AI option: moves at random',
        id: 'gui.koshienSettingsModal.rivalRandom',
    },
});

export default rivalMessages;
