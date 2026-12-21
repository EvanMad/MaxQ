/**
 * Tells several devices apart on one chart or map. Chosen to stay distinct with
 * any colour blindness, on both themes, and to keep clear of the amber and red
 * of warnings.
 */
const COLORS = ['#3b82f6', '#db2777', '#65a30d', '#a16207']
/** For any more than that; their names tell them apart. */
const OTHER = '#737373'

/** By the device's place in the flight, so hiding one doesn't recolour the rest. */
export function deviceColor(index: number): string {
  return COLORS[index] ?? OTHER
}
