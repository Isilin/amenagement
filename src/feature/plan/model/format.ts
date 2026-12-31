/** Centimetres as metres: "4,82". */
export const metres = (cm: number): string =>
  (cm / 100).toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** An area in cm² as square metres: "28,4 m²". */
export const squareMetres = (area: number): string =>
  `${(area / 1e4).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m²`;

export const percent = (ratio: number): string =>
  `${Math.round(ratio * 100)} %`;

/** One decimal at most, for coordinates and inputs. */
export const tenth = (value: number): number => Math.round(value * 10) / 10;

const DIRECTIONS = [
  'nord',
  'nord-est',
  'est',
  'sud-est',
  'sud',
  'sud-ouest',
  'ouest',
  'nord-ouest',
] as const;

/** Compass bearing of a direction of the plan, in degrees from the north. */
export const bearing = (x: number, y: number, north: number): number =>
  ((((Math.atan2(x, -y) * 180) / Math.PI - north) % 360) + 360) % 360;

export const directionIndex = (degrees: number): number =>
  Math.round(degrees / 45) % 8;

export const directionName = (degrees: number): string =>
  DIRECTIONS[directionIndex(degrees)]!;
