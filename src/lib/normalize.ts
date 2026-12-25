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

// ISO 3779 VINs are 17 characters and never use I, O or Q. Older and imported
// vehicles here carry shorter chassis numbers, so the floor is deliberately low
// at 6: the point is to reject the free text that used to satisfy
// assertVehicleReadyForJob ("X" passed), not to enforce the full standard and
// lock out real vehicles. Tighten towards 17 once the data is known to be clean.
const VIN_RE = /^[A-HJ-NPR-Z0-9]{6,17}$/

export function normalizeVin(value?: string | null): string | null {
  if (value == null) return null
  const vin = value.trim().toUpperCase().replace(/[\s-]/g, '')
  if (!vin) return null
  if (/^P\d+$/i.test(vin)) return null // placeholder is not a real VIN
  if (!VIN_RE.test(vin)) return null
  return vin
}

export function isPlaceholderVehicleKey(value?: string | null): boolean {
  return !!value && /^P\d+$/i.test(value.trim())
}

export function formatPlaceholderVehicleKey(seq: number): string {
  return `P${String(seq).padStart(7, '0')}`
}
