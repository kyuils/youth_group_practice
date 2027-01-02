(function(root) {
  'use strict';
  // 전체 현황·우리 반 현황의 집계. 두 화면이 같은 함수를 써서 같은 숫자가 나오게 한다.
  //
  // 기준
  // - 출석 = 2부 + 3부 + 4부 + 타교회. 타교회 인원은 따로도 보여 준다.
  // - 반은 「기록 당시의 반」. 그 주 기록이 없는 학생만 지금 반의 미입력으로 센다.
  // - 졸업·이동 학생은 기록이 있는 주에만 나온다. 새가족은 등록일 전 주일에는 세지 않는다.
  //
  // students/former: { id, name, grade, cls, joined }   rows: { date, studentId, status, memo, cls, name }
  const SERVICES = ['2부', '3부', '4부'];
  const PRESENT = SERVICES.concat('타교회');
  const STATUSES = PRESENT.concat('결석');
  const COLUMNS = STATUSES.concat('미입력');
  const GRADES = ['중1', '중2', '중3', '고1', '고2', '고3'];
  const NO_GRADE = '학년 없음';

  const ko = (a, b) => String(a).localeCompare(String(b), 'ko');
  const isPresent = (st) => PRESENT.indexOf(st) >= 0;
  const valid = (r) => STATUSES.indexOf(r.status) >= 0;
  const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
  const byId = (list) => { const m = {}; (list || []).forEach((s) => { m[String(s.id)] = s; }); return m; };
  const dateLabel = (d) => Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10));

  function shiftDays(ymd, n) {
    return new Date(Date.parse(ymd + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  }

  // 고른 주일의 학생 전체와 그날 상태.
  function buildWeekRoster({ students, former, rows, date }) {
    const now = byId(students), past = byId(former), out = [], done = {};
    (rows || []).forEach((r) => { if (r.date === date && valid(r)) done[String(r.studentId)] = r; });
    Object.keys(done).forEach((id) => {
      const r = done[id], s = now[id] || past[id] || {};
      out.push({ id, name: s.name || r.name || id, grade: s.grade || NO_GRADE, cls: r.cls || s.cls || '반배정 전', status: r.status, memo: r.memo || '', joined: s.joined || '', state: s.state || '' });
    });
    (students || []).forEach((s) => {
      if (done[String(s.id)] || (s.joined && s.joined > date)) return;
      out.push({ id: String(s.id), name: s.name, grade: s.grade || NO_GRADE, cls: s.cls, status: '미입력', memo: '', joined: s.joined || '', state: s.state || '' });
    });
    return out.sort((a, b) => rankClass(a.cls) - rankClass(b.cls) || ko(a.cls, b.cls) || ko(a.name, b.name));
  }

  function rankClass(c) { return c === '새가족' ? 1 : c === '반배정 전' ? 2 : 0; }
  function rankGrade(g) { const i = GRADES.indexOf(g); return i < 0 ? 0 : i - GRADES.length; }

  function summarize(list) {
    const c = { enrolled: list.length, present: 0 };
    COLUMNS.forEach((k) => { c[k] = 0; });
    list.forEach((s) => { c[s.status]++; if (isPresent(s.status)) c.present++; });
    c.pct = pct(c.present, c.enrolled);
    return c;
  }

  // key: 'cls' 또는 'grade'
  function groupSummary(list, key) {
    const m = {};
    list.forEach((s) => { (m[s[key]] = m[s[key]] || []).push(s); });
    return Object.keys(m).map((name) => Object.assign({ name }, summarize(m[name])))
      .sort((a, b) => rankGrade(a.name) - rankGrade(b.name) || rankClass(a.name) - rankClass(b.name) || ko(a.name, b.name));
  }

  // period: '12'(고른 주일까지 기록이 있는 최근 12주) 또는 '2026' 같은 연도.
  function buildTrend({ rows, period, date, cls }) {
    const m = {}, seen = {};
    const all = Array.from(new Set((rows || []).filter(valid).map((r) => r.date))).sort();
    const dates = period === '12' ? all.filter((d) => d <= date).slice(-12) : all.filter((d) => d.slice(0, 4) === period);
    dates.forEach((d) => { m[d] = { date: d, label: dateLabel(d), total: 0 }; PRESENT.forEach((k) => { m[d][k] = 0; }); });
    (rows || []).forEach((r) => { seen[r.date + '|' + r.studentId] = r; });
    Object.keys(seen).forEach((k) => {
      const r = seen[k];
      if (!m[r.date] || !isPresent(r.status) || (cls && r.cls !== cls)) return;
      m[r.date][r.status]++; m[r.date].total++;
    });
    return dates.map((d) => m[d]);
  }

  function rowsByStudent(rows) {
    const by = {};
    (rows || []).forEach((r) => { if (valid(r)) (by[String(r.studentId)] = by[String(r.studentId)] || {})[r.date] = r; });
    return by;
  }

  // 고른 주일까지, 기록이 있는 주일 기준으로 끊이지 않고 결석한 학생. 오래된 순서.
  function buildStreaks({ list, rows, date, min }) {
    const by = rowsByStudent(rows);
    return list.map((s) => {
      const m = by[s.id] || {}, ds = Object.keys(m).filter((d) => d <= date).sort().reverse();
      let n = 0;
      while (n < ds.length && m[ds[n]].status === '결석') n++;
      return Object.assign({}, s, { weeks: n, memo: n ? m[ds[0]].memo || '' : '' });
    }).filter((s) => s.weeks >= (min || 2)).sort((a, b) => b.weeks - a.weeks || ko(a.name, b.name));
  }

  // 결석 명단을 세 묶음으로. 명단에 「장결」로 적힌 학생은 따로 묶어, 새로 빠지기 시작한 학생이 가려지지 않게 한다.
  // going: 2주 이상 이어진 결석. 얼마 안 된 학생부터. once: 이번 주만 결석. long: 장결(이번 주 결석이거나 2주 이상 이어진 학생).
  function absentGroups({ list, rows, date }) {
    const weeks = {}, tie = (a, b) => ko(a.name, b.name);
    buildStreaks({ list, rows, date }).forEach((s) => { weeks[s.id] = s; });
    const all = list.filter((s) => s.status === '결석' || weeks[s.id]).map((s) => weeks[s.id] || Object.assign({}, s, { weeks: 1 }));
    const long = all.filter((s) => s.state === '장결').sort(tie), rest = all.filter((s) => s.state !== '장결');
    return { going: rest.filter((s) => s.weeks >= 2).sort((a, b) => a.weeks - b.weeks || tie(a, b)), once: rest.filter((s) => s.weeks < 2).sort(tie), long };
  }

  // 단체방에 붙일 글. 학생 이름은 넣지 않는다.
  function weekText({ list, title, day }) {
    const s = summarize(list), cls = groupSummary(list, 'cls'), miss = cls.filter((c) => c['미입력'] > 0);
    const long = list.filter((x) => x.status === '결석' && x.state === '장결').length;
    const name = (c) => (rankClass(c.name) ? c.name : c.name + ' 반');
    return [
      title + ' ' + day + ' 주일 출석', '',
      '출석 ' + s.present + '명 (전체 ' + s.enrolled + '명 중 ' + s.pct + '%)',
      PRESENT.map((k) => k + ' ' + s[k] + '명').join(', '),
      '결석 ' + s['결석'] + '명' + (long ? ' (장기결석 ' + long + '명 포함)' : ''),
      s['미입력'] ? '아직 입력 안 됨 ' + s['미입력'] + '명 (' + miss.map(name).join(', ') + ')' : '',
    ].filter((x, i) => x || i === 1).concat(cls.length > 1 ? ['', '[반별 출석]'].concat(cls.map((c) => name(c) + ' ' + c.present + '/' + c.enrolled)) : []).join('\n');
  }

  // 그달 생일. birth: 'MM-DD'
  function birthdays(students, month) {
    return (students || []).filter((s) => s.birth && Number(s.birth.slice(0, 2)) === month).sort((a, b) => (a.birth < b.birth ? -1 : a.birth > b.birth ? 1 : ko(a.name, b.name)));
  }

  // 학생별 12주 출석표. 칸 값: 예배 이름, '미입력', ''(등록 전, 아직 오지 않은 주일)
  // start(출석부를 시작한 주일)보다 앞은 그리지 않는다. 첫 12주 동안은 시작한 주일부터 오른쪽으로 채워 간다.
  function buildGrid({ list, rows, date, weeks, start }) {
    const by = rowsByStudent(rows), dates = [], n = weeks || 12;
    const back = shiftDays(date, -7 * (n - 1)), first = start && start > back ? start : back;
    for (let i = 0; i < n; i++) dates.push(shiftDays(first, 7 * i));
    return {
      dates,
      lines: list.map((s) => Object.assign({}, s, {
        cells: dates.map((d) => { if (d > date) return ''; const r = (by[s.id] || {})[d]; return r ? r.status : (s.joined && s.joined > d ? '' : '미입력'); }),
      })),
    };
  }

  // 그해 학생별 출석률 = 출석한 주 / 그 학생의 기록이 있는 주.
  function buildRates({ list, rows, year }) {
    const by = rowsByStudent(rows);
    return list.map((s) => {
      const ds = Object.keys(by[s.id] || {}).filter((d) => d.slice(0, 4) === String(year));
      const present = ds.filter((d) => isPresent(by[s.id][d].status)).length;
      return Object.assign({}, s, { present, total: ds.length, pct: pct(present, ds.length) });
    });
  }

  const api = { SERVICES, PRESENT, STATUSES, COLUMNS, GRADES, buildWeekRoster, summarize, groupSummary, buildTrend, buildStreaks, absentGroups, weekText, birthdays, buildGrid, buildRates, shiftDays, dateLabel, isPresent };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AdminStatsUtils = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
