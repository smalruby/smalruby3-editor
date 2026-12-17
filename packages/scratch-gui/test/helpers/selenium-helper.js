// some server-side things don't fully fail until a 90-second timeout
// allow time for that so we get a more specific error message
jest.setTimeout(95000);

// Retry flaky tests once to mitigate transient CI failures
// (e.g., ChromeDriver session crashes, resource contention)
jest.retryTimes(1);

import {promises as fs} from 'fs';
import path from 'path';

import bindAll from 'lodash.bindall';
import webdriver from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome';

import packageJson from '../../package.json';
// === Smalruby: Start of getLogs SEVERE filter ===
import {filterBrowserLogs} from './ignorable-severe-logs';
// === Smalruby: End of getLogs SEVERE filter ===
// === Smalruby: Start of devcontainer egress proxy ===
import {chromeProxyArgs} from './browser-proxy-args';
// === Smalruby: End of devcontainer egress proxy ===
// === Smalruby: Start of WebGL via SwiftShader ===
import {
    chromeWebglArgs,
    isWebglModalBlocking,
    WEBGL_PROBE_SCRIPT,
    webglUnavailableMessage
} from './browser-webgl-args';
// === Smalruby: End of WebGL via SwiftShader ===

const {By, until} = webdriver;

const USE_HEADLESS = process.env.USE_HEADLESS !== 'no';
const IS_ROOT_USER = process.getuid && process.getuid() === 0;

// The main reason for this timeout is so that we can control the timeout message and report details;
// if we hit the Jasmine default timeout then we get a terse message that we can't control.
// The Jasmine default timeout is 30 seconds so make sure this is lower.
const DEFAULT_TIMEOUT_MILLISECONDS = 20 * 1000;

// There doesn't seem to be a way to ask Jest (or jest-junit) for its output directory. The idea here is that if we
// change the way we define the output directory in package.json, move it to a separate config file, etc.,
// a helpful error is better than a confusing error or silently dropping error output from CI.
const testResultsDir = packageJson.jest.reporters
    .map(r => r[1].outputDirectory)
    .filter(x => x)[0];
if (!testResultsDir) {
    throw new Error('Could not determine Jest test results directory');
}

/**
 * Recursively check if this error or any errors in its causal chain have been "enhanced" by `enhanceError`.
 * @param {Error} error The error to check.
 * @returns {boolean} True if the error or any of its causes have been enhanced.
 */
const isEnhancedError = error => {
    while (error) {
        if (error.scratchEnhancedError) {
            return true;
        }
        error = error.cause;
    }
    return false;
};

/**
 * Add more debug information to an error:
 * - Merge a causal error into an outer error with valuable stack information
 * - Add the causal error's message to the outer error's message.
 * - Add debug information from the web driver, if available.
 * The outerError compensates for the loss of context caused by `regenerator-runtime`.
 * @param {Error} outerError The error to embed the cause into.
 * @param {Error} cause The "inner" error to embed.
 * @param {webdriver.ThenableWebDriver} [driver] Optional driver to capture debug info from.
 * @returns {Promise<Error>} The outerError, with the cause embedded.
 */
const enhanceError = async (outerError, cause, driver) => {
    outerError.scratchEnhancedError = true;
    if (cause) {
        // This is the official way to nest errors in modern Node.js, but Jest ignores this field.
        // It's here in case a future version uses it, or in case the caller does.
        outerError.cause = cause;
    }
    if (cause && cause.message) {
        outerError.message += `\n${['Cause:', ...cause.message.split('\n')].join('\n    ')}`;
    } else {
        outerError.message += '\nCause: unknown';
    }
    // === Smalruby: Start of WebGL via SwiftShader ===
    // loadUri の確かめより後に WebGL の案内の画面が出て、クリックがふさがれたときも原因を出す
    if (driver && cause && !isEnhancedError(cause) && isWebglModalBlocking(cause.message)) {
        let probe = null;
        let uri = 'unknown';
        try {
            uri = await driver.getCurrentUrl();
            probe = await driver.executeScript(WEBGL_PROBE_SCRIPT);
        } catch (e) {
            // 診断が取れなくても、元のエラーを返す
        }
        outerError.message += `\n${webglUnavailableMessage(probe, uri)}`;
    }
    // === Smalruby: End of WebGL via SwiftShader ===
    // Don't make a second copy of this debug info if an inner error has already done it,
    // especially since retrieving the browser log is a destructive operation.
    if (driver && !isEnhancedError(cause)) {
        await fs.mkdir(testResultsDir, {recursive: true});
        const errorInfoDir = await fs.mkdtemp(`${testResultsDir}/selenium-error-`);
        outerError.message += `\nDebug info stored in: ${errorInfoDir}`;

        const pageInfoPath = path.join(errorInfoDir, 'info.json');
        await fs.writeFile(pageInfoPath, JSON.stringify({
            currentUrl: await driver.getCurrentUrl(),
            pageTitle: await driver.getTitle()
        }, null, 2));

        const pageSourcePath = path.join(errorInfoDir, 'page.html');
        await fs.writeFile(pageSourcePath, await driver.getPageSource());

        const browserLogPath = path.join(errorInfoDir, 'browser-log.txt');
        const browserLogEntries = await driver.manage()
            .logs()
            .get('browser');
        await fs.writeFile(browserLogPath, JSON.stringify(browserLogEntries, null, 2));
    }
    return outerError;
};

const scopes = {
    blocklyFlyoutScope: '*[contains(concat(" ", @class, " "), " blocklyFlyout ")]',
    blocksTab: "*[@id='panel:r0:0']",
    categoryContainer: '*[contains(concat(" ", @class, " "), " blocklyToolboxCategoryContainer ")]',
    costumesTab: "*[@id='panel:r0:1']",
    modal: '*[contains(concat(" ", @class, " "), " ReactModalPortal ")]',
    reportedValue: '*[contains(concat(" ", @class, " "), " blocklyDropDownContent ")]',
    soundsTab: "*[@id='panel:r0:2']",
    spriteTile: '*[contains(concat(" ", @class), " sprite-selector-item")]',
    menuBar: '*[contains(concat(" ", @class), " menu-bar_menu-bar_")]',
    monitors: '*[contains(concat(" ", @class), " stage_monitor-wrapper_")]',
    contextMenu: '*[contains(concat(" ", @class), " context-menu")]'
};


class SeleniumHelper {
    constructor () {
        bindAll(this, [
            'clickText',
            'clickButton',
            'clickXpath',
            'scopeForBlockId',
            'scopeForBlockText',
            'scopeForCategoryId',
            'scopeForCategoryText',
            'scopeForFlyoutBlock',
            'clickBlocksCategory',
            'elementIsVisible',
            'findByText',
            'textToXpath',
            'findByXpath',
            'textExists',
            'getDriver',
            'getSauceDriver',
            'getLogs',
            'loadUri',
            'rightClickText',
            // === Smalruby: extra helpers used by smalruby tests ===
            'waitForLoadingFinished',
            'notExistsByXpath',
            'urlFor'
        ]);

        // === Smalruby: expose `until` so test files can compose custom waits ===
        this.until = until;

        this.Key = webdriver.Key; // map Key constants, for sending special keys

        // this type declaration suppresses IDE type warnings throughout this file
        /** @type {webdriver.ThenableWebDriver} */
        this.driver = null;
    }

    /**
     * Set the browser window title. Useful for debugging.
     * @param {string} title The title to set.
     * @returns {Promise<void>} A promise that resolves when the title is set.
     */
    async setTitle (title) {
        await this.driver.executeScript(`document.title = arguments[0];`, title);
    }

    /**
     * Wait for an element to be visible.
     * @param {webdriver.WebElement} element The element to wait for.
     * @returns {Promise<void>} A promise that resolves when the element is visible.
     */
    async elementIsVisible (element) {
        const outerError = new Error('elementIsVisible failed');
        try {
            await this.setTitle(`elementIsVisible ${await element.getId()}`);
            await this.driver.wait(until.elementIsVisible(element), DEFAULT_TIMEOUT_MILLISECONDS);
        } catch (cause) {
            throw await enhanceError(outerError, cause, this.driver);
        }
    }

    /**
     * List of useful xpath scopes for finding elements.
     * @returns {object} An object mapping names to xpath strings.
     * @note Do not check for an exact class name with `contains(@class, "foo")`: that will match `class="foo2"`.
     * Instead, use `contains(concat(" ", @class, " "), " foo ")`, which in this example will correctly report that
     * " foo2 " does not contain " foo ". Similarly, to check if an element has any class starting with "foo", use
     * `contains(concat(" ", @class), " foo")`. Checking with `starts-with(@class, "foo")`, for example, will only
     * work if the whole "class" attribute starts with "foo" -- it will fail if another class is listed first.
     */
    get scope () {
        return scopes;
    }

    /**
     * Build Chrome options for the Selenium driver.
     * Honours USE_HEADLESS and adds the no-sandbox flag when running as root
     * (CI image runs Chromium as root which Chrome refuses by default).
     * @returns {chrome.Options} The Chrome options.
     */
    _buildChromeOptions () {
        const args = [];
        if (USE_HEADLESS) {
            args.push('--headless=new');
        }

        // === Smalruby: no-sandbox when running as root in containerised CI ===
        if (IS_ROOT_USER) {
            args.push('--no-sandbox');
            args.push('--disable-setuid-sandbox');
        }
        args.push('--disable-dev-shm-usage');
        args.push('--disable-extensions');

        // Stub getUserMedia to always not allow access
        args.push('--use-fake-ui-for-media-stream=deny');

        // Suppress complaints about AudioContext starting before a user gesture
        // This is especially important on Windows, where Selenium directs JS console messages to stdout
        args.push('--autoplay-policy=no-user-gesture-required');

        // === Smalruby: Start of devcontainer egress proxy ===
        args.push(...chromeProxyArgs(process.env));
        // === Smalruby: End of devcontainer egress proxy ===

        // === Smalruby: Start of WebGL via SwiftShader ===
        args.push(...chromeWebglArgs({headless: USE_HEADLESS}));
        // === Smalruby: End of WebGL via SwiftShader ===

        const chromeOptions = new chrome.Options().addArguments(...args);

        const loggingPrefs = new webdriver.logging.Preferences();
        loggingPrefs.setLevel(webdriver.logging.Type.PERFORMANCE, webdriver.logging.Level.ALL);
        chromeOptions.setLoggingPrefs(loggingPrefs);
        return chromeOptions;
    }

    /**
     * Instantiate a new Selenium driver, retrying transient session-start failures.
     * @param {number} [retries=2] - Maximum number of retry attempts.
     * @returns {Promise<webdriver.ThenableWebDriver>} The new driver.
     */
    async getDriver (retries = 2) {
        const chromeOptions = this._buildChromeOptions();
        let lastError;
        for (let attempt = 0; attempt <= retries; attempt++) {
            try {
                this.driver = await new webdriver.Builder()
                    .forBrowser('chrome')
                    .setChromeOptions(chromeOptions)
                    .build();
                return this.driver;
            } catch (err) {
                lastError = err;
                if (attempt < retries) {
                    // brief wait before retry
                    await new Promise(resolve => setTimeout(resolve, 1000));
                }
            }
        }
        throw lastError;
    }

    /**
     * Instantiate a new Selenium driver for Sauce Labs.
     * @param {string} username The Sauce Labs username.
     * @param {string} accessKey The Sauce Labs access key.
     * @param {object} configs The Sauce Labs configuration.
     * @param {string} configs.browserName The name of the desired browser.
     * @param {string} configs.platform The name of the desired platform.
     * @param {string} configs.version The desired browser version.
     * @returns {webdriver.ThenableWebDriver} The new driver.
     */
    getSauceDriver (username, accessKey, configs) {
        this.driver = new webdriver.Builder()
            .withCapabilities({
                browserName: configs.browserName,
                platform: configs.platform,
                version: configs.version,
                username: username,
                accessKey: accessKey
            })
            .usingServer(`http://${username}:${accessKey}@ondemand.saucelabs.com:80/wd/hub`)
            .build();
        return this.driver;
    }

    /**
     * Find an element by xpath.
     * @param {string} xpath The xpath to search for.
     * @returns {Promise<webdriver.WebElement>} A promise that resolves to the element.
     */
    async findByXpath (xpath) {
        const outerError = new Error(`findByXpath failed with arguments:\n\txpath: ${xpath}`);
        try {
            await this.setTitle(`findByXpath ${xpath}`);
            const el = await this.driver.wait(until.elementLocated(By.xpath(xpath)), DEFAULT_TIMEOUT_MILLISECONDS);
            // await this.driver.wait(() => el.isDisplayed(), DEFAULT_TIMEOUT_MILLISECONDS);
            return el;
        } catch (cause) {
            throw await enhanceError(outerError, cause, this.driver);
        }
    }

    /**
     * Generate an xpath that finds an element by its text.
     * @param {string} text The text to search for.
     * @param {string} [scope] An optional xpath scope to search within.
     * @returns {string} The xpath.
     */
    textToXpath (text, scope) {
        return `//body//${scope || '*'}//*[contains(text(), '${text}')]`;
    }

    /**
     * Find an element by its text.
     * @param {string} text The text to search for.
     * @param {string} [scope] An optional xpath scope to search within.
     * @returns {Promise<webdriver.WebElement>} A promise that resolves to the element.
     */
    findByText (text, scope) {
        return this.findByXpath(this.textToXpath(text, scope));
    }

    /**
     * Check if an element exists by its text.
     * @param {string} text The text to search for.
     * @param {string} [scope] An optional xpath scope to search within.
     * @returns {Promise<boolean>} A promise that resolves to true if the element exists.
     */
    async textExists (text, scope) {
        const outerError = new Error(`textExists failed with arguments:\n\ttext: ${text}\n\tscope: ${scope}`);
        try {
            await this.setTitle(`textExists ${text}`);
            const elements = await this.driver.findElements(By.xpath(this.textToXpath(text, scope)));
            return elements.length > 0;
        } catch (cause) {
            throw await enhanceError(outerError, cause, this.driver);
        }
    }

    /**
     * Load a URI in the driver.
     * @param {string} uri The URI to load.
     * @returns {Promise} A promise that resolves when the URI is loaded.
     */
    async loadUri (uri) {
        const outerError = new Error(`loadUri failed with arguments:\n\turi: ${uri}`);
        try {
            await this.setTitle(`loadUri ${uri}`);
            // TODO: The height is set artificially high to fix this test:
            // 'Loading with locale shows correct translation for string length block parameter'
            // which fails because the block is offscreen.
            // We should set this back to 1024x768 once we find a good way to fix that test.
            // Using `scrollIntoView` didn't seem to do the trick.
            const WINDOW_WIDTH = 1024;
            const WINDOW_HEIGHT = 960;
            await this.driver
                .get(`file://${uri}`);
            await this.driver
                .executeScript('window.onbeforeunload = undefined;');
            await this.driver.manage().window()
                .setRect({width: WINDOW_WIDTH, height: WINDOW_HEIGHT});
            await this.driver.wait(
                async () => await this.driver.executeScript('return document.readyState;') === 'complete',
                DEFAULT_TIMEOUT_MILLISECONDS
            );
            // === Smalruby: Start of WebGL via SwiftShader ===
            const webglProbe = await this.driver.executeScript(WEBGL_PROBE_SCRIPT);
            if (webglProbe) {
                throw new Error(webglUnavailableMessage(webglProbe, uri));
            }
            // === Smalruby: End of WebGL via SwiftShader ===
        } catch (cause) {
            throw await enhanceError(outerError, cause, this.driver);
        }
    }

    /**
     * Click an element by xpath.
     * @param {string} xpath The xpath to click.
     * @returns {Promise<void>} A promise that resolves when the element is clicked.
     */
    async clickXpath (xpath) {
        const outerError = new Error(`clickXpath failed with arguments:\n\txpath: ${xpath}`);
        try {
            await this.setTitle(`clickXpath ${xpath}`);
            const el = await this.findByXpath(xpath);
            return el.click();
        } catch (cause) {
            throw await enhanceError(outerError, cause, this.driver);
        }
    }

    /**
     * Click an element by its text.
     * @param {string} text The text to click.
     * @param {string} [scope] An optional xpath scope to search within.
     * @returns {Promise<void>} A promise that resolves when the element is clicked.
     */
    async clickText (text, scope) {
        const outerError = new Error(`clickText failed with arguments:\n\ttext: ${text}\n\tscope: ${scope}`);
        try {
            await this.setTitle(`clickText ${text}`);
            const el = await this.findByText(text, scope);
            return el.click();
        } catch (cause) {
            throw await enhanceError(outerError, cause, this.driver);
        }
    }

    /**
     * Calculate an XPath expression to find a block in the blocks panel.
     * Clicking this the element at this XPath should run the block.
     * @param {string} blockId The identifier (opcode) of the block to find. Example: 'motion_movesteps'.
     * @returns {string} An XPath expression that finds the block.
     */
    scopeForBlockId (blockId) {
        return `*[contains(concat(" ", @class, " "), " blocklyBlock ") and contains(concat(" ", @class, " "), " ${
            blockId} ")]`;
    }

    /**
     * Calculate an XPath expression to find a block in the flyout.
     * Clicking this the element at this XPath should run the block.
     * @param {string} blockId The identifier (opcode) of the block to find. Example: 'motion_movesteps'.
     * @returns {string} An XPath expression that finds the block in the flyout.
     */
    scopeForFlyoutBlock (blockId) {
        return `${scopes.blocklyFlyoutScope}//${this.scopeForBlockId(blockId)}`;
    }

    /**
     * Calculate an XPath expression to find a block in the blocks panel.
     * Clicking this the element at this XPath should run the block.
     * @param {string} blockText The text of the block to find. Depends on the current language!
     * @returns {string} An XPath expression that finds the block.
     */
    scopeForBlockText (blockText) {
        return `*[contains(text(), "${blockText}")]/ancestor::*[contains(concat(" ", @class, " "), " blocklyBlock ")]`;
    }

    /**
     * Calculate an XPath expression to find a category in the blocks panel.
     * Clicking this the element at this XPath should scroll the category into view.
     * @param {string} categoryId The ID of the category to find. Example: 'motion'.
     * @returns {string} An XPath expression that finds the category.
     */
    scopeForCategoryId (categoryId) {
        return `*[@id="${categoryId}"]/ancestor::${scopes.categoryContainer}`;
    }

    /**
     * Calculate an XPath expression to find a category in the blocks panel.
     * Clicking this the element at this XPath should scroll the category into view.
     * @param {string} categoryText The text of the category to find. Depends on the current language!
     * @returns {string} An XPath expression that finds the category.
     */
    scopeForCategoryText (categoryText) {
        return `*[contains(text(), "${categoryText}")]/ancestor::${scopes.categoryContainer}`;
    }

    /**
     * Click a category in the blocks pane, then wait to allow scroll time.
     * @param {string} categoryText The text of the category to click.
     * @returns {Promise<void>} A promise that resolves when the category is clicked.
     */
    async clickBlocksCategory (categoryText) {
        const outerError = new Error(`clickBlocksCategory failed with arguments:\n\tcategoryText: ${categoryText}`);
        // The toolbox is destroyed and recreated several times, so avoid clicking on a nonexistent element and erroring
        // out. First we wait for the block pane itself to appear, then wait 100ms for the toolbox to finish refreshing,
        // then finally click the toolbox text.
        try {
            await this.setTitle(`clickBlocksCategory ${categoryText}`);

            const desiredCategoryContainer = this.scopeForCategoryText(categoryText);
            await this.clickXpath(`//${desiredCategoryContainer}`);

            await this.driver.sleep(500); // Wait for scroll to finish
        } catch (cause) {
            throw await enhanceError(outerError, cause);
        }
    }

    /**
     * Right click an element by its text.
     * @param {string} text The text to right click.
     * @param {string} [scope] An optional xpath scope to search within.
     * @returns {Promise<void>} A promise that resolves when the element is right clicked.
     */
    async rightClickText (text, scope) {
        const outerError = new Error(`rightClickText failed with arguments:\n\ttext: ${text}\n\tscope: ${scope}`);
        try {
            await this.setTitle(`rightClickText ${text}`);
            const el = await this.findByText(text, scope);
            return this.driver.actions()
                .contextClick(el)
                .perform();
        } catch (cause) {
            throw await enhanceError(outerError, cause, this.driver);
        }
    }

    /**
     * Click a button by its text.
     * @param {string} text The text to click.
     * @returns {Promise<void>} A promise that resolves when the button is clicked.
     */
    async clickButton (text) {
        const outerError = new Error(`clickButton failed with arguments:\n\ttext: ${text}`);
        try {
            await this.setTitle(`clickButton ${text}`);
            await this.clickXpath(`//button//*[contains(text(), '${text}')]`);
        } catch (cause) {
            throw await enhanceError(outerError, cause, this.driver);
        }
    }

    /**
     * Get selected browser log entries.
     * @param {Array.<string>|{whitelist?: Array.<string>, includeAllLevels?: boolean}} [options]
     *     Either an array of log substrings to allow (whitelist), or an options object.
     *     If `options.includeAllLevels` is true, all log levels are returned, not just SEVERE.
     * @returns {Promise<Array.<webdriver.logging.Entry>>} A promise that resolves to the log entries.
     */
    async getLogs (options) {
        // === Smalruby: support both upstream's array signature and Smalruby's
        // {whitelist, includeAllLevels} options-object signature.
        let whitelist;
        let includeAllLevels = false;
        if (Array.isArray(options)) {
            whitelist = options;
        } else if (options && typeof options === 'object') {
            whitelist = options.whitelist;
            includeAllLevels = options.includeAllLevels === true;
        }

        const outerError = new Error(`getLogs failed with arguments:\n\twhitelist: ${whitelist}`);
        try {
            await this.setTitle(`getLogs ${whitelist}`);
            const entries = await this.driver.manage()
                .logs()
                .get('browser');
            // === Smalruby: Start of getLogs SEVERE filter ===
            // `entry.level` is a `logging.Level` object, so upstream's `entry.level !== 'SEVERE'`
            // dropped every SEVERE entry and `expect(await getLogs()).toEqual([])` checked nothing
            // (#1481). The filtering, including the single list of known harmless logs, lives in
            // ignorable-severe-logs.js.
            return filterBrowserLogs(entries, {whitelist, includeAllLevels});
            // === Smalruby: End of getLogs SEVERE filter ===
        } catch (cause) {
            throw await enhanceError(outerError, cause);
        }
    }

    // === Smalruby: Start of extra helpers used by smalruby integration tests ===

    /**
     * Wait for the loading overlay to finish before interacting with the page.
     * Looks for the loader element and waits until it disappears.
     * @returns {Promise<void>} Resolves when loading is no longer visible.
     */
    async waitForLoadingFinished () {
        const outerError = new Error('waitForLoadingFinished failed');
        try {
            // The loader uses a class like loader_loader_xxxxx
            const loaderXpath = '//*[contains(@class, "loader_loader")]';
            const elements = await this.driver.findElements(By.xpath(loaderXpath));
            if (elements.length === 0) return;
            await this.driver.wait(
                until.stalenessOf(elements[0]),
                DEFAULT_TIMEOUT_MILLISECONDS,
            );
        } catch (cause) {
            throw await enhanceError(outerError, cause, this.driver);
        }
    }

    /**
     * Assert that no element matching the given xpath is currently in the DOM.
     * @param {string} xpath - Xpath query to check.
     * @returns {Promise<void>} Resolves if no element exists.
     */
    async notExistsByXpath (xpath) {
        const outerError = new Error(`notExistsByXpath failed for ${xpath}`);
        try {
            const elements = await this.driver.findElements(By.xpath(xpath));
            if (elements.length !== 0) {
                throw new Error(`expected no element matching ${xpath}, found ${elements.length}`);
            }
        } catch (cause) {
            throw await enhanceError(outerError, cause, this.driver);
        }
    }

    /**
     * Build a URL relative to the test root index. Supports passing an extra
     * path / query string (e.g. `?no_beforeunload=1&tab=ruby`).
     * @param {string} [pathAndQuery] - Path + query appended to the base URL.
     * @returns {string} Absolute URL string.
     */
    urlFor (pathAndQuery = '') {
        const base = process.env.ROOT_URL ?? `file://${path.resolve(__dirname, '../../build/index.html')}`;
        if (!pathAndQuery) return base;
        if (pathAndQuery.startsWith('?') || pathAndQuery.startsWith('#')) {
            return `${base}${pathAndQuery}`;
        }
        return `${base.replace(/\/$/, '')}/${pathAndQuery.replace(/^\//, '')}`;
    }

    // === Smalruby: End of extra helpers ===
}

export default SeleniumHelper;
