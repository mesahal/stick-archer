// The npm build of photon-realtime does `require("ws")` (Node's websocket package). In the browser
// and the Android WebView the built-in WebSocket does that job; vite.config.ts aliases `ws` here.
export default globalThis.WebSocket;
