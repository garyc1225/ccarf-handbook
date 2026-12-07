// Register the offline service worker. Skipped on localhost unless the URL has an "sw" query parameter (e.g. ?sw).
const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
if ("serviceWorker" in navigator && (!isLocal || new URLSearchParams(location.search).has("sw"))) {
  navigator.serviceWorker.register(document.body.dataset.root + "sw.js").catch(() => {});
}
