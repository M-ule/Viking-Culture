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

// Completion requirements paraphrased from https://heroesofhistory.wiki/allied-cultures#quests
const QUEST_CONDITIONS = {
  "raw-3-complete": "전체 5단계 완료. 마지막 단계는 도자기 보물 3개와 황금 보물 2개 수집.",
  "raw-4-1": "‘야를의 영지’ 연구 완료 및 영토 4칸 확보.",
  "raw-4-2": "Lv.2 일꾼 주택 6개 또는 Lv.2 호화 주택 2개 보유.",
  "raw-4-3": "‘노예와 자유민’ 연구 완료 및 영토 5칸 확보.",
  "raw-4-4": "Lv.2 선원 주택 2개 또는 Lv.2 호화 주택 2개 보유.",
  "raw-4-5": "페니 30개 수집.",
  "raw-4-complete": "전체 5단계 완료. 마지막 단계는 페니 30개 수집.",
  "eternalIceMead": "1단계 보상. ‘빙하 숙련’을 연구하고 빙하의 1단계를 완료하면 벌꿀 술 2,000을 받습니다.",
  "eternalIce": "최종 보상. 이 퀘스트는 총 1단계입니다. ‘빙하 숙련’ 연구와 빙하 1단계 완료로 퀘스트 전체를 끝내면 도자기 보물 1,000과 황금 보물 800을 받습니다.",
  "raw-6-1": "바이킹 기술 11개 연구 완료 및 Lv.2 건물 8개 보유.",
  "raw-6-2": "수상 영토 3칸 확보.",
  "raw-6-3": "Lv.2 어업 부두 2개 또는 Lv.2 호화 어업 부두 2개 보유.",
  "raw-6-4": "바이킹 기술 15개 연구 완료.",
  "raw-6-5": "Lv.2 선술집 2개 및 Lv.3 벌집 3개 보유.",
  "raw-6-6": "바이킹 기술 17개 연구 완료 및 Lv.3 건물 12개 보유.",
  "raw-6-complete": "전체 6단계 완료. 마지막 단계는 바이킹 기술 17개 연구 완료 및 Lv.3 건물 12개 보유.",
  "raw-7-1": "Lv.4 선술집 2개 및 Lv.4 선원 항구 1개 보유.",
  "raw-7-2": "영토 12칸 확보 및 Lv.4 건물 20개 보유.",
  "raw-7-3": "바이킹 기술 25개 연구 완료.",
  "raw-7-4": "Lv.4 벌집 4개 보유.",
  "raw-7-5": "바이킹 기술 30개 연구 완료 및 Lv.5 건물 25개 보유.",
  "raw-7-6": "바이킹 기술 35개 연구 완료 및 Lv.6 건물 20개 보유.",
  "raw-7-7": "바이킹 기술 39개 연구 완료 및 Lv.6 건물 30개 보유.",
  "finalStretch": "전체 7단계 완료. 마지막 단계는 바이킹 기술 39개 연구 완료 및 Lv.6 건물 30개 보유.",
  "raw-10-3": "선택한 불가사의 Lv.5 달성.",
  "raw-10-4": "선택한 불가사의 Lv.10 달성.",
  "raw-11-1": "선택한 불가사의 Lv.15 달성.",
  "raw-11-2": "선택한 불가사의 Lv.20 달성.",
  "raw-11-4": "선택한 불가사의 Lv.25 달성.",
  "raw-112-1": "선택한 불가사의 Lv.30 달성.",
};

function questRewardOption(id, title, amounts, checkboxMarkup) {
  const condition = QUEST_CONDITIONS[id];
  const escape = value => value.replace(/[&"<>]/g, char => ({'&':'&amp;', '"':'&quot;', '<':'&lt;', '>':'&gt;'}[char]));
  const help = condition
    ? '<button type="button" class="info-tip" aria-label="' + escape(title + ' 완료 조건') +
      '" data-tip="' + escape(condition) + '">i</button>'
    : '';
  return '<div class="quest-reward-option"><label>' + checkboxMarkup + '<span><strong>' +
    escape(title) + '</strong><small>' + escape(amounts) + '</small></span></label>' + help + '</div>';
}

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
        questRewardOption(id, title, formatResourceQuestItems(amounts),
          '<input type="checkbox" data-resource-quest="' + id + '">')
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
