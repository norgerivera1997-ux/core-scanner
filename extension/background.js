chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

// Paquetes publicados a mano en Core Hub: se guardan en una cola y el panel los aprende y los sube
// (si el panel está cerrado, quedan esperando hasta que se abra).
let chain = Promise.resolve();
chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.cls !== 'manualPublish' || !msg.item) return;
  chain = chain.then(async () => {
    const { manualLearn = [] } = await chrome.storage.local.get('manualLearn');
    manualLearn.push(Object.assign({ key: Date.now() + '-' + Math.random().toString(36).slice(2, 8) }, msg.item));
    await chrome.storage.local.set({ manualLearn: manualLearn.slice(-300) });
  }).catch(() => {});
});
