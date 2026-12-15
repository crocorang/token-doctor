const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  const digits = [0];
  for (const byte of bytes) {
    let carry = byte;
    for (let i = 0; i < digits.length; i += 1) {
      const next = digits[i] * 256 + carry;
      digits[i] = next % 58;
      carry = Math.floor(next / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros += 1;
  let out = "";
  for (let i = 0; i < zeros; i += 1) out += "1";
  for (let i = digits.length - 1; i >= 0; i -= 1) out += ALPHABET[digits[i]];
  return out;
}

const MAX_ADDRESS_CHARS = 44;

export function decodeBase58(value: string): Uint8Array | null {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_ADDRESS_CHARS) return null;
  if (!/^[1-9A-HJ-NP-Za-km-z]+$/.test(value)) return null;
  const bytes = [0];
  for (const char of value) {
    const val = ALPHABET.indexOf(char);
    if (val < 0) return null;
    let carry = val;
    for (let i = 0; i < bytes.length; i += 1) {
      const next = bytes[i] * 58 + carry;
      bytes[i] = next & 0xff;
      carry = next >> 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let zeros = 0;
  while (zeros < value.length && value[zeros] === "1") zeros += 1;
  const out = new Uint8Array(zeros + bytes.length);
  for (let i = 0; i < bytes.length; i += 1) out[out.length - 1 - i] = bytes[i];
  return out;
}

export function isMintAddress(value: string): boolean {
  if (typeof value !== "string" || value.length > 64) return false;
  const trimmed = value.trim();
  if (trimmed.length < 32 || trimmed.length > MAX_ADDRESS_CHARS) return false;
  const decoded = decodeBase58(trimmed);
  return decoded !== null && decoded.length === 32;
}
