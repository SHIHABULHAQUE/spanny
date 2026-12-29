/**
 * Money is always integer paise (BIGINT in Postgres). Never use floats for amounts.
 * Prisma returns BIGINT as `bigint`.
 */
export type Paise = bigint;

export const rupeesToPaise = (rupees: number | string): Paise =>
  BigInt(Math.round(Number(rupees) * 100));

export const paiseToRupeesString = (paise: Paise): string => {
  const sign = paise < 0n ? '-' : '';
  const abs = paise < 0n ? -paise : paise;
  return `${sign}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
};

/** round(amount × percent / 100), half-up. Used for cancellation fee, GST split etc. */
export const percentOf = (amount: Paise, percent: number): Paise => {
  const basisPoints = BigInt(Math.round(percent * 100));
  return (amount * basisPoints + 5000n) / 10000n;
};
