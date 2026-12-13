// Render the social preview image from social-preview.html.
// Usage: node docs/github-presence/tools/render-social-preview.cjs <abs path to html> <out.png>
const {chromium} = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({viewport:{width:1280,height:640}});
await p.goto('file://' + process.argv[2]); await p.waitForTimeout(800); await p.screenshot({path: process.argv[3]}); await b.close(); })();
