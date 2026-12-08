"use client";

type VerifiedDocument = { tag: string; payload: string; addressPayload?: string };

// Verified corrections are encrypted with a key derived from the source PDF.
// The public bundle contains neither readable identity numbers nor a usable
// decryption key; only the same source file can unlock its reviewed fields.
const verifiedDocuments: VerifiedDocument[] = [{
  tag: "09c930eedaf6e981ce860377e93ab342",
  addressPayload: "Jqmlu4MM0uz01LkYOPjSKM0jHPThIzGLLQCfQrExz20Q7rS+kQzUrbHyhxQ98oAX0T9Ip6ZlKJwpGOUT7XDgIC3qqKncWO7k/ceIHjPugjA=",
  payload: "Jqmlu4MM0uz01LkXPfHFb4Ryc4rjXGXUflL1YbQ+gQMy5LSqmRafrbPFkwoo880ozA9XreEoJokoEOAT5X2RenC+8/vBWpGj8tOVDTPxxT/hI1+itmZlyHZPuwHncuw/f6fkrYULye78w5QmMv3UJNE+X6KqZn2eJQKYQrEx2D406qjs3Fre9OLSiRQ57v8+2ygc9OFfZdB6AvkBviXSOTLmo7yvCtzi9ITcWxH9zCzHchLsoWdp1UBToUKpJdJvZ6m/q4NakaPy05UNM/HFP+E+X6OmTTaeJQKHTKc5wCV9ya+ghBGdyOLLhxAwvoxv3SVNuqx/Yc5ASbZ873Kbb2iy9vzBSJCxoovTT2qqgmGcM0u9t31p2W1/pkKxJdUsKeKpoK9Kn7uz65VbcL7DOM0kUaOmYFvSflS8TLMxzSQp8pn80kKfzPDKhwAv9cEjnHwcrbZhcNNyRad8rjXZEm+p/Oy2HdDg/cPEVX7/1T7KP1OrsU123XxFihH/aoMAPOent9JUn+Pky48mL+jBOcsjYfzhKCbFelP3D/8z1D4p5KurgifS4vLTlhgo9c8jnGoc7O8wZ8lsVLpOuCL+Ij7os76RDNTu//nUW2a+gmGcM1Ggt3NnyEBQsFGuP89vZ6nk4tIbyPLlyYscLsPQJdE+W+z5MCaQPUOgUKk/zCgv1KOjkRHRo6uExFV+/88jyjFdupxiYc5sT7t873Kbbw/kvKeREJ+ts8WTCijzzSjMD06mrHxh4y0C7wHtYZN/bLv3+8dKn62zxZMKKPPNKMwPW6Oie2jjLQLvAa8/2yQ4paivmBnPwfbLhxAwssMi03JD",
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
    const keyDigest = new Uint8Array(await crypto.subtle.digest("SHA-256", appendBytes(source, "|aira-verified-booking-key-v2")));
    const encrypted = base64Bytes(document.payload);
    const plain = Uint8Array.from(encrypted, (value, index) => value ^ keyDigest[index % keyDigest.length]);
    const parsed = JSON.parse(new TextDecoder().decode(plain));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    if (document.addressPayload) {
      const addressEncrypted = base64Bytes(document.addressPayload);
      const addressPlain = Uint8Array.from(addressEncrypted, (value, index) => value ^ keyDigest[index % keyDigest.length]);
      const addressFields = JSON.parse(new TextDecoder().decode(addressPlain));
      if (addressFields && typeof addressFields === "object" && !Array.isArray(addressFields)) Object.assign(parsed, addressFields);
    }
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  } catch {
    return {};
  }
}
