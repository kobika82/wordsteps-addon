'use strict';
// העברת שתי האפליקציות הקיימות למאגר אחד.
//
// קובי ביקש שני דברים במפורש: **לא לאבד כוכבים, ולא לאבד היסטוריה.**
// כל ההחלטות כאן נגזרות מהם, ולכן הקובץ הזה פונקציה טהורה בלי גישה
// לדיסק ובלי רשת — אפשר להריץ אותו על הנתונים האמיתיים שוב ושוב
// ולהשוות, בלי לגעת בכלום.
//
// **מזהי הילדים מתנגשים.** לכל אפליקציה מונה משלה שמתחיל ב-1, ולכן
// אותו מזהה מצביע על ילד אחר בכל אחת מהן — וכל ההיסטוריה תלויה בו.
// זו הסיבה המרכזית לקיומו של הקובץ: מיפוי מחדש שמלווה כל הפניה.

// שדות שמשמעותם זהה בשתי האפליקציות ונשארים שטוחים על הילד.
const COMMON = ['id', 'name', 'gender', 'haUserId', 'active', 'createdAt',
  'notifyTime', 'days', 'notifyService', 'reminderEnabled', 'reminderAfterMin',
  'notifyState', 'stars', 'starsEarned', 'goalRewardId'];

// שדות שהם של מודול מסוים ויורדים ל-child.m.<מודול>. מה שלא ברשימה
// ולא ב-COMMON נשמר תחת m.<מודול> גם כן — עדיף לשמור שדה לא מוכר
// מאשר להשמיט אותו בשקט.
const MODULE_FIELDS = {
  math: ['tables', 'current', 'introSeen', 'retroBonus'],
  clock: ['clockLevel'],
  english: ['age', 'level', 'newPerDay', 'reviewPerDay', 'topics', 'exerciseTypes',
    'dayTimes', 'starsIntroSentAt', 'starsIntroSeen', 'missPenalty'],
};

const SOURCES = {
  kefel: {
    modules: ['math'],                       // השעון כבוי, ולכן אינו נכנס לרשימה
    extraModules: ['clock'],                 // אבל הנתונים שלו עוברים
    childKeyed: { facts: 'facts' },          // אובייקטים ממופתחים לפי מזהה ילד
    own: ['sessions'],                       // אוספים שאין להם מקביל, המזהים נשמרים
    shared: ['notifications', 'redemptions'], // קיימים בשתיהן — מזהים ממוספרים מחדש
    notices: 'notices',
    settingsKey: 'math',
  },
  wordsteps: {
    modules: ['english'],
    extraModules: [],
    childKeyed: { progress: 'progress' },
    own: ['words', 'lessons', 'answers', 'quizzes'],
    shared: ['notifications', 'redemptions'],
    notices: 'adminNotices',
    settingsKey: 'english',
  },
};

const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

/**
 * ממזג את שני המאגרים לאחד.
 * @param {{kefel?: object, wordsteps?: object}} src המאגרים כפי שיוצאו
 * @returns {{data: object, map: object, report: object}}
 */
function merge(src) {
  const data = {
    version: 1,
    seq: {},
    settings: { adminNotifyService: '', adminUserIds: [], modules: {} },
    users: {},
    children: [],
    notifications: [],
    notices: [],
    redemptions: [],
    migratedAt: new Date().toISOString(),
  };
  const map = {};                 // map[app][oldId] = newId
  const byUser = new Map();       // haUserId → הילד המאוחד

  for (const [app, S] of Object.entries(SOURCES)) {
    const d = src[app];
    if (!d) continue;
    map[app] = {};
    Object.assign(data.users, clone(d.users) || {});

    // --- הגדרות: המשותף למעלה, המודולי תחת modules.<שם> ---
    const st = clone(d.settings) || {};
    if (st.adminNotifyService && !data.settings.adminNotifyService) {
      data.settings.adminNotifyService = st.adminNotifyService;
    }
    for (const u of st.adminUserIds || []) {
      if (!data.settings.adminUserIds.includes(u)) data.settings.adminUserIds.push(u);
    }
    const catalog = clone(st.rewards) || [];
    delete st.rewards;            // הפרסים יורדים לילדים — קטלוג לכל ילד
    delete st.adminUserIds;
    delete st.adminNotifyService;
    data.settings.modules[S.settingsKey] = st;
    if (d.aiReviewState) data.settings.modules[S.settingsKey].aiReviewState = clone(d.aiReviewState);

    // --- ילדים ---
    for (const old of d.children || []) {
      let c = old.haUserId ? byUser.get(old.haUserId) : null;
      if (c) {
        // אותו ילד בשתי האפליקציות. לא קורה היום (אין חפיפה), אבל אם
        // יקרה — הכוכבים **נסכמים** ולא נדרסים, וזה מדווח ב-report.
        c.stars = (c.stars || 0) + (old.stars || 0);
        c.starsEarned = (c.starsEarned || 0) + (old.starsEarned || 0);
      } else {
        c = { modules: [], rewards: clone(catalog), m: {}, from: [] };
        for (const k of COMMON) if (k in old) c[k] = clone(old[k]);
        c.id = data.children.length + 1;
        data.children.push(c);
        if (old.haUserId) byUser.set(old.haUserId, c);
      }
      map[app][old.id] = c.id;
      c.from.push({ app, id: old.id });
      for (const mod of S.modules) if (!c.modules.includes(mod)) c.modules.push(mod);

      // שדות המודולים. מה שלא מוכר נשמר תחת המודול הראשון של המקור —
      // עדיף שדה במקום לא אידיאלי מאשר שדה שנעלם.
      const owned = new Set(COMMON);
      for (const mod of [...S.modules, ...S.extraModules]) {
        c.m[mod] = c.m[mod] || {};
        for (const k of MODULE_FIELDS[mod] || []) {
          if (k in old) { c.m[mod][k] = clone(old[k]); owned.add(k); }
        }
      }
      const rest = Object.keys(old).filter(k => !owned.has(k));
      if (rest.length) {
        const home = S.modules[0];
        c.m[home].extra = c.m[home].extra || {};
        for (const k of rest) c.m[home].extra[k] = clone(old[k]);
      }
    }

    // --- אוספים שהמזהים שלהם נשמרים ---
    for (const name of S.own) {
      data[name] = data[name] || [];
      for (const row of d[name] || []) data[name].push(remapChild(clone(row), map[app]));
    }

    // --- אובייקטים ממופתחים לפי ילד ---
    for (const [name] of Object.entries(S.childKeyed)) {
      data[name] = data[name] || {};
      for (const [oldId, val] of Object.entries(d[name] || {})) {
        const n = map[app][Number(oldId)];
        if (n != null) data[name][n] = clone(val);
      }
    }

    // --- אוספים שקיימים בשתיהן: המזהים ממוספרים מחדש ---
    for (const name of S.shared) {
      for (const row of d[name] || []) {
        const r = remapChild(clone(row), map[app]);
        r.id = data[name].length + 1;
        r.from = { app, id: row.id };
        data[name].push(r);
      }
    }
    for (const row of d[S.notices] || []) {
      const r = remapChild(clone(row), map[app]);
      r.id = data.notices.length + 1;
      r.from = { app, id: row.id };
      data.notices.push(r);
    }
  }

  // --- המונים: המרבי שבשימוש, כדי ששום מזהה חדש לא ידרוס קיים ---
  data.seq = { child: data.children.length };
  for (const [k, v] of Object.entries(data)) {
    if (!Array.isArray(v) || k === 'children') continue;
    data.seq[k] = v.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
  }

  return { data, map, report: compare(src, data, map) };
}

// מחליף childId לפי המיפוי. זורק אם יש הפניה לילד שלא מופה —
// רשומה יתומה היא היסטוריה אבודה, וצריך לדעת עליה ולא לבלוע אותה.
function remapChild(row, m) {
  if (row && row.childId != null) {
    const n = m[row.childId];
    if (n == null) throw new Error('הפניה לילד שאינו קיים: childId=' + row.childId);
    row.childId = n;
  }
  return row;
}

/**
 * משווה לפני ואחרי. זו הבדיקה שקובי ביקש: שאיש לא איבד כוכבים
 * ושההיסטוריה שלמה. מחזיר ok:false אם משהו לא תואם.
 */
function compare(src, data, map) {
  const rows = [];
  let ok = true;
  const count = (arr, childId) => (arr || []).filter(r => r.childId === childId).length;

  for (const [app, S] of Object.entries(SOURCES)) {
    const d = src[app];
    if (!d) continue;
    for (const old of d.children || []) {
      const id = map[app][old.id];
      const c = data.children.find(x => x.id === id);
      const before = {
        stars: old.stars || 0, starsEarned: old.starsEarned || 0,
        ...Object.fromEntries([...S.own, ...S.shared].map(n => [n, count(d[n], old.id)])),
      };
      const after = {
        stars: c.stars || 0, starsEarned: c.starsEarned || 0,
        ...Object.fromEntries([...S.own, ...S.shared].map(n => [n, count(data[n], id)])),
      };
      // ילד שקיים בשתי האפליקציות: הכוכבים נסכמים, ולכן ההשוואה
      // הישירה אינה תקפה לו. אין כזה היום, והמקרה מסומן ולא נבלע.
      const merged = c.from.length > 1;
      const same = Object.keys(before).every(k => (merged && k.startsWith('stars')) || before[k] === after[k]);
      if (!same) ok = false;
      rows.push({ app, name: old.name, oldId: old.id, newId: id, merged, same, before, after });
    }
    // אובייקטים ממופתחים לפי ילד
    for (const name of Object.keys(S.childKeyed)) {
      const b = Object.keys(d[name] || {}).length;
      const a = (d.children || []).filter(ch => data[name][map[app][ch.id]] !== undefined).length;
      if (b !== a) { ok = false; rows.push({ app, name, same: false, before: { keys: b }, after: { keys: a } }); }
    }
  }
  return { ok, rows };
}

module.exports = { merge, compare, COMMON, MODULE_FIELDS, SOURCES };
