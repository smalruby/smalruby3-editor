/**
 * Make the page itself (not the window with its frame) the given size, and wait until it is.
 * @param {object} driver - The Selenium driver.
 * @param {number} width - The width of the page, in px.
 * @param {number} height - The height of the page, in px.
 */
export const setViewport = async (driver, width, height) => {
    await driver.manage().window().setRect({ width, height });
    const inner = await driver.executeScript('return [window.innerWidth, window.innerHeight];');
    await driver
        .manage()
        .window()
        .setRect({ width: width + (width - inner[0]), height: height + (height - inner[1]) });
    await driver.wait(
        () =>
            driver.executeScript(
                'return window.innerWidth === arguments[0] && window.innerHeight === arguments[1]',
                width,
                height,
            ),
        10000,
        `The page did not become ${width}x${height}`,
    );
};

/**
 * Wait until the editor of the Japanese tab is on the page.
 * @param {object} driver - The Selenium driver.
 * @param {boolean} phone - Whether the page has the phone layout.
 * @returns {Promise<void>} Resolved when the editor is ready.
 */
export const waitForJapaneseEditor = (driver, phone) =>
    driver.wait(
        () =>
            driver.executeScript(
                `const editor = window.monacoEditor;
                const rail = document.querySelector('[data-testid="mobile-side-rail"]');
                return Boolean(rail) === arguments[0] && Boolean(editor && editor.getModel()) &&
                    document.contains(editor.getDomNode()) && editor.getModel().getLanguageId() === 'dncl';`,
                phone,
            ),
        20000,
        'The Japanese tab did not open',
    );
