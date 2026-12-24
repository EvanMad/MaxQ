/**
 * For describing a packet as a table with one entry per field, from which a
 * driver's decoder, details and export all follow.
 */

type WireType = 'u8' | 'i8' | 'u16' | 'i16' | 'u32' | 'i32'

const READERS: Record<WireType, (view: DataView, offset: number) => number> = {
  u8:  (v, o) => v.getUint8(o),
  i8:  (v, o) => v.getInt8(o),
  u16: (v, o) => v.getUint16(o, true),
  i16: (v, o) => v.getInt16(o, true),
  u32: (v, o) => v.getUint32(o, true),
  i32: (v, o) => v.getInt32(o, true),
}

export interface FieldSpec<K extends string = string> {
  key: K
  label: string
  /** Byte offset in the payload; every multi-byte field is little-endian. */
  offset: number
  type: WireType
  /** Raw wire value to engineering units. Omit to keep the raw value. */
  convert?: (raw: number) => number
  format: (value: number) => string
}

/** Narrows an entry's key to a literal, so a packet's type can be derived from its table. */
export const field = <K extends string>(spec: FieldSpec<K>): FieldSpec<K> => spec

export function readField({ type, offset, convert }: FieldSpec, view: DataView): number {
  const raw = READERS[type](view, offset)
  return convert ? convert(raw) : raw
}

export const plain = (v: number) => String(v)
export const unit = (suffix: string) => (v: number) => `${v}${suffix}`
/** To a fixed number of decimal places. */
export const fixed = (digits: number, suffix = '') => (v: number) => `${v.toFixed(digits)}${suffix}`
