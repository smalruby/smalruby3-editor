// SPDX-License-Identifier: MIT
// ja-notation: the Ruby name of a parameter of a function. See ../LICENSE.
//
// The common test notation names arrays in capitals (`Data`), and a student
// may name a parameter so too (`関数 goukei(Data):`). A parameter of Ruby is a
// local variable, which cannot start with a capital (`def goukei(Data)` is an
// error), so the Ruby puts `_` before it (`def goukei(_Data)`), and the
// Japanese of a parameter that starts with `_` and a capital is the name
// without the `_`. A variable outside a function is not a local variable of
// the Ruby (the table names it), so its name is not changed here.

/** A name that starts with a capital letter. */
const CAPITAL_RE = /^[A-Z]/;

/** A Ruby name of a parameter written for a capital one (`_Data`). */
const RUBY_CAPITAL_RE = /^_[A-Z]/;

/**
 * The Ruby name of a parameter.
 * @param {string} name - The Japanese name (`Data`, `n`).
 * @returns {string} The Ruby name (`_Data`, `n`).
 */
const rubyParameterName = (name) => (CAPITAL_RE.test(name) ? `_${name}` : name);

/**
 * The Japanese name of a parameter.
 * @param {string} name - The Ruby name (`_Data`, `n`).
 * @returns {string} The Japanese name (`Data`, `n`).
 */
const jaParameterName = (name) => (RUBY_CAPITAL_RE.test(name) ? name.substring(1) : name);

export { jaParameterName, rubyParameterName };
