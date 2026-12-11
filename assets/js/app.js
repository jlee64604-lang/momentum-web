const lists = [
  ['Inbox', '수집함', '▱', '떠오른 일을 적어보세요'],
  ['Today', '오늘', '☼', '오늘 실행할 일이 없습니다'],
  ['Upcoming', '예정', '▦', '예정된 일이 없습니다'],
  ['Anytime', 'Anytime', '≡', '실행할 준비가 된 일이 없습니다'],
  ['Someday', 'Someday', '☾', '보류 중인 일이 없습니다'],
  ['Logbook', 'Logbox', '✓', '완료한 일이 없습니다']
];
const search = document.querySelector('#search');
const nav = document.querySelector('nav');
const menu = document.querySelector('#menu');
const narrow = matchMedia('(max-width:599px)');
function toggleMenu(open) {
  document.body.classList.toggle('menu-open', open);
  menu.setAttribute('aria-expanded', String(open));
  if (open) {
    const current = document.querySelector('aside [aria-current]');
    const group = current.closest('details');
    (group && !group.open ? group.querySelector('summary') : current).focus();
  }
}
menu.onclick = () => toggleMenu(!document.body.classList.contains('menu-open'));
document.addEventListener('click', event => {
  if (!document.body.classList.contains('menu-open') || byId('folder-dialog').open) return;
  if (event.target.closest('aside, dialog, button, input, select, textarea, summary, label, a')) return;
  toggleMenu(false);
  menu.focus();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !byId('folder-dialog').open && document.body.classList.contains('menu-open')) {
    toggleMenu(false);
    menu.focus();
  }
});
narrow.addEventListener('change', () => toggleMenu(false));
for (const [name, label, icon, emptyText] of lists) {
  const button = document.createElement('button');
  const symbol = document.createElement('span');
  symbol.setAttribute('aria-hidden', 'true');
  symbol.textContent = icon;
  button.append(symbol, label);
  button.dataset.view = name;
  nav.append(button);
  button.onclick = () => {
    search.value = '';
    selectedFolder = null;
    document.querySelector('aside [aria-current]')?.removeAttribute('aria-current');
    button.setAttribute('aria-current', 'page');
    document.querySelector('#title').textContent = label;
    document.querySelector('#empty-title').textContent = emptyText;
    editor.hidden = true;
    renderTasks();
    document.title = label + ' · MOMENTUM';
  };
}

const headerDate = new Intl.DateTimeFormat('ko', {
  month:'long', day:'numeric', weekday:'short'
});

const theme = document.querySelector('#theme');
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const key = 'momentum.state';
function applyTheme() {
  document.documentElement.toggleAttribute('data-dark',
    theme.value === 'dark' || (theme.value === 'system' && systemDark.matches));
}
function validDay(value) {
  if (value == null) return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function validChecklist(items = []) {
  if (!Array.isArray(items)) return false;
  const ids = new Set();
  return items.every(item => {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id)
        || typeof item.title !== 'string' || !item.title.trim() || typeof item.done !== 'boolean') return false;
    ids.add(item.id);
    return true;
  });
}
function readState() {
  const raw = localStorage.getItem(key);
  if (raw === null) return {schemaVersion:1, settings:{theme:'system'}, tasks:[], projects:[], areas:[]};
  const state = JSON.parse(raw);
  if (state && typeof state.schemaVersion === 'number' && state.schemaVersion > 1) {
    throw new RangeError('지원하지 않는 저장 버전');
  }
  if (state?.schemaVersion !== 1 || !['light','dark','system'].includes(state.settings?.theme)
      || ![state.tasks,state.projects,state.areas].every(Array.isArray)) throw Error();
  for (const collection of [state.areas, state.projects]) {
    const folderIds = new Set();
    for (const item of collection) {
      if (!item || typeof item.id !== 'string' || !item.id || folderIds.has(item.id)
          || typeof item.name !== 'string' || !item.name.trim()) throw Error();
      folderIds.add(item.id);
    }
  }
  const ids = new Set();
  for (const task of state.tasks) {
    if (typeof task?.id !== 'string' || !task.id || ids.has(task.id)
        || typeof task.title !== 'string' || !task.title.trim()
        || !validChecklist(task.checklist) || !validDay(task.startDate) || !validDay(task.dueDate)
        || (task.startDate && task.dueDate && task.startDate > task.dueDate)
        || (task.notes != null && typeof task.notes !== 'string')
        || !['inbox','anytime','someday'].includes(task.bucket)
        || !(task.completedAt === null || typeof task.completedAt === 'string')) throw Error();
    ids.add(task.id);
  }
  return state;
}
const editor = document.querySelector('#editor');
const field = document.querySelector('#task-title');
const startField = document.querySelector('#start-date');
const dueField = document.querySelector('#due-date');
function dateLimits() {
  dueField.min = startField.value;
  startField.max = dueField.value;
}
const bucketField = document.querySelector('#bucket');
startField.oninput = dueField.oninput = () => {
  dateLimits();
  if (startField.value || dueField.value) bucketField.value = 'anytime';
};
bucketField.onchange = () => {
  if (bucketField.value === 'anytime' || !(startField.value || dueField.value)) return;
  if (!confirm('이 분류로 이동하려면 실행 예정일과 마감일을 지워야 합니다. 계속할까요?')) {
    bucketField.value = 'anytime';
    return;
  }
  startField.value = dueField.value = '';
  dateLimits();
};

// 달력의 날짜는 UTC 변환 없이 사용자 기기의 연·월·일로 비교한다.
function localDay(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return [date.getFullYear(), month, day].join('-');
}
const statusText = document.querySelector('#status');
let tasks = [];
let areas = [];
let projects = [];
let selectedFolder = null;
const byId = id => document.getElementById(id);
function loadCollections(state) {
  ({tasks, areas, projects} = state);
}
let editingId = null;
try {
  const state = readState();
  loadCollections(state);
  theme.value = state.settings.theme;
  if (!state.settings.defaultAreasInitialized) {
    const seededAreas = [...state.areas];
    // 한 번만 기본 영역을 추가해 사용자가 삭제한 영역이 되살아나지 않게 한다.
    for (const name of ['공부','업무','일상','개인']) {
      if (!seededAreas.some(area => area.name === name)) seededAreas.push({id:crypto.randomUUID(), name});
    }
    state.areas = seededAreas;
    state.settings.defaultAreasInitialized = true;
    localStorage.setItem(key, JSON.stringify(state));
    loadCollections(state);
  }
} catch (error) {
  statusText.textContent = error instanceof RangeError
    ? '이 앱보다 높은 버전의 저장 형식입니다. 기존 데이터를 보존했습니다.'
    : '저장된 데이터를 읽거나 초기화할 수 없습니다. 기존 데이터를 보존했습니다.';
}
theme.onchange = () => {
  applyTheme();
  try {
    // 변경 직전에 다시 읽어 기존 작업과 다른 설정을 보존한다.
    const state = readState();
    state.settings.theme = theme.value;
    localStorage.setItem(key, JSON.stringify(state));
    document.querySelector('#status').textContent = '';
  } catch {
    document.querySelector('#status').textContent = '테마를 저장할 수 없어 이번 화면에만 적용했습니다.';
  }
};
applyTheme();
systemDark.addEventListener('change', applyTheme);

// 저장에 성공한 뒤에만 새 목록을 화면에 반영한다.
function changeState(change) {
  try {
    const state = readState();
    change(state);
    localStorage.setItem(key, JSON.stringify(state));
    loadCollections(state);
  } catch {
    statusText.textContent = '변경을 저장할 수 없습니다. 저장 공간과 데이터를 확인한 후 다시 시도하세요.';
    return false;
  }
  statusText.textContent = '';
  renderFolders();
  renderTasks();
  return true;
}

function changeTasks(change) {
  return changeState(state => change(state.tasks));
}

// 영역을 먼저 고르면 그 영역에 속한 프로젝트만 선택할 수 있다.
function showProjectChoices(areaId, projectId) {
  const select = byId('task-project');
  select.replaceChildren(new Option('선택 안 함', ''));
  for (const project of projects.filter(item => item.areaId === (areaId || null))) {
    select.add(new Option(project.name, project.id));
  }
  select.value = projectId || '';
  const picker = byId('project-picker');
  picker.open = false;
  picker.hidden = select.options.length === 1;
  const summary = picker.querySelector('summary');
  const showSelection = () => {
    summary.textContent = select.value ? '프로젝트 · ' + select.selectedOptions[0].textContent : '프로젝트 (선택)';
  };
  select.onchange = showSelection;
  showSelection();
}

// 목록마다 다른 기본값을 포함해, 편집을 시작한 시점과 현재 입력값을 비교한다.
let initialDraft;
function draftSnapshot() {
  return JSON.stringify(Array.from(editor.querySelectorAll('input, textarea, select'), input => [
    input.closest('[data-id]')?.dataset.id, input.value, input.checked
  ]));
}

function openEditor(task, defaults = {}) {
  editingId = task?.id ?? null;
  field.value = task?.title ?? '';
  byId('notes').value = task?.notes ?? '';
  const projectId = task ? task.projectId : selectedFolder?.kind === 'project' ? selectedFolder.id : null;
  const areaId = projectId ? projects.find(project => project.id === projectId)?.areaId
    : task ? task.areaId : selectedFolder?.kind === 'area' ? selectedFolder.id : null;
  const options = byId('area-options');
  options.replaceChildren();
  for (const area of [{id:'', name:'미지정'}, ...areas]) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'task-area';
    radio.value = area.id;
    radio.checked = area.id === (areaId || '');
    radio.onchange = () => showProjectChoices(area.id);
    label.append(radio, area.name);
    options.append(label);
  }
  showProjectChoices(areaId, projectId);
  byId('step-rows').replaceChildren();
  for (const step of task?.checklist ?? []) addStep(step);
  bucketField.value = task?.bucket ?? 'inbox';
  startField.value = task?.startDate ?? '';
  const view = currentList();
  if (!task) {
    if (homeSelected() || view === 'Today' || view === 'Upcoming') {
      const date = new Date();
      if (view === 'Upcoming') date.setDate(date.getDate() + 1);
      startField.value = localDay(date);
      bucketField.value = 'anytime';
    } else if (view === 'Someday') bucketField.value = 'someday';
    else if (view === 'Anytime' || selectedFolder) bucketField.value = 'anytime';
  }
  if (!task && defaults.startDate) {
    startField.value = defaults.startDate;
    bucketField.value = 'anytime';
  }
  dueField.value = task?.dueDate ?? '';
  dateLimits();
  field.setCustomValidity('');
  document.querySelector('#save').textContent = task ? '저장' : '등록';
  initialDraft = draftSnapshot();
  editor.hidden = false;
  field.focus();
}

// 날짜에 등록된 작업을 달력에서 확인하고, 기존 할 일 입력 화면으로 연결한다.
const calendarDialog = byId('calendar-dialog');
const calendarTrigger = byId('calendar-trigger');
const calendarMonthLabel = byId('calendar-month');
const calendarDays = byId('calendar-days');
const calendarAgenda = byId('calendar-agenda-list');
const selectedDateHeading = byId('calendar-selected-date');
const calendarMonthText = new Intl.DateTimeFormat('ko-KR', {year:'numeric', month:'long'});
const fullDateText = new Intl.DateTimeFormat('ko-KR', {year:'numeric', month:'long', day:'numeric', weekday:'long'});
let selectedCalendarDate = localDay();
let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let creatingFromCalendar = false;

function dayKey(year, month, day) {
  return [year, String(month + 1).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}

function tasksOnDate(dateKey) {
  return tasks.filter(task => task.startDate === dateKey || task.dueDate === dateKey);
}

function renderCalendar() {
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  calendarMonthLabel.textContent = calendarMonthText.format(calendarMonth);
  calendarDays.replaceChildren();
  const leading = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  const today = localDay();
  for (let index = 0; index < leading; index++) {
    const blank = document.createElement('span');
    blank.setAttribute('aria-hidden', 'true');
    calendarDays.append(blank);
  }
  for (let day = 1; day <= count; day++) {
    const dateKey = dayKey(year, month, day);
    const dayTasks = tasksOnDate(dateKey);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'calendar-day';
    button.setAttribute('role', 'gridcell');
    button.setAttribute('aria-pressed', String(dateKey === selectedCalendarDate));
    button.setAttribute('aria-label', `${day}일${dayTasks.length ? `, 할 일 ${dayTasks.length}개` : ''}${dateKey === today ? ', 오늘' : ''}`);
    if (dateKey === selectedCalendarDate) button.classList.add('is-selected');
    if (dateKey === today) button.classList.add('is-today');
    const number = document.createElement('span');
    number.textContent = String(day);
    button.append(number);
    if (dayTasks.length) {
      const marker = document.createElement('span');
      marker.className = 'calendar-marker';
      marker.setAttribute('aria-hidden', 'true');
      button.append(marker);
    }
    button.onclick = () => {
      selectedCalendarDate = dateKey;
      renderCalendar();
      calendarDays.querySelector('.is-selected')?.focus();
    };
    calendarDays.append(button);
  }

  const [selectedYear, selectedMonth, selectedDay] = selectedCalendarDate.split('-').map(Number);
  selectedDateHeading.textContent = fullDateText.format(new Date(selectedYear, selectedMonth - 1, selectedDay));
  calendarAgenda.replaceChildren();
  const selectedTasks = tasksOnDate(selectedCalendarDate);
  for (const task of selectedTasks) {
    const row = document.createElement('li');
    const title = document.createElement('span');
    title.className = 'calendar-task-title';
    title.textContent = task.title;
    if (task.completedAt) title.classList.add('is-complete');
    const dates = [];
    if (task.startDate === selectedCalendarDate) dates.push('실행 예정');
    if (task.dueDate === selectedCalendarDate) dates.push('마감');
    const detail = document.createElement('small');
    detail.textContent = [...dates, ...(task.completedAt ? ['완료'] : [])].join(' · ');
    row.append(title, detail);
    calendarAgenda.append(row);
  }
  byId('calendar-empty').hidden = selectedTasks.length > 0;
}

function openCalendar(dateKey = localDay()) {
  selectedCalendarDate = dateKey;
  const [year, month] = dateKey.split('-').map(Number);
  calendarMonth = new Date(year, month - 1, 1);
  renderCalendar();
  if (!calendarDialog.open) calendarDialog.showModal();
  calendarTrigger.setAttribute('aria-expanded', 'true');
}

calendarTrigger.onclick = () => openCalendar();
calendarDialog.addEventListener('close', () => {
  calendarTrigger.setAttribute('aria-expanded', String(calendarDialog.open));
});
calendarDialog.addEventListener('cancel', () => { creatingFromCalendar = false; });
calendarDialog.addEventListener('close', () => {
  if (!creatingFromCalendar && !calendarDialog.open) calendarTrigger.focus();
});
byId('calendar-close').onclick = () => calendarDialog.close();
byId('calendar-prev').onclick = () => {
  calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1);
  selectedCalendarDate = dayKey(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
  renderCalendar();
  calendarDays.querySelector('.is-selected')?.focus();
};
byId('calendar-next').onclick = () => {
  calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
  selectedCalendarDate = dayKey(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
  renderCalendar();
  calendarDays.querySelector('.is-selected')?.focus();
};
byId('calendar-add-task').onclick = () => {
  creatingFromCalendar = true;
  calendarDialog.close();
  openEditor(null, {startDate:selectedCalendarDate});
  editor.scrollIntoView({block:'center', behavior:'smooth'});
};

document.querySelector('#add').onclick = () => {
  if (!editor.hidden && draftSnapshot() !== initialDraft &&
      !confirm('저장하지 않은 작성 내용을 버리고 새 할 일을 작성할까요?')) {
    field.focus();
    return;
  }
  if (search.value.trim()) nav.firstElementChild.click();
  openEditor();
};
document.querySelector('#cancel').onclick = () => {
  const returnToCalendar = creatingFromCalendar;
  const returnDate = selectedCalendarDate;
  creatingFromCalendar = false;
  editor.hidden = true;
  if (returnToCalendar) openCalendar(returnDate);
  else document.querySelector('#add').focus();
};
field.oninput = () => field.setCustomValidity('');
editor.onsubmit = event => {
  event.preventDefault();
  const title = field.value.trim();
  if (!title) {
    field.setCustomValidity('할 일 제목을 입력하세요.');
    field.reportValidity();
    return;
  }
  const notes = byId('notes').value;
  const startDate = startField.value || null;
  const dueDate = dueField.value || null;
  const projectId = byId('task-project').value || null;
  const chosenArea = editor.elements['task-area'].value || null;
  const areaId = projectId ? null : chosenArea;
  const bucket = startDate || dueDate || ((areaId || projectId) && bucketField.value === 'inbox') ? 'anytime' : bucketField.value;
  const checklist = [];
  for (const row of byId('step-rows').children) {
    const input = row.querySelector('input[type=text]');
    if (!input.value.trim()) { input.setCustomValidity('항목 이름을 입력하세요.'); input.reportValidity(); return; }
    checklist.push({id:row.dataset.id, title:input.value.trim(), done:row.firstElementChild.checked});
  }
  const saved = changeTasks(items => {
    const now = new Date().toISOString();
    if (editingId !== null) {
      const task = items.find(item => item.id === editingId);
      Object.assign(task, {title, notes, startDate, dueDate, bucket, areaId, projectId, checklist});
      task.updatedAt = now;
    } else {
      items.push({id:crypto.randomUUID(), title, notes, bucket,
        areaId, projectId, startDate, dueDate, completedAt:currentList() === 'Logbook' && !creatingFromCalendar ? now : null,
        checklist, createdAt:now, updatedAt:now});
    }
  });
  if (!saved) return;
  if (homeSelected() && editingId === null && byId('home-filters').querySelector('[data-filter="done"]').getAttribute('aria-pressed') === 'true') {
    byId('home-filters').firstElementChild.click();
  }
  if (currentList() === 'Inbox' && (projectId || areaId)) {
    const destination = projectId ? projects.find(item => item.id === projectId) : areas.find(item => item.id === areaId);
    statusText.textContent = '“' + destination.name + '”에 저장했습니다.';
  }
  if (creatingFromCalendar && editingId === null) {
    const returnDate = selectedCalendarDate;
    creatingFromCalendar = false;
    editor.hidden = true;
    openCalendar(returnDate);
  } else if (editingId !== null || homeSelected() || currentList() === 'Inbox') document.querySelector('#cancel').click();
  else openEditor();
};

function currentList() {
  return nav.querySelector('[aria-current]')?.dataset.view;
}

function renderTasks() {
  const list = document.querySelector('#tasks');
  const view = currentList();
  list.replaceChildren();
  const query = search.value.trim().toLocaleLowerCase();
  const searching = Boolean(query);
  byId('add').textContent = !searching && view === 'Logbook' ? '＋ 완료 기록 추가' : '＋ 할 일 추가';
  byId('title').hidden = searching;
  byId('search-heading').hidden = !searching;
  byId('search-heading').parentElement.parentElement.setAttribute('aria-labelledby', searching ? 'search-heading' : 'title');
  byId('clear-search').hidden = !search.value;
  byId('empty-title').hidden = searching;
  byId('no-results').hidden = !searching;
  const today = localDay();
  const home = homeSelected() && !searching;
  byId('dashboard').hidden = !home;
  document.body.classList.toggle('home-view', home);
  const dueNow = task => [task.startDate, task.dueDate].some(date => date && date <= today);
  // 원본 작업 배열에서 화면에 해당하는 항목만 골라낸다.
  function nextDate(task) {
    return [task.startDate, task.dueDate].filter(date => date > today).sort()[0];
  }
  const visible = tasks.filter(task => {
    // 검색은 현재 목록이나 완료 상태에 관계없이 원본 작업 전체를 조회한다.
    if (searching) return [task.title, task.notes].some(text =>
      typeof text === 'string' && text.toLocaleLowerCase().includes(query));
    if (selectedFolder?.kind === 'project') return task.projectId === selectedFolder.id;
    if (selectedFolder?.kind === 'area') return task.areaId === selectedFolder.id ||
      projects.some(project => project.id === task.projectId && project.areaId === selectedFolder.id);
    // 오늘 끝낸 일은 홈에 남아 완료를 취소할 수 있다.
    if (home && task.completedAt) return localDay(new Date(task.completedAt)) === today;
    if (home) return task.bucket !== 'someday' && dueNow(task);
    if (task.completedAt) return view === 'Logbook';
    if (task.bucket === 'someday') return view === 'Someday';
    switch (view) {
      case 'Inbox': return task.bucket === 'inbox';
      case 'Today': return dueNow(task);
      case 'Upcoming': return Boolean(nextDate(task));
      case 'Anytime': return task.bucket === 'anytime' && !task.startDate;
      default: return false;
    }
  });
  if (!searching && !selectedFolder && view === 'Upcoming') visible.sort((a,b) => nextDate(a).localeCompare(nextDate(b)));
  if (!searching && !selectedFolder && view === 'Logbook') visible.sort((a,b) => b.completedAt.localeCompare(a.completedAt));
  byId('matches').hidden = !searching;
  byId('matches').textContent = searching ? visible.length + '개의 할 일' : '';
  byId('folder-tools').hidden = searching || !selectedFolder;
  const rate = byId('rate');
  rate.hidden = selectedFolder?.kind !== 'project';
  if (!rate.hidden) {
    const percent = visible.length ? Math.round(100 * visible.filter(task => task.completedAt).length / visible.length) : 0;
    rate.textContent = percent + '%';
    rate.style.setProperty('--rate', percent + '%');
    rate.setAttribute('aria-label', '프로젝트 달성률 ' + percent + '%');
  }
  if (home) {
    const done = visible.filter(task => task.completedAt).length;
    const percent = visible.length ? Math.round(100 * done / visible.length) : 0;
    byId('goal-total').textContent = visible.length;
    byId('goal-done').textContent = done;
    byId('goal-left').textContent = visible.length - done;
    byId('goal-percent').textContent = percent + '%';
    byId('goal-meter').value = percent;
  }
  byId('home-filters').hidden = !home;
  const filter = byId('home-filters').querySelector('[aria-pressed="true"]').dataset.filter;
  const shown = home && filter !== 'all'
    ? visible.filter(task => Boolean(task.completedAt) === (filter === 'done'))
    : visible;
  if (home) {
    byId('empty-title').textContent = visible.length ? '표시할 할 일이 없습니다' : '오늘의 첫 할 일을 추가해 보세요';
    byId('goal-summary').textContent = visible.length + '개의 목표 중 ' + byId('goal-done').textContent + '개를 완료했어요.';
  }
  for (const task of shown) {
    const row = document.querySelector('#row').content.firstElementChild.cloneNode(true);
    row.querySelector('.task-name').textContent = task.title;
    const dates = [];
    if (task.startDate) dates.push('실행 예정일 ' + task.startDate);
    if (task.dueDate) {
      const overdue = !task.completedAt && task.dueDate < today;
      dates.push('마감일 ' + task.dueDate + (overdue ? ' · 기한 지남' : ''));
    }
    if (searching && task.notes) dates.push(task.notes);
    row.querySelector('.dates').textContent = dates.join(' · ');
    const check = row.querySelector('input');
    check.checked = Boolean(task.completedAt);
    check.setAttribute('aria-label', task.title + (check.checked ? ' 완료 취소' : ' 완료'));
    check.onchange = () => {
      const completed = check.checked;
      check.checked = !completed;
      changeTasks(items => {
        const item = items.find(entry => entry.id === task.id);
        item.updatedAt = new Date().toISOString();
        item.completedAt = completed ? item.updatedAt : null;
      });
    };
    row.querySelector('.edit').onclick = () => openEditor(task);
    row.querySelector('.remove').onclick = () => {
      if (!confirm('“' + task.title + '” 할 일을 삭제할까요?')) return;
      const saved = changeTasks(items => {
        const index = items.findIndex(entry => entry.id === task.id);
        if (index >= 0) items.splice(index, 1);
      });
      if (saved && editingId === task.id) editor.hidden = true;
    };
    list.append(row);
  }
  document.querySelector('.empty').hidden = shown.length > 0;
}
function homeSelected() {
  return byId('brand-home').hasAttribute('aria-current');
}
byId('brand-home').onclick = () => {
  search.value = '';
  selectedFolder = null;
  document.querySelector('aside [aria-current]')?.removeAttribute('aria-current');
  byId('brand-home').setAttribute('aria-current', 'page');
  byId('title').textContent = '오늘 할 일';
  byId('empty-title').textContent = '오늘의 첫 할 일을 추가해 보세요';
  editor.hidden = true;
  document.title = '오늘의 목표 · MOMENTUM';
  renderTasks();
};
byId('home-filters').onclick = event => {
  const filter = event.target.closest('button');
  if (!filter) return;
  for (const button of filter.parentElement.children) button.setAttribute('aria-pressed', String(button === filter));
  renderTasks();
};
renderFolders();
byId('brand-home').click();

// 밤새 열린 화면과 절전 모드에서 돌아온 화면도 현지 날짜에 맞춘다.
let dayTimer;
function refreshDay() {
  const now = new Date();
  calendarTrigger.textContent = headerDate.format(now) + ' ▾';
  renderTasks();
  if (calendarDialog.open) renderCalendar();
  const tomorrow = new Date(now);
  tomorrow.setHours(24, 0, 0, 0);
  clearTimeout(dayTimer);
  dayTimer = setTimeout(refreshDay, tomorrow - now);
}
refreshDay();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshDay();
});

function addStep(step = {id:crypto.randomUUID(), title:'', done:false}) {
  const row = document.createElement('div');
  row.dataset.id = step.id;
  const check = document.createElement('input');
  check.type = 'checkbox';
  check.checked = step.done;
  check.setAttribute('aria-label','세부 항목 완료');
  const input = document.createElement('input');
  input.type = 'text';
  input.required = true;
  input.value = step.title;
  input.setAttribute('aria-label','세부 항목 이름');
  input.oninput = () => input.setCustomValidity('');
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = '삭제';
  remove.onclick = () => row.remove();
  row.append(check, input, remove);
  byId('step-rows').append(row);
  return input;
}
byId('new-step').onclick = () => addStep().focus();

function renderFolders() {
  const folders = byId('folders');
  const projectNav = byId('projects-nav');
  folders.replaceChildren();
  projectNav.replaceChildren();
  function addLink(kind, item) {
    const button = document.createElement('button');
    const key = kind + ':' + item.id;
    button.dataset.key = key;
    button.textContent = item.name;
    button.className = kind;
    if (selectedFolder?.key === key) button.setAttribute('aria-current','page');
    button.onclick = () => {
      search.value = '';
      selectedFolder = {kind, id:item.id, key};
      document.querySelector('aside [aria-current]')?.removeAttribute('aria-current');
      button.setAttribute('aria-current','page');
      byId('title').textContent = item.name;
      document.title = item.name + ' · MOMENTUM';
      byId('empty-title').textContent = '등록된 할 일이 없습니다';
      editor.hidden = true;
      renderTasks();
    };
    (kind === 'area' ? folders : projectNav).append(button);
  }
  for (const area of areas) {
    addLink('area', area);

  }
  for (const project of projects) {
    const area = areas.find(item => item.id === project.areaId);
    addLink('project', project);
    if (area) projectNav.lastElementChild.append(Object.assign(document.createElement('small'), {textContent:area.name}));
  }
}

function editFolder(kind, item) {
  const isProject = kind === 'project';
  const dialog = byId('folder-dialog');
  byId('folder-heading').textContent = (isProject ? '프로젝트' : '영역') + (item ? ' 편집' : ' 추가');
  byId('folder-name').value = item?.name ?? '';
  byId('folder-name').setCustomValidity('');
  byId('parent-label').hidden = !isProject;
  const parent = byId('parent');
  parent.replaceChildren(new Option('무소속',''));
  for (const area of areas) parent.add(new Option(area.name, area.id));
  parent.value = item ? item.areaId ?? '' : selectedFolder?.kind === 'area' ? selectedFolder.id : '';
  byId('folder-form').onsubmit = event => {
    event.preventDefault();
    const name = byId('folder-name').value.trim();
    if (!name) {
      byId('folder-name').setCustomValidity('이름을 입력하세요.');
      byId('folder-name').reportValidity();
      return;
    }
    const id = item?.id ?? crypto.randomUUID();
    const saved = changeState(state => {
      const collection = isProject ? state.projects : state.areas;
      const record = item ? collection.find(entry => entry.id === id) : {id};
      record.name = name;
      if (isProject) record.areaId = parent.value || null;
      if (!item) collection.push(record);
    });
    if (saved) {
      dialog.close();
      if (isProject) byId('sidebar-projects').open = true;
      const links = [...byId(isProject ? 'projects-nav' : 'folders').children];
      links.find(button => button.dataset.key === kind + ':' + id)?.click();
    } else byId('folder-error').textContent = statusText.textContent;
  };
  byId('folder-error').textContent = '';
  dialog.showModal();
  byId('folder-name').focus();
}
byId('folder-name').oninput = () => byId('folder-name').setCustomValidity('');
byId('dismiss').onclick = () => byId('folder-dialog').close();
byId('new-area').onclick = () => editFolder('area');
byId('new-project').onclick = () => editFolder('project');
byId('rename').onclick = () => {
  const {kind,id} = selectedFolder;
  editFolder(kind, (kind === 'area' ? areas : projects).find(item => item.id === id));
};
byId('delete-folder').onclick = () => {
  const {kind,id} = selectedFolder;
  if (!confirm('“' + byId('title').textContent + '”을 삭제할까요? 소속된 할 일은 유지됩니다.')) return;
  // 삭제와 참조 이동을 하나의 저장으로 처리해 연결이 끊긴 작업을 방지한다.
  const saved = changeState(state => {
    if (kind === 'area') {
      state.areas = state.areas.filter(area => area.id !== id);
      for (const project of state.projects) if (project.areaId === id) project.areaId = null;
      for (const task of state.tasks) if (task.areaId === id) task.areaId = null;
    } else {
      const project = state.projects.find(entry => entry.id === id);
      for (const task of state.tasks.filter(task => task.projectId === id)) {
        task.projectId = null;
        task.areaId = project.areaId;
      }
      state.projects = state.projects.filter(entry => entry.id !== id);
    }
  });
  if (saved) nav.firstElementChild.click();
};

search.oninput = () => {
  editor.hidden = true;
  renderTasks();
};
byId('clear-search').onclick = () => {
  search.value = '';
  search.oninput();
  search.focus();
};
document.addEventListener('keydown', event => {
  if (event.isComposing || byId('folder-dialog').open) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    toggleMenu(false);
    search.focus();
    search.select();
  } else if (event.key === 'Escape' && document.activeElement === search) {
    byId('clear-search').click();
  }
});

// AI 초안은 앱의 기존 저장 규칙과 영역 ID를 거쳐서만 할 일로 저장한다.
window.MomentumAI = Object.freeze({
  getContext() {
    return {today:localDay(), areas:areas.map(({id, name}) => ({id, name}))};
  },
  addTasks(proposals) {
    if (!Array.isArray(proposals) || proposals.length < 1 || proposals.length > 8) {
      return {ok:false, message:'추가할 할 일을 확인해 주세요.'};
    }
    const now = new Date().toISOString();
    const normalized = [];
    for (const proposal of proposals) {
      const title = typeof proposal?.title === 'string' ? proposal.title.trim() : '';
      const area = areas.find(item => item.name === proposal?.areaName);
      const startDate = proposal?.startDate || null;
      const dueDate = proposal?.dueDate || null;
      const notes = typeof proposal?.notes === 'string' ? proposal.notes.trim().slice(0, 500) : '';
      if (!title || title.length > 160 || !validDay(startDate) || !validDay(dueDate)
          || (startDate && dueDate && startDate > dueDate)) {
        return {ok:false, message:'초안의 제목이나 날짜를 확인해 주세요.'};
      }
      const areaId = area?.id ?? null;
      normalized.push({id:crypto.randomUUID(), title, notes,
        bucket:startDate || dueDate || areaId ? 'anytime' : 'inbox',
        areaId, projectId:null, startDate, dueDate, completedAt:null,
        checklist:[], createdAt:now, updatedAt:now});
    }
    const saved = changeTasks(items => items.push(...normalized));
    return saved ? {ok:true, count:normalized.length} : {ok:false, message:statusText.textContent};
  }
});

// 파일로 직접 실행할 때는 기존 방식으로 동작한다.
if (location.protocol !== 'file:' && window.isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    if (!statusText.textContent) statusText.textContent = '오프라인 실행을 준비하지 못했습니다. 인터넷 연결 후 다시 열어주세요.';
  });
}
