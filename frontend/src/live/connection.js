import { API_BASE, confirmSession } from '../api/client';

const MIN_RETRY_MS = 1000;
const MAX_RETRY_MS = 30 * 1000;
/** The server sends something at least every 25 s; silence for longer means the connection is dead. */
const SILENCE_MS = 70 * 1000;
/** Sent by the server when the session behind the socket has ended. */
const CLOSE_SIGNED_OUT = 4401;

const liveUrl = () => `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}${API_BASE}/live`;

/**
 * Keeps one WebSocket open for live updates and reconnects with a growing, random delay.
 * The browser sends the sign-in cookie by itself; nothing secret is in the URL.
 * `onEvent({ type, id })` runs for every change; `onGap()` after a time without a connection.
 * Returns a function that closes the connection for good.
 */
export function openLiveConnection({ onEvent, onGap }) {
  let socket = null;
  let stopped = false;
  let failures = 0;
  let sessionDoubted = false;
  let missed = false;
  let retryTimer = null;
  let silenceTimer = null;

  function watchSilence() {
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(() => lost(socket), SILENCE_MS);
  }

  function retry() {
    clearTimeout(retryTimer);
    if (stopped) return;
    const ceiling = Math.min(MAX_RETRY_MS, MIN_RETRY_MS * 2 ** failures);
    failures += 1;
    retryTimer = setTimeout(connect, ceiling / 2 + Math.random() * (ceiling / 2));
  }

  /** Ends `current` once, whether the browser reported it closed or it just went quiet. */
  function lost(current) {
    if (!current || current !== socket) return;
    socket = null;
    clearTimeout(silenceTimer);
    current.close();
    missed = true;
    retry();
  }

  async function connect() {
    if (stopped || socket) return;
    try {
      // If the session has ended, this takes the app to the sign-in page.
      await confirmSession({ force: sessionDoubted });
      sessionDoubted = false;
    } catch {
      // Signed out (the connection is about to be closed for good) or no network: try again later.
      retry();
      return;
    }
    if (stopped || socket) return;
    const current = new WebSocket(liveUrl());
    socket = current;

    current.onopen = () => {
      if (current !== socket) return;
      failures = 0;
      watchSilence();
      if (missed) onGap();
      missed = false;
    };
    current.onmessage = (message) => {
      if (current !== socket) return;
      watchSilence();
      let event;
      try {
        event = JSON.parse(message.data);
      } catch {
        return;
      }
      if (event?.type && event.type !== 'ping') onEvent(event);
    };
    current.onclose = ({ code }) => {
      if (current !== socket) return;
      if (code === CLOSE_SIGNED_OUT) sessionDoubted = true;
      lost(current);
    };
  }

  function retryNow() {
    if (stopped || socket) return;
    clearTimeout(retryTimer);
    connect();
  }

  window.addEventListener('online', retryNow);
  connect();

  return () => {
    stopped = true;
    window.removeEventListener('online', retryNow);
    clearTimeout(retryTimer);
    clearTimeout(silenceTimer);
    const current = socket;
    socket = null;
    current?.close();
  };
}
