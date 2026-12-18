import React from 'react';
import styles from './classroom-modal.css';

// 保存期限の印（#3903）。色は文字の色（currentColor）を使う。
// 絵文字の ⌛ は色つきで出て灰色の地に沈まないので、形を自前で描く。
// 課題のボードの札・開いた中と、課題詳細の保存期限（#4059）で使う。
export const WarningIcon = () => (
    <svg aria-hidden="true" className={styles.boardRowExpiryIcon} data-icon="warning" viewBox="0 0 16 16">
        <path d="M8 1.5 15 14H1z" fill="currentColor" />
        <path d="M8 6v4" stroke="white" strokeWidth="1.6" />
        <circle cx="8" cy="11.8" fill="white" r=".9" />
    </svg>
);

export const HourglassIcon = () => (
    <svg aria-hidden="true" className={styles.boardRowExpiryIcon} data-icon="hourglass" viewBox="0 0 16 16">
        <path
            d="M4 1.5h8M4 14.5h8M4.5 1.5c0 4 7 4 7 6.5s-7 2.5-7 6.5M11.5 1.5c0 4-7 4-7 6.5s7 2.5 7 6.5"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="1.5"
        />
    </svg>
);
