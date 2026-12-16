/*!
 * Maker chat loader. Dependency-free, no build step.
 *
 *   <script src="https://<chat domain>/embed.js" async></script>
 *   <script>
 *     MuskChat.init({
 *       company: "<company id>",
 *       getToken: async () => (await fetch("/your-backend/musk-token")).json(), // "eu_..." or { token, expires_at }
 *       container: document.getElementById("chat"), // optional: inline instead of a floating launcher
 *     });
 *   </script>
 *
 * The chat runs in an iframe served from the same domain as this file (derived from this script's
 * own src). The person's token is handed to the iframe with postMessage, addressed to the iframe's
 * exact origin, and is never stored here. Protocol: see src/lib/embed-protocol.ts (a test keeps the
 * message names below identical to that module).
 *
 * The floating launcher is Maker himself: a tiny page of the chat (`/embed/launcher`) shown in its own
 * small iframe, because this file cannot render React. If it does not load in a few seconds, a plain
 * accessible button is shown instead so the chat can always be opened.
 */
(function () {
  "use strict";

  var READY = "musk:ready";
  var TOKEN_EXPIRED = "musk:token-expired";
  var RESIZE = "musk:resize";
  var CLOSE = "musk:close";
  var TOKEN = "musk:token";
  var TOKEN_ERROR = "musk:token-error";
  var PROTOCOL_VERSION = 1; // sent as `v`; the iframe also understands loaders that send none
  var LAUNCHER_READY = "musk:launcher-ready";
  var TOGGLE = "musk:toggle";
  var STATE = "musk:state";
  var POINTER = "musk:pointer";

  // The script that is running now; falls back to a lookup for hosts that inject it oddly.
  var script = document.currentScript;
  if (!script || !script.src) {
    var all = document.getElementsByTagName("script");
    for (var i = all.length - 1; i >= 0; i--) {
      if (/\/embed\.js(\?|#|$)/.test(all[i].src || "")) {
        script = all[i];
        break;
      }
    }
  }
  var CHAT_ORIGIN = script && script.src ? new URL(script.src, location.href).origin : null;

  var TOKEN_LIFETIME_MS = 15 * 60 * 1000;
  var MIN_HEIGHT = 320;
  var DEFAULT_HEIGHT = 560;
  var LAUNCHER_SIZE = 84;
  var LAUNCHER_TIMEOUT_MS = 5000;
  var active = null;

  function normalize(result) {
    var token = typeof result === "string" ? result : result && result.token;
    if (typeof token !== "string" || token.indexOf("eu_") !== 0) return null;
    var expires = result && typeof result === "object" && result.expires_at;
    if (typeof expires !== "string" || isNaN(Date.parse(expires))) {
      expires = new Date(Date.now() + TOKEN_LIFETIME_MS).toISOString();
    }
    return { token: token, expires_at: expires };
  }

  function style(el, css) {
    for (var k in css) el.style[k] = css[k];
    return el;
  }

  function init(options) {
    if (!CHAT_ORIGIN) throw new Error("MuskChat: could not find the origin of embed.js");
    if (!options || typeof options.company !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(options.company)) {
      throw new Error("MuskChat.init: `company` is required");
    }
    if (typeof options.getToken !== "function") throw new Error("MuskChat.init: `getToken` must be a function");
    if (active) active.destroy();

    var inline = options.container instanceof HTMLElement;
    var iframe = null;
    var panel = null;
    var launcher = null; // the iframe with Maker, or the plain fallback button
    var launcherFrame = null;
    var launcherReady = false;
    var fallbackTimer = null;
    var pointerFrame = 0;
    var lastPointer = null;
    var open = inline;
    var pendingToken = null; // de-duplicates simultaneous getToken calls
    var destroyed = false;

    function post(message) {
      // Addressed to the iframe's exact origin, never "*".
      if (iframe && iframe.contentWindow) iframe.contentWindow.postMessage(message, CHAT_ORIGIN);
    }

    function deliverToken() {
      if (pendingToken || destroyed) return;
      pendingToken = Promise.resolve()
        .then(function () {
          return options.getToken();
        })
        .then(function (result) {
          var t = normalize(result);
          if (!t) throw new Error("getToken must return an eu_ token or { token, expires_at }");
          if (!destroyed) post({ type: TOKEN, v: PROTOCOL_VERSION, token: t.token, expires_at: t.expires_at });
        })
        .catch(function (err) {
          // Never log the token or the response; the message of our own errors is safe.
          if (window.console) console.warn("MuskChat: could not get a token", err && err.message ? err.message : "");
          // Tell the chat so it shows "No pudimos conectar" with a retry instead of waiting forever.
          if (!destroyed) post({ type: TOKEN_ERROR, v: PROTOCOL_VERSION });
        })
        .then(function () {
          pendingToken = null;
        });
    }

    function onMessage(event) {
      // Only our own iframes, and only from the chat's origin.
      if (event.origin !== CHAT_ORIGIN) return;
      var data = event.data;
      if (!data || typeof data !== "object") return;
      if (launcherFrame && event.source === launcherFrame.contentWindow) {
        if (data.type === LAUNCHER_READY) {
          launcherReady = true;
          clearTimeout(fallbackTimer);
          postLauncher({ type: STATE, v: PROTOCOL_VERSION, open: open });
        } else if (data.type === TOGGLE) toggle();
        else if (data.type === CLOSE) close();
        return;
      }
      if (!iframe || event.source !== iframe.contentWindow) return;
      if (data.type === READY || data.type === TOKEN_EXPIRED) deliverToken();
      else if (data.type === RESIZE) resize(data.height);
      else if (data.type === CLOSE) close();
    }

    function postLauncher(message) {
      if (launcherFrame && launcherFrame.contentWindow) launcherFrame.contentWindow.postMessage(message, CHAT_ORIGIN);
    }

    // Maker's eyes follow the pointer even outside his small iframe: forward where it is (no content, just coordinates).
    function onPointerMove(event) {
      lastPointer = event;
      if (pointerFrame || !launcherReady) return;
      pointerFrame = requestAnimationFrame(function () {
        pointerFrame = 0;
        if (!launcherFrame || !lastPointer) return;
        var r = launcherFrame.getBoundingClientRect();
        var clamp = function (n) {
          return Math.max(-1, Math.min(1, n));
        };
        postLauncher({
          type: POINTER,
          x: clamp((lastPointer.clientX - (r.left + r.width / 2)) / 400),
          y: clamp((lastPointer.clientY - (r.top + r.height / 2)) / 400),
        });
      });
    }

    function toggle() {
      if (open) close();
      else show();
    }

    function resize(height) {
      if (inline || !panel || typeof height !== "number" || !isFinite(height)) return;
      var max = Math.max(MIN_HEIGHT, window.innerHeight - (LAUNCHER_SIZE + 36));
      panel.style.height = Math.min(max, Math.max(MIN_HEIGHT, Math.round(height))) + "px";
    }

    function build() {
      iframe = document.createElement("iframe");
      iframe.src = CHAT_ORIGIN + "/embed?company=" + encodeURIComponent(options.company);
      iframe.title = "Chat con el asistente";
      iframe.setAttribute("allow", ""); // no camera, microphone, geolocation...
      iframe.setAttribute("referrerpolicy", "no-referrer");
      style(iframe, { border: "0", width: "100%", height: "100%", display: "block", colorScheme: "normal", background: "transparent" });
      if (inline) {
        options.container.appendChild(iframe);
        return;
      }
      panel = document.createElement("div");
      panel.id = "musk-chat-panel";
      style(panel, {
        position: "fixed",
        right: "16px",
        bottom: LAUNCHER_SIZE + 12 + "px",
        width: "min(400px, calc(100vw - 32px))",
        height: DEFAULT_HEIGHT + "px",
        maxHeight: "calc(100vh - " + (LAUNCHER_SIZE + 36) + "px)",
        borderRadius: "20px",
        overflow: "hidden",
        boxShadow: "0 18px 50px rgba(0,0,0,.28)",
        zIndex: "2147483000",
        display: "none",
      });
      panel.appendChild(iframe);
      document.body.appendChild(panel);
    }

    function show() {
      if (inline) return;
      if (!iframe) build();
      panel.style.display = "block";
      open = true;
      launcher.setAttribute("aria-expanded", "true");
      launcher.setAttribute("aria-label", "Cerrar el chat");
      launcher.textContent = "×";
      iframe.focus();
    }

    function close() {
      if (inline || !panel) return;
      panel.style.display = "none";
      open = false;
      launcher.setAttribute("aria-expanded", "false");
      launcher.setAttribute("aria-label", "Abrir el chat");
      launcher.textContent = "💬";
      launcher.focus();
    }

    function onKeydown(event) {
      if (event.key === "Escape" && open && !inline) close();
    }

    function plainLauncher() {
      // Fallback only: used when Maker's launcher page cannot load.
      if (launcherFrame && launcherFrame.parentNode) launcherFrame.parentNode.removeChild(launcherFrame);
      launcherFrame = null;
      launcher = document.createElement("button");
      launcher.type = "button";
      launcher.setAttribute("aria-label", "Abrir el chat");
      launcher.setAttribute("aria-expanded", "false");
      launcher.setAttribute("aria-controls", "musk-chat-panel");
      launcher.textContent = "\ud83d\udcac";
      style(launcher, {
        position: "fixed",
        right: "16px",
        bottom: "16px",
        width: "52px",
        height: "52px",
        borderRadius: "26px",
        border: "0",
        cursor: "pointer",
        font: "600 22px/1 system-ui, sans-serif",
        color: "#fff",
        background: "#1951fc",
        boxShadow: "0 8px 24px rgba(25,81,252,.45)",
        zIndex: "2147483001",
      });
      launcher.addEventListener("click", toggle);
      document.body.appendChild(launcher);
      syncLauncher();
    }

    if (inline) {
      build();
    } else {
      launcherFrame = document.createElement("iframe");
      launcherFrame.src = CHAT_ORIGIN + "/embed/launcher?company=" + encodeURIComponent(options.company);
      launcherFrame.title = "Maker: abrir el chat";
      launcherFrame.setAttribute("allow", "");
      launcherFrame.setAttribute("referrerpolicy", "no-referrer");
      style(launcherFrame, {
        position: "fixed",
        right: "8px",
        bottom: "8px",
        width: LAUNCHER_SIZE + "px",
        height: LAUNCHER_SIZE + "px",
        border: "0",
        background: "transparent",
        colorScheme: "normal",
        zIndex: "2147483001",
      });
      launcher = launcherFrame;
      document.body.appendChild(launcherFrame);
      fallbackTimer = setTimeout(function () {
        if (!launcherReady && !destroyed) plainLauncher();
      }, LAUNCHER_TIMEOUT_MS);
      document.addEventListener("pointermove", onPointerMove, { passive: true });
    }

    window.addEventListener("message", onMessage);
    document.addEventListener("keydown", onKeydown);

    var api = {
      open: function () {
        if (!destroyed) show();
      },
      close: close,
      destroy: function () {
        destroyed = true;
        window.removeEventListener("message", onMessage);
        document.removeEventListener("keydown", onKeydown);
        document.removeEventListener("pointermove", onPointerMove);
        clearTimeout(fallbackTimer);
        if (pointerFrame) cancelAnimationFrame(pointerFrame);
        if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
        else if (iframe && iframe.parentNode) iframe.parentNode.removeChild(iframe);
        if (launcher && launcher.parentNode) launcher.parentNode.removeChild(launcher);
        iframe = panel = launcher = launcherFrame = null;
        if (active === api) active = null;
      },
    };
    active = api;
    return api;
  }

  window.MuskChat = { init: init };
})();
