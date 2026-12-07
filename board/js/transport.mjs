// 전송 계층: 요청 한 번을 { mode, status, headers, body } 한 가지 모양으로 바꾼다.
// 실제 조회와 합성 재생이 같은 제한시간 처리(requestWithDeadline)를 지난다.

/**
 * doRequest(signal)이 { status, headers, body }를 돌려주면 http, 제한시간을 넘기면 timeout, 연결 실패면 offline.
 */
export async function requestWithDeadline(doRequest, deadlineMs) {
  const ctrl = new AbortController();
  let timer;
  const deadline = new Promise((resolve) => { timer = setTimeout(() => { ctrl.abort(); resolve({ mode: 'timeout', status: null, headers: {}, body: null, deadline_ms: deadlineMs }); }, deadlineMs); });
  const attempt = (async () => {
    try {
      const r = await doRequest(ctrl.signal);
      return { mode: 'http', status: r.status, headers: r.headers || {}, body: r.body, deadline_ms: deadlineMs, extra: r.extra };
    } catch (err) {
      if (ctrl.signal.aborted) return { mode: 'timeout', status: null, headers: {}, body: null, deadline_ms: deadlineMs };
      return { mode: 'offline', status: null, headers: {}, body: null, deadline_ms: deadlineMs, error: String(err && err.message || err).slice(0, 160) };
    }
  })();
  try { return await Promise.race([attempt, deadline]); } finally { clearTimeout(timer); }
}

/** 실제 HTTP GET. 본문은 글자 그대로 받아 호출한 쪽이 해시를 구하고 JSON으로 읽는다(읽기 실패는 schema_error). */
export function httpGetText(url, fetchImpl = fetch) {
  return async (signal) => {
    const res = await fetchImpl(url, { signal, redirect: 'follow', cache: 'no-store', headers: { accept: 'application/json' } });
    const headers = {};
    for (const k of ['retry-after', 'content-type', 'last-modified']) { const v = res.headers.get(k); if (v != null) headers[k] = v; }
    const text = res.ok ? await res.text() : null;
    return { status: res.status, headers, body: text };
  };
}

/** 합성 fixture의 전송을 흉내 낸다: delay_ms만큼 기다린 뒤 응답(또는 연결 실패). 네트워크를 쓰지 않는다. */
export function fixtureRequest(fixture) {
  const t = fixture.transport;
  return (signal) => new Promise((resolve, reject) => {
    if (t.mode === 'offline') { reject(new TypeError('synthetic offline')); return; }
    const timer = setTimeout(() => resolve({ status: t.status, headers: t.headers || {}, body: fixture.payload }), t.delay_ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('aborted')); });
  });
}
