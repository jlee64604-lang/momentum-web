const lists = [
  ['Inbox', '▱', '떠오른 일을 적어보세요'],
  ['Today', '☼', '오늘 실행할 일이 없습니다'],
  ['Upcoming', '▦', '예정된 일이 없습니다'],
  ['Anytime', '≡', '실행할 준비가 된 일이 없습니다'],
  ['Someday', '☾', '보류 중인 일이 없습니다'],
  ['Logbook', '✓', '완료한 일이 없습니다']
];
const search = document.querySelector('#search');
const nav = document.querySelector('nav');
const menu = document.querySelector('#menu');
const narrow = matchMedia('(max-width:1023px)');
function toggleMenu(open) {
  document.body.classList.toggle('menu-open', open);
  menu.setAttribute('aria-expanded', String(open));
  if (open) document.querySelector('aside [aria-current]').focus();
}
menu.onclick = () => toggleMenu(!document.body.classList.contains('menu-open'));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !byId('folder-dialog').open && document.body.classList.contains('menu-open')) {
    toggleMenu(false);
    menu.focus();
  }
});
narrow.addEventListener('change', () => toggleMenu(false));
for (const [name, icon, emptyText] of lists) {
  const button = document.createElement('button');
  const symbol = document.createElement('span');
  symbol.setAttribute('aria-hidden', 'true');
  symbol.textContent = icon;
  button.append(symbol, name);
  nav.append(button);
  button.onclick = () => {
    search.value = '';
    selectedFolder = null;
    document.querySelector('aside [aria-current]')?.removeAttribute('aria-current');
    button.setAttribute('aria-current', 'page');
    document.querySelector('#title').textContent = name;
    document.querySelector('#empty-title').textContent = emptyText;
    editor.hidden = true;
    renderTasks();
    document.title = name + ' · MOMENTUM';
    if (document.body.classList.contains('menu-open')) {
      toggleMenu(false);
      menu.focus();
    }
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

function openEditor(task) {
  editingId = task?.id ?? null;
  field.value = task?.title ?? '';
  byId('notes').value = task?.notes ?? '';
  const owner = byId('owner');
  owner.replaceChildren(new Option('무소속', ''));
  for (const area of areas) owner.add(new Option('영역 · ' + area.name, 'area:' + area.id));
  for (const project of projects) owner.add(new Option('프로젝트 · ' + project.name, 'project:' + project.id));
  owner.value = task ? (task.projectId ? 'project:' + task.projectId : task.areaId ? 'area:' + task.areaId : '') : selectedFolder?.key ?? '';
  byId('step-rows').replaceChildren();
  for (const step of task?.checklist ?? []) addStep(step);
  bucketField.value = task?.bucket ?? 'inbox';
  startField.value = task?.startDate ?? '';
  dueField.value = task?.dueDate ?? '';
  dateLimits();
  field.setCustomValidity('');
  document.querySelector('#save').textContent = task ? '저장' : '등록';
  editor.hidden = false;
  field.focus();
}
document.querySelector('#add').onclick = () => {
  if (!selectedFolder || search.value.trim()) nav.firstElementChild.click();
  openEditor();
};
document.querySelector('#cancel').onclick = () => {
  editor.hidden = true;
  document.querySelector('#add').focus();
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
  const owner = byId('owner').value;
  const areaId = owner.startsWith('area:') ? owner.slice(5) : null;
  const projectId = owner.startsWith('project:') ? owner.slice(8) : null;
  const bucket = startDate || dueDate || (owner && bucketField.value === 'inbox') ? 'anytime' : bucketField.value;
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
        areaId, projectId, startDate, dueDate, completedAt:null,
        checklist, createdAt:now, updatedAt:now});
    }
  });
  if (!saved) return;
  if (editingId !== null) document.querySelector('#cancel').click();
  else openEditor();
};

function renderTasks() {
  const list = document.querySelector('#tasks');
  const view = document.querySelector('#title').textContent;
  list.replaceChildren();
  const query = search.value.trim().toLocaleLowerCase();
  const searching = Boolean(query);
  byId('title').hidden = searching;
  byId('search-heading').hidden = !searching;
  byId('search-heading').parentElement.parentElement.setAttribute('aria-labelledby', searching ? 'search-heading' : 'title');
  byId('clear-search').hidden = !search.value;
  byId('empty-title').hidden = searching;
  byId('no-results').hidden = !searching;
  const today = localDay();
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
    if (task.completedAt) return view === 'Logbook';
    if (task.bucket === 'someday') return view === 'Someday';
    switch (view) {
      case 'Inbox': return task.bucket === 'inbox';
      case 'Today': return [task.startDate, task.dueDate].some(date => date && date <= today);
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
  for (const task of visible) {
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
  document.querySelector('.empty').hidden = visible.length > 0;
}
renderFolders();
nav.firstElementChild.click();

// 밤새 열린 화면과 절전 모드에서 돌아온 화면도 현지 날짜에 맞춘다.
let dayTimer;
function refreshDay() {
  const now = new Date();
  document.querySelector('time').textContent = headerDate.format(now);
  renderTasks();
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
  folders.replaceChildren();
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
      if (document.body.classList.contains('menu-open')) {
        toggleMenu(false);
        menu.focus();
      }
      renderTasks();
    };
    folders.append(button);
  }
  for (const area of areas) {
    addLink('area', area);
    for (const project of projects.filter(item => item.areaId === area.id)) addLink('project', project);
  }
  for (const project of projects.filter(item => !item.areaId)) addLink('project', project);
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
      const links = [...byId('folders').children];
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

// 파일로 직접 실행할 때는 기존 방식으로 동작한다.
if (location.protocol !== 'file:' && window.isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    if (!statusText.textContent) statusText.textContent = '오프라인 실행을 준비하지 못했습니다. 인터넷 연결 후 다시 열어주세요.';
  });
}
