import React from 'react';
import {FormattedMessage} from 'react-intl';

import kanirobo             from './smt/kanirobo.png';
import kaniroboInsetIconURL from './smt/kanirobo-small.png';

import kaniroboR             from './smt/kaniroboR.png';
import kaniroboRInsetIconURL from './smt/kaniroboR-small.png';

import kaniroboP             from './smt/kaniroboP.png';
import kaniroboPInsetIconURL from './smt/kaniroboP-small.png';

import mctboard             from './smt/mctboard.png';
import mctboardInsetIconURL from './smt/mctboard-small.png';

import rboard               from './smt/rboard.png'
import rboardInsetIconURL   from './smt/rboard-small.png';

import unifiedapi             from './smt/unifiedapi.png';
import unifiedapiInsetIconURL from './smt/unifiedapi-small.png';

import peripherals              from './smt/peripherals.png';
import peripheralsInsetIconURL  from './smt/peripherals-small.png';

import m5stack              from './smt/m5stack.png';
import m5stackInsetIconURL  from './smt/m5stack-small.png';

// === Smalruby: Start of Ruby String extension ===
//import ruby from './smalruby-ruby/index.jsx';
// === Smalruby: End of Ruby String extension ===

export default [
    {
        name: (
            <FormattedMessage
                defaultMessage="Kanirobo"
                description="Name for the 'Kanirobo' extension"
                id="gui.kanirobo.name"
            />
        ),
        extensionId: 'kanirobo',
        iconURL: kanirobo,
        insetIconURL: kaniroboInsetIconURL,
        description: (
            <FormattedMessage
                defaultMessage="Kanirobo Blocks"
                description="Description for the 'Kanirobo' extension"
                id="gui.kanirobo.description"
            />
        ),
        featured: true
    },
    {
        name: (
            <FormattedMessage
                defaultMessage="KaniroboR"
                description="Name for the 'KaniroboR' extension"
                id="gui.kaniroboR.name"
            />
        ),
        extensionId: 'kaniroboR',
        iconURL: kaniroboR,
        insetIconURL: kaniroboRInsetIconURL,
        description: (
            <FormattedMessage
                defaultMessage="KaniroboR Blocks"
                description="Description for the 'KaniroboR' extension"
                id="gui.kaniroboR.description"
            />
        ),
        featured: true
    },
    {
        name: (
            <FormattedMessage
                defaultMessage="KaniroboP"
                description="Name for the 'KaniroboP' extension"
                id="gui.kaniroboP.name"
            />
        ),
        extensionId: 'kaniroboP',
        iconURL: kaniroboP,
        insetIconURL: kaniroboPInsetIconURL,
        description: (
            <FormattedMessage
                defaultMessage="KaniroboP Blocks"
                description="Description for the 'KaniroboP' extension"
                id="gui.kaniroboP.description"
            />
        ),
        featured: true
    },
    {
        name: (
            <FormattedMessage
                defaultMessage="MCT-Board"
                description="Name for the 'mctboard' extension"
                id="gui.mctboard.name"
            />
        ),
        extensionId: 'mctboard',
        iconURL: mctboard,
        insetIconURL: mctboardInsetIconURL,
        description: (
            <FormattedMessage
                defaultMessage="Matsue-ct Board Blocks"
                description="Description for the 'mctboard' extension"
                id="gui.mctboard.description"
            />
        ),
        featured: true
    },
    {
        name: (
            <FormattedMessage
                defaultMessage="RBoard"
                description="Name for the 'RBoard' extension"
                id="gui.rboard.name"
            />
        ),
        extensionId: 'rboard',
        iconURL: rboard,
        insetIconURL: rboardInsetIconURL,
        description: (
            <FormattedMessage
                defaultMessage="RBoard Blocks"
                description="Description for the 'RBoard' extension"
                id="gui.rboard.description"
            />
        ),
        featured: true,
    },
    {
        name: (
            <FormattedMessage
                defaultMessage="UnifiedAPI"
                description="Name for the 'UnifiedAPI' extension"
                id="gui.unifiedapi.name"
            />
        ),
        extensionId: 'unifiedapi',
        iconURL: unifiedapi,
        insetIconURL: unifiedapiInsetIconURL,
        description: (
            <FormattedMessage
                defaultMessage="Unified I/O API Blocks"
                description="Description for the 'Unifiedapi' extension"
                id="gui.unifiedapi.description"
            />
        ),
        featured: true,
    },
/*    {
        name: (
            <FormattedMessage
                defaultMessage="UnifiedAPI (Object Oriented Programming)"
                description="Name for the 'UnifiedAPI OOP' extension"
                id="gui.unifiedapi2.name"
            />
        ),
        extensionId: 'unifiedapi2',
        iconURL: unifiedapi,
        insetIconURL: unifiedapiInsetIconURL,
        description: (
            <FormattedMessage
                defaultMessage="Unified I/O API Blocks"
                description="Description for the 'Unifiedapi2' extension"
                id="gui.unifiedapi2.description"
            />
        ),
        featured: true,
    },
*/
    {
        name: (
            <FormattedMessage
                defaultMessage="Peripherals"
                description="Name for the 'Peripherals' extension"
                id="gui.peripherals.name"
            />
        ),
        extensionId: 'peripherals',
        iconURL: peripherals,
        insetIconURL: peripheralsInsetIconURL,
        description: (
            <FormattedMessage
                defaultMessage="Peripherals (sensors)"
                description="Description for the 'peripherals' extension"
                id="gui.peripherals.description"
            />
        ),
        featured: true
    },
/*
    {
        name: (
            <FormattedMessage
                defaultMessage="Peripherals (Object Oriented Programming)"
                description="Name for the 'Peripherals OOP' extension"
                id="gui.peripherals2.name"
            />
        ),
        extensionId: 'peripherals2',
        iconURL: peripherals,
        insetIconURL: peripheralsInsetIconURL,
        description: (
            <FormattedMessage
                defaultMessage="Peripherals (sensors)"
                description="Description for the 'peripherals2' extension"
                id="gui.peripherals2.description"
            />
        ),
        featured: true
    },
*/	
    {
        name: (
            <FormattedMessage
                defaultMessage="M5unified"
                description="Name for the 'M5unified' extension"
                id="gui.m5unified.name"
            />
        ),
        extensionId: 'm5unified',
        iconURL: m5stack,
        insetIconURL: m5stackInsetIconURL,
        description: (
            <FormattedMessage
                defaultMessage="M5unified"
                description="Description for the 'M5unified' extension"
                id="gui.m5unified.description"
            />
        ),
        featured: true
    },    
/*    {
        name: (
            <FormattedMessage
                defaultMessage="M5unified (Object Oriented Programming)"
                description="Name for the 'M5unified OOP' extension"
                id="gui.m5unified2.name"
            />
        ),
        extensionId: 'm5unified2',
        iconURL: m5stack,
        insetIconURL: m5stackInsetIconURL,
        description: (
            <FormattedMessage
                defaultMessage="M5unified2"
                description="Description for the 'M5unified' extension"
                id="gui.m5unified2.description"
            />
        ),
        featured: true
    },    */
    // === Smalruby: Start of Ruby String extension ===
//    ruby
    // === Smalruby: End of Ruby String extension ===
];
