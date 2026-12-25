'use strict';
// כיבוי מודול השעון (0.12.0, 25/12/2026).
//
// המבחנים כאן שומרים על שני דברים נפרדים, והשני חשוב מהראשון:
// שהכיבוי באמת חוסם, ושהוא **לא מוחק כלום**. קובי ביקש במפורש
// שהכוכבים שהילדים צברו יישארו.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('ברירת המחדל כבויה', () => {
  assert.match(read('server/store.js'), /clockOn:\s*false/, 'clockOn: false בהגדרות');
});

test('הבדיקה היא === true ולא !== false', () => {
  // ההבדל אינו סגנוני: מאגר שנשמר לפני הגרסה הזו אין בו השדה כלל,
  // ו-!== false היה מדליק אצלו את השעון בחזרה.
  assert.match(read('server/main.js'), /clockOn\s*=\s*\(\)\s*=>\s*store\.data\.settings\.clockOn === true/);
});

test('כל נקודות הכניסה בשרת חסומות', () => {
  const s = read('server/main.js');
  // פתיחת תרגול, שליחת תרגול נוסף, ושינוי רמה
  // סופרים את !clockOn() ולא תבנית if שלמה: אחד השומרים כתוב
  // if (isClock && !clockOn()), ותבנית צרה מדי הייתה מפספסת אותו.
  const guards = s.match(/!clockOn\(\)/g) || [];
  assert.ok(guards.length >= 3, 'צפויים לפחות 3 שומרים, נמצאו ' + guards.length);
  assert.match(s, /mode === 'clock'/, 'חסימת mode: clock');
  assert.match(s, /\(child\.extra \|\| \{\}\)\.type === 'clock'/, 'חסימת תרגול נוסף ממתין');
});

test('החסימה בשרת ולא רק במסך', () => {
  // מסך פתוח בטאב ישן עדיין יודע לשלוח את הבקשה. אם רק הסתרנו
  // כפתורים, הילד היה מגיע לשאלות דרך היסטוריית הדפדפן.
  const s = read('server/main.js');
  const i = s.indexOf("'/api/child/session/start'");
  assert.ok(i > 0, 'המסלול קיים');
  assert.ok(s.slice(i, i + 600).includes('clockOn()'), 'השומר יושב במסלול עצמו');
});

test('המסך מסתיר את הלשונית ואת המסלול', () => {
  const c = read('public/child.js');
  assert.match(c, /KF\.me\.meta\.clockOn \? h\('a'.*#\/clock/s, 'הלשונית מותנית');
  assert.match(c, /KF\.route\('\/clock',\s*\(\)\s*=>\s*\(KF\.me\.meta\.clockOn/, 'המסלול מותנה');
});

test('תרגול שעון ממתין אינו מוצג לילד', () => {
  // אחרת הוא יושב במסך הבית ככפתור שתמיד נכשל, ואין דרך להיפטר ממנו.
  assert.match(read('public/child.js'),
    /showExtra = d\.extra && \(d\.extra\.type !== 'clock' \|\| KF\.me\.meta\.clockOn\)/);
});

test('יש מתג שמחזיר הכול', () => {
  const a = read('public/admin.js');
  assert.match(a, /clockOn: chk\(s\.clockOn === true\)/, 'המתג קורא את הערך');
  assert.match(a, /clockOn: I\.clockOn\.checked/, 'והמתג נשמר');
  assert.match(read('server/main.js'), /if \('clockOn' in body\) s\.clockOn = !!body\.clockOn;/);
});

test('שום נתון של ילד אינו נמחק', () => {
  // הדבר היחיד שקובי ביקש לשמר במפורש. אם מישהו יוסיף אי פעם ניקוי
  // ב-clockOn, המבחן הזה ייפול.
  const s = read('server/main.js') + read('server/store.js');
  for (const bad of [/clockLevel\s*=\s*0\s*;?\s*\/\/.*כיב/, /delete\s+c\.clockLevel/, /stars\s*=\s*0/]) {
    assert.ok(!bad.test(s), 'נמצא ניקוי נתונים: ' + bad);
  }
  // וההגדרה עצמה מתועדת כשומרת
  assert.match(read('server/store.js'), /הנתונים נשמרים/);
});
