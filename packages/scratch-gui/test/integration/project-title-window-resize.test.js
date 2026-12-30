import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const { findByXpath, getDriver, Key, loadUri } = new SeleniumHelper();

const uri = path.resolve(__dirname, '../../build/index.html');

const DEFAULT_TITLE = 'Smalruby Project';
const TITLE = 'My own project';

const titleInputXpath = (title) => `//input[@value="${title}"]`;
// The phone layout does not show the title, so the test looks at it after going back to the desktop layout.
// A title lost in either direction is still lost there.
const PHONE_XPATH = '//*[@data-testid="mobile-side-rail"]';

let driver;

const showDesktop = () => driver.manage().window().setRect({ width: 1300, height: 700 });
// Lower and narrower than the limits of the phone layout (lib/use-is-narrow-screen.js)
const showPhone = () => driver.manage().window().setRect({ width: 700, height: 500 });

describe('The project title when the window becomes narrow and wide (Issue #5213)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('keeps the title given by the user in the phone layout and back', async () => {
        await showDesktop();
        await loadUri(`${uri}?locale=en`);
        const input = await findByXpath(titleInputXpath(DEFAULT_TITLE));
        await input.sendKeys(Key.chord(Key.CONTROL, 'a'), TITLE, Key.ENTER);
        await findByXpath(titleInputXpath(TITLE));

        await showPhone();
        await findByXpath(PHONE_XPATH);

        await showDesktop();
        await findByXpath(titleInputXpath(TITLE));
    });

    test('keeps the default title of a project without a name', async () => {
        await showDesktop();
        await loadUri(`${uri}?locale=en`);
        await findByXpath(titleInputXpath(DEFAULT_TITLE));

        await showPhone();
        await findByXpath(PHONE_XPATH);

        await showDesktop();
        await findByXpath(titleInputXpath(DEFAULT_TITLE));
    });
});
