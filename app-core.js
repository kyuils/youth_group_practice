(function(root) {
  'use strict';
  // 화면과 떼어 놓고 시험할 수 있는 부분: 날짜, 전화번호, 다음 학생, 저장 차례.

  // ── 날짜 ── 폰의 시간대와 상관없이 한국 날짜로 계산한다.
  function today(now) { return new Date(now + 9 * 3600000).toISOString().slice(0, 10); }
  function shiftDays(ymd, n) { return new Date(Date.parse(ymd + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
  function sundayOf(ymd) { return shiftDays(ymd, -new Date(ymd + 'T00:00:00Z').getUTCDay()); }
  function recentSunday(now) { return sundayOf(today(now)); }
  function monthDay(ymd) { return ymd ? Number(ymd.slice(5, 7)) + '월 ' + Number(ymd.slice(8, 10)) + '일' : ''; }
  // 20110305, 2011.3.5 처럼 적어도 2011-03-05로. 알아볼 수 없으면 적은 그대로 둔다.
  function tidyBirth(s) {
    const t = String(s || '').trim();
    const m = t.match(/^(\d{4})(\d{2})(\d{2})$/) || t.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?$/);
    return m ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : t;
  }

  // ── 전화번호 ── 「010-0000-0000(모) / 010-0000-0000(부)」 → [{ num, text, tag, start, end, side }]
  // side: 표시가 번호의 앞(head)에 있는지 뒤(tail)에 있는지. 어느 번호의 표시인지 분명하지 않으면 tag 와 side 를 비운다.
  const WHO = '(?:아버지|어머니|아빠|엄마|부친|모친|부|모)';
  function parsePhones(value) {
    const s = String(value || '');
    const re = /(^|[^\d])((?:\+82[\s.-]?\d{1,2}|0\d{1,2}|10)[\s.-]?\d{3,4}[\s.-]?\d{4})(?!\d)/g;
    const out = [];
    let m;
    while ((m = re.exec(s))) {
      const start = m.index + m[1].length, end = start + m[2].length;
      let num = m[2].replace(/[^\d+]/g, '');
      if (/^10\d{8}$/.test(num)) num = '0' + num; // 시트에서 앞자리 0이 빠진 번호
      out.push({ num, text: num.replace(/^(01\d|02|0\d{2})(\d{3,4})(\d{4})$/, '$1-$2-$3'), tag: '', side: '', start, end });
      re.lastIndex = end;
    }
    const isWho = (t) => new RegExp('^' + WHO + '$').test(t);
    // 첫 번호 앞이 괄호로 끝나면 「(모)번호 (부)번호」처럼 괄호를 앞에 적는 글이다.
    const stuck = /^[^\S\r\n]+\([^()\n]*\)$/; // 「번호 (부)번호」: 뒤 번호에 바로 붙은 괄호는 뒤 번호의 것
    const lead = out.length && /\([^()\n]*\)[\s:-]*$/.test(s.slice(0, out[0].start));
    out.forEach((p, k) => {
      const prev = k ? out[k - 1].end : 0, next = k + 1 < out.length ? out[k + 1].start : s.length;
      let a = s.slice(prev, p.start), b = s.slice(p.end, next);
      p.cutA = /[/,\n]/.test(a) || !k; p.cutB = /[/,\n]/.test(b) || k + 1 === out.length; // 옆 번호와 나뉘어 있는가
      if (k && stuck.test(a)) p.cutA = true;
      else if (k && (!lead || p.cutA)) { const q = a.match(/^[^\S\r\n]*\([^()\n]*\)/); if (q) { a = a.slice(q[0].length); p.cutA = true; } } // 앞 번호에 붙은 괄호는 앞 번호의 것
      const paren = (lead && !p.cutB) || (k + 1 < out.length && stuck.test(b)) ? '' : (b.match(/^[^\S\r\n]*\(\s*([가-힣]{1,6})/) || [])[1];
      p.head = (a.split(/[/,\n]/).pop().match(/([가-힣]{1,6})[\s:()-]*$/) || [])[1] || '';
      p.tail = paren || (b.split(/[/,\n]/)[0].match(/^[\s:-]*([가-힣]{1,6})/) || [])[1] || '';
      p.paren = !!paren;
    });
    // 나누는 표시 없이 이어 적은 글은, 처음이나 끝에 표시가 한쪽만 있을 때에만 방향을 안다.
    const last = out[out.length - 1], way = !last ? '' : isWho(out[0].head) && !last.tail ? 'head' : !out[0].head && isWho(last.tail) ? 'tail' : '';
    out.forEach((p) => {
      const h = p.head && (p.cutA || way === 'head'), t = p.tail && (p.paren || p.cutB || way === 'tail');
      if (p.paren && !(h && isWho(p.head) && !isWho(p.tail))) p.side = 'tail'; // 「(모) 번호(직장)」은 앞의 「모」를 쓴다
      else if (h && t) p.side = isWho(p.head) === isWho(p.tail) ? (isWho(p.head) ? '' : 'head') : isWho(p.head) ? 'head' : 'tail';
      else p.side = h ? 'head' : t ? 'tail' : '';
      p.tag = p.side ? p[p.side] : '';
      ['head', 'tail', 'paren', 'cutA', 'cutB'].forEach((x) => delete p[x]);
    });
    return out;
  }

  // i 번째 번호와 거기 붙은 「모」「부」 표시만 뺀 나머지 글. 번호로 읽지 못한 글과 이름은 그대로 남긴다.
  function takePhone(value, i) {
    const s = String(value || ''), p = parsePhones(s)[i];
    if (!p) return s.trim();
    let a = s.slice(0, p.start), b = s.slice(p.end);
    if (p.side === 'head') a = a.replace(new RegExp('(^|[^가-힣])' + WHO + '[\\s:()-]*$'), '$1').replace(/\(\s*$/, '');
    if (p.side === 'tail') b = b.replace(new RegExp('^[\\s:-]*(?:\\(\\s*' + WHO + '\\s*\\)|' + WHO + '(?![가-힣]))'), '');
    return (a + '/' + b).split(/[/,\n]+/).map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]/u.test(x)).join(' / ');
  }

  // ── 다음 차례 ── cur 다음의 안 누른 학생, 없으면 처음부터, 다 눌렀으면 null
  function nextId(ids, isDone, cur) {
    const i = ids.indexOf(cur);
    const open = (id) => id !== cur && !isDone(id);
    return ids.slice(i + 1).find(open) || ids.find(open) || null;
  }

  // ── 누른 시각 ── 폰 시계가 틀려도 서버 시각으로 적는다.
  // 요청을 보낸 때와 답을 받은 때 사이에 서버 시각이 있으므로, 답을 받을 때마다 두 시계의 차이를 좁힌다.
  function createClock(now) {
    now = now || Date.now;
    let lo = -Infinity, hi = Infinity;
    return {
      learn(sent, got, server) {
        if (!(server > 0) || got < sent) return;
        const a = server - got, b = server - sent;
        if (a <= hi && b >= lo) { lo = Math.max(lo, a); hi = Math.min(hi, b); } else { lo = a; hi = b; } // 그 사이 폰 시계를 고쳤다
      },
      now: () => now() + (lo === -Infinity ? 0 : Math.round((lo + hi) / 2)),
    };
  }

  // ── 다시 보내기 ── 잠깐의 문제만 스스로 다시 보낸다. 값은 보내 보는 횟수이고, 다 쓰면 「저장 안 됨」이 된다.
  const TRIES = { network: 4, busy: 8, server_error: 4, late: 4 }; // late: 폰 시계가 틀려 늦은 요청으로 보인 것. 그 답으로 시계를 맞추고 다시 보낸다
  // 간격은 갈수록 늘리고, 여러 폰이 같은 때에 몰리지 않게 조금씩 어긋나게 한다.
  function backoff(n, rnd) { return Math.min(20000, 1500 * Math.pow(2, n - 1)) * (0.5 + (rnd || Math.random)()); }

  // ── 폰에 적어 둔 미저장 목록 ── 창을 둘 열어도 서로의 것을 지우지 않는다.
  // held: 이 창이 맡았던 것(열쇠 → 누른 시각, 메모만 고친 것은 열쇠|memo), list: 그 가운데 아직 저장되지 않은 것
  // 메모만 고친 것은 다른 창에서 누르고 못 보낸 예배를 밀어내지 않는다.
  function mixUnsaved(box, held, list) {
    const map = new Map();
    (box || []).forEach((e) => { const k = e.date + '|' + e.id; if (!(held.get(k) >= e.at || (e.memoOnly && held.get(k + '|memo') >= e.at))) map.set(k, e); });
    list.forEach((e) => { const k = e.date + '|' + e.id, o = map.get(k); if (!o || (!(o.at > e.at) && !(e.memoOnly && !o.memoOnly))) map.set(k, e); });
    return Array.from(map.values());
  }

  // ── 충돌 물음 ── 「지금 시트에는 3부로 되어 있습니다. 결석으로 바꿀까요?」
  function askText(mine, sheet) {
    const memoOnly = mine.status === sheet.status;
    const label = (x) => {
      const memo = x.memo ? (x.memo.length > 20 ? x.memo.slice(0, 20) + '…' : x.memo) : memoOnly ? '메모 없음' : '';
      const last = (x.status.charCodeAt(x.status.length - 1) - 0xAC00) % 28;
      return x.status + (memo ? '(' + memo + ')' : '') + (last === 0 || last === 8 ? '로' : '으로');
    };
    return (sheet.status ? '지금 시트에는 ' + label(sheet) + ' 되어 있습니다. ' : '지금 시트에서는 지워져 있습니다. ') + (mine.status ? label(mine) + ' 바꿀까요?' : '지울까요?');
  }

  // ── 저장 차례 ──
  // 서버에는 한 번에 한 요청만 보낸다. 기다리는 동안 같은 학생을 다시 누르면 마지막 값만 남는다.
  // 그래서 먼저 누른 것이 나중에 도착해 덮어쓰는 일이 없다. 탭을 옮겨도 이 목록은 그대로다.
  // send(date, items) → Promise<{ ok, code, studentId, conflicts }>
  // now: 이 기기의 시계(기다리는 시간을 잴 때), stamp: 서버에 맞춘 시계(누른 시각)
  function createQueue({ send, now, stamp, rnd, setTimer, onChange, store }) {
    now = now || Date.now;
    stamp = stamp || now;
    setTimer = setTimer || ((f, ms) => setTimeout(f, ms));
    const waiting = new Map(); // 아직 서버가 받았다고 하지 않은 것
    const saved = new Map();   // 이번에 저장된 것. 먼저 떠난 조회 응답이 늦게 와도 되돌아가 보이지 않게 한다.
    const held = new Map();    // 이 창이 맡았던 것. mixUnsaved 참고
    const sentAt = new Map();  // 마지막으로 보낸 것의 누른 시각. 다음에 누른 것은 반드시 더 늦게 적는다.
    let sending = false, seq = 0, pause = 0, fails = 0;
    const keyOf = (date, id) => date + '|' + id;

    function changed() {
      if (store) store(Array.from(waiting.values()).map((e) => ({ date: e.date, id: e.id, status: e.status, memo: e.memo, at: e.at, from: e.from, seen: e.seen, memoOnly: !!e.memoOnly })), held);
      if (onChange) onChange();
    }
    function again(e) { e.state = 'wait'; e.due = 0; e.tries = 0; e.alone = false; }

    function flush() {
      if (sending) return;
      const list = Array.from(waiting.values()).filter((e) => e.state === 'wait');
      if (!list.length) return;
      const ready = pause > now() ? [] : list.filter((e) => e.due <= now());
      if (!ready.length) { setTimer(flush, Math.max(20, Math.max(pause, Math.min.apply(null, list.map((e) => e.due))) - now())); return; }
      const batch = ready[0].alone ? [ready[0]] : ready.filter((e) => e.date === ready[0].date && !e.alone).slice(0, 50);
      batch.forEach((e) => { e.state = 'sending'; e.sent = { ver: e.ver, status: e.status, memo: e.memo }; sentAt.set(keyOf(e.date, e.id), e.at); });
      sending = true;
      changed();
      Promise.resolve().then(() => send(batch[0].date, batch.map((e) => Object.assign({ studentId: e.id, status: e.status, memo: e.memo, at: e.at, from: e.from || e.at }, e.seen ? { seen: e.seen } : {}, e.memoOnly ? { memoOnly: true } : {}))))
        .catch(() => ({ ok: false, code: 'network' }))
        .then((r) => {
          sending = false;
          const culprit = !r.ok && batch.some((e) => e.id === r.studentId) ? r.studentId : null;
          const limit = r.ok || culprit ? 0 : TRIES[r.code] || 0;
          const asks = {};
          (r.conflicts || []).forEach((c) => { asks[c.studentId] = c; });
          batch.forEach((e) => {
            const key = keyOf(e.date, e.id);
            if (waiting.get(key) !== e) return; // 그 사이 로그아웃
            const sheet = r.ok && asks[e.id];
            if (r.ok && !sheet) saved.set(key, { date: e.date, id: e.id, status: e.sent.status, memo: e.sent.memo, t: now() });
            if (e.ver !== e.sent.ver) again(e); // 그 사이 고쳤다
            else if (sheet) { e.state = 'conflict'; e.sheet = { name: sheet.name || '', status: sheet.status || '', memo: sheet.memo || '', at: sheet.at || 0 }; }
            else if (r.ok) waiting.delete(key);
            else if (culprit && culprit !== e.id) e.state = 'wait'; // 다른 학생 때문에 함께 막힌 것
            else {
              e.tries = (e.tries || 0) + 1;
              e.state = e.tries < limit ? 'wait' : 'error';
              e.code = r.code || 'unknown';
              // 서버 오류가 이어지면 마지막에는 한 명씩 보낸다. 한 학생 때문에 나머지까지 막히지 않게 한다.
              if (e.code === 'server_error' && e.tries === limit - 1) { if (batch.length > 1) e.alone = true; else e.state = 'error'; }
            }
          });
          if (limit && !batch[0].alone) pause = now() + backoff(++fails, rnd);
          else { fails = 0; pause = 0; }
          // 저장이 되면 연결이 돌아온 것이다. 못 보낸 것을 한 번 더 보낸다.
          if (r.ok) waiting.forEach((e) => { if (e.state === 'error' && (e.code === 'network' || e.code === 'busy' || e.code === 'late')) { e.state = 'wait'; e.due = 0; e.tries = TRIES[e.code] - 1; } });
          changed();
          flush();
        });
    }

    const picked = (codes, e) => !codes || codes.includes(e.code);
    const q = {
      // delay: 메모처럼 적는 중인 값은 잠깐 기다렸다 보낸다.
      // memoOnly: 저장된 예배는 그대로 두고 메모만 고친 것. 방금 누른 예배가 아직 가는 중이면 함께 보낸다.
      // seen: 누를 때 화면에 보이던 { status, memo }. 그 사이 남이 고쳤으면 서버가 덮지 않고 물어본다.
      put(date, id, status, memo, delay, memoOnly, seen) {
        const key = keyOf(date, id), old = waiting.get(key);
        const only = !!memoOnly && (!old || !!old.memoOnly || !!old.sheet);
        // 아직 저장되지 않은 예배에 메모만 더한 것이면 예배를 누른 때를 그대로 둔다. 새 시각으로 보내면 그 사이 남이 바로잡은 값을 덮는다.
        // at 은 보낼 때마다 조금씩 늦어지므로(늦게 도착한 옛 요청을 가리려고) 누른 때는 from 에 따로 둔다.
        const kept = memoOnly && old && !only ? old.from || old.at : 0;
        const was = old ? (old.sheet ? { status: old.sheet.status, memo: old.sheet.memo } : old.seen) : seen;
        const e = waiting.get(key) || { date, id };
        const at = Math.max(kept ? old.at : stamp(), (sentAt.get(key) || 0) + 1000, e.sheet ? e.sheet.at + 1000 : 0); // 시트에는 초까지만 적힌다
        Object.assign(e, { status, memo: memo || '', ver: ++seq, due: now() + (delay || 0), at, tries: 0, alone: false, sheet: null, memoOnly: only, from: kept || at, seen: was || null });
        if (e.state !== 'sending') e.state = 'wait';
        waiting.set(key, e);
        held.set(only ? key + '|memo' : key, at);
        changed();
        flush();
      },
      // codes: 그 까닭으로 멈춘 것만. 비우면 모두
      retry(codes) {
        waiting.forEach((e) => { if (e.state === 'error' && picked(codes, e)) again(e); });
        pause = 0; fails = 0;
        changed();
        flush();
      },
      // 인터넷이 돌아오거나 화면을 다시 볼 때
      wake() { q.retry(Object.keys(TRIES)); },
      dropFailed(codes) { waiting.forEach((e, k) => { if (e.state === 'error' && picked(codes, e)) waiting.delete(k); }); changed(); },
      // 적던 메모를 기다리지 않고 바로 보낸다. leaving: 화면을 떠나는 중이면 쉬는 시간도 기다리지 않는다.
      hurry(leaving) { waiting.forEach((e) => { e.due = 0; }); if (leaving) pause = 0; flush(); },
      // 지난번에 저장하지 못한 채 닫힌 것을 이어서 보낸다. 그 사이 시트가 바뀌었으면 서버가 막고 물어본다.
      restore(list) {
        (list || []).forEach((x) => {
          const key = keyOf(x.date, x.id);
          if (waiting.has(key)) return;
          held.set(x.memoOnly ? key + '|memo' : key, x.at);
          // 오래된 것은 스스로 보내지도, 말없이 버리지도 않는다. 「저장 안 됨」으로 보이고 선생님이 정한다.
          const old = stamp() - x.at >= 14 * 86400000;
          waiting.set(key, Object.assign({}, x, { ver: ++seq, due: 0, state: old ? 'error' : 'wait', tries: 0 }, old ? { code: 'old' } : {}));
        });
        changed();
        flush();
      },
      // 충돌에 답한다. yes: 내가 누른 값으로 바꾼다, no: 시트의 값을 그대로 둔다
      answer(date, id, yes) {
        const key = keyOf(date, id), e = waiting.get(key);
        if (!e || e.state !== 'conflict') return;
        if (yes) { q.put(date, id, e.status, e.memo); return; }
        saved.set(key, { date, id, status: e.sheet.status, memo: e.sheet.memo, t: now() });
        waiting.delete(key);
        changed();
      },
      clear() { waiting.clear(); saved.clear(); changed(); held.clear(); sentAt.clear(); pause = 0; fails = 0; },
      failed: () => Array.from(waiting.values()).filter((e) => e.state === 'error'),
      conflicts: () => Array.from(waiting.values()).filter((e) => e.state === 'conflict'),
      size: () => waiting.size,
      // 서버에서 읽은 줄 위에, 읽기 시작한 뒤에 저장된 것과 아직 저장 중인 것을 덮어 보여 준다. 충돌이면 시트의 값을 보인다.
      merge(rows, readAt, clsOf) {
        const map = new Map((rows || []).map((r) => [keyOf(r.date, r.studentId), r]));
        const lay = (x, state, v) => {
          const key = keyOf(x.date, x.id), old = map.get(key);
          if (!v.status && !state) { map.delete(key); return; }
          map.set(key, Object.assign({ date: x.date, studentId: x.id, cls: clsOf ? clsOf(x.id) : '' }, old, { status: v.status, memo: v.memo, state: state === 'conflict' ? '' : state || '', ask: state === 'conflict' }));
        };
        saved.forEach((x) => { if (x.t > readAt) lay(x, '', x); });
        waiting.forEach((x) => lay(x, x.state, x.state === 'conflict' ? x.sheet : x));
        return Array.from(map.values());
      },
    };
    return q;
  }

  const api = { today, shiftDays, sundayOf, recentSunday, monthDay, tidyBirth, parsePhones, takePhone, nextId, createClock, backoff, mixUnsaved, askText, createQueue };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AppCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
