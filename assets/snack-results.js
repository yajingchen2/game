(function () {
  'use strict';

  const prices = Object.freeze([0, 0, 0, 40, 60, 80, 100, 130, 160]);

  function evaluate({ carried, finished, ateAny, tookBite, detected, failed }) {
    const allFinished = carried > 0 && finished === carried;
    const stars = failed ? 0 : allFinished && detected === 0 ? 3 : finished > 0 ? 2 : ateAny ? 1 : 0;
    const biteCoins = tookBite ? 5 : 0;
    const finishedCoins = finished * 10;
    const starCoins = stars === 3 ? 15 : stars === 2 ? 5 : 0;
    const tip = failed ? '下次等对方背过身，再悄悄吃。'
      : !ateAny ? '下次趁对方背过身，先试一口。'
      : !finished ? '下次试试先吃完手里这一份。'
      : !allFinished ? '想拿三星，试试吃完带来的每一份。'
      : detected ? '零食都吃完了，下次试试全程躲过视线。' : '';
    return { carried, finished, detected, stars, biteCoins, finishedCoins, starCoins,
      earned: biteCoins + finishedCoins + starCoins, tip };
  }

  function show(panel, result, { score, balance, storageReady }) {
    const { stars, finished, carried, detected, earned, biteCoins, finishedCoins, starCoins, tip } = result;
    const set = (name, value) => { panel.querySelector('[data-round="' + name + '"]').textContent = value; };
    const rating = panel.querySelector('[data-round="stars"]');
    rating.firstElementChild.textContent = '★'.repeat(stars);
    rating.lastElementChild.textContent = '☆'.repeat(3 - stars);
    rating.setAttribute('aria-label', stars + ' 星，共 3 星');
    set('stats', '吃完 ' + finished + '/' + carried + ' 份 · 被发现 ' + detected + ' 次 · ' + score + ' 分');
    set('earned', '本局获得 ' + earned + ' 金币');
    const breakdown = [];
    if (biteCoins) breakdown.push('吃到零食 +' + biteCoins);
    if (finishedCoins) breakdown.push('吃完 ' + finished + ' 份 +' + finishedCoins);
    if (starCoins) breakdown.push(stars + ' 星 +' + starCoins);
    set('breakdown', breakdown.join(' · ') || '本局暂无金币奖励');
    set('tip', tip);
    set('balance', '当前总金币 ' + balance + (storageReady ? '' : ' · 进度仅保留在当前页面'));
    panel.hidden = false;
  }

  window.SnackResults = Object.freeze({ prices, evaluate, show });
})();
