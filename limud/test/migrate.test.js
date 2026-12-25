'use strict';
// העברת שתי האפליקציות למאגר אחד.
//
// הנתונים כאן **מומצאים**. המאגרים האמיתיים מכילים שמות ילדים ומזהי
// משתמשי HA, והם אינם נכנסים לריפו בשום שלב. ההרצה על הנתונים
// האמיתיים נעשית דרך ingress, והשוואת לפני/אחרי היא חלק מההעברה
// עצמה (compare) ולא מהמבחנים.
const test = require('node:test');
const assert = require('node:assert');
const { merge } = require('../server/migrate.js');

const kefel = () => ({
  version: 1, seq: { child: 1 }, users: { u1: { name: 'הורה' } },
  settings: { adminNotifyService: 'notify.a', adminUserIds: ['x'], questions: 10,
    rewards: [{ id: 1, name: 'גלידה', cost: 60 }] },
  children: [{ id: 1, name: 'ילד א', haUserId: 'ha-a', stars: 21, starsEarned: 621,
    tables: [{ n: 2 }], current: 2, clockLevel: 3, introSeen: true }],
  sessions: [{ id: 1, childId: 1 }, { id: 2, childId: 1 }],
  facts: { 1: { '2x3': { correct: 4 } } },
  notifications: [{ id: 1, childId: 1 }, { id: 2, childId: null }],
  notices: [{ id: 1, text: 'שלום' }],
  redemptions: [{ id: 1, childId: 1, rewardId: 1 }],
});

const wordsteps = () => ({
  version: 1, seq: { child: 2 }, users: { u2: { name: 'הורה' } },
  settings: { adminNotifyService: 'notify.b', adminUserIds: ['y'], prepTime: '19:00',
    rewards: [{ id: 1, name: 'סרט', cost: 120 }] },
  children: [
    { id: 1, name: 'ילדה ב', haUserId: 'ha-b', stars: 233, starsEarned: 631, level: 'intermediate', age: 10 },
    { id: 2, name: 'ילדה ג', haUserId: 'ha-c', stars: 118, starsEarned: 586, level: 'intermediate' }],
  words: [{ id: 1, en: 'cat' }],
  lessons: [{ id: 7, childId: 1 }, { id: 8, childId: 2 }],
  answers: [{ id: 1, childId: 1, lessonId: 7 }],
  progress: { 1: { 1: { box: 3 } }, 2: {} },
  notifications: [{ id: 1, childId: 1 }, { id: 2, childId: 2 }],
  adminNotices: [{ id: 1, childId: 1, text: 'הי' }],
  redemptions: [{ id: 1, childId: 2, rewardId: 1 }],
  quizzes: [{ id: 1, childId: 1 }],
});

test('המזהים המתנגשים ממופים מחדש', () => {
  // שני הילדים הם id=1 במאגרים שלהם. זו הסיבה שההעברה הזו קיימת.
  const { data, map } = merge({ kefel: kefel(), wordsteps: wordsteps() });
  assert.deepStrictEqual(data.children.map(c => c.id), [1, 2, 3]);
  assert.strictEqual(map.kefel[1], 1);
  assert.strictEqual(map.wordsteps[1], 2, 'אותו id=1 קיבל מזהה אחר');
  assert.strictEqual(map.wordsteps[2], 3);
});

test('כל הפניה להיסטוריה עוברת עם הילד', () => {
  const { data } = merge({ kefel: kefel(), wordsteps: wordsteps() });
  assert.deepStrictEqual(data.sessions.map(s => s.childId), [1, 1]);
  assert.deepStrictEqual(data.lessons.map(l => l.childId), [2, 3]);
  assert.strictEqual(data.answers[0].childId, 2);
  assert.strictEqual(data.answers[0].lessonId, 7, 'מזהה שיעור ממקור יחיד אינו משתנה');
  assert.strictEqual(data.quizzes[0].childId, 2);
});

test('אובייקטים ממופתחים לפי ילד מקבלים מפתח חדש', () => {
  const { data } = merge({ kefel: kefel(), wordsteps: wordsteps() });
  assert.deepStrictEqual(Object.keys(data.facts), ['1']);
  assert.deepStrictEqual(Object.keys(data.progress).sort(), ['2', '3']);
  assert.strictEqual(data.progress[2][1].box, 3, 'התוכן עצמו נשמר');
});

test('שום כוכב אינו הולך לאיבוד', () => {
  const { data, report } = merge({ kefel: kefel(), wordsteps: wordsteps() });
  assert.ok(report.ok, 'ההשוואה חייבת לעבור');
  assert.deepStrictEqual(data.children.map(c => c.stars), [21, 233, 118]);
  assert.deepStrictEqual(data.children.map(c => c.starsEarned), [621, 631, 586]);
});

test('אוספים שקיימים בשתיהן ממוזגים בלי דריסה', () => {
  // שתי האפליקציות מתחילות למנות התראות מ-1. בלי מספור מחדש,
  // ההתראות של אחת היו דורסות את של השנייה.
  const { data } = merge({ kefel: kefel(), wordsteps: wordsteps() });
  assert.strictEqual(data.notifications.length, 4, '2 + 2');
  assert.deepStrictEqual(data.notifications.map(n => n.id), [1, 2, 3, 4]);
  assert.strictEqual(data.notices.length, 2, 'notices + adminNotices');
  assert.strictEqual(data.redemptions.length, 2);
  // ומאיפה כל רשומה הגיעה נשמר, כדי שאפשר יהיה להתחקות
  assert.deepStrictEqual(data.notifications.map(n => n.from.app),
    ['kefel', 'kefel', 'wordsteps', 'wordsteps']);
});

test('המונים גבוהים מכל מזהה שבשימוש', () => {
  // מונה נמוך מדי היה גורם לרשומה חדשה לדרוס רשומה קיימת.
  const { data } = merge({ kefel: kefel(), wordsteps: wordsteps() });
  for (const [k, v] of Object.entries(data)) {
    if (!Array.isArray(v) || k === 'children') continue;
    const max = v.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
    assert.ok(data.seq[k] >= max, k + ': seq ' + data.seq[k] + ' < ' + max);
  }
  assert.strictEqual(data.seq.child, 3);
});

test('לכל ילד קטלוג פרסים משלו', () => {
  // בחירת קובי: הסקאלות שונות מדי (21 מול 233) לקטלוג משותף.
  const { data } = merge({ kefel: kefel(), wordsteps: wordsteps() });
  assert.strictEqual(data.children[0].rewards[0].name, 'גלידה');
  assert.strictEqual(data.children[1].rewards[0].name, 'סרט');
  data.children[0].rewards[0].cost = 999;
  assert.strictEqual(data.children[1].rewards[0].cost, 120, 'קטלוגים נפרדים, לא אותו אובייקט');
  assert.ok(!('rewards' in data.settings), 'הקטלוג ירד מההגדרות הגלובליות');
});

test('שדות המודולים יורדים תחת m, והמשותפים נשארים למעלה', () => {
  const { data } = merge({ kefel: kefel(), wordsteps: wordsteps() });
  const [a, b] = data.children;
  assert.strictEqual(a.m.math.current, 2);
  assert.strictEqual(a.m.clock.clockLevel, 3, 'נתוני השעון עוברים גם כשהמודול כבוי');
  assert.strictEqual(b.m.english.level, 'intermediate');
  assert.strictEqual(a.name, 'ילד א', 'שם נשאר שטוח');
  assert.strictEqual(a.stars, 21);
  assert.ok(!('tables' in a), 'שדה מודול אינו נשאר גם למעלה');
});

test('המודולים נקבעים לפי מקור הילד', () => {
  const { data } = merge({ kefel: kefel(), wordsteps: wordsteps() });
  assert.deepStrictEqual(data.children[0].modules, ['math'], 'השעון כבוי ואינו ברשימה');
  assert.deepStrictEqual(data.children[1].modules, ['english']);
});

test('שדה לא מוכר נשמר ולא נעלם', () => {
  // עדיף שדה במקום לא אידיאלי מאשר שדה שנשמט בשקט.
  const k = kefel();
  k.children[0].משהוחדש = 42;
  const { data } = merge({ kefel: k, wordsteps: wordsteps() });
  assert.strictEqual(data.children[0].m.math.extra['משהוחדש'], 42);
});

test('הגדרות המודולים נשמרות בנפרד', () => {
  const { data } = merge({ kefel: kefel(), wordsteps: wordsteps() });
  assert.strictEqual(data.settings.modules.math.questions, 10);
  assert.strictEqual(data.settings.modules.english.prepTime, '19:00');
  assert.deepStrictEqual(data.settings.adminUserIds, ['x', 'y'], 'מנהלים מאוחדים');
});

test('רשומה יתומה עוצרת את ההעברה', () => {
  // רשומה שמצביעה על ילד שאינו קיים היא היסטוריה אבודה. עדיף
  // להיכשל ברעש מאשר להעביר מאגר חסר ולגלות אחר כך.
  const k = kefel();
  k.sessions.push({ id: 3, childId: 99 });
  assert.throws(() => merge({ kefel: k, wordsteps: wordsteps() }), /childId=99/);
});

test('ילד שקיים בשתי האפליקציות — הכוכבים נסכמים', () => {
  // לא קורה היום (אין חפיפת משתמשי HA), אבל אם יקרה, לא לדרוס.
  const w = wordsteps();
  w.children[0].haUserId = 'ha-a';
  const { data, report } = merge({ kefel: kefel(), wordsteps: w });
  assert.strictEqual(data.children.length, 2, 'אותו משתמש = ילד אחד');
  assert.strictEqual(data.children[0].stars, 21 + 233);
  assert.deepStrictEqual(data.children[0].modules, ['math', 'english']);
  assert.strictEqual(data.children[0].from.length, 2);
  assert.ok(report.rows.some(r => r.merged), 'המקרה מדווח ולא נבלע');
});

test('מאגר יחיד עובר גם הוא', () => {
  const { data, report } = merge({ kefel: kefel() });
  assert.ok(report.ok);
  assert.strictEqual(data.children.length, 1);
});
