// `expect(trace).toMatchVm(vm)`: 実行器の記録（trace-program.js）が、VM の記録（trace-ja-on-vm.js）と同じか。
const asText = (value) => (Array.isArray(value) ? value.map(String) : String(value));

/** VM の変数は、値を入れる前から 0（配列は空）である。 */
const isUntouched = (value) => value === '0' || (Array.isArray(value) && value.length === 0);

/**
 * 1 つの時点の変数を、VM と同じ形にそろえる。
 * @param {object} vars - 実行器の変数。
 * @param {object} vmVars - VM の変数。
 * @returns {object} 実行器の変数（まだ何も入っていない変数は、VM のはじめの値のまま）。
 */
const alignVars = (vars, vmVars) => {
    const all = {};
    Object.entries(vmVars).forEach(([name, value]) => {
        if (!(name in vars) && isUntouched(value)) all[name] = value;
    });
    Object.entries(vars).forEach(([name, value]) => {
        all[name] = asText(value);
    });
    return all;
};

expect.extend({
    toMatchVm(trace, vm, { until = null } = {}) {
        const steps = trace.steps.filter((step) => step.line !== null);
        // エラーで止まるプログラムは、止まった行まで同じかを見る（VM は止まらずに続ける）
        const vmSteps = until === null ? vm.steps : vm.steps.slice(0, until);
        const mine = steps.map((step, i) => ({
            line: step.line,
            out: step.out,
            vars: alignVars(step.vars, vmSteps[i] ? vmSteps[i].vars : {}),
        }));
        const actual = { steps: mine };
        const expected = { steps: vmSteps.map(({ line, out, vars }) => ({ line, out, vars })) };
        if (until === null) {
            actual.out = trace.out;
            expected.out = vm.out;
            actual.checks = trace.checks;
            expected.checks = vm.checks;
            actual.vars = alignVars(trace.steps[trace.steps.length - 1].vars, vm.vars);
            expected.vars = vm.vars;
        }
        const pass = this.equals(actual, expected);
        return { pass, message: () => this.utils.diff(expected, actual) || 'the same as the VM' };
    },
});
