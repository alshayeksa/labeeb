const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const source = fs.readFileSync(path.join(__dirname, '../Labeeb/Scripts.swift'), 'utf8');
function script(name) {
  const marker = `static let ${name}`;
  const start = source.indexOf('#"""', source.indexOf(marker)) + 4;
  return source.slice(start, source.indexOf('"""#', start));
}
function page(body) {
  return new JSDOM(`<body>${body}</body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
}
async function until(predicate) {
  for (let i = 0; i < 150; i++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  assert.fail('Idle work did not complete within its bounded test window');
}

test('memory extraction caps output and skips password pages and private editor content', () => {
  const dom = page('<textarea>secret draft</textarea><p hidden>hidden secret</p>' + '<p>Readable text. </p>'.repeat(6000));
  try {
    const result = JSON.parse(dom.window.eval(script('memory')));
    assert.ok(result.text.length <= 12000 && result.text.length > 1000);
    assert.ok(!result.text.includes('secret'));
    dom.window.document.body.insertAdjacentHTML('beforeend', '<input type="password">');
    assert.equal(dom.window.eval(script('memory')), '');
  } finally { dom.window.close(); }
});

test('Arabic fixer schedules work and scans new subtrees instead of rescanning the document', async () => {
  const dom = page('<p>English text.</p>'.repeat(1200));
  try {
    const roots = [];
    const original = dom.window.document.createTreeWalker.bind(dom.window.document);
    dom.window.document.createTreeWalker = (...args) => { roots.push(args[0]); return original(...args); };
    dom.window.eval(script('fixer'));
    assert.equal(roots.length, 0, 'Initial work should yield to page rendering');
    await until(() => roots.length === 1);
    await new Promise(resolve => setTimeout(resolve, 400));
    const added = dom.window.document.createElement('p');
    added.style.fontFamily = 'Arial';
    added.textContent = 'نص عربي جديد';
    dom.window.document.body.append(added);
    await until(() => added.style.fontFamily.includes('LabeebArabic'));
    assert.equal(roots.filter(root => root === dom.window.document.body).length, 1);
    assert.ok(roots.includes(added));
  } finally { dom.window.close(); }
});
