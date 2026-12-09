'use strict';
const assert = require('assert');
require('../locales/content/zh-Hans/businesses.js');
const B = require('../js/business-names.js');

assert.strictEqual(B.display('Matsumoto Shave Ice', 'zh-Hans'), '松本刨冰（Matsumoto Shave Ice）');
assert.strictEqual(B.display('La Mer at Halekulani', 'zh-Hans'), '哈雷库拉尼拉梅尔（La Mer at Halekulani）');
assert.strictEqual(B.display('Twin Fin', 'zh-Hans'), 'Twin Fin', 'a generic 酒店 on the English name stays English');
assert.strictEqual(B.display('Pop-up from Gemini', 'zh-Hans'), 'Pop-up from Gemini', 'names outside the glossary stay English');
assert.strictEqual(B.display('Matsumoto Shave Ice', 'en'), 'Matsumoto Shave Ice');
assert.strictEqual(B.display('Twin Fin', 'en'), 'Twin Fin');
assert.ok(B.has('Twin Fin') && B.genericOnly('Twin Fin 酒店'));
assert.ok(!B.genericOnly('松本刨冰'));

console.log('PASS business names: translated, generic-only, and unknown');
