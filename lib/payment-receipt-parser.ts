export type PaymentReceiptFields = {
  booking_fee: string;
  sale_date: string;
  payment_method: string;
  payment_reference: string;
};

function compactNumber(value: string) {
  return value
    .replace(/[OoQ]/g, "0")
    .replace(/[Il|]/g, "1")
    .replace(/[^0-9]/g, "");
}

function isoDate(dayValue: string, monthValue: string, yearValue: string) {
  const day = Number(compactNumber(dayValue));
  const month = Number(compactNumber(monthValue));
  let year = Number(compactNumber(yearValue));
  if (year < 100) year += 2000;
  if (year < 2000 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) return "";
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (candidate.getUTCFullYear() !== year || candidate.getUTCMonth() !== month - 1 || candidate.getUTCDate() !== day) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function receiptDate(text: string) {
  const datePatterns = [
    /(?<!\d)([0-3]?[0-9OQIl|])\s*[\/\.\-]\s*([01]?[0-9OQIl|])\s*[\/\.\-]\s*((?:20)?[0-9OQIl|]{2,4})(?!\d)/g,
    /(?<!\d)([0-3][0-9OQIl|])\s+([01][0-9OQIl|])\s+((?:20)?[0-9OQIl|]{2,4})(?!\d)/g,
  ];
  for (const pattern of datePatterns) {
    for (const match of text.matchAll(pattern)) {
      const parsed = isoDate(match[1], match[2], match[3]);
      if (parsed) return parsed;
    }
  }
  // Some cheque date boxes are read without separators (DDMMYYYY).
  for (const match of text.matchAll(/(?<!\d)([0-3][0-9])([01][0-9])((?:20)[0-9]{2})(?!\d)/g)) {
    const parsed = isoDate(match[1], match[2], match[3]);
    if (parsed) return parsed;
  }
  return "";
}

function amountsFrom(text: string) {
  const values: number[] = [];
  const patterns = [
    /(?:\bRM\b|MYR|RINGGIT\s+MALAYSIA|AMOUNT(?:\s*\(\s*RM\s*\))?|TOTAL|JUMLAH)\s*[:.-]?\s*(?:(?:RM|MYR)\s*)?([0-9OQIl|][0-9OQIl|,\s]*(?:\.\s*[0-9OQIl|]{2})?)/gi,
    /\b([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{2})?)\b/g,
  ];
  for (const pattern of patterns) for (const match of text.matchAll(pattern)) {
    const normalized = match[1].replace(/[OoQ]/g, "0").replace(/[Il|]/g, "1").replace(/[\s,]/g, "");
    const value = Number(normalized);
    if (Number.isFinite(value) && value > 0) values.push(value);
  }
  return values;
}

function receiptReference(text: string, amountValues: number[], dateValue: string) {
  const cheque = text.match(/(?:CHEQUE|CHECK|CEK)\s*(?:NO\.?|NUMBER|NOMBOR)?\s*[:#.-]?\s*([0-9OQIl| -]{4,14})/i);
  if (cheque) {
    const value = compactNumber(cheque[1]);
    if (value.length >= 4 && value.length <= 12) return value;
  }
  const transaction = text.match(/(?:RECEIPT|REFERENCE|REF|TRANSACTION|TRX)\s*(?:NO\.?|NUMBER|NOMBOR|ID)?\s*[:#.-]?\s*([A-Z0-9OQIl|_-]{4,20})/i);
  if (transaction) {
    const value = transaction[1].replace(/[^A-Z0-9_-]/gi, "").toUpperCase();
    // OCR can join a printed label to an unrelated word (for example
    // "REFERENCE ERRED"). A payment reference must contain a digit.
    if (value.length >= 4 && /\d/.test(value)) return value;
  }

  const excluded = new Set(amountValues.map(value => String(Math.round(value))));
  if (dateValue) {
    const [year, month, day] = dateValue.split("-");
    excluded.add(`${year}${month}${day}`);
    excluded.add(`${day}${month}${year}`);
  }
  const candidates = [...text.matchAll(/(?<!\d)[0-9OQIl|][0-9OQIl| -]{3,13}[0-9OQIl|](?!\d)/g)]
    .map(match => compactNumber(match[0]))
    .filter(value => value.length >= 5 && value.length <= 10 && !excluded.has(value));
  // Printed cheque numbers are commonly six digits. Prefer them over long
  // account numbers or incidental branch codes when no label survives OCR.
  return candidates.find(value => value.length === 6) || candidates.find(value => value.length >= 7 && value.length <= 9) || "";
}

export function parsePaymentReceipt(text: string): PaymentReceiptFields {
  const amounts = amountsFrom(text);
  const saleDate = receiptDate(text);
  const paymentReference = receiptReference(text, amounts, saleDate);
  const chequeLayout = Boolean(paymentReference && /^\d{6}$/.test(paymentReference) && /\b(?:bank|account\s+payee|or\s+bearer|bayar|ringgit\s+malaysia)\b/i.test(text));
  const paymentMethod = /\b(?:cheque|check|cek)\b/i.test(text) || chequeLayout
    ? "cheque"
    : /\b(?:transfer|duitnow|ibg|instant transfer)\b/i.test(text)
      ? "bank_transfer"
      : /\b(?:cash|tunai)\b/i.test(text)
        ? "cash"
        : "";
  return {
    booking_fee: amounts.length ? Math.max(...amounts).toFixed(2) : "",
    sale_date: saleDate,
    payment_method: paymentMethod,
    payment_reference: paymentReference,
  };
}
