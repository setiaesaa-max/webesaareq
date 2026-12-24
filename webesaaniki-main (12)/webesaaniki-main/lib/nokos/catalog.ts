export type Country = {
  id: string
  name: string
  code: string
  dial: string
  multiplier: number
}

export type Service = {
  id: string
  name: string
  baseCost: number
}

export const COUNTRIES: Country[] = [
  { id: 'id', name: 'Indonesia', code: 'ID', dial: '62', multiplier: 1 },
  { id: 'my', name: 'Malaysia', code: 'MY', dial: '60', multiplier: 1.3 },
  { id: 'ph', name: 'Filipina', code: 'PH', dial: '63', multiplier: 1.1 },
  { id: 'vn', name: 'Vietnam', code: 'VN', dial: '84', multiplier: 0.9 },
  { id: 'th', name: 'Thailand', code: 'TH', dial: '66', multiplier: 1.4 },
  { id: 'in', name: 'India', code: 'IN', dial: '91', multiplier: 0.8 },
  { id: 'us', name: 'Amerika Serikat', code: 'US', dial: '1', multiplier: 2.2 },
  { id: 'gb', name: 'Inggris', code: 'GB', dial: '44', multiplier: 2 },
  { id: 'br', name: 'Brasil', code: 'BR', dial: '55', multiplier: 1.2 },
]

export const SERVICES: Service[] = [
  { id: 'whatsapp', name: 'WhatsApp', baseCost: 3500 },
  { id: 'telegram', name: 'Telegram', baseCost: 2800 },
  { id: 'google', name: 'Google / Gmail', baseCost: 2200 },
  { id: 'tiktok', name: 'TikTok', baseCost: 2000 },
  { id: 'instagram', name: 'Instagram', baseCost: 1900 },
  { id: 'gojek', name: 'Gojek', baseCost: 1800 },
  { id: 'grab', name: 'Grab', baseCost: 1700 },
  { id: 'facebook', name: 'Facebook', baseCost: 1600 },
  { id: 'shopee', name: 'Shopee', baseCost: 1500 },
  { id: 'tokopedia', name: 'Tokopedia', baseCost: 1400 },
  { id: 'discord', name: 'Discord', baseCost: 1300 },
  { id: 'other', name: 'Layanan lainnya', baseCost: 900 },
]

export const COUNTRY_BY_ID = Object.fromEntries(COUNTRIES.map((country) => [country.id, country])) as Record<string, Country>
export const SERVICE_BY_ID = Object.fromEntries(SERVICES.map((service) => [service.id, service])) as Record<string, Service>

export function quotePrice(countryId: string, serviceId: string, feePercent: number) {
  const country = COUNTRY_BY_ID[countryId]
  const service = SERVICE_BY_ID[serviceId]
  if (!country || !service) return null
  const base = Math.round(service.baseCost * country.multiplier)
  return { cost: base, price: Math.ceil((base * (100 + feePercent)) / 100) }
}

export function formatIDR(amount: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount)
}

export function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}
