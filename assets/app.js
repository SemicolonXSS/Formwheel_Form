(() => {
  'use strict';

  // ---------- Firebase (shared FormWheel project) ----------
  const firebaseConfig = {
    apiKey: "AIzaSyBreTSe1m0-xlbF4aupnU5isRZCihR25IE",
    authDomain: "formwheel.firebaseapp.com",
    databaseURL: "https://formwheel-default-rtdb.firebaseio.com/",
    projectId: "formwheel",
    storageBucket: "formwheel.firebasestorage.app",
    messagingSenderId: "431583088241",
    appId: "1:431583088241:web:74e0e34ea1e3e1170c55d0"
  };
  let db = null;
  let auth = null;
  try {
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    db = firebase.database();
    auth = firebase.auth();
  } catch (e) {
    db = null;
    auth = null;
  }

  // 설문/응답은 보안 규칙이 있는 formwheelV2/forms 에 저장합니다.
  const FORMS_PATH = 'formwheelV2/forms/';
  const isFormId = (id) => /^[a-z0-9]{6,16}$/.test(id);

  // 저장된 로그인(계정 또는 익명)을 먼저 복원하고, 없을 때만 익명 로그인합니다.
  let userPromise = null;
  function ensureUser() {
    if (!auth) return Promise.reject(new Error('firebase-unavailable'));
    if (auth.currentUser) return Promise.resolve(auth.currentUser);
    if (!userPromise) {
      userPromise = new Promise((resolve, reject) => {
        const stop = auth.onAuthStateChanged((user) => {
          stop();
          if (user) resolve(user);
          else auth.signInAnonymously().then((result) => resolve(result.user), reject);
        }, reject);
      }).finally(() => { userPromise = null; });
    }
    return userPromise;
  }

  async function fetchForm(formId) {
    if (!db || !isFormId(formId)) return null;
    const snap = await db.ref(FORMS_PATH + formId + '/public').once('value');
    return snap.val();
  }

  function errorMessage(error, fallback) {
    const code = String((error && (error.code || error.message)) || '');
    if (/permission[_-]denied/i.test(code)) return fallback + ' (권한 거부: Firebase 규칙을 확인해주세요)';
    if (/operation-not-allowed|admin-restricted/i.test(code)) return fallback + ' (Firebase 익명 로그인이 꺼져 있어요)';
    return fallback + ' 인터넷 연결을 확인해주세요.';
  }

  function newFormId() {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    return Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => chars[n % chars.length]).join('');
  }

  const $ = (selector) => document.querySelector(selector);
  const questionsEl = $('#questions');
  const titleEl = $('#title');
  const descEl = $('#description');
  const toastEl = $('#toast');
  const linkModal = $('#linkModal');
  const generatedLinkEl = $('#generatedLink');
  const linkTitleEl = $('#linkTitle');
  const linkDescEl = $('#linkDesc');
  const responsesModal = $('#responsesModal');
  const responsesListEl = $('#responsesList');
  const responsesLookupEl = $('#responsesLookup');
  const WHEEL_BASE_URL = 'https://semicolonxss.github.io/Formwheel_Wheel/';
  // Links are built from wherever this page is actually running (local file,
  // staging, or the real production domain) instead of a hardcoded URL, so a
  // generated link always points at code that matches it — no more mismatch
  // between "the link format the publish button just made" and "whatever
  // version of this file happens to be deployed at a fixed URL".
  function getBaseUrl() {
    return window.location.href.split('#')[0];
  }

  let questions = [
    { text: '', type: 'choice', choices: ['선택지 1', '선택지 2'] }
  ];

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }

  function makeButton(text, className = 'iconbtn') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = text;
    return button;
  }

  function renderQuestions() {
    questionsEl.replaceChildren();

    if (questions.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      const strong = document.createElement('strong');
      strong.textContent = '아직 질문이 없어요';
      const span = document.createElement('span');
      span.textContent = '“＋ 질문 추가”를 눌러 첫 질문을 만들어보세요.';
      empty.append(strong, span);
      questionsEl.appendChild(empty);
      return;
    }

    questions.forEach((q, index) => {
      const box = document.createElement('div');
      box.className = 'question';

      const head = document.createElement('div');
      head.className = 'qhead';

      const drag = document.createElement('span');
      drag.className = 'drag';
      drag.textContent = '⋮⋮';

      const num = document.createElement('span');
      num.className = 'qnum';
      num.textContent = String(index + 1);

      const actions = document.createElement('div');
      actions.className = 'qactions';

      const up = makeButton('↑');
      up.title = '위로';
      up.disabled = index === 0;
      up.addEventListener('click', () => moveQuestion(index, -1));

      const down = makeButton('↓');
      down.title = '아래로';
      down.disabled = index === questions.length - 1;
      down.addEventListener('click', () => moveQuestion(index, 1));

      const del = makeButton('삭제');
      del.title = '질문 삭제';
      del.addEventListener('click', () => {
        questions.splice(index, 1);
        renderQuestions();
        updatePreview();
      });

      const wheel = makeButton('🎡 돌림판 생성', 'btn');
      wheel.title = '게시한 설문의 실제 응답으로 돌림판 만들기';
      wheel.addEventListener('click', generateWheelLink);

      actions.append(up, down, wheel, del);
      head.append(drag, num, actions);

      const typeRow = document.createElement('div');
      typeRow.className = 'type-row';

      const qInput = document.createElement('input');
      qInput.type = 'text';
      qInput.maxLength = 300;
      qInput.placeholder = '질문을 입력하세요';
      qInput.setAttribute('aria-label', `${index + 1}번 질문`);
      qInput.value = q.text || '';
      qInput.addEventListener('input', (event) => {
        questions[index].text = event.target.value;
        updatePreview();
      });

      const select = document.createElement('select');
      select.setAttribute('aria-label', `${index + 1}번 질문 유형`);
      [
        ['choice', '객관식'],
        ['checkbox', '체크박스'],
        ['text', '주관식']
      ].forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        option.selected = q.type === value;
        select.appendChild(option);
      });

      select.addEventListener('change', (event) => {
        questions[index].type = event.target.value;
        if (event.target.value === 'text') {
          questions[index].choices = [];
        } else if (!Array.isArray(questions[index].choices) || questions[index].choices.length === 0) {
          questions[index].choices = ['선택지 1', '선택지 2'];
        }
        renderQuestions();
        updatePreview();
      });

      typeRow.append(qInput, select);
      box.append(head, typeRow);

      if (q.type !== 'text') {
        const choices = document.createElement('div');
        choices.className = 'choices';

        (q.choices || []).forEach((choice, cIndex) => {
          const row = document.createElement('div');
          row.className = 'choice-row';

          const marker = document.createElement('span');
          marker.className = q.type === 'choice' ? 'choice-dot' : 'choice-check';

          const input = document.createElement('input');
          input.type = 'text';
          input.maxLength = 200;
          input.value = choice || '';
          input.setAttribute('aria-label', `${index + 1}번 질문의 ${cIndex + 1}번 선택지`);
          input.addEventListener('input', (event) => {
            questions[index].choices[cIndex] = event.target.value;
            updatePreview();
          });

          const remove = makeButton('×');
          remove.title = '선택지 삭제';
          remove.addEventListener('click', () => {
            if (questions[index].choices.length <= 1) {
              showToast('선택지는 최소 1개가 필요해요.');
              return;
            }
            questions[index].choices.splice(cIndex, 1);
            renderQuestions();
            updatePreview();
          });

          row.append(marker, input, remove);
          choices.appendChild(row);
        });

        const addChoice = document.createElement('button');
        addChoice.type = 'button';
        addChoice.className = 'add-choice';
        addChoice.textContent = '＋ 선택지 추가';
        addChoice.addEventListener('click', () => {
          questions[index].choices.push(`선택지 ${questions[index].choices.length + 1}`);
          renderQuestions();
          updatePreview();
        });

        box.append(choices, addChoice);
      }

      questionsEl.appendChild(box);
    });
  }

  function moveQuestion(index, direction) {
    const next = index + direction;
    if (next < 0 || next >= questions.length) return;

    [questions[index], questions[next]] = [questions[next], questions[index]];
    renderQuestions();
    updatePreview();
  }

  function updatePreview() {
    const box = $('#previewBox');
    box.replaceChildren();

    const title = document.createElement('div');
    title.className = 'preview-title';
    title.textContent = titleEl.value.trim() || '제목 없는 Form';

    const desc = document.createElement('div');
    desc.className = 'preview-desc';
    desc.textContent = descEl.value.trim() || '설명 없음';

    box.append(title, desc);

    questions.forEach((q, index) => {
      const item = document.createElement('div');
      item.className = 'preview-q';

      const question = document.createElement('b');
      question.textContent = `${index + 1}. ${q.text.trim() || '질문을 입력해주세요.'}`;
      item.appendChild(question);

      if (q.type === 'text') {
        const input = document.createElement('input');
        input.type = 'text';
        input.placeholder = '답변을 입력하세요';
        input.disabled = true;
        item.appendChild(input);
      } else {
        (q.choices || []).forEach(choice => {
          const option = document.createElement('div');
          option.className = 'preview-option';

          const marker = document.createElement('span');
          marker.className = q.type === 'choice' ? 'choice-dot' : 'choice-check';

          const text = document.createElement('span');
          text.textContent = choice || '선택지';

          option.append(marker, text);
          item.appendChild(option);
        });
      }

      box.appendChild(item);
    });
  }

  function getFormData() {
    return {
      title: titleEl.value.trim(),
      description: descEl.value.trim(),
      questions: questions.map(q => ({
        text: String(q.text || ''),
        type: q.type === 'text' ? 'text' : (q.type === 'checkbox' ? 'checkbox' : 'choice'),
        choices: Array.isArray(q.choices) ? q.choices.map(v => String(v || '')) : [],
        wheelAnswers: Array.isArray(q.wheelAnswers) ? q.wheelAnswers.map(v => String(v || '')) : []
      })),
      updatedAt: new Date().toISOString()
    };
  }

  let sharedDraftPending = false;
  function save(showMessage = true) {
    // An imported edit link is a temporary draft until an explicit save.
    if (sharedDraftPending && !showMessage) return false;
    try {
      if (sharedDraftPending && localStorage.getItem('formwheel_form') !== null &&
          !window.confirm('공유된 초안으로 기존 저장 내용을 교체할까요?')) return false;
      localStorage.setItem('formwheel_form', JSON.stringify(getFormData()));
      sharedDraftPending = false;
      if (showMessage) showToast('Form이 저장됐어요!');
      return true;
    } catch (error) {
      showToast('저장할 수 없어요. 브라우저 저장공간을 확인해주세요.');
      return false;
    }
  }

  // Validate the complete draft before changing any editor state.
  function normalizeDraft(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data) ||
        typeof data.title !== 'string' || typeof data.description !== 'string' ||
        !Array.isArray(data.questions)) throw new Error('Invalid draft');
    const normalized = data.questions.map(q => {
      if (!q || typeof q.text !== 'string' || !['text', 'choice', 'checkbox'].includes(q.type) ||
          !Array.isArray(q.choices) || !q.choices.every(v => typeof v === 'string')) {
        throw new Error('Invalid question');
      }
      return { text: q.text, type: q.type, choices: [...q.choices],
        wheelAnswers: Array.isArray(q.wheelAnswers) ? q.wheelAnswers.filter(v => typeof v === 'string') : [] };
    });
    return { title: data.title, description: data.description, questions: normalized };
  }

  function setDraft(data) {
    titleEl.value = data.title;
    descEl.value = data.description;
    questions = data.questions;
  }

  function load() {
    try {
      const raw = localStorage.getItem('formwheel_form');
      if (raw === null) return;
      setDraft(normalizeDraft(JSON.parse(raw)));
    } catch (error) {
      // Do not erase a damaged draft or attempt a second storage operation
      // when browser policy prevents access.
      showToast('저장된 초안을 읽을 수 없어요. 기존 저장 내용은 삭제하지 않았어요.');
    }
  }

  let currentQrUrl = '';
  const qrCodeEl = $('#qrCode');
  const qrStatusEl = $('#qrStatus');
  const qrDownloadBtn = $('#downloadQrBtn');

  function renderShareQr(link) {
    currentQrUrl = '';
    qrCodeEl.replaceChildren();
    qrDownloadBtn.disabled = true;
    if (!/^https?:\/\//i.test(link)) {
      qrStatusEl.textContent = 'QR로 공유할 수 없는 링크예요.';
      return;
    }
    if (typeof QRCode === 'undefined') {
      qrStatusEl.textContent = 'QR 라이브러리를 불러오지 못했어요. 인터넷 연결을 확인해주세요.';
      return;
    }
    try {
      // The QR is generated locally: the survey URL is not sent to a QR API.
      new QRCode(qrCodeEl, {
        text: link, width: 220, height: 220,
        colorDark: '#171923', colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.L
      });
      currentQrUrl = link;
      qrStatusEl.textContent = '휴대폰 카메라로 스캔해 바로 열 수 있어요.';
      qrDownloadBtn.disabled = false;
    } catch (error) {
      qrCodeEl.replaceChildren();
      qrStatusEl.textContent = '링크가 너무 길어 QR 코드를 생성할 수 없어요. 링크를 복사해 공유해주세요.';
    }
  }

  function downloadShareQr() {
    if (!currentQrUrl) return;
    const canvas = qrCodeEl.querySelector('canvas');
    const img = qrCodeEl.querySelector('img');
    let url = '';
    try {
      if (canvas && canvas.width) url = canvas.toDataURL('image/png');
      else if (img && img.src) url = img.src;
      if (!url) throw new Error('QR image missing');
      const a = document.createElement('a');
      a.href = url;
      a.download = 'formwheel-qr.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (_) {
      qrStatusEl.textContent = '이미지를 저장하지 못했어요. 링크 복사를 이용해주세요.';
    }
  }
  qrDownloadBtn.addEventListener('click', downloadShareQr);

  function openShareModal(title, desc, link) {
    linkTitleEl.textContent = title;
    linkDescEl.textContent = desc;
    generatedLinkEl.value = link;
    $('#openLinkBtn').href = link;
    renderShareQr(link);
    linkModal.classList.add('show');
    linkModal.setAttribute('aria-hidden', 'false');
    generatedLinkEl.focus();
    generatedLinkEl.select();
  }

  function generateLink() {

    const payload = getFormData();
    const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    const link = `${getBaseUrl()}#form=${encoded}`;

    openShareModal(
      '공유 링크가 생성됐어요 🔗',
      '이 링크는 지금 작성 중인 내용을 이어서 편집할 수 있게 해줘요(편집용). 응답을 실제로 모으려면 "설문 게시"를 사용하세요.',
      link
    );
  }

  function validatedPublishData() {
    const data = getFormData();
    if (!data.title) {
      showToast('설문 제목을 입력해주세요.');
      titleEl.focus();
      return null;
    }
    const validQuestions = data.questions.filter(q => q.text.trim());
    if (!validQuestions.length) {
      showToast('질문을 1개 이상 입력해주세요.');
      return null;
    }
    for (const q of validQuestions) {
      if (q.type !== 'text' && q.choices.map(c => c.trim()).filter(Boolean).length < 2) {
        showToast('모든 객관식/체크박스 질문에는 선택지가 2개 이상 필요해요.');
        return null;
      }
    }
    if (data.title.length > 120 || data.description.length > 500 || validQuestions.length > 100 ||
        validQuestions.some(q => q.text.length > 500 || q.choices.length > 100 ||
          q.choices.some(c => c.length > 500))) {
      showToast('설문이 너무 길어요. 제목·설명·질문 길이와 개수를 줄여주세요.');
      return null;
    }
    return {...data, questions: validQuestions.map(q => ({
      text: q.text, type: q.type,
      choices: q.type === 'text' ? [] : q.choices.filter(c => c.trim()),
      wheelAnswers: q.wheelAnswers.slice(0,100).map(v => v.slice(0,500))
    }))};
  }

  async function publishForm() {
    const data = validatedPublishData();
    if (!data) return;
    save(false);

    const publishBtn = $('#publishBtn');
    const originalText = publishBtn.textContent;
    publishBtn.disabled = true;
    publishBtn.textContent = '게시하는 중...';

    const formId = newFormId();
    let failure = null;
    try {
      const user = await ensureUser();
      await db.ref(FORMS_PATH + formId + '/public').set({
        owner: user.uid,
        title: data.title,
        description: data.description,
        updatedAt: data.updatedAt,
        questions: data.questions
      });
    } catch (error) {
      failure = error;
    }

    publishBtn.disabled = false;
    publishBtn.textContent = originalText;

    if (failure) {
      showToast(errorMessage(failure, '게시에 실패했어요.'));
      return;
    }

    try {
      localStorage.setItem('formwheel_last_published_id', formId);
    } catch (_) { /* ignore storage errors */ }

    const link = `${getBaseUrl()}#respond=${formId}`;

    openShareModal(
      '설문이 게시됐어요 🎉',
      '아래 링크를 공유하면 누구나 어떤 기기에서든 바로 응답할 수 있어요. 응답은 게시한 브라우저(또는 로그인한 계정)의 "응답 보기"에서만 확인할 수 있어요.',
      link
    );
  }

  function extractFormId(value) {
    if (!value) return '';
    const idx = value.indexOf('#respond=');
    if (idx !== -1) return value.slice(idx + 9).trim();
    return value.trim();
  }

  function showEmptyResponses(strongText, spanText) {
    responsesListEl.replaceChildren();
    const empty = document.createElement('div');
    empty.className = 'empty';
    const strong = document.createElement('strong');
    strong.textContent = strongText;
    const span = document.createElement('span');
    span.textContent = spanText;
    empty.append(strong, span);
    responsesListEl.appendChild(empty);
  }

  let responseLoadVersion = 0;
  async function loadResponses(formId) {
    const loadVersion = ++responseLoadVersion;
    if (!formId) {
      showEmptyResponses('아직 게시된 설문이 없어요', '먼저 "설문 게시" 버튼으로 설문을 게시하거나, 위에 설문 링크를 붙여넣어 조회해보세요.');
      return;
    }

    responsesListEl.replaceChildren();
    const loading = document.createElement('div');
    loading.className = 'empty';
    loading.textContent = '불러오는 중...';
    responsesListEl.appendChild(loading);

    let formSnapshot = null;
    const list = [];
    try {
      const user = await ensureUser();
      formSnapshot = await fetchForm(formId);
      if (loadVersion !== responseLoadVersion) return;
      if (!formSnapshot) {
        showEmptyResponses('설문을 찾을 수 없어요', '링크나 코드를 다시 확인해주세요. 이전 방식으로 게시한 설문은 다시 게시해야 해요.');
        return;
      }
      if (formSnapshot.owner !== user.uid) {
        showEmptyResponses('응답을 볼 권한이 없어요', '설문을 게시한 브라우저 또는 계정에서 열어주세요.');
        return;
      }
      const snapshot = await db.ref(FORMS_PATH + formId + '/responses').once('value');
      if (loadVersion !== responseLoadVersion) return;
      list.push(...Object.values(snapshot.val() || {}).filter(response => response && typeof response === 'object'));
    } catch (error) {
      if (loadVersion !== responseLoadVersion) return;
      showEmptyResponses('응답을 불러오지 못했어요', errorMessage(error, '조회에 실패했어요.'));
      return;
    }
    list.sort((a,b)=>new Date(a.submittedAt||0)-new Date(b.submittedAt||0));

    responsesListEl.replaceChildren();

    if (!list.length) {
      showEmptyResponses('아직 제출된 응답이 없어요', '설문 링크를 공유하고 응답을 받아보세요.');
      return;
    }

    const count = document.createElement('div');
    count.style.fontWeight = '800';
    count.style.marginBottom = '10px';
    count.textContent = `총 ${list.length}개의 응답 — "${formSnapshot.title || '제목 없는 Form'}"`;
    responsesListEl.appendChild(count);

    // Make the wheel from actual published responses, never manually entered sample answers.
    (formSnapshot.questions || []).forEach((question, questionIndex) => {
      if (!['text', 'choice', 'checkbox'].includes(question.type)) return;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:8px 0;padding:10px;border:1px solid var(--border, #ddd);border-radius:10px;';
      const name = document.createElement('span');
      name.textContent = (questionIndex + 1) + '. ' + (question.text || '질문');
      const wheelBtn = makeButton('🎡 응답으로 돌림판 생성', 'btn primary');
      const entries = collectResponseEntries(question, questionIndex, list);
      wheelBtn.disabled = entries.length === 0;
      if (wheelBtn.disabled) wheelBtn.textContent = '제출된 답변 없음';
      wheelBtn.addEventListener('click', () => generateWheelFromResponses(formId, question, questionIndex, list));
      row.append(name, wheelBtn);
      responsesListEl.appendChild(row);
    });

    list.forEach((response, rIndex) => {
      const box = document.createElement('div');
      box.className = 'question';

      const head = document.createElement('div');
      head.style.fontWeight = '800';
      head.style.marginBottom = '10px';
      head.style.color = 'var(--muted)';
      head.style.fontSize = '12px';
      const when = response.submittedAt ? new Date(response.submittedAt).toLocaleString('ko-KR') : '';
      head.textContent = `응답 #${rIndex + 1}${when ? ' · ' + when : ''}`;
      box.appendChild(head);

      (formSnapshot.questions || []).forEach((q, qIndex) => {
        const qBox = document.createElement('div');
        qBox.className = 'preview-q';

        const label = document.createElement('b');
        label.textContent = `${qIndex + 1}. ${q.text || '질문'}`;
        qBox.appendChild(label);

        const answerVal = response.answers ? response.answers[qIndex] : undefined;
        const answerText = document.createElement('div');
        answerText.style.color = '#444957';
        answerText.style.fontSize = '14px';
        answerText.style.marginTop = '6px';

        if (Array.isArray(answerVal)) {
          answerText.textContent = answerVal.length ? answerVal.join(', ') : '(응답 없음)';
        } else if (answerVal) {
          answerText.textContent = answerVal;
        } else {
          answerText.textContent = '(응답 없음)';
        }

        qBox.appendChild(answerText);
        box.appendChild(qBox);
      });

      responsesListEl.appendChild(box);
    });
  }

  function showResponses() {
    let lastId = '';
    try {
      lastId = localStorage.getItem('formwheel_last_published_id') || '';
    } catch (_) { /* ignore */ }

    responsesLookupEl.value = lastId ? (getBaseUrl() + '#respond=' + lastId) : '';

    responsesModal.classList.add('show');
    responsesModal.setAttribute('aria-hidden', 'false');
    loadResponses(lastId);
  }

  function closeResponsesModal() {
    responsesModal.classList.remove('show');
    responsesModal.setAttribute('aria-hidden', 'true');
  }

  // Aggregate only submitted answers, never unused editor choices.
  function collectResponseEntries(question, questionIndex, responses) {
    const counts = new Map();
    const isCheckbox = question.type === 'checkbox';
    const allowed = question.type === 'text' ? null : new Set(question.choices || []);
    for (const response of Object.values(responses || {})) {
      const value = response && response.answers && response.answers[questionIndex];
      const answers = isCheckbox
        ? (Array.isArray(value) ? value : [])
        : (typeof value === 'string' ? [value] : []);
      const seen = new Set();
      for (const answer of answers) {
        if (typeof answer !== 'string' || (allowed && !allowed.has(answer))) continue;
        const key = allowed ? answer : answer.trim();
        if (!key.trim() || seen.has(key)) continue;
        seen.add(key);
        const record = counts.get(key);
        if (record) record.weight = Math.min(1000000, record.weight + 1);
        else counts.set(key, { label: key.slice(0, 200), weight: 1 });
      }
    }
    return Array.from(counts.values());
  }

  function generateWheelFromResponses(formId, question, questionIndex, responses) {
    const entries = collectResponseEntries(question, questionIndex, responses);
    if (!entries.length) {
      showToast('이 질문에 제출된 답변이 아직 없어요.');
      return;
    }
    if (!isFormId(formId)) {
      showToast('게시한 설문 링크 또는 코드를 먼저 조회해주세요.');
      return;
    }
    window.location.assign(WHEEL_BASE_URL + '#formlive=' + encodeURIComponent(formId + ':' + questionIndex));
  }

  function generateWheelLink() {
    // Draft questions can be reordered or edited after publishing. Let the
    // owner select the actual published question in the response view instead.
    showResponses();
    showToast('응답 보기에서 게시된 질문의 “응답으로 돌림판 생성”을 눌러주세요.');
  }

  async function copyLink() {
    const value = generatedLinkEl.value;
    try {
      await navigator.clipboard.writeText(value);
      showToast('링크가 복사됐어요!');
    } catch (_) {
      generatedLinkEl.focus();
      generatedLinkEl.select();
      let copied = false;
      try { copied = document.execCommand('copy') === true; } catch (_) { /* manual copy */ }
      showToast(copied ? '링크가 복사됐어요!' : '자동 복사에 실패했어요. 선택된 링크를 직접 복사해주세요.');
    }
  }

  function closeModal() {
    linkModal.classList.remove('show');
    linkModal.setAttribute('aria-hidden', 'true');
  }

  function renderRespondPage(data, formId, rehearsal = null) {
    const card = $('#respondCard');
    const answers = {};

    function renderForm() {
      card.replaceChildren();

      const title = document.createElement('div');
      title.className = 'preview-title';
      title.style.fontSize = '26px';
      title.textContent = data.title || '제목 없는 Form';

      const desc = document.createElement('div');
      desc.className = 'preview-desc';
      desc.textContent = data.description || '';

      if (rehearsal) {
        const banner = document.createElement('p');
        banner.textContent = 'FORM DRY RUN · 테스트 응답 (서버 및 실제 집계에 저장하지 않아요)';
        banner.setAttribute('role', 'status');
        card.append(banner, makeDryExit());
      }
      card.append(title, desc);

      if (!formId && !rehearsal) {
        return;
      }

      (data.questions || []).forEach((q, idx) => {
        const qBox = document.createElement('div');
        qBox.className = 'preview-q';

        const label = document.createElement('b');
        label.textContent = `${idx + 1}. ${q.text || '질문'}`;
        qBox.appendChild(label);

        if (q.type === 'text') {
          const input = document.createElement('input');
          input.type = 'text';
          input.placeholder = '답변을 입력하세요';
          input.maxLength = 2000;
          input.style.width = '100%';
          input.addEventListener('input', (e) => { answers[idx] = e.target.value; });
          qBox.appendChild(input);
        } else {
          const name = `respond-q${idx}`;
          (q.choices || []).forEach((choice) => {
            const optRow = document.createElement('label');
            optRow.className = 'preview-option';
            optRow.style.cursor = 'pointer';

            const input = document.createElement('input');
            input.type = q.type === 'checkbox' ? 'checkbox' : 'radio';
            input.name = name;
            input.value = choice;
            input.addEventListener('change', () => {
              if (q.type === 'checkbox') {
                if (!Array.isArray(answers[idx])) answers[idx] = [];
                answers[idx] = input.checked
                  ? [...answers[idx], choice]
                  : answers[idx].filter(v => v !== choice);
              } else {
                answers[idx] = choice;
              }
            });

            const span = document.createElement('span');
            span.textContent = choice;

            optRow.append(input, span);
            qBox.appendChild(optRow);
          });
        }

        card.appendChild(qBox);
      });

      const submitBtn = document.createElement('button');
      submitBtn.type = 'button';
      submitBtn.className = 'btn publish';
      submitBtn.style.marginTop = '18px';
      submitBtn.style.width = '100%';
      submitBtn.textContent = '제출';
      submitBtn.addEventListener('click', async () => {
        const cleaned = {};
        Object.entries(answers).forEach(([key, value]) => {
          const answer = Array.isArray(value) ? value : String(value).trim();
          if (answer.length) cleaned[key] = answer;
        });
        if (!Object.keys(cleaned).length) {
          showToast('하나 이상의 질문에 답해주세요.');
          return;
        }

        if (rehearsal) {
          submitBtn.disabled = true;
          rehearsal(cleaned);
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = '제출 중...';

        try {
          const user = await ensureUser();
          await db.ref(FORMS_PATH + formId + '/responses').push().set({
            respondent: user.uid,
            answers: cleaned,
            submittedAt: firebase.database.ServerValue.TIMESTAMP
          });
        } catch (error) {
          submitBtn.disabled = false;
          submitBtn.textContent = '제출';
          showToast(errorMessage(error, '제출에 실패했어요.'));
          return;
        }

        card.replaceChildren();
        const thanks = document.createElement('div');
        thanks.className = 'preview-title';
        thanks.textContent = '응답이 제출됐어요 🎉';
        const note = document.createElement('div');
        note.className = 'preview-desc';
        note.textContent = '소중한 의견 감사합니다.';
        card.append(thanks, note);
      });

      card.appendChild(submitBtn);
    }

    renderForm();
  }

  let dryRun = null;
  function makeDryExit() {
    const exit = makeButton('편집기로 돌아가기', 'btn');
    exit.addEventListener('click', () => {
      dryRun = null;
      $('#respondPage').style.display = 'none';
      $('#respondCard').replaceChildren();
      document.querySelector('body > header.topbar').style.display = '';
      document.querySelector('body > main').style.display = '';
      $('#dryRunBtn').focus();
    });
    return exit;
  }
  function openDryRun() {
    const snapshot = validatedPublishData();
    if (!snapshot) return;
    dryRun = {snapshot, responses: []};
    document.querySelector('body > header.topbar').style.display = 'none';
    document.querySelector('body > main').style.display = 'none';
    $('#respondPage').style.display = 'block';
    renderDryRespond();
  }
  function renderDryRespond() {
    if (!dryRun) return;
    renderRespondPage(dryRun.snapshot, null, cleaned => {
      if (!dryRun) return;
      dryRun.responses.push({answers: cleaned});
      const card = $('#respondCard');
      card.replaceChildren();
      const heading = document.createElement('h2');
      heading.textContent = '테스트 제출 완료 · ' + dryRun.responses.length + '건';
      const note = document.createElement('p');
      note.textContent = '아래는 이번 연습에서만 모은 응답 집계예요. 미응답 항목은 제외되며 다중 선택은 각각 집계합니다.';
      card.append(heading, note);
      dryRun.snapshot.questions.forEach((q,i) => {
        const box = document.createElement('div');
        box.className = 'preview-q';
        const label = document.createElement('b');
        label.textContent = (i+1)+'. '+q.text;
        box.append(label);
        const entries = collectResponseEntries(q, i, dryRun.responses);
        const list = document.createElement('ul');
        if (!entries.length) { const li = document.createElement('li'); li.textContent='미응답'; list.append(li); }
        entries.forEach(entry => { const li = document.createElement('li'); li.textContent=entry.label+' · '+entry.weight+'회'; list.append(li); });
        box.append(list); card.append(box);
      });
      const again = makeButton('다른 테스트 응답 제출', 'btn primary');
      again.addEventListener('click', renderDryRespond);
      card.append(again, makeDryExit());
    });
  }

  async function loadRespondFromFirebase(formId) {
    document.querySelector('body > header.topbar').style.display = 'none';
    document.querySelector('body > main').style.display = 'none';

    const respondPage = $('#respondPage');
    respondPage.style.display = 'block';

    const card = $('#respondCard');
    card.replaceChildren();
    const loading = document.createElement('div');
    loading.className = 'preview-desc';
    loading.textContent = '설문을 불러오는 중...';
    card.appendChild(loading);

    if (!formId) {
      renderRespondPage({ title: '설문을 찾을 수 없어요', description: '링크가 올바르지 않아요.', questions: [] }, null);
      return;
    }

    let data = null;
    try {
      data = await fetchForm(formId);
    } catch (error) {
      renderRespondPage({ title: '설문을 불러오지 못했어요', description: errorMessage(error, '잠시 후 다시 시도해주세요.'), questions: [] }, null);
      return;
    }
    if (!data) {
      renderRespondPage({ title: '설문을 찾을 수 없어요', description: '링크가 잘못되었거나 설문이 삭제되었을 수 있어요.', questions: [] }, null);
      return;
    }

    renderRespondPage(data, formId);
  }

  function loadFromLink() {
    const hash = window.location.hash;
    if (!hash.startsWith('#form=')) return;

    try {
      const encoded = hash.slice(6);
      const data = normalizeDraft(JSON.parse(decodeURIComponent(escape(atob(encoded)))));
      setDraft(data);
      sharedDraftPending = true;
      showToast('공유된 Form을 열었어요. 기존 초안은 저장 버튼을 누르기 전까지 유지돼요.');
    } catch (_) {
      showToast('링크 데이터를 읽을 수 없어요. 기존 초안은 유지됩니다.');
    }
  }

  const frTemplates=[["수업 만족도","오늘 수업에 대한 의견을 알려주세요.",[["수업이 이해하기 쉬웠나요?","choice",["매우 쉬움","쉬움","보통","어려움"]],["더 연습하고 싶은 내용은?","text",[]],["좋았던 활동은?","checkbox",["설명","실습","퀴즈","발표"]]]],["프로젝트 피드백","프로젝트 사용 후 의견을 남겨주세요.",[["사용성은 어땠나요?","choice",["좋음","보통","개선 필요"]],["좋았던 기능은?","text",[]],["개선할 점은?","text",[]]]],["행사 의견 조사","행사 준비를 위한 의견을 모읍니다.",[["선호하는 활동","checkbox",["게임","체험","발표","전시"]],["희망 시간대","choice",["오전","오후"]],["추가 제안","text",[]]]],["퀴즈 제작","질문과 선택지를 편집해 퀴즈로 활용하세요.",[["첫 번째 질문","choice",["선택지 1","선택지 2","선택지 3","선택지 4"]],["두 번째 질문","choice",["선택지 1","선택지 2","선택지 3","선택지 4"]]]]];
  function applyFrDraft(data){
    titleEl.value=data.title;descEl.value=data.description;
    questions=data.questions.map(q=>({text:q.text,type:q.type,choices:[...q.choices],wheelAnswers:Array.isArray(q.wheelAnswers)?q.wheelAnswers.filter(x=>typeof x==='string').slice(0,100):[]}));
    renderQuestions();updatePreview();showToast('초안 편집기에 적용했어요. 저장 버튼을 누르면 보관됩니다.');
  }
  $('#fr-apply-template')?.addEventListener('click',()=>{const t=frTemplates[Number($('#fr-template').value)];if(!t||!confirm('편집 중인 내용을 템플릿으로 교체할까요? 저장된 초안은 저장 버튼을 누르기 전까지 유지됩니다.'))return;applyFrDraft({title:t[0],description:t[1],questions:t[2].map(([text,type,choices])=>({text,type,choices}))})});
  $('#fr-backup')?.addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,...getFormData()},null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='formwheel-form-draft.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
  $('#fr-import')?.addEventListener('click',()=>$('#fr-import-file').click());
  $('#fr-import-file')?.addEventListener('change',async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;try{if(file.size>200000)throw Error();const d=JSON.parse(await file.text());if(d.version!==1||typeof d.title!=='string'||d.title.length>120||typeof d.description!=='string'||d.description.length>500||!Array.isArray(d.questions)||d.questions.length<1||d.questions.length>100||!d.questions.every(q=>q&&typeof q.text==='string'&&q.text.length<=500&&['text','choice','checkbox'].includes(q.type)&&Array.isArray(q.choices)&&q.choices.length<=100&&q.choices.every(x=>typeof x==='string'&&x.length<=500)))throw Error();if(confirm('현재 편집 내용을 가져온 초안으로 교체할까요?'))applyFrDraft(d)}catch{showToast('지원하지 않는 초안 파일입니다.')}});
  $('#addQuestion').addEventListener('click', () => {
    questions.push({
      text: '',
      type: 'choice',
      choices: ['선택지 1', '선택지 2']
    });

    renderQuestions();
    updatePreview();

    requestAnimationFrame(() => {
      const last = questionsEl.lastElementChild;
      last?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const input = last?.querySelector('input');
      input?.focus();
    });

    showToast('질문이 추가됐어요!');
  });

  $('#saveBtn').addEventListener('click', () => save(true));

  $('#previewBtn').addEventListener('click', () => {
    updatePreview();
    document.querySelector('.preview')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    showToast('미리보기를 업데이트했어요!');
  });

  $('#linkBtn').addEventListener('click', generateLink);
  $('#publishBtn').addEventListener('click', publishForm);
  $('#dryRunBtn')?.addEventListener('click', openDryRun);
  $('#responsesBtn').addEventListener('click', showResponses);
  $('#lookupResponsesBtn').addEventListener('click', () => {
    const id = extractFormId(responsesLookupEl.value.trim());
    if (!id) {
      showToast('설문 링크 또는 코드를 입력해주세요.');
      return;
    }
    loadResponses(id);
  });
  $('#copyLinkBtn').addEventListener('click', copyLink);
  $('#closeLinkBtn').addEventListener('click', closeModal);
  $('#closeResponsesBtn').addEventListener('click', closeResponsesModal);

  linkModal.addEventListener('click', (event) => {
    if (event.target === linkModal) closeModal();
  });

  responsesModal.addEventListener('click', (event) => {
    if (event.target === responsesModal) closeResponsesModal();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeModal();
      closeResponsesModal();
    }
  });

  titleEl.addEventListener('input', updatePreview);
  descEl.addEventListener('input', updatePreview);

  window.addEventListener('hashchange', () => {
    window.location.reload();
  });

  if (window.location.hash.startsWith('#respond=')) {
    const formId = window.location.hash.slice(9).trim();
    loadRespondFromFirebase(formId);
  } else {
    load();
    loadFromLink();
    renderQuestions();
    updatePreview();
  }
})();
