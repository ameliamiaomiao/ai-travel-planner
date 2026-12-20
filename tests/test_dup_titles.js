/* Duplicate dashboard titles translate the place name before the copy number. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
assert.match(app, /name=tx\(base\)/);
assert.match(app, /name=name\+' · '\+titleSeen\[key\]/);
assert.doesNotMatch(app, /name=base\+' · '\+titleSeen/);
assert.match(app, /tx\('Delete'\)\+' '\+name/);
assert.doesNotMatch(app, /data-trip-more/);
assert.doesNotMatch(app, /btn\('Edit draft'/);
const community = fs.readFileSync(path.join(__dirname, '../js/community.js'), 'utf8');
assert.match(community, /show\(p\.title\)/);
assert.match(community, /tx\('Example'\)/);
assert.doesNotMatch(community, /p\.example\?' data-user-content'/);
const i18n = fs.readFileSync(path.join(__dirname, '../js/i18n.js'), 'utf8');
assert.match(i18n, /document\.documentElement\.lang = lang/);
console.log('PASS duplicate titles translate first, and community examples render through show()');
