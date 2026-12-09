// Heroes of History Wiki → Allied Cultures → Quests. Step numbers follow the wiki.
const RESOURCE_QUEST_GROUPS = [
  ["보급품",[["raw-3-complete",null,{"페니":1500}]]],
  ["노동력",[["raw-4-1",1,{"페니":1200}],["raw-4-2",2,{"페니":1100}],["raw-4-3",3,{"페니":1400}],["raw-4-4",4,{"페니":1700}],["raw-4-5",5,{"페니":2000}],["raw-4-complete",null,{"꿀":2000,"생선":1000}]]],
  ["영원한 얼음",[["eternalIceMead",1,{"벌꿀 술":2000}]]],
  ["위대함을 향한 여정",[["raw-6-1",1,{"페니":2500}],["raw-6-2",2,{"페니":3000}],["raw-6-3",3,{"페니":4000}],["raw-6-4",4,{"페니":5000}],["raw-6-5",5,{"페니":6000}],["raw-6-6",6,{"페니":7000}],["raw-6-complete",null,{"페니":100000}]]],
  ["마지막 고비",[["raw-7-1",1,{"페니":15000}],["raw-7-2",2,{"생선":7500}],["raw-7-3",3,{"꿀":5000}],["raw-7-4",4,{"페니":30000}],["raw-7-5",5,{"생선":15000}],["raw-7-6",6,{"꿀":10000}],["raw-7-7",7,{"페니":75000}]]],
  ["불가사의 1단계",[["raw-10-3",3,{"페니":2000}],["raw-10-4",4,{"페니":4000}]]],
  ["불가사의 2단계",[["raw-11-1",1,{"페니":7000}],["raw-11-2",2,{"페니":10000}],["raw-11-4",4,{"페니":15000}]]],
  ["불가사의 3단계",[["raw-112-1",1,{"페니":125000}]]]
];
const RESOURCE_QUEST_LABELS = {};
const RESOURCE_QUEST_CURRENCY = "페니";

const RESOURCE_QUEST_ITEMS = Object.fromEntries(
  RESOURCE_QUEST_GROUPS.flatMap(([, entries]) => entries.map(([id, , items]) => [id, items]))
);

function normalizeResourceQuests(saved) {
  return Object.fromEntries(Object.keys(RESOURCE_QUEST_ITEMS)
    .filter(id => saved?.[id] === true).map(id => [id, true]));
}

function resourceQuestTotals(selected) {
  const totals = {};
  for (const [id, checked] of Object.entries(selected || {})) {
    if (checked !== true || !Object.hasOwn(RESOURCE_QUEST_ITEMS, id)) continue;
    for (const [name, amount] of Object.entries(RESOURCE_QUEST_ITEMS[id])) {
      totals[name] = (totals[name] || 0) + amount;
    }
  }
  return totals;
}

const RESOURCE_QUEST_AREAS = {"base":["꿀","생선"],"mid":["벌꿀 술","건어물"]};

function renderResourceQuests(selected, available = true, sharedRewards = []) {
  const entries = RESOURCE_QUEST_GROUPS.flatMap(([group, rows]) => rows.map(([id, step, items]) => [
    id, step === null ? group : group + ' · ' + step, items, selected?.[id] === true,
  ])).concat(sharedRewards);
  for (const panel of document.querySelectorAll('[data-resource-quest-area]')) {
    const area = panel.dataset.resourceQuestArea;
    const names = area === 'currency' ? [RESOURCE_QUEST_CURRENCY] : RESOURCE_QUEST_AREAS[area];
    const rows = entries.flatMap(([id, title, items, checked]) => {
      const amounts = Object.entries(items).filter(([name]) => names.includes(name));
      return amounts.length ? [[id, title, amounts, checked]] : [];
    });
    panel.hidden = !available || rows.length === 0;
    if (panel.hidden) continue;

    const options = panel.querySelector('.quest-reward-options');
    if (!options.hasChildNodes()) {
      options.innerHTML = rows.map(([id, title, amounts]) =>
        '<label><input type="checkbox" data-resource-quest="' + id + '">' +
        '<span><strong>' + title + '</strong><small>' + formatResourceQuestItems(amounts) + '</small></span></label>'
      ).join('');
    }
    const selections = new Map(rows.map(([id, , , checked]) => [id, checked]));
    for (const input of options.querySelectorAll('input')) {
      input.checked = selections.get(input.dataset.resourceQuest) === true;
    }
    const status = panel.querySelector('.resource-quest-totals');
    if (status) {
      const total = rows.reduce((sum, [, , amounts, checked]) => sum + (checked ? amounts[0][1] : 0), 0);
      status.textContent = total ? '선택 합계 · ' + formatResourceQuestItems([[RESOURCE_QUEST_CURRENCY, total]]) : '';
      status.hidden = !total;
    }
  }
}

function formatResourceQuestItems(items) {
  return items.map(([name, amount]) =>
    (RESOURCE_QUEST_LABELS[name] || name) + ' +' + amount.toLocaleString('ko-KR')
  ).join(' · ');
}

function bindResourceQuests(onChange, onSharedChange = onChange) {
  for (const panel of document.querySelectorAll('[data-resource-quest-area]')) {
    panel.addEventListener('change', event => {
      const id = event.target.dataset.resourceQuest;
      if (!id) return;
      if (Object.hasOwn(RESOURCE_QUEST_ITEMS, id)) onChange(id, event.target.checked);
      else onSharedChange(id, event.target.checked);
    });
  }
}
