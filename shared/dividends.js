// Amounts are entered in whole gold. Keep hundredths for the exact 5% donation.
export function splitGold(amount) {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1e12) return null;
  const net = amount * 95;
  const share = Math.floor(net / 8000) * 10;
  return { amount, donation: amount * 5 / 100, share, remainder: (net - share * 800) / 100 };
}
