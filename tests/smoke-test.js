const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const errors = [];
let fails = 0;

function makeDom(url) {
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    url,
    pretendToBeVisual: true,
    beforeParse(w) {
      w.TextEncoder = TextEncoder;
      w.TextDecoder = TextDecoder;
      w.onerror = m => errors.push(String(m));
    },
  });
  return dom;
}
const clean = s => (s || '').replace(/\s|\u00a0/g, ' ').trim();
function t(document, id) { return clean(document.getElementById(id).textContent); }
function assert(name, cond, extra) {
  console.log((cond ? 'PASS' : 'FAIL') + ' · ' + name + (extra ? ' → ' + extra : ''));
  if (!cond) { fails++; }
}

const dom = makeDom('https://radar.local/app');
const { window } = dom;
const { document } = window;

/* 1. базовые расчёты на шаблоне «Салон красоты» */
assert('выручка/мес = 768 000 ₽', t(document, 'kRevenue') === '768 000 ₽', t(document, 'kRevenue'));
assert('прибыль/мес = 239 200 ₽', t(document, 'kProfit') === '239 200 ₽', t(document, 'kProfit'));
assert('рентабельность = 31%', t(document, 'kMargin') === '31%', t(document, 'kMargin'));
assert('клиентов = 576', t(document, 'kClients') === '576', t(document, 'kClients'));
assert('покупок = 240', t(document, 'kPurch').startsWith('240'), t(document, 'kPurch'));

/* 2. радар утечек */
const leaks = document.querySelectorAll('#leaks .leak');
assert('4 карточки утечек', leaks.length === 4, 'найдено ' + leaks.length);
const leakMoney = Array.from(leaks).map(a => clean(a.querySelector('.leak-money').textContent));
assert('в утечках есть суммы', leakMoney.every(s => /₽/.test(s)), leakMoney.join(' | '));
assert('потенциал посчитан', /₽/.test(t(document, 'potBig')), t(document, 'potBig'));
assert('цена бездействия в день', /₽/.test(t(document, 'pillVal')), t(document, 'pillVal'));

/* 3. симулятор */
const ranges = document.querySelectorAll('#levers input[type=range]');
assert('4 рычага в симуляторе', ranges.length === 4, 'найдено ' + ranges.length);
const beforeProfit = t(document, 'simProfit');
const lvCheck = document.getElementById('lv-check');
lvCheck.value = '100';
lvCheck.dispatchEvent(new window.Event('input', { bubbles: true }));
assert('сценарий считается', t(document, 'simProfit') !== beforeProfit, beforeProfit + ' → ' + t(document, 'simProfit'));
assert('прирост прибыли положительный', !t(document, 'simGain').startsWith('-'), t(document, 'simGain'));
assert('дельты в %', /%/.test(t(document, 'simDelta')), t(document, 'simDelta'));

/* 4. план и чекбоксы */
const tasks = document.querySelectorAll('#planList .task');
assert('в плане есть задачи', tasks.length >= 6, 'задач: ' + tasks.length);
const cb = tasks[0].querySelector('input[type=checkbox]');
cb.checked = true;
cb.dispatchEvent(new window.Event('change', { bubbles: true }));
assert('прогресс плана растёт', t(document, 'planPct') !== '0%', t(document, 'planPct'));
assert('прогресс сохранён в localStorage', !!window.localStorage.getItem('profit-radar-plan-v1'));
assert('подсказка плана в деньгах', /₽/.test(t(document, 'planHint')), t(document, 'planHint'));

/* 5. шаблоны отраслей */
const cafeBtn = document.querySelector('[data-preset="cafe"]');
cafeBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
assert('шаблон кофейни применён', document.getElementById('f-check').value === '430', document.getElementById('f-check').value);
assert('метка шаблона обновилась', t(document, 'presetLabel') === 'Кофейня / кафе', t(document, 'presetLabel'));
assert('сценарий сброшен при смене шаблона', document.getElementById('lv-check').value === '0');

/* 6. шаринг: состояние кодируется в ссылку и декодируется обратно */
const tgHref = document.getElementById('btnTg').getAttribute('href');
const sharedUrl = decodeURIComponent(tgHref.split('url=')[1].split('&text=')[0]);
assert('ссылка содержит состояние', /#s=[A-Za-z0-9\-_]+/.test(sharedUrl), sharedUrl.slice(-28));
const dom2 = makeDom(sharedUrl);
const doc2 = dom2.window.document;
assert('состояние из ссылки восстановлено',
  t(doc2, 'kProfit') === t(document, 'kProfit'),
  t(doc2, 'kProfit') + ' vs ' + t(document, 'kProfit'));
assert('шаблон из ссылки восстановлен', t(doc2, 'presetLabel') === 'Кофейня / кафе', t(doc2, 'presetLabel'));

/* 7. режим убытка */
const fixed = document.getElementById('f-fixed');
fixed.value = '3000000';
fixed.dispatchEvent(new window.Event('input', { bubbles: true }));
assert('убыток окрашивает KPI', document.getElementById('kProfitCard').className.includes('neg'), document.getElementById('kProfitCard').className);
assert('вердикт предупреждает', document.getElementById('verdict').className.includes('warn'));
assert('вердикт описывает путь к нулю', /не хватает/.test(t(document, 'verdict')), t(document, 'verdict').slice(0, 80) + '…');

/* 8. все отраслевые шаблоны дают осмысленные, положительные результаты */
const ids = Array.from(document.querySelectorAll('[data-preset]')).map(b => b.dataset.preset);
const bad = [];
ids.forEach(id => {
  document.querySelector(`[data-preset="${id}"]`).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const vals = ['kRevenue', 'kProfit', 'kMargin', 'kClients', 'potBig', 'pillVal', 'simProfit'].map(k => t(document, k));
  const sums = Array.from(document.querySelectorAll('#leaks .leak-money')).map(n => clean(n.textContent));
  const nan = vals.concat(sums).some(s => /NaN|Infinity|undefined|—/.test(s));
  const zeroLeaks = sums.filter(s => /^0 ₽/.test(s)).length;
  if (nan || zeroLeaks >= 2) bad.push(`${id}: ${vals.join('|')} :: ${sums.join('|')}`);
});
assert('все 6 шаблонов считаются без NaN и с резервами', bad.length === 0, bad.join(' ;; '));

/* 9. ошибки исполнения */
assert('нет JS-ошибок в консоли', errors.length === 0, errors.join(' | '));

console.log('\n' + (fails ? 'FAILED: ' + fails : 'ALL CHECKS PASSED'));
process.exit(fails ? 1 : 0);
