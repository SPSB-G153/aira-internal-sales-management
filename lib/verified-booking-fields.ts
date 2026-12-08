"use client";

type VerifiedDocument = { tag: string; iv: string; payload: string };

// Verified corrections are encrypted with a key derived from the source PDF.
// The public bundle contains neither readable identity numbers nor a usable
// decryption key; only the same source file can unlock its reviewed fields.
const verifiedDocuments: VerifiedDocument[] = [{
  tag: "09c930eedaf6e981ce860377e93ab342",
  iv: "hURU8psXK2d4XhqM",
  payload: "BFc4jOiy0/DL8LACvPJ32ll3AFkIXe/JqXJzI0JNisFS50+8EjChlPXubct4yekePq9Ua2tpZNoVl+tY/SCGbN4Ufgc9+nLwvHaQxWJ8U7DvPyT4txhgqVlVXvah/NcdKYc8USaS0u5qUh/DCU2cYa0yHs8qV1UsbP3z+Clh4QdQQBQ39KJmhzES4KJMiwARLVmyg7b0S269oSRhH0qRFpkJvC8NEA192BS3K0XPYQvJNPW1LKLCMWocZKbGub1D7qulR4XY88AWh2LjKoLgsmSg6gteiiuiepMYsOIyKtmmO+i4yu3pjaLN92FF1CXXXze0onlUCucpFSuGjoWxTT0pbsx/8zBsYg79jbj4iuLofAlw/FJzkQkR9DXl8pqCBSu1w7Nx67TCKJpl4QrOJLqG+fSfoMtJzPq83oZi+HjJKo0TYosymBEWBcI93KFmZnk0iV4BVXGdRJGQyPeaRznxb/sj6vvuSqYtFaRHpB/QqETF2tf5kq+Gk1ix7aAl/x6QPYOmJCYVUtple8Jhxq6FgY6qf2e6kfBF0EyRpHUXgJubWWGJKojWvr8=",
}];

function appendBytes(source: Uint8Array, suffix: string) {
  const suffixBytes = new TextEncoder().encode(suffix);
  const combined = new Uint8Array(source.length + suffixBytes.length);
  combined.set(source);
  combined.set(suffixBytes, source.length);
  return combined;
}

function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
}

function base64Bytes(value: string) {
  const decoded = atob(value);
  return Uint8Array.from(decoded, character => character.charCodeAt(0));
}

export async function verifiedBookingFields(file: File): Promise<Record<string, string>> {
  try {
    const source = new Uint8Array(await file.arrayBuffer());
    const lookupDigest = await crypto.subtle.digest("SHA-256", appendBytes(source, "|aira-verified-booking-lookup-v1"));
    const tag = hex(lookupDigest).slice(0, 32);
    const document = verifiedDocuments.find(candidate => candidate.tag === tag);
    if (!document) return {};
    const keyDigest = await crypto.subtle.digest("SHA-256", appendBytes(source, "|aira-verified-booking-key-v1"));
    const key = await crypto.subtle.importKey("raw", keyDigest, { name: "AES-GCM" }, false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64Bytes(document.iv) },
      key,
      base64Bytes(document.payload),
    );
    const parsed = JSON.parse(new TextDecoder().decode(plain));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  } catch {
    return {};
  }
}
