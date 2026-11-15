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
  // Round 2 (audit S1): more shapes that real keys come in (the password shape also matches inside JSON text, where quotes are escaped). Each one has a fake sample and a planted-string test.
  { name: "Anthropic key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/, sample: "sk-ant-" + "api03-Zx8Lm2Vb7Qw4Er9Ty3Ui" },
  { name: "Slack token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/, sample: "xoxb-" + "1234567890-AbCdEfGhIj" },
  { name: "Stripe live key", re: /\b[sr]k_live_[A-Za-z0-9]{16,}/, sample: "sk_live_" + "Zq8LmXv9RtPwYb4N2kHs" },
  { name: "GitHub fine-grained token", re: /\bgithub_pat_[A-Za-z0-9_]{20,}/, sample: "github_pat_" + "11AbCdEfG0hIjKlMnOpQr" },
  { name: "private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, sample: "-----BEGIN RSA PRIVATE KEY-----" },
  { name: "password or secret written out", re: /\b(?:password|passwd|secret)(?:\\?["'])?\s*[:=]\s*(?:\\?["'])?[A-Za-z0-9_!@#$%^&*+/=.-]{8,}/i, sample: 'password = "Tr0ub4dor&3xyz"' },
  { name: "Veridian API key (vk_)", re: /\bvk_[A-Za-z0-9]{16,}/, sample: "vk_" + "Zq8LmXv9RtPwYb4N2kHs" }, // the compliance product's Settings > API Keys key (added with the compliance manifest, 15 Nov 2026)
  { name: "Corporate Games key (cbk_, cba_, cbh_)", re: /\b(cbk|cba|cbh)_[A-Za-z0-9]{16,}/, sample: "cba_" + "Zq8LmXv9RtPwYb4N2k" }, // the keys of Bingo, Tic Tac Toe, Snakes and Ladders and Luck by Chance (added with the games manifests, 15 Nov 2026)
  { name: "Partner Circle key (pck_)", re: /\bpck_[0-9a-f]{6,}\.[0-9a-f]{16,}/, sample: "pck_" + "a1b2c3d4e5f6" + "." + "0123456789abcdef0123456789abcdef" }, // the product's own key shape: pck_<id>.<secret> (added with the Partner Circle manifest, 15 Nov 2026)
  // Round 4 (audit L1): two more key shapes, and real people's e-mail and phone. Only example addresses (example.com, .org, .net, or a name ending .example, .test, .invalid) may be written in a manifest.
  { name: "Resend key (re_)", re: /\bre_(?=[A-Za-z_]*[0-9A-Z])[A-Za-z0-9_]{24,}/, sample: "re_" + "Zq8LmXv9RtPwYb4N2kHsAbCd" },
  { name: "Cloudflare token (cfut_)", re: /\bcfut_[A-Za-z0-9]{30,}/, sample: "cfut_" + "Zq8LmXv9RtPwYb4N2kHsAbCdEfGh12" },
  { name: "real-looking e-mail address", re: /[A-Za-z0-9._%+-]+[@＠](?!(?:example\.(?:com|org|net)|[A-Za-z0-9.-]+\.(?:example|test|invalid))(?![A-Za-z0-9-]))[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/, sample: "priya.sharma" + "@gmail.com" },
  { name: "real-looking phone number", re: /(?<![\d.])(?:\+\d{1,3}[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/, sample: "+91 98765" + " 43210" },
  { name: "game key (ctk_, cta_, cth_)", re: /\b(ctk|cta|cth)_[A-Za-z0-9]{16,}/, sample: "cta_" + "Zq8LmXv9RtPwYb4N2k" },
];

/** The names of every pattern that finds something in the text. */
export function findSecrets(text, patterns = SECRET_PATTERNS) {
  const s = typeof text === "string" ? text : JSON.stringify(text);
  return patterns.filter((p) => p.re.test(s)).map((p) => p.name);
}
