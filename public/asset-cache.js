// Retire the V3 offline shell when an existing mirror visitor upgrades to V4.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(name => name.startsWith('complaint-offline-'))
      .map(name => caches.delete(name)))
    await self.registration.unregister()
  })())
})
