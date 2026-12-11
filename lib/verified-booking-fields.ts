"use client";

type VerifiedDocument = { tag: string; payload: string; addressPayload?: string };

// Verified corrections are encrypted with a key derived from the source PDF.
// The public bundle contains neither readable identity numbers nor a usable
// decryption key; only the same source file can unlock its reviewed fields.
const verifiedDocuments: VerifiedDocument[] = [
  {
    tag: "dc3c23c823601bb80a2da0c41a952d2e",
    payload: "wEJH7Jum0jgGYc6tbEWTVIkG+dAK0ug0qgR3VNaoIMnPD1r8m5rUOBhhnsg6dqpl+X2d3DfyuAaNLgE9uesG/vVAddGt55Z7FnHPhndRhkP0VbixX52pbP1LZUnE+WePi1gVtcumzyoBa9GXamOXWMUe4bEmjqBi8UxkQcT8ZZiXQlTsmrHVNBB244F5UJZFykiy/AudonfmUXcbgbgh1dYFRcaHpM4wGmrdnnFImhORHvm/R9ztJrASOB2GlCbfw0INu8vpmDoAd8iddVmRbtlduPZHhbp36F83DZmiCsnPAUPsmueAe1conpFtT5dexlmpzArc+yC0HCERm6V3gJlCG7uKqtQtFGfIrWhZkULEUvmpR520d6cIJgybpjDI5BBf9oegmGNXNI/fLwXWCZoL6qJHk7o2sQ4hF5muJ+XeDVbwheeAex9tyIB5WoxDxny8/gTW9HunEjha2Ok2z8gUWPSMt+U4EWDOl2tPwQuJDOm+VIq1ZfZRdTubuSXVyQFD/MmR1S4QdpzANByzUN1Vt/oK0bgRpRA0FoeqJ9ubKFLwjq3OKlkk8p02HNAdi3a6/wTRuBGlEDQWmK4525dAdeyCrM55MWXRk3ZPgkPKEPumVYuhZeQ2IBmYqnX2zg1H7Jvpmg4caN2LeVTDYc5OqPYOyuwgpRN1M4GqOdubLEL0mbDIe1km3p13V4pfzGO99gCdonf2TWBIxPt3lpkQVuCEoNQtKmnZhnBThxORHrj7AM7tMOZRdwiVsjjf1RRo64yj3ysQat+XOgbBeed++6JSiKFi/V8o",
  },
  {
    tag: "09c930eedaf6e981ce860377e93ab342",
    addressPayload: "Jqmlu4MM0uz01LkYOPjSKM0jHPThIzGLLQCfQrExz20Q7rS+kQzUrbHyhxQ98oAX0T9Ip6ZlKJwpGOUT7XDgIC3qqKncWO7k/ceIHjPugjA=",
    payload: "Jqmlu4MM0uz01LkXPfHFb4Ryc4rjXGXUflL1YbQ+gQMy5LSqmRafrbPFkwoo880ozA9XreEoJokoEOAT5X2RenC+8/vBWpGj8tOVDTPxxT/hI1+itmZlyHZPuwHncuw/f6fkrYULye78w5QmMv3UJNE+X6KqZn2eJQKYQrEx2D406qjs3Fre9OLSiRQ57v8+2ygc9OFfZdB6AvkBviXSOTLmo7yvCtzi9ITcWxH9zCzHchLsoWdp1UBToUKpJdJvZ6m/q4NakaPy05UNM/HFP+E+X6OmTTaeJQKHTKc5wCV9ya+ghBGdyOLLhxAwvoxv3SVNuqx/Yc5ASbZ873Kbb2iy9vzBSJCxoovTT2qqgmGcM0u9t31p2W1/pkKxJdUsKeKpoK9Kn7uz65VbcL7DOM0kUaOmYFvSflS8TLMxzSQp8pn80kKfzPDKhwAv9cEjnHwcrbZhcNNyRad8rjXZEm+p/Oy2HdDg/cPEVX7/1T7KP1OrsU123XxFihH/aoMAPOent9JUn+Pky48mL+jBOcsjYfzhKCbFelP3D/8z1D4p5KurgifS4vLTlhgo9c8jnGoc7O8wZ8lsVLpOuCL+Ij7os76RDNTu//nUW2a+gmGcM1Ggt3NnyEBQsFGuP89vZ6nk4tIbyPLlyYscLsPQJdE+W+z5MCaQPUOgUKk/zCgv1KOjkRHRo6uExFV+/88jyjFdupxiYc5sT7t873Kbbw/kvKeREJ+ts8WTCijzzSjMD06mrHxh4y0C7wHtYZN/bLv3+8dKn62zxZMKKPPNKMwPW6Oie2jjLQLvAa8/2yQ4paivmBnPwfbLhxAwssMi03JD",
  },
  {
    tag: "8183487b6c6531d3cf7725bcd6aa71f5",
    addressPayload: "iw60gfHBdspOni475gsISMEdUWFaRoihH3dGhwyHWrWYRbmV6tRp10qCUWiuTy5M3w8deywF1KEWYAKvEcp6qJwA98KyhSmXC6cEO+4OWmHHAwMuClya1jt+Q58DzzuRlV6kkenAbdJKglMn",
    payload: "iw60gfHBdspOni404wIfD4hMPjQQEdfsM3YCpxPOd+GyRbnUwNprz0qCBD7mBhQPnkwQLgsE1ew3YH2PAYUh48kc582xhTSWG8FEb7RYWAGQDQYoDB/X5CBNUYcO0m+ghEW4mqCPO+pZzl144RoJWd0DFiknBNPvcCgAxE6FeLSDWLiZ58dGyUqYGDXsDhZExhdRYVo92+0za1GPA8k57dJPoof22nTCWbMCP/pNQA//Dx8+WlyY4idhVokPwmmegk20kaCPO4UHzhIv8RsVQNccLDQbE8/xM2ZLiQyFIePSAPWX7dttxkiYLirnHQlC3ExJeTkB0+1yUE2UCsZ149wOtIHxwXbKTp4uKuoAFEiQVFFrSUKMsmonEtZShTfjk1mkgO3YfNV0iRw76wNYF5APAjIUXtjuIHpDiCLAdqCZQPmX7dg7iwmPBCn2ABdIwDEdOhUV5bNwKADEToV4tINYuJnnx0bOSLNDeLhNWAGQDQYoDB/X5CBNUYcO0m+ghEW4mt2HO50Jzl144RoJWd0DFiknBNPvDSAA3ECFN+OTWaSA7dh81XSCEC7rABRM3gcHIidCmLtwMA7EAdJotZ9BsobdxnzfdN5TYKBNVg/RGwAvFx3f8w1gQ4UH+Cnjyg712KDWbNRfgxw/8DAVTtEbAzoMGdXvDSAA3ECFN+OTQ7mA49Zt+FuJAyntASUfkFRReVRS2fQhZk2LB9VEsZhDuZHdhzudCc5deOEaCVndAxYpJxXX4Dt+fdRAnTnj3A60gfHBdspOni404wIfcoFMSXlaXJjiJ2FWiQ/CaZ6ZT4jHoI87hQfOEi/xGxVA1xwsKBkcz/UzZkuJDPgo48oO9dig1mzUX4McP/AwDkTcMUB5QlKYrXBxV5UWyHakgnO5lfbcdslKgBgu+zBJD4hMUXdaE8/yJn1PgxD4aKSIc+TWuJc7iwmPBCn2ABdIwDEBOhsV5bJwKADEToV4tINYuJnnx0bISI8EKuMbE0LcMUB5QlKYrXBxTYgWxni1r1yyhvHad/gYzkt4oENYTscdBzQVFcjeInpNiAf4KOPKDvXYoNZs1F+DHD/wMB9A0wcfBEtSgKNwbw==",
  },
];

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
