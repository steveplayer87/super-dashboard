const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.resolve(__dirname, '../ichef-solo.js'), 'utf8');

class FakeElement {
  constructor(tagName, text = '', attributes = {}) {
    this.tagName = tagName.toUpperCase();
    this.textContent = text;
    this.attributes = { ...attributes };
    this.children = [];
    this.parentElement = null;
    this.disabled = false;
    this.clickCount = 0;
    const classes = new Set((this.attributes.class || '').split(/\s+/).filter(Boolean));
    classes.contains = name => classes.has(name);
    this.classList = classes;
  }
  append(child) { child.parentElement = this; this.children.push(child); return child; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  getBoundingClientRect() { return { width: 100, height: 40 }; }
  querySelectorAll(selector) {
    const matches = [];
    const accepts = node => selector.includes('button') && node.tagName === 'BUTTON' || selector.includes('[role="button"]') && node.getAttribute('role') === 'button';
    const visit = node => node.children.forEach(child => { if (accepts(child)) matches.push(child); visit(child); });
    visit(this);
    return matches;
  }
  closest(selector) { return selector.includes(this.getAttribute('data-test-id')) ? this : null; }
  click() { this.clickCount += 1; this.onClick?.(); }
}

function runScenario() {
  let menuVisible = false;
  let intervalCallback;
  let intervalCleared = false;
  const label = new FakeElement('p', '人數');
  const field = new FakeElement('div');
  field.append(label);
  const one = field.append(new FakeElement('button', '1 人', { 'aria-pressed': 'false' }));
  const two = field.append(new FakeElement('button', '2 人', { 'aria-pressed': 'false' }));
  one.onClick = () => { one.attributes['aria-pressed'] = 'true'; two.attributes['aria-pressed'] = 'false'; };
  const submit = new FakeElement('button', '開始點餐');
  submit.onClick = () => { menuVisible = true; };
  const buttons = [one, two, submit];
  const document = {
    addEventListener() {},
    querySelectorAll(selector) {
      if (selector === 'p,label') return [label];
      if (selector === 'button,[role="button"]') return buttons;
      return [];
    },
    querySelector(selector) {
      return selector === '[data-test-id="instoreMenuPage"]' && menuVisible ? {} : null;
    }
  };
  const context = {
    window: {},
    document,
    location: { href: 'https://shop.ichefpos.com/store/demo/instore/ordering?sessionUuid=test-session', hostname: 'shop.ichefpos.com', pathname: '/store/demo/instore/ordering' },
    URL,
    Element: FakeElement,
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    MutationObserver: class { observe() {} disconnect() {} },
    setInterval(callback) { intervalCallback = callback; return 1; },
    clearInterval() { intervalCleared = true; },
    console: { info() {} }
  };
  vm.runInNewContext(script, context);
  assert.equal(one.clickCount, 1, 'first pass selects one person');
  assert.equal(submit.clickCount, 0, 'does not submit before React selection is confirmed');
  intervalCallback();
  assert.equal(submit.clickCount, 1, 'second pass submits after selected state is confirmed');
  intervalCallback();
  assert.equal(menuVisible, true, 'fixture reaches menu state');
  assert.equal(intervalCleared, true, 'automation stops after menu confirmation');
}

function runJoinSuppressionScenario() {
  let clickListener;
  let intervalCallback;
  let intervalCleared = false;
  const join = new FakeElement('button', '加入朋友的訂單', {
    'data-test-id': 'welcomeWithTableQrcodeDrawerStatusContent-joinSessionByCode'
  });
  const document = {
    addEventListener(name, listener) { if (name === 'click') clickListener = listener; },
    querySelectorAll() { return []; },
    querySelector() { return null; }
  };
  const context = {
    window: {},
    document,
    location: { href: 'https://shop.ichefpos.com/store/demo/instore/ordering?tableName=A1', hostname: 'shop.ichefpos.com', pathname: '/store/demo/instore/ordering' },
    URL,
    Element: FakeElement,
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    MutationObserver: class { observe() {} disconnect() {} },
    setInterval(callback) { intervalCallback = callback; return 1; },
    clearInterval() { intervalCleared = true; },
    console: { info() {} }
  };
  vm.runInNewContext(script, context);
  clickListener({ target: join });
  intervalCallback();
  assert.equal(intervalCleared, true, 'explicit friend-order action stops the automation');
}

runScenario();
runJoinSuppressionScenario();
console.log('iCHEF Solo DOM-flow simulation: PASS');
