export function normalizePhone(value?: string | null): string | null {
  if (value == null) return null
  let digits = value.replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('66')) digits = `0${digits.slice(2)}`
  return digits || null
}

export function normalizeEmail(value?: string | null): string | null {
  if (value == null) return null
  const email = value.trim().toLowerCase()
  return email || null
}

export function normalizePlate(value?: string | null): string | null {
  if (value == null) return null
  const plate = value.trim().toUpperCase().replace(/\s+/g, '')
  return plate || null
}

export function normalizeVin(value?: string | null): string | null {
  if (value == null) return null
  const vin = value.trim().toUpperCase()
  if (!vin) return null
  if (/^P\d+$/i.test(vin)) return null // placeholder is not a real VIN
  return vin
}

export function isPlaceholderVehicleKey(value?: string | null): boolean {
  return !!value && /^P\d+$/i.test(value.trim())
}

export function formatPlaceholderVehicleKey(seq: number): string {
  return `P${String(seq).padStart(7, '0')}`
}
