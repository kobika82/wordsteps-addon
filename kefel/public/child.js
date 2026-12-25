'use strict';
// ממשק הילד: מסך בית, שלב הלימוד (הקראה + ציור), שאלות עם משוב, סיכום, התקדמות ופרסים.
// הנגן משמש גם את התצוגה המקדימה של ההורה (preview) — שם התשובות נבדקות בדפדפן ולא נשמרות.
(function () {
  const h = KF.h;
  const Child = KF.Child = {};
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const gender = () => KF.me.child?.gender;
  const g = (m, f, n) => { const x = gender(); return x === 'f' ? f : x === 'm' ? m : n; };
  const GOOD = () => ['מעולה!', 'נכון!', 'כל הכבוד!', 'יופי!', 'בדיוק!', g('אלוף!', 'אלופה!', 'אלופים!'), 'מצוין!'];
  const GOOD_EMO = ['⭐', '🎉', '👏', '🌟', '✨', '🏆', '💪'];
  const theme = n => KF.me.meta.themes[n];
  const caption = (a, b) => { const t = theme(b); return a === 1 ? `${t.one}, ${t.inEach} ${t.each}` : `${a} ${t.many}, ${t.inEach} ${t.each}`; };
  const eq = (a, b, p, cls = '') => h('div.eq' + cls, { dir: 'ltr' },
    h('span', String(a)), h('span.op', '×'), h('span', String(b)), h('span.op', '='), p instanceof Node ? p : h('span.res', String(p)));

  function shell(content, tab) {
    document.body.classList.add('kid');
    const mute = h('button.mute', { 'aria-label': 'השתקת ההקראה', title: 'הקראה', onclick: () => { KF.setMuted(!KF.muted); mute.textContent = KF.muted ? '🔇' : '🔈'; } }, KF.muted ? '🔇' : '🔈');
    const top = h('div.kid-top', h('div.kid-logo', '✖️ לוח הכפל'), h('div.row', KF.canSpeak() ? mute : null, h('div.stars', '⭐ ', String(KF.me.child?.stars ?? 0))));
    const nav = h('nav.kid-nav',
      h('a' + (tab === 'home' ? '.on' : ''), { href: '#/' }, '🏠 בית'),
      h('a' + (tab === 'progress' ? '.on' : ''), { href: '#/progress' }, '📈 התקדמות'),
      KF.me.meta.clockOn ? h('a' + (tab === 'clock' ? '.on' : ''), { href: '#/clock' }, '🕐 שעון') : null,
      h('a' + (tab === 'rewards' ? '.on' : ''), { href: '#/rewards' }, '🎁 פרסים'));
    // תרגול על המכשיר של ההורה: בלי השלט הזה אין שום סימן למי נרשמים
    // הכוכבים, ואין דרך לחזור למסך המנהל.
    const flag = KF.me.practiceAs ? h('div.preview-flag',
      `מתרגל/ת בתור ${KF.me.child?.name || ''} · `,
      h('a', { href: '#', onclick: (e) => { e.preventDefault(); KF.setPractice(''); } }, 'חזרה למסך ההורה')) : null;
    KF.mount(h('div.kid-wrap', flag, top, content), nav);
  }

  Child.init = function () {
    KF.route('/', home);
    KF.route('/progress', progress);
    KF.route('/rewards', rewards);
    // גם המסלול ולא רק הלשונית: ילד ששמר סימנייה או לחץ "אחורה" מגיע לכאן.
    KF.route('/clock', () => (KF.me.meta.clockOn ? clockPage() : KF.go('#/')));
    KF.route('/learn/:n', n => learnFlow(Number(n), { onDone: () => KF.go('#/'), doneLabel: 'סיום 🏠', replay: true }));
  };

  // ---------- מסך הבית ----------
  async function home() {
    const d = await KF.get('child/home');
    KF.me.child.stars = d.child.stars;
    KF.me.child.gender = d.child.gender;
    if (d.intro) return intro(d);
    const start = (label, cls, body) => h('button.big-btn' + cls, {
      onclick: (e) => KF.busy(e.currentTarget, async () => play(await KF.post('child/session/start', body)))
    }, label);
    let card;
    const t = d.table ? theme(d.table) : null;
    if (d.mode === 'none') {
      card = h('div.kid-card.center',
        h('div.big-emo', '🌱'),
        h('h2', 'עוד מעט מתחילים!'),
        h('p', 'ההורים יפתחו לך בקרוב את הכפולה הראשונה. נתראה! 😊'));
    } else if (d.mode === 'resume') {
      card = h('div.kid-card.center',
        h('div.big-emo', '⏯️'),
        h('h2', 'יש לך תרגול באמצע'),
        h('p', `נמשיך בדיוק מאיפה ש${g('עצרת', 'עצרת', 'עצרתם')}.`),
        start('להמשיך ▶', '.blue', {}));
    } else if (d.mode === 'daily' && d.phase === 'mix') {
      card = h('div.kid-card.center.today',
        h('div.tag', 'התרגול היומי'),
        h('div.big-emo', '🔁'),
        h('h2.table-title', 'חזרה על הכפולות', KF.speakBtn(() => `היום חוזרים על הכפולות ש${g('למדת', 'למדת', 'למדתם')}. בואו נאסוף כוכבים.`)),
        h('p', `🎯 שאלות מכל הכפולות ש${g('למדת', 'למדת', 'למדתם')} עד עכשיו`),
        start('בואו נתחיל 🚀', '', { mode: 'daily' }));
    } else if (d.mode === 'daily') {
      card = h('div.kid-card.center.today',
        h('div.tag', 'הכפולה היומית'),
        h('div.big-emo', t.item),
        h('h2.table-title', `כפולות של ${d.table}`, KF.speakBtn(() => d.needLearn
          ? `היום לומדים את כפולות של ${KF.num(d.table)}. קודם נלמד יחד, ואחר כך שאלות.`
          : `הכפולה היומית: כפולות של ${KF.num(d.table)}. בואו נענה על שאלות ונאסוף כוכבים.`)),
        h('p', d.needLearn ? '📖 קודם נלמד אותה יחד, ואחר כך שאלות' : '🎯 שאלות על הכפולה — כל תשובה נכונה מקרבת כוכבים'),
        !d.needLearn && d.soloDays ? h('div.daydots', Array.from({ length: 1 + d.soloDays }, (_, i) => h('i' + (i < d.phaseDay ? '.on' : ''))), h('span.small.muted', ` יום ${d.phaseDay} מתוך ${1 + d.soloDays}`)) : null,
        start('בואו נתחיל 🚀', '', { mode: 'daily' }));
    } else if (d.mode === 'done') {
      card = h('div.kid-card.center',
        h('div.big-emo', '🎉'),
        h('h2', `${g('סיימת', 'סיימת', 'סיימתם')} את התרגול של היום!`),
        h('p', 'כל הכבוד. נתראה מחר 😊'),
        start('אימון נוסף (בלי כוכבים) 💪', '.purple', { mode: 'practice' }),
        h('button.big-btn.ghost', { onclick: () => KF.go('#/learn/' + d.table) }, `📖 ללמוד שוב את כפולות של ${d.table}`));
    } else {
      card = h('div.kid-card.center',
        h('div.big-emo', '🏖️'),
        h('h2', 'היום אין תרגול'),
        h('p', 'אפשר להתאמן בשביל הכיף — בלי כוכבים 🙂'),
        start(d.phase === 'mix' ? 'אימון על כל הכפולות 💪' : `אימון בכפולות של ${d.table} 💪`, '.purple', { mode: 'practice' }),
        h('button.big-btn.ghost', { onclick: () => KF.go('#/learn/' + d.table) }, `📖 ללמוד שוב את כפולות של ${d.table}`));
    }
    const goal = d.goal ? h('div.kid-card.goal-mini', { onclick: () => KF.go('#/rewards') },
      h('div.goal-row', h('span.emoji', d.goal.emoji), h('span.grow', h('b', d.goal.name)), h('span', `⭐ ${d.child.stars} / ${d.goal.cost}`)),
      h('div.bar', h('i', { style: { width: d.goal.pct + '%' } }))) : null;
    const tables = d.tables.length ? h('div.kid-card',
      h('h3', 'הכפולות שלי'),
      h('div.tchips', d.tables.map(x => h('button.tchip' + (x.n === d.table ? '.cur' : ''), { onclick: () => KF.go('#/learn/' + x.n) },
        h('span.n', '×' + x.n), h('span.small', x.pct + '%')))),
      h('p.muted.small', 'לחיצה על כפולה — ללמוד אותה שוב')) : null;
    // הרצף: כמה ימי תרגול ברצף, ומה מקבלים אם ממשיכים היום
    const streak = d.streak >= 1 && d.streakBonus ? h('div.streak',
      h('span.fire', '🔥'),
      h('span', d.streak === 1 ? 'יום אחד ברצף' : `${d.streak} ימים ברצף`),
      d.mode === 'daily' ? h('span.small', ` · ${g('תרגל', 'תרגלי', 'תרגלו')} היום וקבל${g('', 'י', 'ו')} +${d.streakBonus} ⭐ בונוס`) : null) : null;
    // הודעה חד-פעמית: בונוס רצף על ימים שתרגל לפני שהיה בונוס
    const retro = d.retroBonus ? h('div.kid-card.center.retro',
      h('div.big-emo', '🔥⭐'),
      h('h2', `+${d.retroBonus.stars} כוכבים בונוס!`),
      h('p.lead', `בונוס רצף על הימים ש${g('תרגלת', 'תרגלת', 'תרגלתם')} ברצף עד היום. כל הכבוד!`),
      h('button.big-btn.green', { onclick: async (e) => { await KF.post('child/retro-bonus/seen').catch(() => {}); e.currentTarget.closest('.retro').remove(); } }, 'יש! 🎉')) : null;
    // תרגול נוסף שההורה נתן. מוצג מעל התרגול היומי, כי הוא אירוע חד-פעמי —
    // ועם הכוכבים כתובים, כדי שהילד ידע מראש מה מחכה לו.
    // תרגול שעון שנשלח לפני הכיבוי לא מוצג — אחרת הוא יושב במסך הבית
    // ככפתור שתמיד נכשל.
    const showExtra = d.extra && (d.extra.type !== 'clock' || KF.me.meta.clockOn);
    const extra = showExtra ? h('div.kid-card.center.today',
      h('div.tag', 'תרגול מיוחד'),
      h('div.big-emo', d.extra.type === 'clock' ? '🕐' : '🎁'),
      h('h2.table-title', d.extra.type === 'clock' ? 'שעון' : `כפולות של ${d.extra.tables.join(' ו-')}`,
        KF.speakBtn(() => (d.extra.type === 'clock'
          ? `יש לך תרגול מיוחד על השעון. בסיום מחכים ${KF.num(d.extra.stars)} כוכבים.`
          : `יש לך תרגול מיוחד על הכפולות של ${d.extra.tables.map(KF.num).join(' ו')}. בסיום מחכים ${KF.num(d.extra.stars)} כוכבים.`))),
      h('p', `🎯 ${d.extra.questions} שאלות · ⭐ ${d.extra.stars} כוכבים בסיום`),
      h('button.big-btn.purple', {
        onclick: (e) => KF.busy(e.currentTarget, async () => play(await KF.post('child/session/start', { mode: 'extra' })))
      }, 'יאללה! 🎁')) : null;

    shell(h('div', h('div.hello', `היי ${d.child.name}! 👋`), retro, streak, extra, card, goal, tables), 'home');
  }

  // הסבר קצר בכניסה הראשונה. מוקרא, כי ילד בכיתה ב לא קורא מסך הסבר.
  function intro(d) {
    const lines = [
      ['📖', 'בכל פעם נלמד כפולה אחת — עם ציורים'],
      ['❓', 'אחר כך יש שאלות, ואם טועים — מנסים שוב בסוף'],
      ['⭐', 'על כל תרגול יומי מקבלים כוכבים'],
      ['🎁', 'עם הכוכבים בוחרים פרס']
    ];
    const text = `היי ${d.child.name}! ברוכים הבאים ללוח הכפל. ` + lines.map(l => l[1]).join('. ') + '.';
    shell(h('div.intro',
      h('div.big-emo', '✖️'),
      h('h2', `${d.child.name}, ברוכים הבאים!`),
      h('div.kid-card', h('ul.intro-list', lines.map(([e, t]) => h('li', h('span.ie', e), t))),
        h('div.center', KF.speakBtn(text))),
      h('button.big-btn', { onclick: async () => { await KF.post('child/intro/seen').catch(() => {}); home(); } }, 'יאללה! 🚀')), 'home');
  }

  // ---------- שלב הלימוד ----------
  // 12 מסכים: פתיחה, עשר העובדות (כל אחת עם ציור והקראה), ופזמון של כל הכפולות.
  function learnFlow(n, { onDone, doneLabel = 'עכשיו שאלות! ▶', replay = false, frameFn = null }) {
    const t = theme(n);
    let i = 0;
    const show = () => {
      KF.stopSpeak();
      const dots = h('div.dots', Array.from({ length: 12 }, (_, j) => h('i' + (j === i ? '.on' : j < i ? '.past' : ''))));
      const back = i > 0 ? h('button.big-btn.ghost', { onclick: () => { i--; show(); } }, '→ הקודם') : null;
      const next = (label = 'הבא ←') => h('button.big-btn.green', { onclick: () => { i++; show(); } }, label);
      let body, say;
      if (i === 0) {
        say = `היום לומדים את כפולות של ${KF.num(n)}. ${t.intro}.`;
        body = h('div.kid-card.center.learn',
          h('div.tag', replay ? 'חזרה על הלימוד' : 'שלב הלימוד'),
          h('h2.table-title', `כפולות של ${n}`),
          KF.groups(1, n, t.item, { hideCount: true }),
          h('p.lead', t.intro),
          h('div.navbtns', next('בואו נלמד ←')));
      } else if (i <= 10) {
        const k = i;
        say = `${caption(k, n)}. ${KF.sayFact(k, n, k * n)}.`;
        body = h('div.kid-card.center.learn',
          eq(k, n, k * n, '.big'),
          h('p.lead', caption(k, n)),
          KF.groups(k, n, t.item),
          KF.strip(n, k),
          h('div.center', KF.speakBtn(() => say)),
          h('div.navbtns', back, next()));
      } else {
        say = '';
        const strip = KF.strip(n, 0, { current: 0 });
        const sing = async () => {
          const cells = [...strip.children];
          cells.forEach(c => c.classList.remove('on', 'cur'));
          for (let k = 1; k <= 10; k++) {
            cells.forEach(c => c.classList.remove('cur'));
            cells[k - 1].classList.add('on', 'cur');
            await KF.speak(KF.num(k * n), { rate: 1 });
            if (!strip.isConnected) return;
          }
        };
        body = h('div.kid-card.center.learn',
          h('div.big-emo', '🎵'),
          h('h2', 'עכשיו כולם ביחד!'),
          h('p.lead', `כל הכפולות של ${n}, מההתחלה עד הסוף`),
          strip,
          h('button.btn.sing', { onclick: sing }, '🔊 לשמוע שוב'),
          h('div.navbtns', back, h('button.big-btn.green', { onclick: (e) => { KF.stopSpeak(); onDone(e); } }, doneLabel)));
        setTimeout(sing, 300);
      }
      const content = h('div', dots, body);
      if (frameFn) frameFn(content); else shell(content, 'home');
      if (say) KF.speak(say);
    };
    show();
  }
  Child.learnFlow = learnFlow;

  // ---------- נגן התרגול ----------
  // view: {id, kind, table, plan, step, results}; opts.preview: התשובות נבדקות כאן ולא נשמרות
  function play(view, opts = {}) {
    const P = { ...view, results: view.results || {}, preview: !!opts.preview, onExit: opts.onExit || (() => KF.go('#/')) };
    P.step = 0;
    while (P.results[P.step]) P.step++;
    render(P);
  }
  Child.play = play;

  function frame(P, body) {
    const total = P.plan.length || 1;
    const top = h('div.lesson-top',
      h('button.x-btn', { 'aria-label': 'יציאה', onclick: () => { KF.stopSpeak(); P.onExit(); } }, '✕'),
      h('div.pbar', h('div', { style: { width: Math.round((P.step / total) * 100) + '%' } })),
      h('div.stars.sm', '⭐ ', String(KF.me.child?.stars ?? 0)));
    document.body.classList.add('kid');
    KF.mount(h('div.kid-wrap', P.preview ? h('div.preview-flag', 'תצוגה מקדימה להורה — התשובות לא נשמרות') : null, top, body));
  }

  function render(P) {
    document.querySelectorAll('.feedback').forEach(x => x.remove());
    const s = P.plan[P.step];
    if (!s) return finish(P);
    if (s.t === 'learn') {
      return learnFlow(s.n, {
        frameFn: (content) => frame(P, content),
        onDone: async (e) => {
          if (!P.preview) {
            try { await KF.post(`child/session/${P.id}/learned`, { step: P.step }); } catch (err) { KF.fail(err); return; }
          }
          P.results[P.step] = { learned: true };
          P.step++;
          render(P);
        }
      });
    }
    if (s.t === 'clock-read' || s.t === 'clock-set') return clockQuestion(P, s);
    return question(P, s);
  }

  // ניסוח השאלה (מוצג) והקראתה
  // שלוש תבניות: mc (בחירה מתוך ארבע), pad (הקלדה), seq (מספר חסר ברצף)
  function prompt(s) {
    if (s.t === 'seq') return { title: `איזה מספר חסר בכפולות של ${s.n}?`, say: `איזה מספר חסר בכפולות של ${KF.num(s.n)}?` };
    if (s.t === 'pad') return { title: 'כמה זה?', say: `כמה זה ${KF.sayFact(s.a, s.b)}? ${g('כתוב', 'כתבי', 'כתבו')} את התשובה.` };
    return { title: 'כמה זה?', say: `כמה זה ${KF.sayFact(s.a, s.b)}?` };
  }
  // העובדה המלאה, למשוב: a × b = p
  function fact(s) { return [s.a, s.b, s.a * s.b]; }

  function question(P, s) {
    const q = prompt(s);
    const hole = h('span.hole', '?');
    // ברצף, ה"חור" הוא תא בפס הכפולות; בשאר — התוצאה במשוואה
    if (s.t === 'seq') hole.classList.add('cell');
    const stage = s.t === 'seq'
      ? h('div.strip.seq', { dir: 'ltr' }, s.seq.map(x => (x == null ? hole : h('span.cell.on', String(x)))))
      : eq(s.a, s.b, hole, '.big');

    const card = h('div.kid-card.center.q',
      s.retry ? h('div.tag.retry', 'עוד ניסיון 💪') : s.role === 'review' || s.role === 'mix' ? h('div.tag.review', `כפולות של ${s.n}`) : null,
      h('div.q-title', q.title, KF.speakBtn(() => q.say)),
      stage);
    const lock = (on) => card.querySelectorAll('button.opt, .pad button').forEach(b => (b.disabled = on));

    const submit = async (value, mark) => {
      lock(true);
      let r;
      if (P.preview) r = { correct: Number(value) === s.answer, answer: s.answer, plan: P.plan.concat(Number(value) === s.answer || s.retry ? [] : [retryLocal(s)]) };
      else {
        try { r = await KF.post(`child/session/${P.id}/answer`, { step: P.step, answer: value }); } catch (e) { KF.fail(e); lock(false); return; }
      }
      P.plan = r.plan;
      P.results[P.step] = { correct: r.correct };
      if (mark) mark(r.correct);
      hole.textContent = String(s.answer);
      hole.classList.add(r.correct ? 'ok' : 'fix');
      P.step++;
      feedback(P, s, r.correct);
    };

    if (s.t === 'pad') {
      card.append(keypad(submit, hole));
    } else {
      const btns = s.options.map(o => h('button.opt', {
        onclick: () => submit(o, (ok) => {
          btns.forEach((b, i) => {
            if (s.options[i] === s.answer) b.classList.add('right');
            else if (s.options[i] === o && !ok) b.classList.add('wrong');
          });
        })
      }, String(o)));
      card.append(h('div.opts', btns));
    }
    frame(P, card);
    KF.speak(q.say);
  }

  // מקלדת מספרים על המסך: גדולה, בלי מקלדת המכשיר שמכסה חצי מסך
  function keypad(submit, hole) {
    let val = '';
    const show = () => { hole.textContent = val || '?'; hole.classList.toggle('typing', !!val); };
    const key = (label, fn, cls = '') => h('button' + cls, { type: 'button', onclick: fn }, label);
    const digit = d => key(String(d), () => { if (val.length < 3) { val = (val === '0' ? '' : val) + d; show(); } });
    const pad = h('div.pad', { dir: 'ltr' },
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit),
      key('⌫', () => { val = val.slice(0, -1); show(); }, '.del'),
      digit(0),
      key('✓', () => { if (val) submit(Number(val)); }, '.ok'));
    return pad;
  }

  function retryLocal(s) {
    const other = s.a === s.n ? s.b : s.a;
    const a = Math.random() < 0.5 ? other : s.n, b = a === other ? s.n : other;
    const p = a * b;
    const opts = [p, p + s.n, Math.max(1, p - s.n), p + 1].filter((x, i, arr) => arr.indexOf(x) === i);
    while (opts.length < 4) opts.push(p + opts.length + 1);
    return { t: 'mc', n: s.n, a, b, answer: p, options: opts.sort(() => Math.random() - 0.5), role: s.role, retry: true };
  }

  // פס המשוב בתחתית: חיובי עם שבח, שלילי עם התשובה והציור — כדי ללמוד מהטעות
  function feedback(P, s, good) {
    if (s.t === 'clock-read' || s.t === 'clock-set') return clockFeedback(P, s, good);
    const [a, b, p] = fact(s);
    let msg, detail, say;
    if (good) {
      const word = pick(GOOD());
      msg = word + ' ' + pick(GOOD_EMO);
      detail = eq(a, b, p, '.sm');
      say = word;
    } else {
      msg = 'כמעט! 💡';
      detail = h('div',
        h('div', 'התשובה הנכונה:'), eq(a, b, p, '.sm'),
        a * b <= 40 ? KF.groups(a, b, theme(b).item, { hideCount: true }) : null,
        s.retry ? null : h('div.small', 'נתרגל את זה שוב בסוף 💪'));
      say = `כמעט. ${KF.sayFact(a, b, p)}.`;
    }
    const next = h('button.big-btn' + (good ? '.green' : '.blue'), { onclick: () => { bar.remove(); render(P); } }, 'המשך ←');
    const bar = h('div.feedback' + (good ? '.good' : '.soft'), h('div.in', h('div.msg', msg), h('div.detail', detail), next));
    document.body.appendChild(bar);
    if (good) burst();
    KF.speak(say);
    next.focus();
  }

  // משוב לשאלת שעון: במקום תרגיל כפל מראים את השעה הנכונה — גם בספרות
  // וגם על לוח קטן, כי הקישור בין השניים הוא כל מה שהילד מתאמן עליו כאן.
  function clockFeedback(P, s, good) {
    const time = KF.clock.digital(s.hour, s.minute, H24);
    const little = KF.clock.face({ size: 130, hour: s.hour, minute: s.minute, minuteNumbers: false });
    let msg, detail, say;
    if (good) {
      const word = pick(GOOD());
      msg = word + ' ' + pick(GOOD_EMO);
      detail = h('div.clock-fb', little.el, h('div.clock-digital.sm', time));
      say = word;
    } else {
      msg = 'כמעט! 💡';
      detail = h('div',
        h('div', 'השעה הנכונה:'),
        h('div.clock-fb', little.el, h('div.clock-digital.sm', time)),
        s.retry ? null : h('div.small', 'נתרגל את זה שוב בסוף 💪'));
      say = `כמעט. השעה היא ${KF.clock.spoken(s.hour, s.minute)}.`;
    }
    const next = h('button.big-btn' + (good ? '.green' : '.blue'), { onclick: () => { bar.remove(); render(P); } }, 'המשך ←');
    const bar = h('div.feedback' + (good ? '.good' : '.soft'), h('div.in', h('div.msg', msg), h('div.detail', detail), next));
    document.body.appendChild(bar);
    if (good) burst();
    KF.speak(say);
    next.focus();
  }

  // כוכבים קטנים שקופצים בתשובה נכונה
  function burst(n = 8) {
    for (let i = 0; i < n; i++) {
      const s = h('span.burst', pick(['⭐', '✨', '🌟']));
      s.style.left = (10 + Math.random() * 80) + 'vw';
      s.style.animationDelay = (Math.random() * 0.25) + 's';
      document.body.appendChild(s);
      setTimeout(() => s.remove(), 1500);
    }
  }

  async function finish(P) {
    if (P.preview) {
      frame(P, h('div.kid-card.center', h('div.big-emo', '✅'), h('h2', 'סוף התצוגה המקדימה'),
        h('button.big-btn.blue', { onclick: () => P.onExit() }, 'חזרה')));
      return;
    }
    let sum;
    try { sum = await KF.post(`child/session/${P.id}/complete`); } catch (e) { KF.fail(e); return; }
    KF.me.child.stars = sum.totalStars;
    summary(sum);
  }

  function summary(s) {
    if (s.pct >= 80) burst(24);
    shell(h('div',
      h('div.kid-card.center',
        h('div.big-emo', s.pct === 100 ? '🏆' : s.pct >= 60 ? '🎉' : '💪'),
        h('h2', `${g('סיימת', 'סיימת', 'סיימתם')} את התרגול!`),
        s.stars > 0 ? h('div.won', `+${s.stars} ⭐`) : h('p.muted', 'אימון נוסף — בלי כוכבים, אבל עם המון לימוד 🙂'),
        s.kind === 'daily' && s.streakBonus ? h('div.streak', h('span.fire', '🔥'), `${s.streak} ימים ברצף — כולל +${s.streakBonus} ⭐ בונוס רצף`) : null,
        h('div.sum-tiles',
          h('div', h('b', `${s.correct}/${s.total}`), 'תשובות נכונות'),
          h('div', h('b', s.pct + '%'), 'הצלחה'),
          h('div', h('b', '⭐ ' + s.totalStars), 'כוכבים עכשיו'),
          s.subject === 'clock' ? h('div', h('b', '🕐'), KF.clock.levelName(s.level))
            : s.tablePct ? h('div', h('b', s.tablePct + '%'), `${g('שולט', 'שולטת', 'שולטים')} בכפולות של ${s.table}`)
            : h('div', h('b', '🌱'), `התחלנו את כפולות של ${s.table}`)),
        h('p.lead', s.message)),
      (s.weak && s.weak.length) ? h('div.kid-card',
        h('h3', '💪 כדאי לחזק'),
        h('p.muted', 'הן יופיעו שוב בתרגולים הבאים — ככה לומדים!'),
        h('div.weak', s.weak.map(w => h('div.w', eq(w.a, w.b, w.product, '.sm'), KF.speakBtn(KF.sayFact(w.a, w.b, w.product)))))) : null,
      h('button.big-btn.blue', { onclick: () => KF.go('#/') }, 'לדף הבית 🏠')
    ), 'home');
    KF.speak(`${g('סיימת', 'סיימת', 'סיימתם')}! ${s.correct} תשובות נכונות מתוך ${s.total}. ${s.stars > 0 ? `${g('קיבלת', 'קיבלת', 'קיבלתם')} ${KF.num(s.stars)} כוכבים.` : ''}`);
  }

  // ---------- ההתקדמות שלי ----------
  const ST_CLS = { mastered: 'st-m', good: 'st-g', learning: 'st-l', weak: 'st-w', new: 'st-n' };
  async function progress() {
    const d = await KF.get('child/progress');
    shell(h('div',
      h('div.hello', 'ההתקדמות שלי 📈'),
      h('div.kid-card',
        h('div.sum-tiles',
          h('div', h('b', '⭐ ' + d.stars), 'כוכבים'),
          h('div', h('b', String(d.earned)), 'נצברו בסך הכול'),
          h('div', h('b', String(d.sessions)), 'תרגולים'),
          h('div', h('b', String(d.perfect)), 'תרגולים מושלמים 🏆'))),
      d.tables.length ? d.tables.slice().reverse().map(t => h('div.kid-card',
        h('div.row', h('h3.grow', `${theme(t.n).item} כפולות של ${t.n}`), h('span.badge-pct', t.pct + '%')),
        h('div.facts', { dir: 'ltr' }, t.facts.map(f => h('span.fact.' + ST_CLS[f.status], { title: KF.me.meta.statusHe[f.status] },
          h('small', `${f.k}×${t.n}`), h('b', String(f.product))))),
        h('button.btn.sm', { onclick: () => KF.go('#/learn/' + t.n), style: { marginTop: '10px' } }, '📖 ללמוד שוב'))) : h('div.kid-card', h('p', 'עוד אין כפולות פתוחות.')),
      h('div.legend', ['mastered', 'good', 'learning', 'weak', 'new'].map(k => h('span', h('i.' + ST_CLS[k]), KF.me.meta.statusHe[k].replace('יודע/ת', g('יודע', 'יודעת', 'יודעים')))))
    ), 'progress');
  }

  // ---------- פרסים ----------
  // המודל: בוחרים יעד מראש, וצוברים לעברו. הסרגל הוא העיקר — מספר כוכבים לבדו לא אומר לילד כמה נשאר.
  function movieArt() {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    el.setAttribute('viewBox', '0 0 240 150');
    el.setAttribute('width', '240');
    el.innerHTML = [
      '<rect x="18" y="34" width="150" height="96" rx="10" fill="#1f2937"/>',
      '<rect x="30" y="46" width="126" height="72" rx="5" fill="#374151"/>',
      '<path d="M78 66 L112 82 L78 98 Z" fill="#fbbf24"/>',
      '<rect x="14" y="16" width="158" height="22" rx="5" fill="#111827" transform="rotate(-8 93 27)"/>',
      '<circle cx="196" cy="98" r="30" fill="#fde68a"/><circle cx="196" cy="98" r="22" fill="#f59e0b"/>',
      '<circle cx="196" cy="98" r="6" fill="#78350f"/>'
    ].join('');
    return el;
  }
  function dreamScreen(name, back) {
    shell(h('div.dream',
      h('div.hello', '🎬'),
      h('h2', `${name} — ${g('אתה חי בסרט', 'את חיה בסרט', 'אתם חיים בסרט')}.`),
      h('div.art', movieArt()),
      h('p', 'נא לבחור פרס אחר 🙂'),
      h('button.big-btn', { onclick: back }, 'חזרה לפרסים')), 'rewards');
  }
  async function rewards() {
    const d = await KF.get('child/rewards');
    KF.me.child.stars = d.stars;
    const choose = async (c) => {
      const r = await KF.post(`child/rewards/${c.id}/goal`);
      if (r.joke) return dreamScreen(KF.me.child.name, rewards);
      rewards();
    };
    const claim = async () => {
      if (!confirm(`לממש את ${d.goal.emoji} ${d.goal.name}?`)) return;
      try { await KF.post(`child/rewards/${d.goal.id}/request`); rewards(); } catch (e) { KF.fail(e); }
    };
    shell(h('div',
      h('div.hello', 'הפרסים שלי 🎁'),
      h('div.kid-card', h('div.sum-tiles',
        h('div', h('b', '⭐ ' + d.stars), 'כוכבים עכשיו'),
        h('div', h('b', String(d.earned)), 'נצברו בסך הכול'))),
      d.pending ? h('div.kid-card', h('h3', '⏳ ממתין לאישור'),
        h('p', `${d.pending.emoji} ${d.pending.name} — ${g('ביקשת', 'ביקשת', 'ביקשתם')}, וההורים צריכים לאשר.`)) : null,
      d.goal && !d.pending ? h('div.kid-card',
        h('h3', 'היעד שלי'),
        h('div.goal-row', h('span.emoji', d.goal.emoji), h('span.grow', h('b', d.goal.name)), h('span', `⭐ ${d.stars} / ${d.goal.cost}`)),
        h('div.bar', h('i', { style: { width: d.goal.pct + '%' } })),
        d.goal.reached
          ? h('div', h('p', `${g('הגעת', 'הגעת', 'הגעתם')}! 🎉`), h('button.big-btn', { onclick: claim }, 'אני רוצה את הפרס'))
          : h('p.muted', `עוד ${d.goal.missing} כוכבים`)) : null,
      h('div.kid-card',
        h('h3', d.goal ? 'להחליף יעד' : 'איזה פרס אני רוצה?'),
        d.catalog.length ? h('div.rewards', d.catalog.map(c => h('button.reward' + (c.goal ? '.on' : ''), { onclick: () => choose(c) },
          h('span.emoji', c.emoji), h('span.name', c.name), h('span.cost', '⭐ ' + (c.cost > 9000 ? '∞' : c.cost)))))
          : h('p.muted', 'ההורים עוד לא הגדירו פרסים.')),
      d.history.filter(r => r.status === 'given').length ? h('div.kid-card',
        h('h3', 'פרסים שקיבלתי'),
        h('div.wlist', d.history.filter(r => r.status === 'given').map(r =>
          h('div.w', h('span', r.emoji), h('span.grow', r.name), h('span.muted', KF.fmtTime(r.at).slice(0, 10)))))) : null
    ), 'rewards');
  }

  // ---------- שעון ----------
  // שני מסכים: מגרש משחקים חופשי, ושאלות. שניהם משתמשים באותו רכיב שעון,
  // כדי שמה שהילד למד לגרור יהיה בדיוק מה שהוא רואה בשאלה.

  // תצוגה דיגיטלית גדולה. מצב 12/24 נשמר בין מסכים, כי זו העדפה של הילד
  // ולא הגדרה של שאלה בודדת.
  let H24 = true;
  const digi = (hour, minute) => {
    const txt = KF.clock.digital(hour, minute, H24);
    const [t, ap] = H24 ? [txt, null] : [txt.split(' ')[0], txt.split(' ')[1]];
    return h('div.clock-digital', t, ap ? h('span.ampm', ' ' + ap) : null);
  };
  const h24Toggle = (onChange) => h('button.btn', {
    onclick: (e) => { H24 = !H24; e.currentTarget.textContent = H24 ? '🕐 24 שעות' : '🕐 12 שעות'; onChange(); }
  }, H24 ? '🕐 24 שעות' : '🕐 12 שעות');

  // מספרי הדקות סביב הלוח. גם זו העדפה של הילד ולא של שאלה: מי שכבר סופר
  // חמישיות לבד רוצה לוח נקי, ומי שעוד לא — צריך אותם גם בשאלה.
  let MINNUM = true;
  const minLabel = () => (MINNUM ? '🔢 עם מספרי דקות' : '🔢 בלי מספרי דקות');
  const minToggle = (...faces) => h('button.btn', {
    onclick: (e) => { MINNUM = !MINNUM; e.currentTarget.textContent = minLabel(); faces.forEach(f => f.showMinutes(MINNUM)); }
  }, minLabel());

  // בורר המחוג. הוא גם מקרא הצבעים — אין טעם בשני רכיבים שאומרים
  // "כחול זה שעות", אחד מהם שקוף ללחיצה.
  function handPicker(face, onPick) {
    const mk = (which, label) => h('button.handpick.' + which, { onclick: () => set(which) }, label);
    const bMin = mk('minute', 'מחוג הדקות');
    const bHour = mk('hour', 'מחוג השעות');
    function set(which) {
      face.setHand(which);
      bMin.classList.toggle('on', which === 'minute');
      bHour.classList.toggle('on', which === 'hour');
      if (onPick) onPick(which);
    }
    set(face.hand);
    return h('div.handpicker', bMin, bHour);
  }

  async function clockPage() {
    const d = await KF.get('child/home').catch(() => ({}));
    const level = d.clockLevel || 0;

    const face = KF.clock.face({ size: 300, hour: 10, minute: 10, draggable: true, minuteNumbers: MINNUM, onChange: () => sync() });
    const out = h('div');
    const amPm = h('button.btn', { onclick: () => { face.set((face.hour + 12) % 24, face.minute); sync(); } }, '🌙/☀️');
    const input = h('input.time-input', { type: 'text', inputmode: 'numeric', placeholder: '10:10', value: '10:10' });

    function sync() {
      out.innerHTML = '';
      out.append(digi(face.hour, face.minute));
      input.value = KF.clock.pad(face.hour) + ':' + KF.clock.pad(face.minute);
      amPm.textContent = face.hour < 12 ? '☀️ בוקר' : '🌙 אחר הצהריים';
    }
    // הקלדת שעה דיגיטלית מזיזה את המחוגים
    input.addEventListener('input', () => {
      const m = /^(\d{1,2})[:.]?(\d{0,2})$/.exec(input.value.trim());
      if (!m) return;
      const hh = Math.min(23, +m[1]);
      const mm = Math.min(59, +(m[2] || 0));
      face.set(hh, mm);
      out.innerHTML = '';
      out.append(digi(hh, mm));
      amPm.textContent = hh < 12 ? '☀️ בוקר' : '🌙 אחר הצהריים';
    });
    // כשיוצאים מהשדה מסדרים אותו ל-HH:MM, כדי שמה שנשאר על המסך ייראה כמו שעה
    input.addEventListener('blur', () => { input.value = KF.clock.pad(face.hour) + ':' + KF.clock.pad(face.minute); });
    sync();

    shell(h('div',
      h('div.hello', 'השעון שלי 🕐'),
      h('div.kid-card.center',
        h('div.clock-wrap', face.el, out),
        handPicker(face),
        h('p.muted.small', 'בוחרים מחוג, גוררים אותו — והשעה למטה משתנה'),
        h('div.row.center', { style: { justifyContent: 'center', marginTop: '10px' } },
          h24Toggle(sync), amPm, minToggle(face), KF.speakBtn(() => KF.clock.spoken(face.hour, face.minute)))),
      h('div.kid-card.center',
        h('h3', 'או שכותבים שעה — והמחוגים יזוזו'),
        input),
      level ? h('div.kid-card.center',
        h('div.big-emo', '❓'),
        h('h3', 'רוצה לתרגל?'),
        h('p.muted.small', 'תרגול חופשי, בלי כוכבים'),
        h('button.big-btn.blue', {
          onclick: (e) => KF.busy(e.currentTarget, async () => play(await KF.post('child/session/start', { mode: 'clock' })))
        }, 'שאלות על השעון ⏰'))
        : h('div.kid-card.center', h('p.muted', 'אפשר לשחק עם השעון. שאלות ייפתחו כשההורים יפתחו לך רמה.')),
      ), 'clock');
  }

  // שאלת שעון. שני סוגים: לקרוא מהשעון, או לכוון אותו לפי שעה דיגיטלית.
  function clockQuestion(P, s) {
    const read = s.t === 'clock-read';
    const title = read ? 'מה השעה?' : 'כוונו את השעון';
    const card = h('div.kid-card.center.q',
      s.retry ? h('div.tag.retry', 'עוד ניסיון 💪') : null,
      h('div.q-title', title, KF.speakBtn(() => (read ? 'מה השעה בשעון?' : 'כוונו את השעון לשעה ' + KF.clock.spoken(s.hour, s.minute)))));

    const submit = async (value, mark) => {
      card.querySelectorAll('button').forEach(b => (b.disabled = true));
      let r;
      try { r = await KF.post('child/session/' + P.id + '/answer', { step: P.step, answer: value }); }
      catch (e) { KF.fail(e); card.querySelectorAll('button').forEach(b => (b.disabled = false)); return; }
      P.plan = r.plan;
      P.results[P.step] = { correct: r.correct };
      if (mark) mark(r.correct);
      P.step++;
      feedback(P, s, r.correct);
    };

    if (read) {
      const face = KF.clock.face({ size: 250, hour: s.hour, minute: s.minute, minuteNumbers: MINNUM });
      card.append(h('div.clock-wrap', face.el));
      const btns = s.options.map(o => h('button.opt', { onclick: () => submit(o, (ok) => {
        btns.forEach((b, i) => {
          if (s.options[i] === s.answer) b.classList.add('right');
          else if (s.options[i] === o && !ok) b.classList.add('wrong');
        });
      }) }, h('span.en', H24 ? o : KF.clock.digital(+o.slice(0, 2), +o.slice(3), false))));
      card.append(h('div.opts', btns));
      card.append(h('div.row.center', { style: { justifyContent: 'center' } },
        h24Toggle(() => clockQuestion(P, s)), minToggle(face)));
    } else {
      // כאן השעה נתונה, והילד מזיז את המחוגים. מתחילים משעה אחרת בכוונה —
      // אבל באותה מחצית יום כמו התשובה, כדי שהילד יפתור בגרירה ולא ייתקע
      // על כפתור הבוקר/ערב שאין לו שום ביטוי על הלוח.
      const half = s.hour < 12 ? 0 : 12;
      // הכפתור כתוב במילים ולא באייקון בלבד — ילד לא אמור לנחש מה הסמל עושה
      const halfBtn = h('button.btn', { onclick: () => { face.set((face.hour + 12) % 24, face.minute); halfBtn.textContent = face.hour < 12 ? '☀️ בוקר' : '🌙 אחר הצהריים'; } });
      // 12 בדיוק היה מניח את מחוג השעות בדיוק מתחת למחוג הדקות שעומד על 0,
      // ושני המחוגים היו נראים כאחד. לכן נופלים ל-7 במקרה הזה.
      const start = ((s.hour + 5) % 12) || 7;
      const face = KF.clock.face({ size: 250, hour: half + start, minute: 0, draggable: true, step: s.step || 5, minuteNumbers: MINNUM });
      halfBtn.textContent = face.hour < 12 ? '☀️ בוקר' : '🌙 אחר הצהריים';
      card.append(digi(s.hour, s.minute), h('div.clock-wrap', face.el),
        handPicker(face),
        h('p.muted.small', 'בוחרים מחוג, וגוררים אותו לשעה שלמעלה'),
        h('div.row.center', { style: { justifyContent: 'center' } }, halfBtn, minToggle(face)),
        h('button.big-btn.green', { onclick: () => submit(KF.clock.pad(face.hour) + ':' + KF.clock.pad(face.minute)) }, 'בדקו אותי ✔'));
    }
    frame(P, card);
    if (!read) KF.speak('כוונו את השעון לשעה ' + KF.clock.spoken(s.hour, s.minute));
  }

})();
