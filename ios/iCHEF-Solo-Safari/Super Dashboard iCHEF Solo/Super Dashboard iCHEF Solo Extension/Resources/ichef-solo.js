(() => {
  'use strict';

  if (window.__iChefSoloInstalled) return;
  window.__iChefSoloInstalled = true;

  const STORE_HOST = 'shop.ichefpos.com';
  const MENU_PATH = /^\/store\/[^/]+\/instore\/ordering\/?$/;
  const TEST_IDS = {
    createSession: 'welcomeWithTableQrcodeDrawerStatusContent-createNewSessionWithTableName',
    joinSession: 'welcomeWithTableQrcodeDrawerStatusContent-joinSessionByCode',
    skipShare: 'shareCreatedSessionDrawerStatusContent-nextStepButton',
    dinerNameRow: 'avatarNameRow'
  };
  const state = {
    suppressed: false,
    createSessionClicked: false,
    shareSkipped: false,
    selectAttempts: 0,
    submitClicked: false,
    menuConfirmed: false,
    stopped: false
  };

  // Capture the URL before iCHEF's SPA replaces tableName with sessionUuid.
  const initialUrl = new URL(location.href);
  const initialTableName = initialUrl.searchParams.get('tableName');
  const initialSessionUuid = initialUrl.searchParams.get('sessionUuid');
  const eligibleAtStart = Boolean(initialTableName || initialSessionUuid);

  const log = (message, detail) => {
    console.info('[iCHEF Solo]', message, detail || '');
  };
  const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
  const isVisible = element => {
    if (!(element instanceof Element)) return false;
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' &&
      Number(style.opacity || 1) > 0 && rect.width > 0 && rect.height > 0;
  };
  const exactButton = (root, label) => [...root.querySelectorAll('button,[role="button"]')]
    .find(button => isVisible(button) && normalize(button.textContent) === label && !button.disabled);
  const hasId = id => document.querySelector(`[data-test-id="${id}"]`);

  // Explicitly choosing the friend-order route opts this page out.
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (!target) return;
    if (target.closest(`[data-test-id="${TEST_IDS.joinSession}"]`)) {
      state.suppressed = true;
      state.stopped = true;
      log('偵測到加入朋友訂單流程，已停止自動化');
    }
  }, true);

  function currentMenuRoute() {
    return location.hostname === STORE_HOST && MENU_PATH.test(location.pathname);
  }

  function clickOnce(element, stateKey, message) {
    if (!element || state[stateKey]) return false;
    state[stateKey] = true;
    element.click();
    log(message);
    return true;
  }

  function findPeopleCountField() {
    // In 2.382.0 the PeopleCountField renders a <p> label and four toggle buttons.
    const labels = [...document.querySelectorAll('p,label')]
      .filter(element => isVisible(element) && normalize(element.textContent) === '人數');
    for (const label of labels) {
      let parent = label.parentElement;
      for (let depth = 0; parent && depth < 4; depth += 1, parent = parent.parentElement) {
        const one = [...parent.querySelectorAll('button,[role="button"]')]
          .find(button => isVisible(button) && /^1\s*人$/.test(normalize(button.textContent)));
        if (one) return { container: parent, oneButton: one };
      }
    }
    return null;
  }

  function isSelected(button) {
    return button.getAttribute('aria-pressed') === 'true' ||
      button.getAttribute('aria-selected') === 'true' ||
      button.getAttribute('data-selected') === 'true' ||
      button.classList.contains('Mui-selected') ||
      [...button.classList].some(name => /(^|-)selected($|-)/i.test(name));
  }

  function findDinerSubmitButton() {
    // zh-Hant-TW translation of general.send in the live 2.382.0 bundle.
    return exactButton(document, '開始點餐');
  }

  function run() {
    if (state.stopped || state.suppressed || !eligibleAtStart || !currentMenuRoute()) return;

    // A tableName QR entry may expose the explicit new-session action.
    // Never select it for an already-existing sessionUuid URL.
    if (initialTableName && !initialSessionUuid) {
      clickOnce(hasId(TEST_IDS.createSession), 'createSessionClicked', '建立桌位新訂單');
    }

    // Skip only the share-code interstitial. Never click the join-by-code action.
    clickOnce(hasId(TEST_IDS.skipShare), 'shareSkipped', '略過分享代碼畫面');

    const peopleField = findPeopleCountField();
    if (!peopleField) return;

    if (!isSelected(peopleField.oneButton)) {
      if (state.selectAttempts >= 3) {
        state.stopped = true;
        log('無法確認「1 人」已選取，已停止以避免送出錯誤人數');
        return;
      }
      state.selectAttempts += 1;
      peopleField.oneButton.click();
      log('選擇 1 人');
      return; // Let React render and verify the selected state on the next pass.
    }

    if (!state.submitClicked) {
      const submit = findDinerSubmitButton();
      if (!submit) return;
      if (!isSelected(peopleField.oneButton)) return;
      state.submitClicked = true;
      submit.click();
      log('已送出一人顧客資料，等待菜單頁');
      return;
    }

    if (document.querySelector('[data-test-id="instoreMenuPage"]')) {
      state.menuConfirmed = true;
      state.stopped = true;
      log('已確認進入菜單頁；不會選餐或送出訂單');
    }
  }

  let observer;
  let pollCount = 0;
  const poll = () => {
    pollCount += 1;
    try { run(); } catch (error) { log('自動化發生錯誤，已停止', error); state.stopped = true; }
    if (state.stopped || pollCount >= 360) {
      clearInterval(timer);
      observer?.disconnect();
    }
  };

  observer = new MutationObserver(poll);
  observer.observe(document, { childList: true, subtree: true, attributes: true });
  const timer = setInterval(poll, 500);
  poll();
})();
