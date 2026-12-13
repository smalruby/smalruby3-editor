// Render the social preview image from social-preview.html.
// Usage: node docs/github-presence/tools/render-social-preview.cjs <abs path to html> <out.png>
const {chromium} = require('playwright');

const [htmlPath, outPath] = process.argv.slice(2);
if (!htmlPath || !outPath) {
    console.error('Usage: node render-social-preview.cjs <abs path to html> <out.png>');
    process.exit(2);
}

(async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({viewport: {width: 1280, height: 640}});
        await page.goto(`file://${htmlPath}`);
        await page.waitForTimeout(800);
        await page.screenshot({path: outPath});
    } finally {
        await browser.close();
    }
})().catch(e => {
    console.error(e);
    process.exit(1);
});
