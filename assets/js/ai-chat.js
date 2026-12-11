(() => {
  const $ = selector => document.querySelector(selector);
  const dialog = $('#ai-dialog');
  const open = $('#ai-open');
  const close = $('#ai-close');
  const newChat = $('#ai-new-chat');
  const connect = $('#ai-connect');
  const connectForm = $('#ai-connect-form');
  const connectMessage = $('#ai-connect-message');
  const connectStatus = $('#ai-connect-status');
  const chatPanel = $('#ai-chat-panel');
  const messages = $('#ai-messages');
  const proposals = $('#ai-proposals');
  const proposalActions = $('#ai-proposal-actions');
  const form = $('#ai-chat-form');
  const prompt = $('#ai-prompt');
  const send = $('#ai-send');
  const status = $('#ai-status');
  const config = window.MOMENTUM_AI_CONFIG || {};
  let token = '';
  let history = [];
  let drafts = [];

  function endpoint(path) { return `${String(config.apiBaseUrl || '').replace(/\/$/, '')}${path}`; }
  function setBusy(value) { send.disabled = value; $('#ai-access-code').disabled = value; $('#ai-connect-button').disabled = value; }
  function addMessage(role, text) {
    const node = document.createElement('div');
    node.className = `ai-message ${role}`;
    node.textContent = text;
    messages.append(node);
    messages.scrollTop = messages.scrollHeight;
  }
  function clearDrafts() { drafts = []; proposals.replaceChildren(); proposals.hidden = true; proposalActions.hidden = true; }
  function resetConversation() {
    history = []; messages.replaceChildren(); clearDrafts(); status.textContent = '';
    if (!chatPanel.hidden) addMessage('assistant', '정리할 내용을 편하게 적어 주세요. 초안은 확인한 뒤 추가할 수 있어요.');
  }
  function openDialog() {
    if (!dialog.open) dialog.showModal();
    document.body.classList.add('ai-open');
    if (!config.apiBaseUrl) {
      connect.hidden = false; chatPanel.hidden = true;
      connectMessage.textContent = 'Gemini 연결 서버가 아직 설정되지 않았습니다. Cloud Run 주소를 배포 설정에 등록하면 사용할 수 있습니다.';
      connectForm.hidden = true;
    } else if (token) {
      connect.hidden = true; chatPanel.hidden = false;
      if (!messages.childElementCount) addMessage('assistant', '정리할 내용을 편하게 적어 주세요. 초안은 확인한 뒤 추가할 수 있어요.');
      prompt.focus();
    } else {
      connect.hidden = false; chatPanel.hidden = true;
      connectMessage.textContent = '승인된 연결 코드로 이 앱의 Gemini 프록시에 연결합니다.';
      connectForm.hidden = false;
      $('#ai-access-code').focus();
    }
  }
  function closeDialog() { if (dialog.open) dialog.close(); document.body.classList.remove('ai-open'); }
  open.addEventListener('click', openDialog);
  close.addEventListener('click', closeDialog);
  dialog.addEventListener('click', event => { if (event.target === dialog) closeDialog(); });
  dialog.addEventListener('close', () => { document.body.classList.remove('ai-open'); resetConversation(); });
  newChat.addEventListener('click', resetConversation);

  connectForm.addEventListener('submit', async event => {
    event.preventDefault();
    const code = $('#ai-access-code').value;
    connectStatus.textContent = '연결 중…'; setBusy(true);
    try {
      const response = await fetch(endpoint('/api/session'), {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({accessCode:code})});
      const data = await response.json();
      if (!response.ok || typeof data.token !== 'string') throw new Error(data.error || '연결할 수 없습니다.');
      token = data.token;
      connect.hidden = true; chatPanel.hidden = false;
      addMessage('assistant', '정리할 내용을 편하게 적어 주세요. 초안은 확인한 뒤 추가할 수 있어요.');
      prompt.focus();
    } catch (error) { connectStatus.textContent = error.message || '연결에 실패했습니다. 잠시 후 다시 시도해 주세요.'; }
    finally { setBusy(false); }
  });

  function renderDrafts(tasks) {
    clearDrafts(); drafts = tasks.map(task => ({...task, selected:true}));
    if (!drafts.length) return;
    const areas = window.MomentumAI.getContext().areas;
    drafts.forEach((task, index) => {
      const card = document.createElement('article'); card.className = 'ai-task-card';
      const check = document.createElement('input'); check.type = 'checkbox'; check.checked = true; check.setAttribute('aria-label', '이 초안 선택');
      check.addEventListener('change', () => { drafts[index].selected = check.checked; });
      const main = document.createElement('div'); main.className = 'ai-task-main';
      const title = document.createElement('input'); title.className = 'ai-task-title'; title.maxLength = 160; title.value = task.title; title.setAttribute('aria-label', '할 일 제목');
      title.addEventListener('input', () => { drafts[index].title = title.value; });
      const tags = document.createElement('div'); tags.className = 'ai-task-tags';
      for (const value of [task.areaName || '영역 없음', task.startDate ? `시작 ${task.startDate}` : '', task.dueDate ? `마감 ${task.dueDate}` : ''].filter(Boolean)) { const tag = document.createElement('span'); tag.textContent = value; tags.append(tag); }
      main.append(title, tags);
      const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'ai-task-edit'; edit.textContent = '세부'; edit.setAttribute('aria-expanded', 'false');
      const details = document.createElement('div'); details.className = 'ai-task-details'; details.hidden = true;
      edit.addEventListener('click', () => { details.hidden = !details.hidden; edit.setAttribute('aria-expanded', String(!details.hidden)); });
      const addField = (labelText, control, key) => { const label = document.createElement('label'); label.append(document.createTextNode(labelText), control); control.addEventListener('input', () => { drafts[index][key] = control.value || null; }); details.append(label); };
      const area = document.createElement('select'); const noArea = document.createElement('option'); noArea.value = ''; noArea.textContent = '영역 없음'; area.append(noArea);
      for (const item of areas) { const option = document.createElement('option'); option.value = item.name; option.textContent = item.name; area.append(option); }
      area.value = task.areaName || ''; addField('영역', area, 'areaName');
      for (const [label, key] of [['시작일','startDate'],['마감일','dueDate']]) { const input = document.createElement('input'); input.type = 'date'; input.value = task[key] || ''; addField(label, input, key); }
      const notes = document.createElement('textarea'); notes.maxLength = 500; notes.rows = 2; notes.value = task.notes || ''; addField('메모', notes, 'notes');
      card.append(check, main, edit, details); proposals.append(card);
    });
    proposals.hidden = false; proposalActions.hidden = false;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault(); const text = prompt.value.trim(); if (!text || !token) return;
    prompt.value = ''; addMessage('user', text); history.push({role:'user', text}); clearDrafts(); status.textContent = '정리 중…'; setBusy(true);
    try {
      const context = window.MomentumAI.getContext();
      const response = await fetch(endpoint('/api/organize'), {method:'POST', headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`}, body:JSON.stringify({history:history.slice(-12), today:context.today, timezone:Intl.DateTimeFormat().resolvedOptions().timeZone, areas:context.areas.map(item=>item.name)})});
      const data = await response.json();
      if (response.status === 401) { token = ''; connect.hidden = false; chatPanel.hidden = true; connectStatus.textContent = '연결이 만료됐습니다. 다시 연결해 주세요.'; connectForm.hidden = false; throw new Error('연결이 만료됐습니다.'); }
      if (!response.ok) throw new Error(data.error || '요청을 처리하지 못했습니다.');
      const assistantText = [data.message || '초안을 확인해 주세요.', ...(Array.isArray(data.questions) ? data.questions : [])].join('\n');
      addMessage('assistant', assistantText); history.push({role:'model', text:assistantText});
      renderDrafts(Array.isArray(data.tasks) ? data.tasks : []);
      status.textContent = data.needsClarification ? '수량이나 조건을 확인한 뒤 이어서 입력해 주세요.' : (data.tasks?.length ? '초안을 검토하고 저장할 항목을 선택해 주세요.' : '');
    } catch (error) { addMessage('error', error.message || '네트워크 오류가 발생했습니다.'); status.textContent = '입력 내용은 저장되지 않았습니다.'; }
    finally { setBusy(false); prompt.focus(); }
  });
  $('#ai-add-selected').addEventListener('click', () => {
    const selected = drafts.filter(item => item.selected).map(({selected:_selected, ...item}) => item);
    if (!selected.length) { status.textContent = '추가할 초안을 선택해 주세요.'; return; }
    const result = window.MomentumAI.addTasks(selected);
    if (!result.ok) { status.textContent = result.message || '초안을 저장하지 못했습니다.'; return; }
    status.textContent = `${result.count}개 할 일을 추가했습니다.`; clearDrafts();
    addMessage('assistant', `${result.count}개 할 일을 MOMENTUM에 추가했습니다.`);
  });
})();
