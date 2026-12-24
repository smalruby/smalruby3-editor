import PropTypes from 'prop-types';
import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { reflectionProgramWidth } from '../../lib/classroom-reflection.js';
import styles from './student-reflection.css';

/**
 * ふりかえりのプログラムの画像と枠（#4819）。小さいプログラムは全部見える大きさにし、文字が読める下限まで縮めても
 * 入らないものだけ枠の中でスクロールする（大きさの決まりは `reflectionProgramWidth`）。
 * 画像が変わるときは `key` で作り直す（前の画像の大きさ・スクロールの位置を引き継がない）。
 * @param {object} props - component props
 * @param {string} props.alt - 画像の代わりの文
 * @param {string} props.src - 画像の URL
 * @param {?string} props.submittedAt - 提出した日時（昔の提出は画像の倍率が違う）
 * @returns {React.ReactElement} the frame with the image
 */
const StudentReflectionProgram = ({ alt, src, submittedAt }) => {
    const frameRef = useRef(null);
    const [natural, setNatural] = useState(null);
    const [failed, setFailed] = useState(false);
    const [width, setWidth] = useState(null);

    const handleLoad = useCallback((e) => {
        setNatural({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight });
    }, []);
    const handleError = useCallback(() => setFailed(true), []);

    useLayoutEffect(() => {
        const frame = frameRef.current;
        let observer = null;
        if (frame && natural) {
            // clientWidth はスクロールバーが出ると変わり、大きさが行ったり来たりするので、枠線だけを引く
            const measure = () =>
                setWidth(
                    reflectionProgramWidth({
                        naturalWidth: natural.width,
                        naturalHeight: natural.height,
                        frameWidth: frame.offsetWidth - frame.clientLeft * 2,
                        frameHeight: frame.offsetHeight - frame.clientTop * 2,
                        submittedAt,
                    }),
                );
            measure();
            // 画面の向きや大きさが変わると、枠の大きさも変わる
            if (typeof ResizeObserver !== 'undefined') {
                observer = new ResizeObserver(measure);
                observer.observe(frame);
            }
        }
        return () => {
            if (observer) observer.disconnect();
        };
    }, [natural, submittedAt]);

    return (
        <div className={styles.programFrame} data-testid="reflection-program-frame" ref={frameRef}>
            <img
                alt={alt}
                className={styles.programImage}
                // 大きさが決まるまでは隠す（読みこみの途中で大きく出てから縮むのを見せない）。読めなければ代わりの文を出す
                data-sized={width !== null || failed ? 'true' : 'false'}
                data-testid="reflection-program-image"
                src={src}
                style={width === null ? null : { width: `${width}px` }}
                onError={handleError}
                onLoad={handleLoad}
            />
        </div>
    );
};

StudentReflectionProgram.propTypes = {
    alt: PropTypes.string.isRequired,
    src: PropTypes.string.isRequired,
    submittedAt: PropTypes.string,
};

export default StudentReflectionProgram;
