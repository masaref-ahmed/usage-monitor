/* Shared config for the Mutabaa monitor (signaling only, direct P2P media/data). */
window.MUTABAA = {
  firebase: {
    apiKey: "FIREBASE_API_KEY",
    authDomain: "mutabaa-signal.firebaseapp.com",
    databaseURL: "https://mutabaa-signal-default-rtdb.firebaseio.com",
    projectId: "mutabaa-signal",
    appId: "FIREBASE_APP_ID"
  },
  // STUN only. No TURN: if the direct path fails the app says so instead of relaying.
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
    { urls: ["stun:stun.cloudflare.com:3478"] }
  ],
  version: "1.0"
};
