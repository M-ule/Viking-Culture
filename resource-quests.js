// Heroes of History Wiki → Allied Cultures → Quests. Step numbers follow the wiki.
const RESOURCE_QUEST_GROUPS = [
  ["이벤트 시작",[["raw-1-1","개별 퀘스트 1",{"페니":30}],["raw-1-2","개별 퀘스트 2",{"페니":50}],["raw-1-3","개별 퀘스트 3",{"페니":100}],["raw-1-complete","묶음 완료",{"페니":250}]]],
  ["탐험 준비",[["raw-2-1","개별 퀘스트 1",{"페니":150}],["raw-2-2","개별 퀘스트 2",{"페니":200}],["raw-2-3","개별 퀘스트 3",{"생선":200}],["raw-2-4","개별 퀘스트 4",{"페니":300}],["raw-2-5","개별 퀘스트 5",{"꿀":150}],["raw-2-complete","묶음 완료",{"페니":500}]]],
  ["보급품",[["raw-3-1","개별 퀘스트 1",{"페니":350}],["raw-3-2","개별 퀘스트 2",{"생선":400}],["raw-3-3","개별 퀘스트 3",{"페니":800}],["raw-3-4","개별 퀘스트 4",{"꿀":300}],["raw-3-5","개별 퀘스트 5",{"페니":100}],["raw-3-complete","묶음 완료",{"페니":1500}]]],
  ["노동력",[["raw-4-1","개별 퀘스트 1",{"페니":1200}],["raw-4-2","개별 퀘스트 2",{"페니":1100}],["raw-4-3","개별 퀘스트 3",{"페니":1400}],["raw-4-4","개별 퀘스트 4",{"페니":1700}],["raw-4-5","개별 퀘스트 5",{"페니":2000}],["raw-4-complete","묶음 완료",{"꿀":2000,"생선":1000}]]],
  ["영원한 얼음",[["eternalIceMead","개별 퀘스트 1",{"벌꿀 술":2000}]]],
  ["위대함을 향한 여정",[["raw-6-1","개별 퀘스트 1",{"페니":2500}],["raw-6-2","개별 퀘스트 2",{"페니":3000}],["raw-6-3","개별 퀘스트 3",{"페니":4000}],["raw-6-4","개별 퀘스트 4",{"페니":5000}],["raw-6-5","개별 퀘스트 5",{"페니":6000}],["raw-6-6","개별 퀘스트 6",{"페니":7000}],["raw-6-complete","묶음 완료",{"페니":100000}]]],
  ["마지막 고비",[["raw-7-1","개별 퀘스트 1",{"페니":15000}],["raw-7-2","개별 퀘스트 2",{"생선":7500}],["raw-7-3","개별 퀘스트 3",{"꿀":5000}],["raw-7-4","개별 퀘스트 4",{"페니":30000}],["raw-7-5","개별 퀘스트 5",{"생선":15000}],["raw-7-6","개별 퀘스트 6",{"꿀":10000}],["raw-7-7","개별 퀘스트 7",{"페니":75000}]]],
  ["불가사의 1단계",[["raw-10-1","개별 퀘스트 1",{"페니":200}],["raw-10-2","개별 퀘스트 2",{"페니":500}],["raw-10-3","개별 퀘스트 3",{"페니":2000}],["raw-10-4","개별 퀘스트 4",{"페니":4000}]]],
  ["불가사의 2단계",[["raw-11-1","개별 퀘스트 1",{"페니":7000}],["raw-11-2","개별 퀘스트 2",{"페니":10000}],["raw-11-4","개별 퀘스트 4",{"페니":15000}]]],
  ["불가사의 3단계",[["raw-112-1","개별 퀘스트 1",{"페니":125000}]]]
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

function renderResourceQuests(selected, available = true, sharedCurrency = []) {
  const totals = resourceQuestTotals(selected);
  const entries = RESOURCE_QUEST_GROUPS.flatMap(([group, rows]) => rows.map(([id, step, items]) => [
    id, step === '묶음 완료' ? group + ' 보상' : group + ' · ' + step, items, selected?.[id] === true,
  ]));
  const panels = [
    ['resourceQuestPanel', entries, Object.entries(totals).filter(([name]) => name !== RESOURCE_QUEST_CURRENCY),
      name => name !== RESOURCE_QUEST_CURRENCY],
    ['currencyQuestPanel', entries.concat(sharedCurrency.map(([id, title, items, checked]) => [id, title+' 보상', items, checked])),
      [[RESOURCE_QUEST_CURRENCY, (totals[RESOURCE_QUEST_CURRENCY] || 0) + sharedCurrency.reduce((sum, [, , items, checked]) =>
        sum + (checked ? items[RESOURCE_QUEST_CURRENCY] : 0), 0)]].filter(([, amount]) => amount > 0),
      name => name === RESOURCE_QUEST_CURRENCY],
  ];
  for (const [panelId, candidates, selectedItems, includes] of panels) {
    const panel = document.getElementById(panelId);
    panel.hidden = !available;
    if (!available) continue;
    const options = panel.querySelector('.quest-reward-options');
    const rows = candidates.flatMap(([id, title, items, checked]) => {
      const amounts = Object.entries(items).filter(([name]) => includes(name));
      return amounts.length ? [[id, title, amounts, checked]] : [];
    });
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
    status.textContent = selectedItems.length ? '선택한 보상 · ' + formatResourceQuestItems(selectedItems) : '';
    status.hidden = !selectedItems.length;
  }
}

function formatResourceQuestItems(items) {
  return items.map(([name, amount]) =>
    (RESOURCE_QUEST_LABELS[name] || name) + ' +' + amount.toLocaleString('ko-KR')
  ).join(' · ');
}

function bindResourceQuests(onChange, onSharedChange = onChange) {
  for (const panelId of ['resourceQuestPanel', 'currencyQuestPanel']) {
    document.getElementById(panelId).addEventListener('change', event => {
      const id = event.target.dataset.resourceQuest;
      if (!id) return;
      if (Object.hasOwn(RESOURCE_QUEST_ITEMS, id)) onChange(id, event.target.checked);
      else if (panelId === 'currencyQuestPanel') onSharedChange(id, event.target.checked);
    });
  }
}
