self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data?.text() ?? '' }
  }

  const title = typeof payload.title === 'string' ? payload.title : 'EsaaSetia'
  const requestedUrl = typeof payload.url === 'string' ? payload.url : '/dashboard'
  let targetUrl = '/dashboard'

  try {
    const url = new URL(requestedUrl, self.location.origin)
    if (url.origin === self.location.origin) targetUrl = `${url.pathname}${url.search}${url.hash}`
  } catch {
    targetUrl = '/dashboard'
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof payload.body === 'string' ? payload.body : '',
      icon: typeof payload.icon === 'string' ? payload.icon : '/icon-192.png',
      badge: typeof payload.badge === 'string' ? payload.badge : '/favicon-32.png',
      data: { url: targetUrl },
      renotify: false,
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = new URL(event.notification.data?.url || '/dashboard', self.location.origin)

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if (new URL(client.url).origin !== self.location.origin) continue
        if ('navigate' in client) await client.navigate(targetUrl.href)
        await client.focus()
        return
      }
      await self.clients.openWindow(targetUrl.href)
    }),
  )
})
