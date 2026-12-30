// jsdom の performance に mark / measure が無い（scratch-vm が、読み込むときと動かすときに呼ぶ）。
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};
