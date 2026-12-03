'use strict';
// מתזמן: התראה יומית לילד (ותזכורת אם לא תרגל), סיכום יומי להורה וקנס על יום שהוחמץ.
// רץ כל 30 שניות. כל שליחה נרשמת ביומן ההתראות, כולל כשלונות.
const { localParts, toMinutes, now } = require('./util');
const ha = require('./ha');
const S = require('./sessions');
const RW = require('./rewards');
const C = require('./clock');

const NOTIFY_WINDOW_MIN = 240;   // לא שולחים התראה יומית יותר מ-4 שעות אחרי השעה שנקבעה
const RETRY_MIN = 10;
const MAX_ATTEMPTS = 3;
const TITLE = 'לוח הכפל ✖️';

let panelUrl = '';
function setPanelUrl(u) { panelUrl = u || ''; }
function getPanelUrl() { return panelUrl; }

const word = (g, m, f, n) => (g === 'f' ? f : g === 'm' ? m : n);

async function send(store, { childId = null, kind, service, title, message }) {
  const rec = { id: store.nextId('notif'), at: now().toISOString(), childId, kind, service, title, message, ok: false, error: '' };
  try {
    if (!service) throw new Error('לא שויך מכשיר');
    await ha.notify(service, { title, message, url: panelUrl || undefined });
    rec.ok = true;
  } catch (e) {
    rec.error = e.message;
  }
  store.data.notifications.unshift(rec);
  if (store.data.notifications.length > 500) store.data.notifications.length = 500;
  store.save();
  return rec;
}

function notice(store, text) {
  store.data.notices.unshift({ id: store.nextId('notice'), at: now().toISOString(), text, dismissed: false });
  if (store.data.notices.length > 100) store.data.notices.length = 100;
  store.save();
}

function dailyMessage(store, child) {
  const rec = S.tableRec(child, child.current);
  const ready = word(child.gender, 'מוכן', 'מוכנה', 'מוכנים');
  const ph = S.phaseOf(store, child);
  if (ph && ph.phase === 'mix') return `היי ${child.name}! היום חוזרים על הכפולות ש${word(child.gender, 'למדת', 'למדת', 'למדתם')}. ${ready} לאסוף כוכבים? ⭐`;
  if (rec && !rec.learnedAt) return `היי ${child.name}! היום לומדים את כפולות של ${child.current} 🎉 ${ready}?`;
  return `היי ${child.name}! מחכות לך שאלות בכפולות של ${child.current}. ${ready} לאסוף כוכבים? ⭐`;
}

async function childTick(store, child, p) {
  if (!child.active || !child.notifyService || !child.current || !S.isStudyDay(child, p.date)) return;
  const at = toMinutes(child.notifyTime);
  if (at == null || p.minutes < at) return;
  const st = child.notifyState && child.notifyState.date === p.date ? child.notifyState
    : (child.notifyState = { date: p.date, daily: null, dailyAttempts: 0, lastAttempt: 0, reminder: null });
  const done = S.dailyDone(store, child, p.date);
  const nowMs = now().getTime();
  if (!st.daily) {
    if (done || p.minutes >= at + NOTIFY_WINDOW_MIN) return;
    if (st.dailyAttempts >= MAX_ATTEMPTS || nowMs - st.lastAttempt < RETRY_MIN * 60000) return;
    st.dailyAttempts += 1; st.lastAttempt = nowMs;
    const r = await send(store, { childId: child.id, kind: 'daily', service: child.notifyService, title: TITLE, message: dailyMessage(store, child) });
    if (r.ok) st.daily = r.at;
    store.save();
    return;
  }
  if (child.reminderEnabled && !st.reminder && !done) {
    const after = Number(child.reminderAfterMin) || 120;
    if (nowMs - Date.parse(st.daily) >= after * 60000) {
      const r = await send(store, { childId: child.id, kind: 'reminder', service: child.notifyService, title: TITLE,
        message: `${child.name}, התרגול של היום עוד מחכה לך — רק כמה דקות ו${word(child.gender, 'סיימת', 'סיימת', 'סיימתם')} 🙂` });
      st.reminder = r.at;   // תזכורת אחת בלבד, גם אם נכשלה (נרשמה ביומן)
      store.save();
    }
  }
}

// ---------- דיווח להורה ----------

// מה בדיוק תורגל, במילים. נגזר מ-subject ומ-phase ולא מ-table לבדו:
// בתרגול שעון אין כפולה כלל ו-table הוא null, ומה שיצא מזה קודם היה
// "תרגול בכפולות של null".
function doneSubject(sum) {
  if ((sum.subject || 'tables') === 'clock') return `שעון · ${C.levelOf(sum.level).name}`;
  if (sum.phase === 'mix') return 'חזרה על כל הכפולות';
  const tables = (sum.tables || []).filter(Boolean);
  if (tables.length > 1) return `כפולות של ${tables.join(', ')}`;
  return `כפולות של ${tables[0] || sum.table}`;
}

function doneMessage(child, sum) {
  const did = word(child.gender, 'סיים', 'סיימה', 'סיימו');
  // תרגול ששלחת נאמר במפורש: אתה בחרת אותו ואת הכוכבים שלו, ואתה
  // מחכה לדיווח דווקא עליו.
  const lead = sum.kind === 'extra'
    ? `${child.name} ${did} את התרגול ששלחת — ${doneSubject(sum)}`
    : `${child.name} ${did} את התרגול היומי — ${doneSubject(sum)}`;
  let m = lead + `${sum.learned ? ' (כולל שלב הלימוד)' : ''}: ${sum.correct} מתוך ${sum.total} נכון (${sum.pct}%)`;
  if (sum.stars) m += ` · +${sum.stars} ⭐`;
  if (sum.weak.length) m += `\nטעויות: ${sum.weak.slice(0, 5).map(w => `${w.a}×${w.b}`).join(', ')}`;
  return m;
}

// שני סוגי תרגול מדווחים, ושלישי לא.
//
// `daily` ו-`extra` — כן. השני הוא התרגול שההורה עצמו שלח, כולל תרגול
// שעון, והוא זה שנושא את הכוכבים שההורה קבע. הוא חיכה לדיווח עליו ולא
// קיבל אותו.
//
// `practice` (תרגול שעון חופשי) — לא. הילד יכול לפתוח את מגרש המשחקים
// של השעון עשר פעמים בערב, ועשר התראות על אותו ילד הן הדרך הבטוחה
// ללמד להתעלם מהן.
const REPORTED_KINDS = new Set(['daily', 'extra']);

async function notifySessionDone(store, child, sum) {
  const s = store.data.settings;
  if (!REPORTED_KINDS.has(sum.kind) || !s.notifyAdminSessionDone || !s.adminNotifyService) return null;
  return send(store, {
    childId: child.id, kind: 'session-done', service: s.adminNotifyService,
    title: sum.kind === 'extra' ? 'לוח הכפל — התרגול ששלחת הושלם' : 'לוח הכפל — תרגול הושלם',
    message: doneMessage(child, sum)
  });
}

// סוף ימי הכפולה לבד: ההורה מחליט — לפתוח כפולה חדשה, או לתת לחזרה על כל הכפולות להתחיל מחר
async function notifyReady(store, child, n, pct) {
  const days = 1 + Math.max(0, Number(store.data.settings.soloDays ?? 2));
  const text = `${child.name} ${word(child.gender, 'סיים', 'סיימה', 'סיימו')} ${days} ימי תרגול בכפולות של ${n} `
    + `(${word(child.gender, 'שולט', 'שולטת', 'שולטים')} ב-${pct}% מהעובדות). אפשר לפתוח כפולה חדשה — ואם לא, מהתרגול הבא מתחילה חזרה על כל הכפולות שנלמדו.`;
  notice(store, text);
  const s = store.data.settings;
  if (!s.notifyAdminReady || !s.adminNotifyService) return null;
  return send(store, { childId: child.id, kind: 'ready', service: s.adminNotifyService, title: 'לוח הכפל — לפתוח כפולה חדשה?', message: text });
}

function daySummary(store, date) {
  const lines = [];
  for (const c of store.data.children) {
    if (!c.active || !c.current) continue;
    if (!S.isStudyDay(c, date)) { lines.push(`${c.name}: לא יום תרגול`); continue; }
    const s = store.data.sessions.find(x => x.childId === c.id && x.date === date && x.kind === 'daily' && x.status === 'completed');
    lines.push(s ? `${c.name}: ✅ ${s.phase === 'mix' ? 'חזרה על כל הכפולות' : 'כפולות של ' + s.table} · ${s.summary.pct}%` : `${c.name}: ❌ לא תרגל היום`);
  }
  return lines.length ? lines.join('\n') : '';
}

async function eveningTick(store, p) {
  const s = store.data.settings;
  const at = toMinutes(s.summaryTime || '20:30');
  if (at == null || p.minutes < at || s.lastEveningDate === p.date) return;
  s.lastEveningDate = p.date;
  store.save();
  // קנס: רק אם ההורה הגדיר, רק ביום תרגול ורק לילד שיש לו כפולה פתוחה.
  // כל תרגול שהושלם באותו יום מבטל את הקנס, גם שעון וגם אימון נוסף — הקנס
  // הוא על יום שבו הילד לא נגע באפליקציה, לא על בחירה בין המקצועות.
  const pen = Number(RW.starsConf(store).missPenalty) || 0;
  if (pen > 0) {
    for (const c of store.data.children) {
      if (!c.active || !c.current || !S.isStudyDay(c, p.date)) continue;
      if (store.data.sessions.some(x => x.childId === c.id && x.date === p.date && x.status === 'completed')) continue;
      const lost = RW.applyMissPenalty(store, c);
      if (lost && c.notifyService) {
        await send(store, { childId: c.id, kind: 'penalty', service: c.notifyService, title: TITLE,
          message: `היום לא היה תרגול, ולכן ירדו ${lost} כוכבים. מחר אפשר להרוויח אותם בחזרה 🙂` });
      }
    }
    store.save();
  }
  if (s.notifyAdminDaySummary && s.adminNotifyService) {
    const message = daySummary(store, p.date);
    if (message) await send(store, { kind: 'day-summary', service: s.adminNotifyService, title: 'לוח הכפל — סיכום היום', message });
  }
}

let running = false;
async function tick(store) {
  if (running) return;
  running = true;
  try {
    const p = localParts();
    S.closeStale(store, p.date);
    try { await eveningTick(store, p); } catch (e) { console.error('evening', e.message); }
    for (const child of store.data.children) {
      try { await childTick(store, child, p); } catch (e) { console.error('notify tick', child.id, e.message); }
    }
  } finally { running = false; }
}

function start(store) {
  setTimeout(() => tick(store).catch(e => console.error(e)), 5000);
  return setInterval(() => tick(store).catch(e => console.error(e)), 30000);
}

module.exports = { start, tick, send, notice, setPanelUrl, getPanelUrl, dailyMessage, notifySessionDone, notifyReady, doneMessage, doneSubject,
  daySummary, doneMessage, eveningTick, TITLE };
