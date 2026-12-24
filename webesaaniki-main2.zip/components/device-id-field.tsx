'use client'

import { useEffect, useState } from 'react'

const COOKIE_NAME = 'esaa_device_id'

function getDeviceId() {
  const existing = document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${COOKIE_NAME}=`))
    ?.split('=')[1]

  if (existing) return existing

  const id = crypto.randomUUID()
  document.cookie = `${COOKIE_NAME}=${id}; Max-Age=31536000; Path=/; SameSite=Lax`
  return id
}

export function DeviceIdField() {
  const [deviceId, setDeviceId] = useState('')

  useEffect(() => setDeviceId(getDeviceId()), [])

  return <input type="hidden" name="deviceId" value={deviceId} />
}
