// THE SECRET GUARD. A manifest, and everything the build writes, must never hold a key, token or password.
// Each pattern has a name and a fake sample; the tests plant every sample and prove the guard fails, and that the sample is caught by its own pattern only.
// The real key prefixes of the games (ctk_, cta_, cth_) may be written on their own ("ctk_"); with 16 or more letters or digits after them they are a key.
export const SECRET_PATTERNS = [
  { name: "hex key after a prefix", re: /\b[a-z]{2,6}_[0-9a-f]{32,}\b/, sample: "xyz_" + "0123456789abcdef".repeat(2) },
  { name: "Bearer token", re: /Bearer\s+[A-Za-z0-9._~+/-]{24,}/, sample: "Bearer " + "Qw3rTy7uIo9pAs5dFg1hJk2l" },
  { name: "sk- key", re: /\bsk-[A-Za-z0-9]{20,}/, sample: "sk-" + "Ab3De6Gh9Jk2Mn5Pq8Rs" },
  { name: "AWS access key", re: /\bAKIA[0-9A-Z]{12,}/, sample: "AKIA" + "ABCDEFGH23456789" },
  { name: "Razorpay key", re: /\brzp_(live|test)_[A-Za-z0-9]{10,}/, sample: "rzp_live_" + "AbCdEf1234567890" },
  { name: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{20,}/, sample: "ghp_" + "AbCdEfGhIjKlMnOpQrStUvWxYz" },
  { name: "JWT", re: /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/, sample: "eyJ" + "hbGciOiJIUzI1NiIsInR5" + "." + "eyJzdWIiOiIxMjM0NTY" },
  { name: "Supabase key", re: /\bsb_(secret|publishable)_\S{10,}/, sample: "sb_secret_" + "Ab12Cd34Ef56Gh" },
  { name: "long hex string", re: /\b[0-9a-f]{40,}\b/, sample: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08" },
  { name: "game key (ctk_, cta_, cth_)", re: /\b(ctk|cta|cth)_[A-Za-z0-9]{16,}/, sample: "cta_" + "Zq8LmXv9RtPwYb4N2k" },
];

/** The names of every pattern that finds something in the text. */
export function findSecrets(text, patterns = SECRET_PATTERNS) {
  const s = typeof text === "string" ? text : JSON.stringify(text);
  return patterns.filter((p) => p.re.test(s)).map((p) => p.name);
}
