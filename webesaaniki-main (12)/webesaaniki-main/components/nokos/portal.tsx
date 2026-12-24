'use client'

import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Check,
  ChevronDown,
  CircleAlert,
  Clock3,
  Copy,
  CreditCard,
  History,
  LayoutDashboard,
  LoaderCircle,
  Link2,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Smartphone,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import useSWR, { mutate as mutateGlobal } from 'swr'
import { COUNTRIES, formatDate, formatIDR, quotePrice, SERVICES } from '@/lib/nokos/catalog'
import { calculateDepositFee, calculateDepositNet } from '@/lib/nokos/payment-fee'
import type { OtpProviderConfig, PaymentProviderConfig } from '@/lib/nokos/schema'
import { AdminBusinessSummary } from '@/components/nokos/admin-business-summary'

type Order = {
  id: string
  phoneNumber: string
  countryName: string
  serviceName: string
  status: string
  otp: string | null
  price: number
  createdAt: string
  expiresAt: string
  lastRequestedAt: string | null
  requestCount: number
}

type Transaction = {
  id: string
  type: 'topup' | 'purchase' | 'refund'
  amount: number
  note: string
  createdAt: string
}

type Deposit = {
  id: string
  amount: number
  qrPayload: string | null
  qrImageUrl: string | null
  paymentUrl: string | null
  payAmount?: number | null
  status: string
  createdAt: string
  expiresAt: string | null
}

type PortalData = {
  user: { name: string; email: string; admin: boolean }
  balance: number
  totalUsers: number
  settings: { feePercent: number; otpExpiryMinutes: number; resendCooldownSeconds: number }
  otpConfigured: boolean
  otpProviderKind: 'smscode' | 'generic'
  paymentConfigured: boolean
  paymentWebhookUrl: string
  otpWebhookEnabled: boolean
  otpWebhookUrl: string
  orders: Order[]
  transactions: Transaction[]
  deposits: Deposit[]
}

type PageTab = 'home' | 'buy' | 'orders' | 'history' | 'admin'
type ApiResponse = { error?: string; [key: string]: unknown }
type OtpTestStatus = { tone: 'success' | 'error'; text: string }
type ApiKeySource = 'environment' | 'settings' | 'none'
type CatalogCountry = { id: string; code: string; name: string; dial: string }
type CatalogService = { id: string; name: string }
type CatalogOffer = { id: string; name: string; price: number; salePrice: number; available: number }
type LiveCatalog = { countries: CatalogCountry[]; services: CatalogService[]; products: CatalogOffer[]; productsError?: string }
type SelectedQuote = { cost: number; price: number; providerProductId?: string }

const fetchJson = async (url: string) => {
  const response = await fetch(url, { cache: 'no-store' })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Permintaan gagal.')
  return data
}

const OTP_DEFAULT: OtpProviderConfig = {
  name: '', baseUrl: '', apiKey: '', headerName: 'Authorization', headerPrefix: 'Bearer ',
  purchasePath: '/otp/buy', resendPath: '/otp/resend', statusPath: '/otp/status/{order_id}',
}
const PAYMENT_DEFAULT: PaymentProviderConfig = {
  name: '', baseUrl: '', apiKey: '', headerName: 'Authorization', headerPrefix: 'Bearer ',
  createPath: '/payments/qr', statusPath: '/payments/{reference}',
}

const NAV: { id: PageTab; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Beranda', icon: LayoutDashboard },
  { id: 'buy', label: 'Beli nomor', icon: Smartphone },
  { id: 'orders', label: 'Pesanan', icon: Clock3 },
  { id: 'history', label: 'Riwayat', icon: History },
]

function messageOf(data: ApiResponse) {
  return typeof data.error === 'string' ? data.error : 'Permintaan belum berhasil.'
}

export function NokosPortal({ name, email, admin }: { name: string; email: string; admin: boolean }) {
  const router = useRouter()
  const [tab, setTab] = useState<PageTab>('home')
  const [tick, setTick] = useState(Date.now())
  const [countryId, setCountryId] = useState('id')
  const [serviceId, setServiceId] = useState('whatsapp')
  const [selectedProductId, setSelectedProductId] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [previousOtps, setPreviousOtps] = useState<Record<string, string>>({})
  const [resendCooldowns, setResendCooldowns] = useState<Record<string, number>>({})
  const [pendingResends, setPendingResends] = useState<Record<string, number>>({})
  const [habisResend, setHabisResend] = useState<Record<string, boolean>>({})
  const resendAtRef = useRef<Record<string, number>>({})
  const [storageReady, setStorageReady] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [deposit, setDeposit] = useState<Deposit | null>(null)
  const [depositAmount, setDepositAmount] = useState('25000')
  const [amountDraft, setAmountDraft] = useState('')
  const [adminError, setAdminError] = useState('')
  const [adminSaved, setAdminSaved] = useState(false)
  const [otpTestBusy, setOtpTestBusy] = useState(false)
  const [otpTestStatus, setOtpTestStatus] = useState<OtpTestStatus | null>(null)
  const [feePercent, setFeePercent] = useState('20')
  const [expiryMinutes, setExpiryMinutes] = useState('20')
  const [cooldownSeconds, setCooldownSeconds] = useState('10')
  const [otpConfig, setOtpConfig] = useState(OTP_DEFAULT)
  const [paymentConfig, setPaymentConfig] = useState(PAYMENT_DEFAULT)
  const [otpKeySet, setOtpKeySet] = useState(false)
  const [otpKeySource, setOtpKeySource] = useState<ApiKeySource>('none')
  const { data, error, isLoading, mutate } = useSWR<PortalData>('/api/nokos/portal', fetchJson, { revalidateOnFocus: true })
  const activePendingDeposit = data?.deposits.find((item) => item.status === 'pending')
  const { data: pendingDepositVerification } = useSWR<{ status: string }>(
    activePendingDeposit ? `/api/nokos/deposits/${encodeURIComponent(activePendingDeposit.id)}/verify` : null,
    async (url: string) => {
      const response = await fetch(url, { method: 'POST' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Status pembayaran belum tersedia.')
      return result
    },
    {
      refreshInterval: (result) => result && result.status !== 'pending' ? 0 : 25_000,
      revalidateOnFocus: true,
      dedupingInterval: 10_000,
    },
  )
  const adminKey = admin && tab === 'admin' ? '/api/nokos/admin/settings' : null
  const { data: adminSettings, mutate: mutateAdmin } = useSWR(adminKey, fetchJson, { revalidateOnFocus: false })
  const isSmscode = data?.otpProviderKind === 'smscode'
  const catalogKey = data?.otpConfigured && isSmscode
    ? `/api/nokos/catalog?countryId=${encodeURIComponent(countryId)}&serviceId=${encodeURIComponent(serviceId)}`
    : null
  const { data: liveCatalog, error: liveCatalogError, isLoading: liveCatalogLoading, mutate: mutateLiveCatalog } = useSWR<LiveCatalog>(catalogKey, fetchJson, {
    refreshInterval: 60_000,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
    revalidateOnFocus: true,
    dedupingInterval: 10_000,
  })

  useEffect(() => {
    const stored = window.sessionStorage.getItem('nokos-resend-cooldowns')
    try {
      const parsed = stored ? JSON.parse(stored) as Record<string, number> : {}
      setResendCooldowns(Object.fromEntries(Object.entries(parsed).filter(([, value]) => value > Date.now())))
      const pending = window.sessionStorage.getItem('nokos-pending-resends')
      if (pending) setPendingResends(JSON.parse(pending) as Record<string, number>)
    } catch {
      window.sessionStorage.removeItem('nokos-resend-cooldowns')
      window.sessionStorage.removeItem('nokos-pending-resends')
    } finally {
      setStorageReady(true)
    }
  }, [])

  useEffect(() => {
    if (!storageReady) return
    window.sessionStorage.setItem('nokos-resend-cooldowns', JSON.stringify(resendCooldowns))
    window.sessionStorage.setItem('nokos-pending-resends', JSON.stringify(pendingResends))
  }, [pendingResends, resendCooldowns, storageReady])

  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    setResendCooldowns((current) => Object.fromEntries(Object.entries(current).filter(([, value]) => value > tick)))
    setPendingResends((current) => Object.fromEntries(Object.entries(current).filter(([, value]) => value > tick)))
  }, [tick])

  // Webhook SMSCode menyimpan OTP ke database begitu SMS masuk. Browser hanya perlu membaca database
  // kita sendiri (ringan, tanpa menghubungi provider) untuk menampilkan OTP-nya.
  // Yang ditunggu: pesanan aktif tanpa OTP, atau pesanan yang baru "Kirim Ulang" (menunggu OTP baru).
  // Interval makin jarang kalau OTP belum datang: 4 dtk (menit pertama), 10 dtk (sampai menit ke-5), lalu 30 dtk.
  const waitingOrderKey = data?.otpWebhookEnabled
    ? data.orders
      .filter((order) => order.status === 'active' && new Date(order.expiresAt).getTime() > Date.now() && (!order.otp || habisResend[order.id]))
      .map((order) => `${order.id}|${habisResend[order.id] ? resendAtRef.current[order.id] ?? new Date(order.createdAt).getTime() : new Date(order.createdAt).getTime()}|${order.otp ?? ''}`)
      .join(',')
    : ''
  useEffect(() => {
    if (!waitingOrderKey) return
    const waiting = waitingOrderKey.split(',').map((item) => { const [id, since, otp] = item.split('|'); return { id, since: Number(since), otp: otp || null } })
    let timer = 0
    let stopped = false
    const nextDelay = () => {
      const age = Date.now() - Math.max(...waiting.map((order) => order.since))
      return age < 60_000 ? 4000 : age < 300_000 ? 10_000 : 30_000
    }
    const run = async () => {
      if (stopped) return
      if (!document.hidden) {
        try {
          const results = await Promise.all(waiting.map(({ id }) => fetch(`/api/nokos/orders/${encodeURIComponent(id)}/otp`, { cache: 'no-store' }).then((response) => response.ok ? response.json() : null)))
          let changed = false
          results.forEach((result, index) => {
            if (!result) return
            const { id, otp: known } = waiting[index]
            if (result.status !== 'active') changed = true
            else if (result.otp && result.otp !== known) {
              changed = true
              if (known) {
                setPreviousOtps((current) => ({ ...current, [id]: known }))
                setHabisResend((current) => ({ ...current, [id]: false }))
                showMessage('success', `OTP baru masuk: ${result.otp}`)
              } else showMessage('success', `OTP masuk: ${result.otp}`)
            }
          })
          if (changed) void mutate()
        } catch { /* jaringan putus sementara, coba lagi di putaran berikutnya */ }
      }
      if (!stopped) timer = window.setTimeout(run, nextDelay())
    }
    timer = window.setTimeout(run, nextDelay())
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [waitingOrderKey, mutate])

  useEffect(() => {
    if (pendingDepositVerification?.status === 'paid') void mutate()
  }, [pendingDepositVerification?.status, mutate])

  useEffect(() => {
    if (!adminSettings) return
    setFeePercent(String(adminSettings.feePercent))
    setExpiryMinutes(String(adminSettings.otpExpiryMinutes))
    setCooldownSeconds(String(adminSettings.resendCooldownSeconds))
    setOtpConfig({ ...OTP_DEFAULT, ...adminSettings.providers.otp, apiKey: '' })
    setPaymentConfig({ ...PAYMENT_DEFAULT, ...adminSettings.providers.payment, apiKey: '' })
    setOtpKeySet(Boolean(adminSettings.providers.otp.apiKeySet))
    setOtpKeySource(adminSettings.providers.otp.apiKeySource === 'environment' ? 'environment' : adminSettings.providers.otp.apiKeySet ? 'settings' : 'none')
  }, [adminSettings])

  const countryOptions = isSmscode ? liveCatalog?.countries ?? [] : COUNTRIES
  const serviceOptions = isSmscode ? liveCatalog?.services ?? [] : SERVICES
  const selectedOffer = isSmscode
    ? liveCatalog?.products.find((product) => product.id === selectedProductId && product.available > 0)
      ?? liveCatalog?.products.find((product) => product.available > 0)
      ?? null
    : null
  const fallbackQuote = useMemo(() => quotePrice(countryId, serviceId, data?.settings.feePercent ?? 20), [countryId, serviceId, data?.settings.feePercent])
  const quote: SelectedQuote | null = isSmscode
    ? selectedOffer ? { cost: selectedOffer.price, price: selectedOffer.salePrice, providerProductId: selectedOffer.id } : null
    : fallbackQuote
  const quoteStatus = data?.otpConfigured && isSmscode
    ? liveCatalogLoading ? 'Memuat negara, layanan, harga, dan stok…' : liveCatalogError?.message ?? (!selectedOffer ? liveCatalog?.productsError ?? 'Produk tidak tersedia untuk pilihan ini.' : '')
    : ''

  useEffect(() => {
    if (!isSmscode || !liveCatalog?.countries.length) return
    if (!liveCatalog.countries.some((country) => country.id === countryId)) setCountryId(liveCatalog.countries[0].id)
  }, [countryId, isSmscode, liveCatalog?.countries])

  useEffect(() => {
    if (!isSmscode || !liveCatalog?.services.length) return
    if (!liveCatalog.services.some((service) => service.id === serviceId)) {
      const recommendedService = liveCatalog.services.find((service) => service.name.toLowerCase().replace(/[^a-z0-9]/g, '') === 'whatsapp')
      setServiceId((recommendedService ?? liveCatalog.services[0]).id)
      setSelectedProductId('')
    }
  }, [isSmscode, liveCatalog?.services, serviceId])

  useEffect(() => {
    if (!selectedProductId || !liveCatalog?.products.length) return
    if (!liveCatalog.products.some((product) => product.id === selectedProductId)) setSelectedProductId('')
  }, [liveCatalog?.products, selectedProductId])

  function changeCountry(value: string) {
    setCountryId(value)
    setSelectedProductId('')
  }

  function changeService(value: string) {
    setServiceId(value)
    setSelectedProductId('')
  }
  const activeOrders = data?.orders.filter((order) => order.status === 'active' && new Date(order.expiresAt).getTime() > tick) ?? []
  const latestTransactions = data?.transactions.slice(0, 5) ?? []

  const showMessage = (tone: 'success' | 'error', text: string) => {
    setNotice({ tone, text })
    window.setTimeout(() => setNotice(null), 4200)
  }

  async function buyNumber(jumlah = 1) {
    if (!data?.otpConfigured) {
      showMessage('error', 'Provider OTP belum dikonfigurasi oleh admin.')
      return
    }
    if (!quote) {
      showMessage('error', quoteStatus || 'Harga layanan belum tersedia.')
      return
    }
    let refreshCatalogAfterConflict = false
    setBusy('buy')
    setNotice(null)
    let berhasil = 0
    try {
      // Satu nomor = satu pesanan. Dikirim berurutan supaya saldo dan stok dicek tiap nomor.
      for (; berhasil < jumlah; berhasil++) {
        const response = await fetch('/api/nokos/orders', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ countryId, serviceId, productId: quote.providerProductId }),
        })
        const result = await response.json()
        if (!response.ok) {
          if (response.status === 409 && catalogKey) {
            refreshCatalogAfterConflict = true
            setBusy('catalog-refresh')
            void mutateLiveCatalog(() => fetchJson(`${catalogKey}&refresh=1`), { revalidate: false })
              .catch(() => undefined)
              .finally(() => setBusy(null))
          }
          throw new Error(messageOf(result))
        }
      }
      showMessage('success', `${berhasil} nomor berhasil dibuat.`)
    } catch (reason) {
      const pesan = reason instanceof Error ? reason.message : 'Pembelian gagal.'
      showMessage('error', berhasil ? `${berhasil} dari ${jumlah} nomor berhasil. Sisanya gagal: ${pesan}` : pesan)
    } finally {
      void mutate()
      if (berhasil) setTab('orders')
      if (!refreshCatalogAfterConflict) setBusy(null)
    }
  }

  // === LOGIKA RESEND + CEK OTP LAGI ===
  // Cek = POST /otp + header x-otp-background-poll
  // Resend = POST /otp TANPA header + body { action: 'resend' } -> backend manggil resendPath ke smscode, biar OTP baru bisa muncul lagi
  // Abis Resend -> tombol jadi Cek OTP Lagi
  async function requestOtp(orderId: string, mode: 'check' | 'resend' = 'check') {
    const previousOtp = data?.orders.find((order) => order.id === orderId)?.otp
    setBusy(orderId)
    setNotice(null)
    try {
      const isResend = mode === 'resend'
      const response = await fetch(`/api/nokos/orders/${encodeURIComponent(orderId)}/otp`, {
        method: 'POST',
        headers: isResend ? { 'Content-Type': 'application/json' } : { 'x-otp-background-poll': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify(isResend ? { action: 'resend' } : { action: 'check' }),
        cache: 'no-store',
      })
      const text = await response.text()
      let result: any = {}
      try { result = text ? JSON.parse(text) : {} } catch { throw new Error('Server error, coba lagi.') }
      if (!response.ok) throw new Error(messageOf(result))

      if (isResend) {
        resendAtRef.current[orderId] = Date.now()
        setHabisResend((current) => ({ ...current, [orderId]: true }))
        showMessage('success', 'Kirim ulang diminta. OTP baru akan muncul otomatis, atau pencet Cek OTP Lagi setelah 30 detik.')
        await mutate()
        setResendCooldowns((current) => ({ ...current, [orderId]: Date.now() + 30_000 }))
        return
      }

      setHabisResend((current) => ({ ...current, [orderId]: false }))

      if (result.otp && previousOtp && result.otp !== previousOtp) {
        setPreviousOtps((current) => ({ ...current, [orderId]: previousOtp }))
        showMessage('success', `OTP baru masuk: ${result.otp}`)
      } else if (result.otp && !previousOtp) {
        showMessage('success', `OTP masuk: ${result.otp}`)
      } else if (result.otp && result.otp === previousOtp) {
        showMessage('error', 'Belum ada OTP baru. OTP masih sama.')
      } else {
        showMessage('error', result.message || 'Belum ada SMS masuk. Coba cek lagi 30 detik lagi.')
      }
      await mutate()
      setResendCooldowns((current) => ({ ...current, [orderId]: Date.now() + 30_000 }))
    } catch (reason) {
      showMessage('error', reason instanceof Error ? reason.message : 'Belum ada SMS masuk.')
    } finally {
      setBusy(null)
    }
  }

  const otpPollInFlight = useRef<string | null>(null)

  async function createDeposit() {
    const amount = Number(amountDraft || depositAmount)
    setBusy('deposit')
    setNotice(null)
    try {
      const response = await fetch('/api/nokos/deposits', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(messageOf(result))
      setDeposit(result.deposit)
      setAmountDraft('')
      await mutate()
    } catch (reason) {
      showMessage('error', reason instanceof Error ? reason.message : 'QR belum dapat dibuat.')
    } finally {
      setBusy(null)
    }
  }

  async function verifyDeposit(item: Deposit) {
    setBusy(item.id)
    try {
      const response = await fetch(`/api/nokos/deposits/${encodeURIComponent(item.id)}/verify`, { method: 'POST' })
      const result = await response.json()
      if (!response.ok) throw new Error(messageOf(result))
      await mutate()
      if (result.status === 'paid') {
        setDeposit(null)
        showMessage('success', 'Pembayaran terkonfirmasi dan saldo sudah ditambahkan.')
      } else if (result.status === 'pending') {
        showMessage('error', 'Pembayaran belum terdeteksi. Periksa lagi setelah QR dibayar.')
      } else {
        setDeposit(null)
        showMessage('error', `Status pembayaran: ${result.status}.`)
      }
    } catch (reason) {
      showMessage('error', reason instanceof Error ? reason.message : 'Status pembayaran belum dapat diperiksa.')
    } finally {
      setBusy(null)
    }
  }

  async function saveAdminSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy('admin')
    setAdminError('')
    setAdminSaved(false)
    try {
      const response = await fetch('/api/nokos/admin/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          feePercent, otpExpiryMinutes: expiryMinutes, resendCooldownSeconds: cooldownSeconds,
          providers: { otp: otpConfig, payment: paymentConfig },
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(messageOf(result))
      setAdminSaved(true)
      setOtpTestStatus(null)
      setOtpConfig((config) => ({ ...config, apiKey: '' }))
      setPaymentConfig((config) => ({ ...config, apiKey: '' }))
      setOtpKeySet(Boolean(result.providers.otp.apiKeySet))
      setOtpKeySource(result.providers.otp.apiKeySource === 'environment' ? 'environment' : result.providers.otp.apiKeySet ? 'settings' : 'none')
      await Promise.all([mutate(), mutateAdmin()])
    } catch (reason) {
      setAdminError(reason instanceof Error ? reason.message : 'Pengaturan gagal disimpan.')
    } finally {
      setBusy(null)
    }
  }

  async function testOtpConnection() {
    setOtpTestBusy(true)
    setOtpTestStatus(null)
    try {
      const response = await fetch('/api/nokos/admin/settings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp: otpConfig }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(messageOf(result))
      const catalog = result.catalog
      const productSummary = catalog.productCount === null
        ? 'belum ada layanan untuk menguji produk'
        : `${catalog.productCount} produk pada ${catalog.serviceName}`
      setOtpTestStatus({
        tone: 'success',
        text: `Provider tersambung (${result.apiKeySource === 'environment' ? 'token environment' : 'token admin'}). Saldo API: ${formatIDR(Number(result.balance))}. Katalog: ${catalog.countryCount} negara, ${catalog.serviceCount} layanan${catalog.countryName ? ` di ${catalog.countryName}` : ''}, ${productSummary}.${catalog.serviceCount === 0 && typeof catalog.rawServiceRowCount === 'number' ? ` Respons mentah: ${catalog.rawServiceRowCount} baris untuk country_id ${catalog.countryProviderId}.` : ''}`, 
      })
    } catch (reason) {
      setOtpTestStatus({ tone: 'error', text: reason instanceof Error ? reason.message : 'Tes provider gagal.' })
    } finally {
      setOtpTestBusy(false)
    }
  }

  function useSmscodePreset() {
    setOtpConfig((current) => ({
      ...current,
      name: 'Provider OTP',
      baseUrl: 'https://api.smscode.gg/v1',
      headerName: 'Authorization',
      headerPrefix: 'Bearer ',
      purchasePath: '/orders/create',
      resendPath: '/orders/resend',
      statusPath: '/orders/{order_id}',
    }))
    setOtpTestStatus(null)
  }

  if (isLoading) return <div className="nokos"><PortalLoading /></div>
  if (error || !data) return <div className="nokos"><div className="center-state"><div className="state-card"><CircleAlert aria-hidden="true"/><h1>Portal belum dapat dimuat</h1><p>{error?.message ?? 'Periksa koneksi lalu coba kembali.'}</p><button className="button button-primary" onClick={() => mutate()}>Coba lagi</button></div></div></div>

  const navItems = admin ? [...NAV, { id: 'admin' as const, label: 'Admin', icon: ShieldCheck }] : NAV
  const openDeposit = () => router.push('/isi-saldo')

  return (
    <div className="nokos flex flex-col gap-6">
      <header className="nk-head">
        <div>
          <h1>Nokos Esaa Setia</h1>
          <p>Nomor virtual dan OTP, langsung dari dashboard.</p>
        </div>
        <button className="nk-wallet" onClick={openDeposit}>
          <strong>{formatIDR(data.balance)}</strong>
          <b><Plus className="size-4" aria-hidden="true" /></b>
          <span className="sr-only">Isi saldo</span>
        </button>
      </header>

      <nav aria-label="Menu nokos" className="nk-nav">
        {navItems.map((item) => (
          <button key={item.id} onClick={() => setTab(item.id)} aria-current={tab === item.id ? 'page' : undefined}>
            <item.icon aria-hidden="true" />
            {item.label}
          </button>
        ))}
      </nav>

      <div className="page-content">
        {notice && <div className={`toast-banner ${notice.tone}`} role="status"><span>{notice.text}</span><button aria-label="Tutup pemberitahuan" onClick={() => setNotice(null)}><X aria-hidden="true"/></button></div>}
{tab === 'home' && <HomeTab data={data} quote={quote} quoteStatus={quoteStatus} countryId={countryId} serviceId={serviceId} setCountryId={changeCountry} setServiceId={changeService} countries={countryOptions} services={serviceOptions} offers={isSmscode ? liveCatalog?.products ?? [] : []} selectedProductId={selectedOffer?.id ?? ''} setSelectedProductId={setSelectedProductId} smsCode={Boolean(isSmscode)} setTab={setTab} onBuy={buyNumber} busy={busy} onDeposit={openDeposit} />}
      {tab === 'buy' && <BuyTab data={data} quote={quote} quoteStatus={quoteStatus} countryId={countryId} serviceId={serviceId} setCountryId={changeCountry} setServiceId={changeService} countries={countryOptions} services={serviceOptions} offers={isSmscode ? liveCatalog?.products ?? [] : []} selectedProductId={selectedOffer?.id ?? ''} setSelectedProductId={setSelectedProductId} smsCode={Boolean(isSmscode)} onBuy={buyNumber} busy={busy} />}
          {tab === 'orders' && <OrdersTab orders={data.orders} previousOtps={previousOtps} habisResend={habisResend} resendCooldowns={resendCooldowns} pendingResends={pendingResends} tick={tick} cooldownSeconds={data.settings.resendCooldownSeconds} busy={busy} onRequestOtp={requestOtp} onCancel={async (id) => { setBusy(id); try { const response = await fetch(`/api/nokos/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST' }); const result = await response.json(); if (!response.ok) throw new Error(messageOf(result)); void mutate(); showMessage('success', `Pesanan dibatalkan dan saldo ${formatIDR(Number(result.refunded))} dikembalikan.`) } catch (reason) { showMessage('error', reason instanceof Error ? reason.message : 'Pembatalan gagal.') } finally { setBusy(null) } }} />}
          {tab === 'history' && <HistoryTab transactions={data.transactions} deposits={data.deposits} onVerify={verifyDeposit} busy={busy} />}
          {tab === 'admin' && admin && <AdminBusinessSummary />}
          {tab === 'admin' && admin && <AdminTab paymentConfig={paymentConfig} setPaymentConfig={setPaymentConfig} paymentKeySet={data.paymentConfigured} feePercent={feePercent} setFeePercent={setFeePercent} expiryMinutes={expiryMinutes} setExpiryMinutes={setExpiryMinutes} cooldownSeconds={cooldownSeconds} setCooldownSeconds={setCooldownSeconds} otpConfig={otpConfig} setOtpConfig={setOtpConfig} otpKeySet={otpKeySet} otpKeySource={otpKeySource} paymentConfigured={data.paymentConfigured} paymentWebhookUrl={data.paymentWebhookUrl} otpWebhookEnabled={data.otpWebhookEnabled} otpWebhookUrl={data.otpWebhookUrl} otpTestBusy={otpTestBusy} otpTestStatus={otpTestStatus} onTestOtp={testOtpConnection} onUseSmscode={useSmscodePreset} busy={busy} error={adminError} saved={adminSaved} onSubmit={saveAdminSettings} />}
      </div>

      {deposit && <DepositDialog deposit={deposit} amount={depositAmount} setAmount={setDepositAmount} verificationStatus={pendingDepositVerification?.status} onCreate={createDeposit} onVerify={verifyDeposit} onAutoPaid={() => { setDeposit(null); showMessage('success', 'Pembayaran terkonfirmasi dan saldo sudah ditambahkan.') }} onClose={() => setDeposit(null)} busy={busy} />}
    </div>
  )
}

function HomeTab({ data, quote, quoteStatus, countryId, serviceId, setCountryId, setServiceId, countries, services, offers, selectedProductId, setSelectedProductId, smsCode, setTab, onBuy, busy, onDeposit }: {
  data: PortalData; quote: SelectedQuote | null; quoteStatus: string; countryId: string; serviceId: string
  setCountryId: (value: string) => void; setServiceId: (value: string) => void
  countries: { id: string; name: string; dial: string }[]; services: { id: string; name: string }[]
  offers: CatalogOffer[]; selectedProductId: string; setSelectedProductId: (value: string) => void; smsCode: boolean
  setTab: (tab: PageTab) => void; onBuy: (jumlah: number) => void; busy: string | null; onDeposit: () => void
}) {
  return <>
    <div className="welcome-row"><div><div className="eyebrow"><span className="status-dot"/> LAYANAN NOMOR VIRTUAL</div><h1>Selamat datang, {data.user.name.split(' ')[0] || 'Sobat'}.</h1><p>Kelola nomor OTP dan saldo kamu dari satu tempat.</p></div><div className="date-chip"><Clock3 aria-hidden="true"/> OTP aktif {data.settings.otpExpiryMinutes} menit</div></div>
    <section className="balance-card">
      <div className="balance-card-top"><div><span className="balance-caption">SALDO TERSEDIA</span><p className="balance-amount">{formatIDR(data.balance)}</p></div><span className="balance-icon"><Wallet aria-hidden="true"/></span></div>
      <div className="balance-card-bottom"><span><span className="online-dot"/> Akun aktif</span><button onClick={onDeposit}>Isi saldo <ArrowRight aria-hidden="true"/></button></div>
    </section>
    <BuyCard quote={quote} quoteStatus={quoteStatus} countryId={countryId} serviceId={serviceId} setCountryId={setCountryId} setServiceId={setServiceId} countries={countries} services={services} offers={offers} selectedProductId={selectedProductId} setSelectedProductId={setSelectedProductId} smsCode={smsCode} onBuy={onBuy} busy={busy} />
    <section className="section-block"><div className="section-heading"><div><span className="eyebrow">AKTIVITAS</span><h2>Transaksi terbaru</h2></div><button className="text-action" onClick={() => setTab('history')}>Lihat semua <ArrowRight aria-hidden="true"/></button></div><TransactionList transactions={data.transactions.slice(0, 4)} /></section>
  </>
}

function BuyTab({ data, quote, quoteStatus, countryId, serviceId, setCountryId, setServiceId, countries, services, offers, selectedProductId, setSelectedProductId, smsCode, onBuy, busy }: {
  data: PortalData; quote: SelectedQuote | null; quoteStatus: string; countryId: string; serviceId: string
  setCountryId: (value: string) => void; setServiceId: (value: string) => void
  countries: { id: string; name: string; dial: string }[]; services: { id: string; name: string }[]
  offers: CatalogOffer[]; selectedProductId: string; setSelectedProductId: (value: string) => void; smsCode: boolean
  onBuy: (jumlah: number) => void; busy: string | null
}) {
  return <>
    <PageIntro eyebrow="KATALOG NOMOR" title="Pilih nomor virtual" description="Satu pembelian membuat satu nomor. Minta ulang SMS OTP berkali-kali selama masa aktif." />
    {!data.otpConfigured && <div className="inline-alert"><CircleAlert aria-hidden="true"/><span>Provider OTP belum diatur admin. Pembelian nomor akan tersedia setelah koneksi API disimpan.</span></div>}
    <BuyCard quote={quote} quoteStatus={quoteStatus} countryId={countryId} serviceId={serviceId} setCountryId={setCountryId} setServiceId={setServiceId} countries={countries} services={services} offers={offers} selectedProductId={selectedProductId} setSelectedProductId={setSelectedProductId} smsCode={smsCode} onBuy={onBuy} busy={busy} expanded />
    <div className="info-note"><ShieldCheck aria-hidden="true"/><p>Nomor yang sama tetap aktif setelah OTP diterima. Tombol minta ulang hanya berhenti saat masa aktif nomor habis.</p></div>
  </>
}

function SearchableCatalogSelect({ label, searchLabel, options, value, onChange, emptyLabel }: {
  label: string
  searchLabel: string
  options: { id: string; label: string }[]
  value: string
  onChange: (value: string) => void
  emptyLabel: string
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const selected = options.find((option) => option.id === value)
  const filtered = options.filter((option) => option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const selectId = `${searchLabel.replaceAll(' ', '-')}-input`
  const listId = `${searchLabel.replaceAll(' ', '-')}-options`

  function choose(option: { id: string; label: string }) {
    onChange(option.id)
    setQuery('')
    setOpen(false)
  }

  return <div className="field-label searchable-catalog-label"><label htmlFor={selectId}>{label}</label><span className="searchable-select-wrap">
    <Search aria-hidden="true" />
    <input
      id={selectId}
      className="text-input searchable-select-input"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={open}
      aria-controls={listId}
      aria-activedescendant={open && filtered.length ? `${searchLabel.replaceAll(' ', '-')}-option-${activeIndex}` : undefined}
      autoComplete="off"
      placeholder={searchLabel}
      value={open ? query : selected?.label ?? ''}
      disabled={!options.length}
      onFocus={() => { setQuery(''); setActiveIndex(0); setOpen(true) }}
      onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); setOpen(true) }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          setOpen(true)
          setActiveIndex((index) => Math.min(index + 1, filtered.length - 1))
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          setActiveIndex((index) => Math.max(index - 1, 0))
        } else if (event.key === 'Enter' && open && filtered[activeIndex]) {
          event.preventDefault()
          choose(filtered[activeIndex])
        } else if (event.key === 'Escape') {
          setOpen(false)
          setQuery('')
        }
      }}
      onBlur={() => { setOpen(false); setQuery('') }}
    />
    {open && <div className="searchable-options" id={listId} role="listbox" aria-label={label}>
      {filtered.length ? filtered.map((option, index) => <div
        className="searchable-option"
        id={`${searchLabel.replaceAll(' ', '-')}-option-${index}`}
        key={option.id}
        role="option"
        aria-selected={option.id === value}
        data-active={index === activeIndex}
        onMouseDown={(event) => event.preventDefault()}
        onMouseEnter={() => setActiveIndex(index)}
        onClick={() => choose(option)}
      >{option.label}</div>) : <span className="searchable-empty" role="status">{emptyLabel}</span>}
    </div>}
  </span></div>
}

function BuyCard({ quote, quoteStatus, countryId, serviceId, setCountryId, setServiceId, countries, services, offers, selectedProductId, setSelectedProductId, smsCode, onBuy, busy, expanded = false }: {
  quote: SelectedQuote | null; quoteStatus?: string; countryId: string; serviceId: string
  setCountryId: (value: string) => void; setServiceId: (value: string) => void
  countries: { id: string; name: string; dial: string }[]; services: { id: string; name: string }[]
  offers: CatalogOffer[]; selectedProductId: string; setSelectedProductId: (value: string) => void; smsCode: boolean
  onBuy: (jumlah: number) => void; busy: string | null; expanded?: boolean
}) {
  const [cari, setCari] = useState('')
  const [cariNegara, setCariNegara] = useState('')
  const negara = countries.filter((country) => `${country.name} +${country.dial.replace(/\D/g, '')}`.toLowerCase().includes(cariNegara.trim().toLowerCase()))
    .sort((a, b) => Number(b.id === 'id') - Number(a.id === 'id')) // Indonesia selalu paling depan
  const [semua, setSemua] = useState(false)
  const cocok = services.filter((service) => service.name.toLowerCase().includes(cari.trim().toLowerCase()))
  const rapi = (nama: string) => nama.toLowerCase().replace(/[^a-z0-9]/g, '')
  const utama = ['whatsapp', 'tiktok', 'shopee', 'telegram', 'instagram', 'google', 'dana', 'twitter'].flatMap((kunci) => {
    // Google, YouTube, dan Gmail satu layanan: utamakan nama gabungan, urutan katanya bebas.
    const gabungan = kunci === 'google' ? services.find((service) => /google|gmail|youtube/.test(rapi(service.name)) && ['google', 'youtube', 'gmail'].filter((kata) => rapi(service.name).includes(kata)).length > 1) : undefined
    const pas = gabungan ?? services.find((service) => rapi(service.name) === kunci) ?? services.find((service) => rapi(service.name).startsWith(kunci))
      ?? (kunci === 'twitter' ? services.find((service) => rapi(service.name).includes('twitter')) : undefined)
    return pas ? [pas] : []
  })
  const tampil = cari || semua ? cocok : utama.length ? utama : cocok.slice(0, 5)
  const [pilihan, setPilihan] = useState('')
  const loading = busy === 'buy' || busy === 'catalog-refresh'
  const [buka, setBuka] = useState(false)
  const [jumlah, setJumlah] = useState(1)
  const stok = offers.find((offer) => offer.id === selectedProductId)?.available ?? 5
  const maks = Math.max(1, Math.min(5, stok))
  const qty = Math.min(jumlah, maks)
  return <section className={`nk-picker ${expanded ? 'nk-picker-expanded' : ''}`}>
    <h2>Pilih negara</h2>
    <input className="text-input" type="search" aria-label="Cari negara" placeholder="Cari negara atau kode, mis. +62" value={cariNegara} onChange={(event) => setCariNegara(event.target.value)} />
    {!negara.length && countries.length > 0 && <small>Negara tidak ditemukan.</small>}
    <div className="nk-countries">{negara.map((country) => <button type="button" key={country.id} aria-pressed={country.id === countryId} onClick={() => setCountryId(country.id)}><span aria-hidden="true">{flagOf(country.id)}</span>{country.name}<small>+{country.dial.replace(/\D/g, '')}</small></button>)}</div>
    <h2>Pilih layanan</h2>
    <input className="text-input" type="search" aria-label="Cari layanan" placeholder="Cari layanan" value={cari} onChange={(event) => setCari(event.target.value)} />
    <div className="nk-services">{tampil.map((service) => <button type="button" key={service.id} aria-pressed={service.id === serviceId} onClick={() => { setServiceId(service.id); setJumlah(1); setPilihan(''); setBuka(true) }}><ServiceIcon name={service.name} /><span>{service.name}</span></button>)}</div>
    {!cari && services.length > tampil.length - (semua ? 1 : 0) && <button type="button" className="text-action" onClick={() => setSemua(!semua)}>{semua ? 'Tampilkan sedikit' : `Lihat semua (${services.length})`}</button>}
    {buka && <div className="modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget && !loading) setBuka(false) }}><div className="dialog-card nk-sheet" role="dialog" aria-modal="true" aria-label="Pilih harga">
      <div className="dialog-head"><h2>Pilih harga {services.find((service) => service.id === serviceId)?.name}</h2><button type="button" className="icon-button" aria-label="Tutup" disabled={loading} onClick={() => setBuka(false)}><X aria-hidden="true"/></button></div>
      {smsCode && <div className="nk-offers">{offers.map((offer) => <button type="button" key={offer.id} aria-pressed={offer.id === pilihan} disabled={offer.available === 0 || loading} onClick={() => { setSelectedProductId(offer.id); setPilihan(offer.id); setJumlah(1) }}><span>{offer.name}<small>{offer.available ? `stok ${offer.available}` : 'stok habis'}</small></span><strong>{formatIDR(offer.salePrice)}</strong></button>)}</div>}
      {quoteStatus && <p className="quote-status" role="status">{quoteStatus}</p>}
      {!smsCode && quote && <div className="nk-offers"><button type="button" aria-pressed={pilihan === 'tetap'} onClick={() => setPilihan('tetap')}><span>Harga per nomor</span><strong>{formatIDR(quote.price)}</strong></button></div>}
    </div></div>}
    {buka && quote && pilihan === (smsCode ? selectedProductId : 'tetap') && <div className="modal-backdrop" role="presentation" style={{ zIndex: 60, alignItems: 'center', padding: 20 }} onClick={(event) => { if (event.target === event.currentTarget && !loading) setPilihan('') }}><div className="dialog-card nk-sheet" role="dialog" aria-modal="true" aria-label="Jumlah nomor">
      <div className="dialog-head"><h2>Detail nomor</h2><button type="button" className="icon-button" aria-label="Kembali" disabled={loading} onClick={() => setPilihan('')}><X aria-hidden="true"/></button></div>
      <dl className="nk-detail">
        <dt>Layanan</dt><dd>{services.find((service) => service.id === serviceId)?.name}</dd>
        <dt>Negara</dt><dd>{flagOf(countryId)} {countries.find((country) => country.id === countryId)?.name} (+{countries.find((country) => country.id === countryId)?.dial.replace(/\D/g, '')})</dd>
        {smsCode && <><dt>Operator</dt><dd>{offers.find((offer) => offer.id === selectedProductId)?.name}</dd></>}
        <dt>Harga per nomor</dt><dd>{formatIDR(quote.price)}</dd>
      </dl>
      <div className="nk-qty"><span>Jumlah nomor<small>Maksimal {maks}</small></span><div><button type="button" aria-label="Kurangi" disabled={qty <= 1 || loading} onClick={() => setJumlah(qty - 1)}>−</button><output>{qty}</output><button type="button" aria-label="Tambah" disabled={qty >= maks || loading} onClick={() => setJumlah(qty + 1)}>+</button></div></div>
      <button type="button" className="button button-primary button-wide" disabled={loading || !quote} onClick={async () => { await onBuy(qty); setBuka(false) }}>{loading && <LoaderCircle className="spin" aria-hidden="true"/>}{loading ? 'Memproses…' : quote ? `Beli sekarang · ${formatIDR(quote.price * qty)}` : 'Beli sekarang'}</button>
    </div></div>}
  </section>
}

function flagOf(id: string) {
  return /^[a-z]{2}$/i.test(id) ? String.fromCodePoint(...[...id.toUpperCase()].map((c) => 127397 + c.charCodeAt(0))) : '🌐'
}

// Urutan logo: file sendiri di public/layanan/<slug>.png, lalu Simple Icons, terakhir huruf awal.
const MEREK: Record<string, string> = { whatsapp: '#25d366', tiktok: '#000000', shopee: '#ee4d2d', telegram: '#26a5e4', instagram: '#e4405f', google: '#4285f4', dana: '#118eea', twitter: '#000000', youtube: '#ff0000', gmail: '#ea4335', facebook: '#0866ff', discord: '#5865f2', gojek: '#00aa13', grab: '#00b14f', tokopedia: '#42b549' }

function ServiceIcon({ name }: { name: string }) {
  const bersih = name.toLowerCase().split('/')[0].replace(/[^a-z0-9]/g, '')
  const slug = bersih.includes('twitter') ? 'twitter' : Object.keys(MEREK).find((merek) => bersih.startsWith(merek)) ?? bersih
  const [gagal, setGagal] = useState({ slug: '', kali: 0 })
  const kali = gagal.slug === slug ? gagal.kali : 0
  const sumber = [`/layanan/${slug}.png`, `https://cdn.simpleicons.org/${slug === 'twitter' ? 'x' : slug}/white`]
  const hue = [...slug].reduce((total, c) => total + c.charCodeAt(0) * 7, 0) % 360
  return <i className="nk-logo" style={{ background: MEREK[slug] ?? `hsl(${hue} 65% 45%)` }} aria-hidden="true">
    {kali < sumber.length ? <img key={sumber[kali]} src={sumber[kali]} alt="" style={kali === 1 ? { padding: 9, objectFit: 'contain' } : undefined} onError={() => setGagal({ slug, kali: kali + 1 })} /> : name.charAt(0)}
  </i>
}

function OrdersTab({ orders, previousOtps, habisResend, resendCooldowns, pendingResends, tick, cooldownSeconds, busy, onRequestOtp, onCancel }: {
  orders: Order[]; previousOtps: Record<string, string>; habisResend: Record<string, boolean>; resendCooldowns: Record<string, number>; pendingResends: Record<string, number>; tick: number; cooldownSeconds: number; busy: string | null; onRequestOtp: (id: string, mode?: 'check' | 'resend') => void; onCancel: (id: string) => void
  }) {
  const [disalin, setDisalin] = useState('')
  const active = orders.filter((order) => order.status === 'active' && new Date(order.expiresAt).getTime() > tick)
  const history = orders.filter((order) => !active.includes(order))
  return <>
    <PageIntro eyebrow="PESANAN SAYA" title="Pesanan aktif" description="Cek SMS atau minta ulang OTP di nomor yang sama sampai waktu habis." />
    {active.length ? <div className="order-list">{active.map((order) => {
      const expires = new Date(order.expiresAt).getTime()
      const left = Math.max(0, Math.floor((expires - tick) / 1000))
      const cancelLeft = Math.max(0, Math.ceil((new Date(order.createdAt).getTime() + 120_000 - tick) / 1000))
      const isHabisResend = habisResend[order.id]
      // OTP sudah muncul => Kirim Ulang OTP langsung bisa ditekan, tanpa jeda.
      // Cek OTP pertama juga kena jeda 30 detik sejak pesanan dibuat (OTP biasanya masuk sendiri lewat webhook).
      const firstCheckAt = !order.otp && !isHabisResend ? new Date(order.createdAt).getTime() + 30_000 : 0
      const wait = order.otp && !isHabisResend ? 0 : Math.min(30, Math.max(0, Math.ceil((Math.max(resendCooldowns[order.id] ?? 0, firstCheckAt) - tick) / 1000)))
      const buttonMode = isHabisResend ? 'check' as const : order.otp ? 'resend' as const : 'check' as const
      return <article className="order-card" key={order.id}>
        <div className="order-card-head"><div className="order-service"><span className="service-icon"><Smartphone aria-hidden="true"/></span><div><strong>{order.serviceName}</strong><small>{order.countryName} · {formatDate(order.createdAt)}</small></div></div><span className="live-badge"><span className="online-dot"/> AKTIF</span></div>
        <div className="order-number-row"><span>Nomor virtual</span><div className="nk-number"><button type="button" aria-label="Salin nomor" onClick={() => void navigator.clipboard?.writeText(order.phoneNumber).then(() => { setDisalin(order.id); window.setTimeout(() => setDisalin(''), 1500) })}>{disalin === order.id ? <Check aria-hidden="true"/> : <Copy aria-hidden="true"/>}</button><strong>{order.phoneNumber}</strong></div></div>
        <div className="otp-display"><div><span>OTP TERBARU</span><strong>{order.otp || '------'}</strong></div><button onClick={() => order.otp && navigator.clipboard?.writeText(order.otp)} disabled={!order.otp} aria-label="Salin kode OTP terbaru"><Copy aria-hidden="true"/></button></div>{previousOtps[order.id] && <div className="otp-display otp-previous"><div><span>OTP SEBELUMNYA</span><strong>{previousOtps[order.id]}</strong></div></div>}
        <div className="order-footer"><span><Clock3 aria-hidden="true"/> Sisa {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span><button className="button button-secondary resend-button" onClick={() => onRequestOtp(order.id, buttonMode)} disabled={busy === order.id || wait > 0}>{busy === order.id ? <LoaderCircle className="spin" aria-hidden="true"/> : <RefreshCw aria-hidden="true"/>}{busy === order.id ? (buttonMode === 'resend' ? 'Mengirim ulang...' : 'Mengecek...') : wait > 0 ? `Tunggu ${wait} detik` : isHabisResend ? 'Cek OTP Lagi' : order.otp ? 'Kirim Ulang OTP' : 'Cek OTP'}</button></div>
        <p className="repeat-hint">Permintaan ke-{order.requestCount} · nomor tetap sama sampai timer selesai.</p>{!order.otp && <div className="cancel-order-area">{cancelLeft > 0 ? <p className="cancel-hint">Tombol batal & refund tersedia dalam {Math.floor(cancelLeft / 60)}:{String(cancelLeft % 60).padStart(2, '0')}</p> : <button className="button button-danger cancel-order" onClick={() => onCancel(order.id)} disabled={busy === order.id}>{busy === order.id ? 'Memproses refund…' : 'Batal & refund saldo'}</button>}</div>}
      </article>
    })}</div> : <EmptyState icon={Smartphone} title="Belum ada nomor aktif" description="Nomor yang baru dibeli akan muncul di sini." />}
    {history.length > 0 && <section className="section-block"><div className="section-heading"><div><span className="eyebrow">SELESAI</span><h2>Pesanan sebelumnya</h2></div></div><div className="transaction-list">{history.slice(0, 6).map((order) => <div className="transaction-row" key={order.id}><span className="transaction-icon dim"><Clock3 aria-hidden="true"/></span><span className="transaction-copy"><strong>{order.serviceName} · {order.phoneNumber}</strong><small>{formatDate(order.createdAt)}</small></span><span className="status-muted">Berakhir</span></div>)}</div></section>}
  </>
}

function HistoryTab({ transactions, deposits, onVerify, busy }: { transactions: Transaction[]; deposits: Deposit[]; onVerify: (deposit: Deposit) => void; busy: string | null }) {
  return <>
    <PageIntro eyebrow="AKTIVITAS AKUN" title="Riwayat transaksi" description="Semua pergerakan saldo dan isi ulang QR tercatat di sini." />
    <section className="history-panel"><div className="section-heading"><div><span className="eyebrow">BUKU SALDO</span><h2>Transaksi</h2></div><span className="count-chip">{transactions.length} catatan</span></div><TransactionList transactions={transactions} emptyMessage="Belum ada transaksi." /></section>
    <section className="history-panel"><div className="section-heading"><div><span className="eyebrow">PEMBAYARAN</span><h2>Isi saldo QR</h2></div></div>{deposits.length ? <div className="transaction-list">{deposits.map((deposit) => <div className="transaction-row" key={deposit.id}><span className={`transaction-icon ${deposit.status === 'paid' ? 'positive' : 'dim'}`}><CreditCard aria-hidden="true"/></span><span className="transaction-copy"><strong>Deposit QR</strong><small>{formatDate(deposit.createdAt)} · {deposit.status}</small></span><span className="transaction-amount">{formatIDR(deposit.amount)}</span>{['pending', 'expired'].includes(deposit.status) && <button className="button button-secondary" onClick={() => onVerify(deposit)} disabled={busy === deposit.id} aria-label={`Cek status pembayaran ${deposit.id}`}>{busy === deposit.id ? <LoaderCircle className="spin" aria-hidden="true"/> : <RefreshCw aria-hidden="true"/>}Cek status</button>}</div>)}</div> : <EmptyInline text="Belum ada pembayaran QR."/>}</section>
  </>
}

function GatewaySelector() {
  const { data, error, mutate } = useSWR<{ active: 'buatqris' | 'kipay'; gateways: { buatqris: boolean; kipay: boolean } }>('/api/nokos/admin/gateway', fetchJson, { revalidateOnFocus: false })
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const options = [
    { id: 'buatqris' as const, name: 'BuatQris', note: 'Gateway lama' },
    { id: 'kipay' as const, name: 'KiPay', note: 'Gateway baru · nominal + kode unik' },
  ]

  async function choose(gateway: 'buatqris' | 'kipay') {
    if (!data || data.active === gateway) return
    setBusy(gateway)
    setMessage('')
    try {
      const response = await fetch('/api/nokos/admin/gateway', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gateway }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gateway belum dapat diganti.')
      await mutate(result, { revalidate: false })
      await mutateGlobal('/api/nokos/portal')
      setMessage(`Gateway aktif sekarang: ${gateway === 'kipay' ? 'KiPay' : 'BuatQris'}.`)
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Gateway belum dapat diganti.')
    } finally {
      setBusy(null)
    }
  }

  return <section className="settings-card">
    <div className="provider-card-heading"><span className="settings-icon"><CreditCard aria-hidden="true"/></span><div><h2>Gateway aktif untuk isi saldo</h2><p>Pilih gateway yang dipakai user saat membuat QRIS baru. Deposit yang sudah dibuat tetap diverifikasi lewat gateway aslinya.</p></div></div>
    {error && <p className="field-error" role="alert">Pengaturan gateway belum dapat dimuat.</p>}
    <div className="admin-fields">
      {options.map((option) => {
        const active = data?.active === option.id
        const configured = data?.gateways[option.id]
        return <button key={option.id} type="button" className={active ? 'button button-primary' : 'button button-secondary'} onClick={() => choose(option.id)} disabled={!data || busy !== null} aria-pressed={active}>
          {busy === option.id ? <LoaderCircle className="spin" aria-hidden="true"/> : active ? <Check aria-hidden="true"/> : <CreditCard aria-hidden="true"/>}
          {option.name}{active ? ' · AKTIF' : ''}<small>{configured ? option.note : 'Kredensial belum diisi'}</small>
        </button>
      })}
    </div>
    {message && <p role="status">{message}</p>}
  </section>
}

function AdminTab({ paymentConfig, setPaymentConfig, paymentKeySet, feePercent, setFeePercent, expiryMinutes, setExpiryMinutes, cooldownSeconds, setCooldownSeconds, otpConfig, setOtpConfig, otpKeySet, otpKeySource, paymentConfigured, paymentWebhookUrl, otpWebhookEnabled, otpWebhookUrl, otpTestBusy, otpTestStatus, onTestOtp, onUseSmscode, busy, error, saved, onSubmit }: {
  paymentConfig: PaymentProviderConfig; setPaymentConfig: (update: (config: PaymentProviderConfig) => PaymentProviderConfig) => void; paymentKeySet: boolean
  feePercent: string; setFeePercent: (value: string) => void; expiryMinutes: string; setExpiryMinutes: (value: string) => void
  cooldownSeconds: string; setCooldownSeconds: (value: string) => void
  otpConfig: OtpProviderConfig; setOtpConfig: (update: (config: OtpProviderConfig) => OtpProviderConfig) => void
  otpKeySet: boolean; otpKeySource: ApiKeySource; paymentConfigured: boolean; paymentWebhookUrl: string; otpWebhookEnabled: boolean; otpWebhookUrl: string; otpTestBusy: boolean; otpTestStatus: OtpTestStatus | null
  onTestOtp: () => void; onUseSmscode: () => void; busy: string | null; error: string; saved: boolean
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void
}) {
  return <>
    <PageIntro eyebrow="KONTROL SISTEM" title="Pengaturan admin" description="Atur fee global, masa aktif OTP, dan koneksi provider yang dipakai semua akun." />
    <div className="admin-notice"><ShieldCheck aria-hidden="true"/><div><strong>Akses admin terbatas</strong><p>Kredensial provider tersimpan aman di server dan tidak pernah dikirim kembali ke browser.</p></div></div>
    <form className="admin-form" onSubmit={onSubmit}>
      <section className="settings-card"><div className="section-heading"><div><span className="eyebrow">HARGA & WAKTU</span><h2>Aturan layanan</h2></div><Settings2 aria-hidden="true"/></div>
        <div className="admin-fields three"><FieldInput label="Fee global (%)" value={feePercent} onChange={setFeePercent} type="number" min="0" max="100" required />
          <FieldInput label="Masa aktif OTP (menit)" value={expiryMinutes} onChange={setExpiryMinutes} type="number" min="5" max="180" required />
          <FieldInput label="Jeda minta ulang (detik)" value={cooldownSeconds} onChange={setCooldownSeconds} type="number" min="0" max="3600" required />
        </div>
      </section>
      <ProviderSettingsCard title="Provider OTP" subtitle="Koneksi provider REST untuk layanan OTP" icon={Smartphone} config={otpConfig} update={setOtpConfig} keySet={otpKeySet} keySource={otpKeySource} onPreset={onUseSmscode} onTest={/smscode/i.test(otpConfig.name) || otpConfig.baseUrl.includes('smscode.gg') ? onTestOtp : undefined} testBusy={otpTestBusy} testStatus={otpTestStatus} fields={[
        ['name', 'Nama provider', 'text'], ['baseUrl', 'Base URL HTTPS', 'url'], ['apiKey', 'API key', 'password'], ['headerName', 'Nama auth header', 'text'], ['headerPrefix', 'Prefix header', 'text'], ['purchasePath', 'Endpoint beli nomor', 'text'], ['resendPath', 'Endpoint minta ulang', 'text'], ['statusPath', 'Endpoint cek SMS', 'text'],
      ]} />
      <GatewaySelector />
      <ProviderSettingsCard title="Gateway deposit QRIS" subtitle="BuatQris API · token dapat diganti kapan saja" icon={CreditCard} config={paymentConfig} update={setPaymentConfig} keySet={paymentKeySet} fields={[['name', 'Nama gateway', 'text'], ['baseUrl', 'Base URL HTTPS', 'url'], ['apiKey', 'Token API BuatQris', 'password'], ['createPath', 'Endpoint buat QRIS', 'text'], ['statusPath', 'Endpoint status pembayaran', 'text']]} />
      <section className="settings-card"><div className="provider-card-heading"><span className="settings-icon"><CreditCard aria-hidden="true"/></span><div><h2>Webhook deposit QRIS</h2><p>Gunakan URL ini di dashboard BuatQris</p></div><span className="connection-chip">{paymentConfigured ? 'TERHUBUNG' : 'BELUM DIATUR'}</span></div><div className="contract-card"><strong>Webhook BuatQris</strong><p>Daftarkan URL berikut di pengaturan webhook BuatQris untuk menerima event <code>payment.success</code>. Signature diverifikasi dengan secret token di server.</p>{paymentWebhookUrl ? <code>{paymentWebhookUrl}</code> : <p>URL webhook hanya tersedia untuk admin.</p>}</div></section>
      <section className="settings-card"><div className="provider-card-heading"><span className="settings-icon"><Link2 aria-hidden="true"/></span><div><h2>Webhook OTP SMSCode</h2><p>OTP masuk otomatis, tanpa polling ke provider</p></div><span className="connection-chip">{otpWebhookEnabled ? 'AKTIF' : 'BELUM DIATUR'}</span></div><div className="contract-card"><strong>Webhook SMSCode</strong><p>Tempel URL berikut di dashboard SMSCode (Webhook Notifications → Webhook URL), lalu salin Webhook Secret ke environment variable <code>SMSCODE_WEBHOOK_SECRET</code> dan redeploy. Event <code>order.otp_received</code> menyimpan OTP langsung ke pesanan.</p>{otpWebhookUrl ? <code>{otpWebhookUrl}</code> : <p>URL webhook hanya tersedia untuk admin.</p>}{!otpWebhookEnabled && <p>SMSCODE_WEBHOOK_SECRET belum diisi, jadi webhook masih menolak semua request.</p>}</div></section>
      <div className="contract-card"><strong>Integrasi provider</strong><p>Katalog resmi, harga live IDR + fee admin, dan pembelian tier terpilih aktif melalui koneksi server.</p></div>
      {error && <div className="form-alert error" role="alert">{error}</div>}{saved && <div className="form-alert success" role="status"><Check aria-hidden="true"/> Pengaturan tersimpan. Kunci tetap dirahasiakan.</div>}
      <button className="button button-primary button-wide" type="submit" disabled={busy === 'admin'}>{busy === 'admin' ? <LoaderCircle className="spin" aria-hidden="true"/> : <Check aria-hidden="true"/>}{busy === 'admin' ? 'Menyimpan pengaturan…' : 'Simpan konfigurasi'}</button>
    </form>
  </>
}

type ProviderField = keyof OtpProviderConfig | keyof PaymentProviderConfig
function ProviderSettingsCard<T extends OtpProviderConfig | PaymentProviderConfig>({ title, subtitle, icon: Icon, config, update, keySet, keySource = keySet ? 'settings' : 'none', fields, onPreset, onTest, testBusy, testStatus }: {
  title: string; subtitle: string; icon: LucideIcon; config: T; update: (change: (current: T) => T) => void; keySet: boolean; keySource?: ApiKeySource
  fields: [ProviderField, string, string][]; onPreset?: () => void; onTest?: () => void; testBusy?: boolean; testStatus?: OtpTestStatus | null
}) {
  const environmentManaged = keySource === 'environment'
  return <section className="settings-card"><div className="provider-card-heading"><span className="settings-icon"><Icon aria-hidden="true"/></span><div><h2>{title}</h2><p>{subtitle}</p></div><span className="connection-chip"><span className="online-dot"/>{environmentManaged ? 'KUNCI VIA ENV' : keySet ? 'KUNCI TERSIMPAN' : 'BELUM DIATUR'}</span></div>
    <div className="admin-fields two">{fields.map(([key, label, type]) => <label className="field-label" key={key}>{label}<input className="text-input" type={type} autoComplete={key === 'apiKey' ? 'new-password' : undefined} disabled={key === 'apiKey' && environmentManaged} placeholder={key === 'apiKey' && environmentManaged ? 'Dikelola server melalui YOUR_API_TOKEN' : key === 'apiKey' && keySet ? 'Kunci tersimpan · kosongkan untuk tetap memakai' : key.toLowerCase().includes('path') ? '/v1/…' : ''} value={String(config[key as keyof T] ?? '')} onChange={(event) => update((current) => ({ ...current, [key]: event.target.value }))} /></label>)}</div>
    {onPreset && onTest && <div className="provider-actions"><button className="button button-secondary" type="button" onClick={onPreset}>Gunakan preset provider</button><button className="button button-secondary" type="button" onClick={onTest} disabled={(!keySet && !String(config.apiKey ?? '').trim()) || testBusy}>{testBusy ? <LoaderCircle className="spin" aria-hidden="true"/> : <RefreshCw aria-hidden="true"/>}{testBusy ? 'Mengecek API…' : 'Tes koneksi & katalog'}</button></div>}
    {testStatus && <div className={`form-alert ${testStatus.tone}`} role={testStatus.tone === 'error' ? 'alert' : 'status'}>{testStatus.text}</div>}
  </section>
}

function DepositDialog({ deposit, amount, setAmount, verificationStatus, onCreate, onVerify, onAutoPaid, onClose, busy }: {
  deposit: Deposit; amount: string; setAmount: (value: string) => void; verificationStatus?: string; onCreate: () => void; onVerify: (deposit: Deposit) => void; onAutoPaid: () => void; onClose: () => void; busy: string | null
}) {
  const isPayment = deposit.status !== 'compose'

  useEffect(() => {
    if (verificationStatus === 'paid') onAutoPaid()
  }, [verificationStatus, onAutoPaid])

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="deposit-title">
    <div className="dialog-head"><div><span className="eyebrow">SALDO NOKOS</span><h2 id="deposit-title">{isPayment ? 'Bayar melalui QRIS' : 'Isi saldo'}</h2></div><button className="icon-button" onClick={onClose} aria-label="Tutup"><X aria-hidden="true"/></button></div>
    {!isPayment ? <><p className="dialog-description">Buat QRIS untuk isi saldo. Saldo yang masuk dipotong biaya 2% setelah pembayaran berhasil.</p><div className="amount-choices">{['5000', '10000', '25000', '50000', '100000', '250000'].map((value) => <button key={value} className={amount === value ? 'amount-choice selected' : 'amount-choice'} onClick={() => setAmount(value)}>{formatIDR(Number(value))}</button>)}</div><label className="field-label">Nominal lainnya<input className="text-input" type="number" min="5000" max="2000000" step="1000" value={amount} onChange={(event) => setAmount(event.target.value)} /></label><div className="contract-card"><strong>Saldo yang diterima</strong><p>Nominal {formatIDR(Number(amount) || 0)} · biaya 2% ({formatIDR(calculateDepositFee(Number(amount) || 0))}). Saldo masuk {formatIDR(calculateDepositNet(Number(amount) || 0))}.</p></div><button className="button button-primary button-wide" onClick={onCreate} disabled={busy === 'deposit'}>{busy === 'deposit' ? <LoaderCircle className="spin" aria-hidden="true"/> : <CreditCard aria-hidden="true"/>}{busy === 'deposit' ? 'Membuat QR…' : `Buat QR · ${formatIDR(Number(amount))}`}</button></> : <><p className="dialog-description">Bayar nominal QRIS berikut (sudah termasuk kode unik bila ada). Saldo masuk {formatIDR(calculateDepositNet(deposit.amount))} setelah potongan biaya 2%.</p><div className="qr-amount">{formatIDR(deposit.payAmount ?? deposit.amount)}</div><div className="qr-frame">{deposit.qrPayload ? <QRCodeSVG value={deposit.qrPayload} size={204} level="M" includeMargin /> : deposit.qrImageUrl ? <img src={deposit.qrImageUrl} alt="Kode QR pembayaran" referrerPolicy="no-referrer"/> : <div className="qr-fallback"><CreditCard aria-hidden="true"/><span>Lanjutkan ke halaman pembayaran</span></div>}</div>{deposit.paymentUrl && <a className="button button-secondary button-wide" href={deposit.paymentUrl} target="_blank" rel="noreferrer">Buka halaman pembayaran <ArrowUpRight aria-hidden="true"/></a>}<div className="qr-meta"><span>Referensi</span><strong>{deposit.id.slice(-12)}</strong></div><button className="button button-primary button-wide" onClick={() => onVerify(deposit)} disabled={busy === deposit.id}>{busy === deposit.id ? <LoaderCircle className="spin" aria-hidden="true"/> : <RefreshCw aria-hidden="true"/>}{busy === deposit.id ? 'Memeriksa pembayaran…' : 'Saya sudah membayar · cek status'}</button><p className="qr-footnote">Status dicek otomatis setiap 10 detik. Biarkan jendela ini terbuka sampai pembayaran terkonfirmasi.</p></>}
  </section></div>
}

function StatCard({ label, value, icon: Icon, detail }: { label: string; value: string; icon: LucideIcon; detail: string }) {
  return <article className="stat-card"><span className="stat-icon"><Icon aria-hidden="true"/></span><span className="stat-label">{label}</span><strong>{value}</strong><small>{detail}</small></article>
}

function TransactionList({ transactions, emptyMessage = 'Belum ada transaksi.' }: { transactions: Transaction[]; emptyMessage?: string }) {
  return transactions.length ? <div className="transaction-list">{transactions.map((transaction) => {
    const positive = transaction.amount > 0
    return <div className="transaction-row" key={transaction.id}><span className={`transaction-icon ${positive ? 'positive' : 'dim'}`}>{positive ? <ArrowDownLeft aria-hidden="true"/> : <ArrowUpRight aria-hidden="true"/>}</span><span className="transaction-copy"><strong>{transaction.note}</strong><small>{formatDate(transaction.createdAt)}</small></span><span className={`transaction-amount ${positive ? 'is-positive' : ''}`}>{positive ? '+' : '−'}{formatIDR(Math.abs(transaction.amount))}</span></div>
  })}</div> : <EmptyInline text={emptyMessage}/>
}

function PageIntro({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="page-intro"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>
}

function FieldInput({ label, value, onChange, ...inputProps }: { label: string; value: string; onChange: (value: string) => void; type: string; min: string; max: string; required: boolean }) {
  return <label className="field-label">{label}<input className="text-input" value={value} onChange={(event) => onChange(event.target.value)} {...inputProps} /></label>
}

function EmptyState({ icon: Icon, title, description }: { icon: LucideIcon; title: string; description: string }) {
  return <div className="empty-state"><span><Icon aria-hidden="true"/></span><h2>{title}</h2><p>{description}</p></div>
}
function EmptyInline({ text }: { text: string }) { return <p className="empty-inline">{text}</p> }
function PortalLoading() { return <div className="center-state"><div className="loading-card"><LoaderCircle className="spin" aria-hidden="true"/><span>Memuat akun NOKOS…</span></div></div> }
