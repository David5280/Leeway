// How strong the color of each debt is: the brightest is the one gone first,
// and each after it a step quieter, the same in the drawing and its rows.

const SHADES = [0.95, 0.66, 0.44, 0.28] as const

/** The strength for a debt's place in the order they are paid off; past the last step they share it. */
export const shadeOf = (place: number): number => SHADES[Math.min(place, SHADES.length - 1)]!
