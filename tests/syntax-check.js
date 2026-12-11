const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.log('NO SCRIPT'); process.exit(1); }
try {
  new Function(m[1]);
  console.log('JS syntax OK · chars:', m[1].length);
} catch (e) {
  console.log('JS SYNTAX ERROR:', e.message);
  process.exit(1);
}
const open = (html.match(/<div/g) || []).length;
const close = (html.match(/<\/div>/g) || []).length;
console.log('div open/close:', open, close);
console.log('style blocks:', (html.match(/<style>/g) || []).length, (html.match(/<\/style>/g) || []).length);
console.log('ids:', Array.from(new Set((html.match(/id="[^"]+"/g) || []))).join(' '));
