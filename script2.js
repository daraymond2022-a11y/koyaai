// ---------- site & API configuration (edit these values) ----------
const CONFIG = {
  appName: 'Koya AI',
  apiKey: '',
  apiUrl: '', // leave empty to call Google's Gemini endpoint directly
  geminiModel: 'gemini-3.5-flash-lite',
  inviteMessage: 'Learn school subjects in your own language with Koya AI! ',
  defaultLanguage: 'English',
  defaultLevel: 'jss',
  xpPerRiddle: 10,
  xpPerQuizQuestion: 15,
  streakBadgeDays: 3,
  scholarBadgeXp: 100
};

// Optional: allow overriding CONFIG values in localStorage during testing
const savedConfig = JSON.parse(localStorage.getItem('koya_config') || 'null');
if (savedConfig && typeof savedConfig === 'object') {
  Object.assign(CONFIG, savedConfig);
}
function saveConfig(partial = {}) {
  Object.assign(CONFIG, partial);
  localStorage.setItem('koya_config', JSON.stringify(CONFIG));
}

// ---------- helpers & state ----------
const $ = id => document.getElementById(id);
let S = JSON.parse(localStorage.getItem('koya_state') || 'null') || {
  xp: 0,
  streak: 0,
  last: '',
  badges: [],
  right: 0,
  total: 0,
  topics: {},
  level: CONFIG.defaultLevel,
  selectedSubjects: [],
  sssSubjectFilter: 'All'
};
if (!S.level) S.level = CONFIG.defaultLevel;
if (!Array.isArray(S.selectedSubjects)) S.selectedSubjects = [];
if (!S.sssSubjectFilter) S.sssSubjectFilter = 'All';

const save = () => localStorage.setItem('koya_state', JSON.stringify(S));
const today = () => new Date().toISOString().slice(0, 10);

function showPage(p) {
  document.querySelectorAll('#landing,#login,#signup,#dashboard').forEach(e => {
    e.hidden = true;
  });
  const target = $(p);
  if (target) target.hidden = false;
  scrollTo(0, 0);
}

async function hash(t) {
  try {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  } catch {
    return t;
  }
}

// ---------- accounts (demo only: use a real backend + auth for production) ----------
async function signupUser(e) {
  e.preventDefault();
  if ($('signupPassword').value !== $('signupConfirm').value) {
    const m = $('signupMessage');
    m.textContent = 'Passwords do not match.';
    m.style.color = '#ff7777';
    return;
  }

  const user = {
    name: $('signupName').value.trim(),
    email: $('signupEmail').value.trim().toLowerCase(),
    pw: await hash($('signupPassword').value),
    language: $('signupLanguage').value || CONFIG.defaultLanguage
  };
  localStorage.setItem('koya_demo_user', JSON.stringify(user));
  enterDashboard(user);
}

async function loginUser(e) {
  e.preventDefault();
  const u = JSON.parse(localStorage.getItem('koya_demo_user') || 'null');
  const m = $('loginMessage');
  if (!u || u.email !== $('loginEmail').value.trim().toLowerCase() || u.pw !== await hash($('loginPassword').value)) {
    m.textContent = 'No matching demo account found. Create an account first.';
    m.style.color = '#f5b700';
    return;
  }
  enterDashboard(u);
}

function enterDashboard(u) {
  if ($('welcomeName')) $('welcomeName').textContent = 'Welcome back, ' + u.name + '! 👋';
  if ($('languageDisplay')) $('languageDisplay').textContent = u.language;
  if ($('tutorLanguage')) $('tutorLanguage').value = u.language;

  const t = today();
  if (S.last !== t) {
    const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    S.streak = S.last === y ? S.streak + 1 : 1;
    S.last = t;
    badge('streak', S.streak >= CONFIG.streakBadgeDays, `🔥 ${CONFIG.streakBadgeDays}-Day Streak`);
    save();
  }

  renderStats();
  syncLevelButtons();
  renderSubjects();
  renderSssQuestions();
  showRiddle();
  startQuiz();
  showPage('dashboard');
}

function togglePw(id, b) {
  const i = $(id);
  if (!i || !b) return;
  const s = i.type === 'password';
  i.type = s ? 'text' : 'password';
  b.classList.toggle('on', s);
  b.setAttribute('aria-label', s ? 'Hide password' : 'Show password');
}

function logout() {
  showPage('landing');
}

// ---------- navigation ----------
function getSssSection() {
  return $('sss') || $('sssSection') || $('sss-section') || null;
}

function openSection(s, el) {
  const sections = ['overview', 'tutor', 'subjects', 'riddles', 'quiz'];
  sections.forEach(i => {
    const sec = $(i);
    if (sec) sec.hidden = i !== s;
  });

  const sssSec = getSssSection();
  if (sssSec) {
    sssSec.hidden = s !== 'sss';
  }

  document.querySelectorAll('.side-link').forEach(l =>
    l.classList.toggle('active', el ? l === el : l.textContent.includes({
      overview: 'Overview',
      tutor: 'AI Tutor',
      subjects: 'Subjects',
      riddles: 'Riddles',
      quiz: 'Quizzes',
      sss: 'SSS'
    }[s] || ''))
  );

  if (s === 'overview') renderStats();
  if (s === 'subjects') {
    S.level = 'jss';
    save();
    syncLevelButtons();
    renderSubjects();
  }
  if (s === 'sss') {
    S.level = 'ss';
    save();
    syncLevelButtons();
    renderSssQuestions();
  }
}

// ---------- gamification ----------
function badge(id, ok, label) {
  if (ok && !S.badges.includes(id + '|' + label)) {
    S.badges.push(id + '|' + label);
  }
}

function award(xp, topic, correct) {
  S.xp += xp;
  S.total++;
  if (correct) S.right++;
  const t = S.topics[topic] = S.topics[topic] || { r: 0, n: 0 };
  t.n++;
  if (correct) t.r++;

  badge('first', S.right >= 1, '🌱 First Correct Answer');
  badge('xp', S.xp >= CONFIG.scholarBadgeXp, `🏅 ${CONFIG.scholarBadgeXp} XP Scholar`);
  save();
}

function getWeakestTopic() {
  return Object.entries(S.topics)
    .filter(([, v]) => v.n >= 2)
    .sort((a, b) => (a[1].r / a[1].n) - (b[1].r / b[1].n))[0];
}

function renderStats() {
  const statsEl = $('stats');
  if (!statsEl) return;
  const acc = S.total ? Math.round(100 * S.right / S.total) + '%' : '–';
  const weak = getWeakestTopic();
  statsEl.innerHTML =
    `<div class="stat"><b>${S.xp}</b><span>XP</span></div>` +
    `<div class="stat"><b>🔥 ${S.streak}</b><span>Day streak</span></div>` +
    `<div class="stat"><b>${acc}</b><span>Quiz accuracy</span></div>` +
    `<div class="stat"><b>${weak ? weak[0] : '–'}</b><span>Needs practice</span></div>` +
    (S.badges.length
      ? `<div style="grid-column:1/-1">${S.badges.map(b => `<span class="tag">${b.split('|')[1]}</span>`).join('')}</div>`
      : '');
}

function shareReport() {
  const w = getWeakestTopic();
  const acc = S.total ? Math.round(100 * S.right / S.total) : 0;
  const msg = `${CONFIG.appName} progress: ${S.xp} XP, ${S.streak}-day streak, ${acc}% quiz accuracy.` +
    (w ? ` Needs practice: ${w[0]}.` : '');
  open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
}

function invite() {
  open('https://wa.me/?text=' + encodeURIComponent(CONFIG.inviteMessage + location.href), '_blank');
}

// ---------- AI tutor (custom backend, direct Gemini key, or local demo KB) ----------
const KB = {
  photosynthesis: {
    English: 'Photosynthesis is how green plants use sunlight, water and carbon dioxide to make their food.',
    Yoruba: 'Photosynthesis ni bí àwọn ewéko aláwọ̀ ewé ṣe ń lo ìmọ́lẹ̀ oòrùn, omi àti carbon dioxide láti ṣe oúnjẹ ara wọn.',
    Igbo: 'Photosynthesis bụ otú osisi ndị na-acha akwụkwọ ndụ si eji ìhè anyanwụ, mmiri na carbon dioxide mee nri nke ha.',
    Hausa: 'Photosynthesis shi ne yadda tsire-tsire masu kore ke amfani da hasken rana, ruwa da carbon dioxide wajen yin abincinsu.',
    Pidgin: 'Photosynthesis na how green plants dey use sunlight, water and carbon dioxide take make their food.'
  }
};

let lastAnswer = '';

async function askTutor() {
  const q = $('tutorQuestion').value.trim();
  const lang = $('tutorLanguage').value || CONFIG.defaultLanguage;
  const r = $('tutorResponse');

  if (!q) {
    alert('Please enter a question first.');
    return;
  }

  r.style.display = 'block';
  r.textContent = 'Thinking…';

  if (CONFIG.apiUrl) {
    try {
      const res = await fetch(CONFIG.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(CONFIG.apiKey ? { Authorization: `Bearer ${CONFIG.apiKey}` } : {})
        },
        body: JSON.stringify({ question: q, language: lang, apiKey: CONFIG.apiKey })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
      if (data && data.answer) {
        lastAnswer = data.answer;
        r.textContent = lastAnswer;
        return;
      }
      throw new Error('Backend returned no answer.');
    } catch (err) {
      r.textContent = `Backend error: ${err.message}`;
      return;
    }
  }

  if (CONFIG.apiKey) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.geminiModel}:generateContent?key=${encodeURIComponent(CONFIG.apiKey)}`;
      const prompt = `You are ${CONFIG.appName}, a helpful school tutor. Answer clearly and concisely in ${lang}.\n\nStudent question: ${q}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': CONFIG.apiKey
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || `Gemini API error (${res.status})`);
      }
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('No response text returned from Gemini.');
      lastAnswer = text.trim();
      r.textContent = lastAnswer;
      return;
    } catch (err) {
      r.textContent = `Gemini API error: ${err.message}`;
      return;
    }
  }

  const k = Object.keys(KB).find(key => q.toLowerCase().includes(key));
  lastAnswer = (k && KB[k][lang])
    ? KB[k][lang]
    : `Your question: ${q}\n\nThis demo only knows "photosynthesis" offline. Add CONFIG.apiKey or CONFIG.apiUrl at the top of your script to enable full explanations in ${lang}.`;
  r.textContent = lastAnswer;
}

function speak() {
  if (!lastAnswer || !window.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(lastAnswer);
  u.lang = {
    Yoruba: 'yo-NG',
    Igbo: 'ig-NG',
    Hausa: 'ha-NG',
    Pidgin: 'en-NG'
  }[$('tutorLanguage').value] || 'en-GB';
  speechSynthesis.speak(u);
}

// ---------- JSS subjects (stay in this Subjects section) ----------
const JSS_SUBJ = {
  Mathematics: ['➗', 'Fractions: a fraction shows parts of a whole. In 3/4, the 4 is how many equal parts, and the 3 is how many you have. Try sharing 4 oranges among 2 people: each gets 4/2 = 2.', 'Maths'],
  'Basic Science': ['🧬', 'Roots absorb water; leaves make food by photosynthesis; the stem carries water and food around the plant.', 'Biology'],
  English: ['📖', 'A noun names a person, place or thing; a verb shows action. In "Ada reads," Ada is the noun and reads is the verb.', 'English'],
  'Social Studies': ['🌍', 'A community is a group of people who live in the same place and share things like markets, schools and traditions.', 'English']
};

// ---------- SSS subjects & questions (live in their own dedicated section) ----------
const SSS_SUBJECTS = [
  'Physics',
  'Chemistry',
  'Biology',
  'Mathematics',
  'English Language',
  'Economics',
  'Government',
  'Literature in English'
];

const SSS_QUESTIONS = [
  {
    subject: 'Physics',
    q: 'A car accelerates uniformly from rest to 20 m/s in 4 seconds. What is its acceleration?',
    options: ['4 m/s²', '5 m/s²', '80 m/s²'],
    answer: 1,
    explanation: 'Acceleration = (v - u) / t = (20 - 0) / 4 = 5 m/s².'
  },
  {
    subject: 'Physics',
    q: 'Which physical quantity is a vector rather than a scalar?',
    options: ['Speed', 'Mass', 'Displacement'],
    answer: 2,
    explanation: 'Displacement has both magnitude and direction, making it a vector.'
  },
  {
    subject: 'Chemistry',
    q: 'Which of the following best describes a covalent bond?',
    options: ['Transfer of electrons between ions', 'Sharing of electron pairs between atoms', 'Attraction between positive metal ions and delocalised electrons'],
    answer: 1,
    explanation: 'Covalent bonding occurs when atoms share pairs of electrons.'
  },
  {
    subject: 'Chemistry',
    q: 'What is the pH of a neutral aqueous solution at 25°C?',
    options: ['1', '7', '14'],
    answer: 1,
    explanation: 'Pure water at 25°C has equal H⁺ and OH⁻ concentrations, giving a pH of 7.'
  },
  {
    subject: 'Biology',
    q: 'Which organelle is the primary site of aerobic respiration (ATP production) in eukaryotic cells?',
    options: ['Ribosome', 'Mitochondrion', 'Golgi apparatus'],
    answer: 1,
    explanation: 'Mitochondria generate most of the cell’s ATP supply through aerobic respiration.'
  },
  {
    subject: 'Biology',
    q: 'Which blood vessel carries oxygenated blood from the lungs to the left atrium of the heart?',
    options: ['Pulmonary artery', 'Pulmonary vein', 'Vena cava'],
    answer: 1,
    explanation: 'The pulmonary vein brings oxygenated blood back from the lungs to the heart.'
  },
  {
    subject: 'Mathematics',
    q: 'Solve for x: 2x² - 8 = 0.',
    options: ['x = ±2', 'x = ±4', 'x = 2 only'],
    answer: 0,
    explanation: '2x² = 8 → x² = 4 → x = ±2.'
  },
  {
    subject: 'Mathematics',
    q: 'If log₁₀(x) = 3, what is the value of x?',
    options: ['30', '100', '1000'],
    answer: 2,
    explanation: '10³ = 1000.'
  },
  {
    subject: 'English Language',
    q: 'Choose the option that best completes: "Neither the teacher nor the students ___ present yesterday."',
    options: ['was', 'were', 'is'],
    answer: 1,
    explanation: 'With "neither... nor", the verb agrees with the nearer subject ("students" → were).'
  },
  {
    subject: 'Economics',
    q: 'What is the opportunity cost of a decision?',
    options: ['The total money spent', 'The next best alternative forgone', 'The profit earned from a sale'],
    answer: 1,
    explanation: 'Opportunity cost is the value of the next best alternative given up when making a choice.'
  },
  {
    subject: 'Government',
    q: 'Which principle divides power among the executive, legislature, and judiciary?',
    options: ['Rule of law', 'Separation of powers', 'Federalism'],
    answer: 1,
    explanation: 'Separation of powers separates legislative, executive, and judicial functions to prevent abuse.'
  },
  {
    subject: 'Literature in English',
    q: 'A long narrative poem celebrating heroic deeds is called an…',
    options: ['Elegy', 'Epic', 'Sonnet'],
    answer: 1,
    explanation: 'An epic is a lengthy narrative poem focused on heroic events and figures.'
  }
];

function detectBtnLevel(btn) {
  const raw = (btn.dataset.level || btn.textContent || '').toLowerCase();
  if (raw.includes('sss') || raw.includes('senior') || /\bss\b/.test(raw)) return 'ss';
  if (raw.includes('jss') || raw.includes('junior')) return 'jss';
  return '';
}

function syncLevelButtons() {
  const current = (S.level || CONFIG.defaultLevel).toLowerCase();
  document.querySelectorAll('[data-level], .level-btn, .tab-btn, button').forEach(btn => {
    const btnLevel = detectBtnLevel(btn);
    if (btnLevel) {
      btn.classList.toggle('active', btnLevel === current);
    }
  });
}

function setLevel(level, btnEl) {
  const raw = String(level || '').toLowerCase();
  const normalized = raw.includes('sss') || raw.includes('senior') || raw === 'ss' ? 'ss' : 'jss';
  S.level = normalized;
  save();

  if (btnEl && btnEl.parentElement) {
    btnEl.parentElement.querySelectorAll('button').forEach(b => b.classList.remove('active'));
    btnEl.classList.add('active');
  }
  syncLevelButtons();

  if (normalized === 'ss') {
    openSection('sss');
    renderSssQuestions();
  } else {
    openSection('subjects');
    renderSubjects();
  }
}

function toggleSubjectSelection(subjectName, cardEl) {
  const idx = S.selectedSubjects.indexOf(subjectName);
  if (idx > -1) {
    S.selectedSubjects.splice(idx, 1);
  } else {
    S.selectedSubjects.push(subjectName);
  }
  save();

  if (cardEl) {
    cardEl.classList.toggle('selected', S.selectedSubjects.includes(subjectName));
  }
  updateSelectionBar();
}

function getContinueButton() {
  return (
    $('continueSubjectsBtn') ||
    document.querySelector('[data-action="continue-subjects"]') ||
    [...document.querySelectorAll('button, a')].find(el =>
      /continue/i.test(el.textContent)
    ) ||
    null
  );
}

function getSelectedCountEl() {
  return (
    $('selectedCount') ||
    document.querySelector('[data-selected-count]') ||
    [...document.querySelectorAll('span, div, p, b, strong')].find(el =>
      el.children.length === 0 && /\d+\s*selected/i.test(el.textContent.trim())
    ) ||
    null
  );
}

function updateSelectionBar() {
  const count = S.selectedSubjects.length;
  const countEl = getSelectedCountEl();
  if (countEl) {
    countEl.textContent = `${count} selected`;
  }

  const btn = getContinueButton();
  if (btn) {
    btn.disabled = count === 0;
    btn.style.opacity = count === 0 ? '0.6' : '1';
    btn.style.cursor = count === 0 ? 'not-allowed' : 'pointer';
  }
}

function continueFromSubjects() {
  if (!S.selectedSubjects.length) {
    alert('Please select at least one JSS subject first.');
    return;
  }

  const firstSubject = S.selectedSubjects[0];
  const quizSetEl = $('quizSet');
  const mappedSet = JSS_SUBJ[firstSubject]?.[2];

  if ($('lesson')) {
    showLesson(firstSubject);
  }
  if (quizSetEl && mappedSet && Q[mappedSet]) {
    quizSetEl.value = mappedSet;
    startQuiz();
  }
  openSection('tutor');
}

function renderSubjects() {
  const grid = $('subjectGrid');
  if (!grid) return;

  const searchInput = $('subjectSearch') || document.querySelector('input[placeholder*="Search subjects"]');
  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';

  grid.innerHTML = '';

  const filtered = Object.entries(JSS_SUBJ).filter(([name]) => {
    return !query || name.toLowerCase().includes(query);
  });

  if (!filtered.length) {
    grid.innerHTML = `<p style="color:var(--muted)">No JSS subjects match "${query}".</p>`;
    updateSelectionBar();
    return;
  }

  filtered.forEach(([n, [icon]]) => {
    const card = document.createElement('div');
    const isSelected = S.selectedSubjects.includes(n);
    card.className = 'card' + (isSelected ? ' selected' : '');
    card.innerHTML =
      `<div class="card-icon">${icon}</div>` +
      `<h3>${n}</h3>` +
      `<p>${isSelected ? 'Selected ✓ — tap again to remove' : 'JSS Subject — tap to select or open lesson.'}</p>`;

    card.addEventListener('click', () => {
      toggleSubjectSelection(n, card);
      showLesson(n);
      renderSubjects();
    });
    grid.appendChild(card);
  });

  updateSelectionBar();
}

function showLesson(n) {
  const entry = JSS_SUBJ[n];
  const l = $('lesson');
  if (!entry || !l) return;

  const [icon, text, set] = entry;
  l.hidden = false;
  l.innerHTML =
    `<p style="color:var(--gold);margin-bottom:12px">JSS LESSON</p>` +
    `<h3>${icon} ${n}</h3>` +
    `<p style="margin:14px 0;line-height:1.7">${text}</p>` +
    `<button type="button" class="btn primary" id="practiceLessonBtn">Practise this →</button>`;

  const practiceBtn = $('practiceLessonBtn');
  if (practiceBtn) {
    practiceBtn.addEventListener('click', () => {
      const quizSetEl = $('quizSet');
      if (quizSetEl && Q[set]) {
        quizSetEl.value = set;
      }
      openSection('quiz');
      startQuiz();
    });
  }
}

// ---------- dedicated SSS subjects & questions renderer ----------
let sssIndex = 0;

function getFilteredSssQuestions() {
  if (!S.sssSubjectFilter || S.sssSubjectFilter === 'All') {
    return SSS_QUESTIONS;
  }
  const matches = SSS_QUESTIONS.filter(q => q.subject === S.sssSubjectFilter);
  return matches.length ? matches : SSS_QUESTIONS;
}

function setSssSubjectFilter(subject) {
  S.sssSubjectFilter = subject || 'All';
  sssIndex = 0;
  save();
  renderSssQuestions();
}

function renderSssQuestions() {
  const sssSec = getSssSection();
  const container = $('sssQuestionsBox') || (sssSec ? sssSec.querySelector('#sssBox, .sss-questions, .content') || sssSec : null);
  if (!container) return;

  const pool = getFilteredSssQuestions();
  const item = pool[sssIndex % pool.length];
  const filterOptions = ['All', ...SSS_SUBJECTS];

  container.innerHTML =
    `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px">` +
      `<p style="color:var(--gold);margin:0">SENIOR SECONDARY (SSS) QUESTION ${sssIndex % pool.length + 1} OF ${pool.length} • ${item.subject}</p>` +
      `<button type="button" class="btn secondary" id="backToJssBtn">← Back to JSS Subjects</button>` +
    `</div>` +
    `<div id="sssSubjectTabs" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px"></div>` +
    `<h3>${item.q}</h3>` +
    `<div id="sssOptions" style="margin-top:14px;display:flex;flex-direction:column;gap:10px"></div>` +
    `<p id="sssAnswer" style="margin-top:16px;color:var(--muted)"></p>`;

  const backBtn = $('backToJssBtn');
  if (backBtn) {
    backBtn.addEventListener('click', () => setLevel('jss'));
  }

  const tabsWrap = $('sssSubjectTabs');
  if (tabsWrap) {
    filterOptions.forEach(subj => {
      const chip = document.createElement('button');
      chip.type = 'button';
      const active = (S.sssSubjectFilter || 'All') === subj;
      chip.className = active ? 'btn primary' : 'btn secondary';
      chip.textContent = subj;
      chip.addEventListener('click', () => setSssSubjectFilter(subj));
      tabsWrap.appendChild(chip);
    });
  }

  const optsWrap = $('sssOptions');
  item.options.forEach((optText, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn secondary';
    btn.textContent = optText;
    btn.addEventListener('click', () => checkSssAnswer(idx));
    optsWrap.appendChild(btn);
  });
}

function checkSssAnswer(idx) {
  const pool = getFilteredSssQuestions();
  const item = pool[sssIndex % pool.length];
  const ansEl = $('sssAnswer');
  if (!ansEl) return;

  if (idx === item.answer) {
    award(CONFIG.xpPerQuizQuestion, item.subject, true);
    ansEl.innerHTML =
      `🎉 Correct! +${CONFIG.xpPerQuizQuestion} XP<br><small>${item.explanation}</small><br><br>` +
      `<button type="button" class="btn primary" id="nextSssBtn">Next SSS Question →</button>`;
    ansEl.style.color = '#f5b700';

    const nextBtn = $('nextSssBtn');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        sssIndex++;
        renderSssQuestions();
      });
    }
  } else {
    award(0, item.subject, false);
    ansEl.textContent = 'Not quite! Review the concept and try again.';
    ansEl.style.color = '#ff7777';
  }
}

// ---------- riddles ----------
const RID = [
  { q: 'What has many keys but cannot open a single door?', o: ['A Piano', 'A Book', 'A Clock'], a: 0, b: 'Music: keys on a piano make different pitches.' },
  { q: 'I have cities but no houses, rivers but no water. What am I?', o: ['A Dream', 'A Map', 'A Painting'], a: 1, b: 'Geography: maps use symbols to show real places.' },
  { q: 'The more you take, the more you leave behind. What are they?', o: ['Footsteps', 'Coins', 'Memories'], a: 0, b: 'Maths: subtraction and addition are opposites.' },
  { q: 'What gets wetter the more it dries?', o: ['A Sponge', 'A Towel', 'Soap'], a: 1, b: 'Science: water moves from a wet body into a dry towel.' }
];

let ri = 0;

function showRiddle() {
  const box = $('riddleBox');
  if (!box) return;

  const r = RID[ri % RID.length];
  box.innerHTML =
    `<p style="color:var(--gold);margin-bottom:15px">RIDDLE ${ri % RID.length + 1} OF ${RID.length}</p>` +
    `<h3>${r.q}</h3>` +
    `<div id="riddleOptions"></div>` +
    `<p id="riddleAnswer" style="margin-top:20px;color:var(--muted)"></p>` +
    `<p style="color:var(--muted);font-size:13px;margin-top:10px">Tip: add riddles in Igbo, Yoruba and Hausa to RID with a translator or elder to check them.</p>`;

  const optsContainer = $('riddleOptions');
  r.o.forEach((optText, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn secondary';
    btn.textContent = optText;
    btn.addEventListener('click', () => checkRiddle(i));
    optsContainer.appendChild(btn);
  });
}

function checkRiddle(i) {
  const r = RID[ri % RID.length];
  const e = $('riddleAnswer');
  if (!e) return;

  if (i === r.a) {
    e.innerHTML = `🎉 Correct! +${CONFIG.xpPerRiddle} XP<br><small>${r.b}</small><br><br><button type="button" class="btn primary" id="nextRiddleBtn">Next riddle →</button>`;
    e.style.color = '#f5b700';
    award(CONFIG.xpPerRiddle, 'Riddles', true);

    const nextBtn = $('nextRiddleBtn');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        ri++;
        showRiddle();
      });
    }
  } else {
    e.textContent = 'Not quite! Try again.';
    e.style.color = '#ff7777';
    award(0, 'Riddles', false);
  }
}

// ---------- quizzes ----------
const Q = {
  Biology: [
    ['Which part of a plant absorbs water from the soil?', ['Leaves', 'Roots', 'Stem'], 1],
    ['Plants make food through…', ['Respiration', 'Photosynthesis', 'Digestion'], 1],
    ['Which gas do plants take in for photosynthesis?', ['Oxygen', 'Nitrogen', 'Carbon dioxide'], 2]
  ],
  Maths: [
    ['What is 3/4 of 20?', ['12', '15', '5'], 1],
    ['What is 7 × 8?', ['54', '56', '64'], 1],
    ['Simplify 6/8.', ['2/3', '3/4', '1/2'], 1]
  ],
  English: [
    ['Which word is a noun?', ['Run', 'Table', 'Quickly'], 1],
    ['Choose the correct sentence.', ['She go to school.', 'She goes to school.', 'She going school.'], 1]
  ],
  'Exam Prep (WAEC/JAMB style)': [
    ['A car travels 150 km in 3 hours. Its average speed is…', ['40 km/h', '50 km/h', '450 km/h'], 1],
    ['Which is a chemical change?', ['Melting ice', 'Rusting iron', 'Dissolving salt'], 1],
    ['The plural of "child" is…', ['Childs', 'Children', 'Childrens'], 1]
  ]
};

let qi = 0;
let qs = [];

function startQuiz() {
  const box = $('quizBox');
  if (!box) return;
  const setSelect = $('quizSet');
  const selectedKey = setSelect ? setSelect.value : Object.keys(Q)[0];
  qs = Q[selectedKey] || [];
  qi = 0;
  showQ();
}

function showQ() {
  const box = $('quizBox');
  if (!box) return;

  if (qi >= qs.length) {
    box.innerHTML =
      `<h3>🏁 Set complete!</h3>` +
      `<p style="margin:12px 0;color:var(--muted)">Total XP: ${S.xp}</p>` +
      `<button type="button" class="btn primary" id="retryQuizBtn">Retry set</button>`;
    const retryBtn = $('retryQuizBtn');
    if (retryBtn) retryBtn.addEventListener('click', startQuiz);
    return;
  }

  const [q, o] = qs[qi];
  box.innerHTML =
    `<p style="color:var(--gold);margin-bottom:12px">QUESTION ${qi + 1} OF ${qs.length}</p>` +
    `<h3>${q}</h3>` +
    `<div id="quizOptions"></div>` +
    `<p id="quizAnswer" style="margin-top:16px"></p>`;

  const optsContainer = $('quizOptions');
  o.forEach((choiceText, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn secondary opt';
    btn.textContent = choiceText;
    btn.addEventListener('click', () => checkQuiz(i));
    optsContainer.appendChild(btn);
  });
}

function checkQuiz(i) {
  const e = $('quizAnswer');
  if (!e || !qs[qi]) return;

  const ok = i === qs[qi][2];
  const earned = ok ? CONFIG.xpPerQuizQuestion : 0;
  const setSelect = $('quizSet');
  const topicName = setSelect ? setSelect.value.split(' ')[0] : 'Quiz';

  award(earned, topicName, ok);

  if (ok) {
    e.innerHTML = `🎉 Correct! +${CONFIG.xpPerQuizQuestion} XP<br><br><button type="button" class="btn primary" id="nextQuizBtn">Next →</button>`;
    e.style.color = '#f5b700';
    const nextBtn = $('nextQuizBtn');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        qi++;
        showQ();
      });
    }
  } else {
    e.textContent = 'Incorrect. Give it another try!';
    e.style.color = '#ff7777';
  }
}

// Expose global functions for any inline onclick attributes in HTML
window.setLevel = setLevel;
window.showLesson = showLesson;
window.openSection = openSection;
window.startQuiz = startQuiz;
window.showRiddle = showRiddle;
window.checkRiddle = checkRiddle;
window.checkQuiz = checkQuiz;
window.askTutor = askTutor;
window.speak = speak;
window.togglePw = togglePw;
window.logout = logout;
window.shareReport = shareReport;
window.invite = invite;
window.signupUser = signupUser;
window.loginUser = loginUser;
window.toggleSubjectSelection = toggleSubjectSelection;
window.updateSelectionBar = updateSelectionBar;
window.continueFromSubjects = continueFromSubjects;
window.renderSssQuestions = renderSssQuestions;
window.setSssSubjectFilter = setSssSubjectFilter;
window.checkSssAnswer = checkSssAnswer;

// Attach live search, Continue button, and level button listeners on load
document.addEventListener('DOMContentLoaded', () => {
  const searchInput = $('subjectSearch') || document.querySelector('input[placeholder*="Search subjects"]');
  if (searchInput) {
    searchInput.addEventListener('input', renderSubjects);
  }

  const btn = getContinueButton();
  if (btn) {
    btn.addEventListener('click', continueFromSubjects);
  }

  document.querySelectorAll('[data-level], .level-btn, .tab-btn, button').forEach(el => {
    const lv = detectBtnLevel(el);
    if (lv && !el.getAttribute('onclick')) {
      el.addEventListener('click', () => setLevel(lv, el));
    }
  });

  syncLevelButtons();
  updateSelectionBar();
});