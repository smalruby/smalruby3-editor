import { useEffect, useState } from 'react';

/**
 * Whether a program waits for an input (`【外部からの入力】`, `聞いて待つ`): from the question of
 * the VM until its answer, or until the question is taken back (the program was stopped).
 * @param {object} vm - The VM.
 * @returns {boolean} True while it waits.
 */
const useRuntimeAsking = (vm) => {
    const [asking, setAsking] = useState(false);
    useEffect(() => {
        const runtime = vm && vm.runtime;
        if (!runtime || typeof runtime.on !== 'function') return () => {};
        // An input without words asks with an empty text; null takes the question back.
        const handleQuestion = (question) => setAsking(question !== null && typeof question !== 'undefined');
        const handleAnswer = () => setAsking(false);
        runtime.on('QUESTION', handleQuestion);
        // Before the sensing blocks, which ask the next question while they are told the answer.
        runtime.prependListener('ANSWER', handleAnswer);
        return () => {
            runtime.removeListener('QUESTION', handleQuestion);
            runtime.removeListener('ANSWER', handleAnswer);
        };
    }, [vm]);
    return asking;
};

export { useRuntimeAsking };
