const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const script = fs.readFileSync(path.join(root, 'ichef-solo.js'), 'utf8');
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures.html'), 'utf8');
const contentScript = manifest.content_scripts.find(item => item.js.includes('ichef-solo.js'));
assert.ok(contentScript, 'iCHEF content script is declared');
assert.ok(contentScript.matches.some(pattern => pattern.includes('/instore/ordering')), 'matches the real in-store route');
assert.equal(contentScript.run_at, 'document_start', 'captures the original QR URL before SPA navigation');
for (const token of [
  'welcomeWithTableQrcodeDrawerStatusContent-createNewSessionWithTableName',
  'welcomeWithTableQrcodeDrawerStatusContent-joinSessionByCode',
  'shareCreatedSessionDrawerStatusContent-nextStepButton',
  "normalize(element.textContent) === '人數'",
  "exactButton(document, '開始點餐')",
  'state.suppressed = true',
  'if (initialTableName && !initialSessionUuid)',
  "/^1\\s*人$/",
  'instoreMenuPage'
]) assert.ok(script.includes(token), `script includes ${token}`);
assert.ok(!script.includes('fetch('), 'does not call iCHEF APIs directly');
assert.ok(!script.includes('XMLHttpRequest'), 'does not issue direct XHR requests');
assert.ok(!script.includes('sendOrder'), 'does not send a food order');
assert.ok(fixture.includes('1 人') && fixture.includes('開始點餐'), 'fixture contains the real zh-TW controls');
console.log('iCHEF Solo static safety checks: PASS');
