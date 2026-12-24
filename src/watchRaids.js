// Subscribe before refreshing so a seat changed during connection cannot be missed.
export function watchRaids(refresh) {
  let socket, retry, fallback, timer, stopped = false, loading = false, dirty = false;
  let delay = 1000, initial;
  function requestUpdate(ms = 100) {
    if (stopped || document.hidden) return;
    dirty = true;
    if (loading || timer) return;
    timer = setTimeout(async () => {
      timer = null;
      if (stopped || document.hidden) return;
      dirty = false;
      loading = true;
      const ok = await refresh();
      loading = false;
      // Local writes temporarily block refresh. Keep any change received meanwhile.
      if (dirty || !ok) requestUpdate(dirty ? 100 : ok === false ? 4000 : 500);
    }, ms);
  }
  function connect() {
    if (stopped || document.hidden || socket) return;
    fallback ??= setInterval(() => requestUpdate(), 8000);
    const url = new URL("/api/raid-live", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    let ws;
    try {
      ws = socket = new WebSocket(url);
    } catch {
      // A browser policy may block WebSockets. Keep the HTTP fallback active.
      return;
    }
    ws.onmessage = () => {
      if (ws !== socket) return;
      clearTimeout(initial);
      delay = 1000;
      clearInterval(fallback);
      fallback = null;
      requestUpdate();
    };
    ws.onclose = () => {
      if (ws !== socket) return;
      socket = null;
      fallback ??= setInterval(() => requestUpdate(), 8000);
      retry = setTimeout(connect, delay);
      delay = Math.min(30000, delay * 2);
    };
  }
  function close() {
    clearInterval(fallback);
    fallback = null;
    clearTimeout(initial);
    clearTimeout(retry);
    clearTimeout(timer);
    timer = null;
    socket?.close();
    socket = null;
  }
  function visibility() {
    if (document.hidden) close();
    else { connect(); requestUpdate(); }
  }
  initial = setTimeout(() => requestUpdate(), 600);
  connect();
  document.addEventListener("visibilitychange", visibility);
  return () => {
    stopped = true;
    close();
    document.removeEventListener("visibilitychange", visibility);
  };
}
