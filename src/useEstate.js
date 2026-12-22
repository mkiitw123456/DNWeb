import { useEffect, useRef, useState } from "react";
import { startTown } from "./plazaGame.js";
export default function useEstate(me, onActivityChange, scene) {
  const host = useRef(null),
    socket = useRef(null),
    [names, setNames] = useState([]),
    [status, setStatus] = useState("連線中");
  const [data, setData] = useState(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const pending = useRef(null),
    change = useRef(onActivityChange);
  change.current = onActivityChange;
  useEffect(() => {
    const people = new Map(),
      self = { current: me.id };
    let active = true,
      retry,
      refresh,
      backoff = 1200,
      last = 0,
      version = -1,
      wanted = -1,
      loading = false;
    function list() {
      setNames(
        [...people.values()]
          .filter((u) => !u.offline)
          .map(({ name, room, id }) => ({ name, room, id })),
      );
    }
    function finish(value) {
      const fn = pending.current;
      pending.current = null;
      setBusy(false);
      fn?.(value);
    }
    function reload() {
      clearTimeout(refresh);
      if (!active || wanted <= version) return;
      refresh = setTimeout(() => {
        if (pending.current || loading || socket.current?.readyState !== 1) {
          reload();
          return;
        }
        wanted = -1;
        loading = true;
        setBusy(true);
        socket.current.send(
          JSON.stringify({ type: "estate", action: "state" }),
        );
      }, 350);
    }
    function connect() {
      const ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api/plaza",
      );
      socket.current = ws;
      ws.onmessage = (e) => {
        if (!active) return;
        const {
          type,
          players,
          player,
          text,
          result,
          version: v,
          error,
        } = JSON.parse(e.data);
        if (type === "welcome") {
          backoff = 1200;
          people.clear();
          for (const u of players) people.set(u.id, { ...u, at: Date.now() });
          loading = true;
          setBusy(true);
          ws.send(JSON.stringify({ type: "estate", action: "state" }));
          list();
          return;
        }
        if (type === "estateError") {
          setNotice(error);
          finish(null);
          if (loading) {
            ws.close();
            return;
          }
          wanted = version + 1;
          reload();
          return;
        }
        if (type === "estate") {
          for (const u of result.departures || [])
            if (!people.has(u.id)) people.set(u.id, u);
          const init = loading;
          loading = false;
          version = result.house.version;
          if (init && wanted <= version) wanted = version;
          setStatus("已連線");
          setData({ ...result, offset: result.now - Date.now() });
          change.current?.((a) =>
            !a?.member || (a.member.lastRecordAt || 0) > result.lastRecordAt
              ? a
              : {
                  ...a,
                  member: {
                    ...a.member,
                    total: result.total,
                    lastRecordAt: result.lastRecordAt,
                  },
                },
          );
          if (result.note) setNotice(result.note);
          finish(result);
          reload();
          return;
        }
        if (type === "renovated") {
          wanted = Math.max(wanted, v);
          reload();
          return;
        }
        const old = people.get(player.id);
        if (type === "bye") {
          if (old?.sid === player.sid) {
            people.set(player.id, { ...player, offline: true, until: 0 });
            list();
          }
          return;
        }
        people.set(player.id, {
          ...old,
          ...player,
          offline: false,
          at: Date.now(),
          ...(type === "say" && player.room === scene.current.room
            ? { text, until: Date.now() + 6000 }
            : type === "enter"
              ? { until: 0 }
              : {}),
        });
        if (
          !old ||
          old.offline ||
          old.room !== player.room ||
          old.name !== player.name
        )
          list();
      };
      ws.onclose = () => {
        if (!active) return;
        if (pending.current) setNotice("連線中斷，重新連線後請核對倉庫與餘額");
        finish(null);
        loading = false;
        setStatus("重新連線中");
        people.clear();
        list();
        retry = setTimeout(connect, backoff);
        backoff = Math.min(30000, backoff * 2);
      };
    }
    connect();
    const sweep = setInterval(() => {
      for (const [id, u] of people)
        if (!u.offline && Date.now() - u.at > 80000) {
          people.set(id, { ...u, offline: true, until: 0 });
          list();
        }
    }, 10000);
    const stop = startTown(
      host.current,
      people,
      self,
      (x, y) => {
        if (socket.current?.readyState !== 1 || Date.now() - last < 160)
          return false;
        last = Date.now();
        socket.current.send(JSON.stringify({ type: "move", x, y }));
        return true;
      },
      () => {},
      scene,
    );
    return () => {
      active = false;
      clearInterval(sweep);
      clearTimeout(retry);
      clearTimeout(refresh);
      socket.current?.close();
      stop();
    };
  }, [me.id]);
  function send(msg) {
    if (socket.current?.readyState !== 1 || status !== "已連線") return false;
    socket.current.send(JSON.stringify(msg));
    return true;
  }
  async function run(command) {
    if (busy || pending.current || !data) return;
    setNotice("");
    return new Promise((resolve) => {
      pending.current = resolve;
      setBusy(true);
      if (!send({ type: "estate", nonce: crypto.randomUUID(), ...command })) {
        pending.current = null;
        setBusy(false);
        setNotice("正在重新連線，請稍後再試");
        resolve(null);
      }
    });
  }
  return { host, names, status, data, notice, setNotice, busy, run, send };
}
