# Folio release status

Open [Folio on Cloudflare Pages](https://folio-vault-pikalino.pages.dev/). Sign in with an email and account password, or a configured username. The owner issues one-use setup and account recovery links privately. Each friend chooses their own account password. Choose a separate vault passphrase and save the displayed recovery code somewhere separate from the encrypted backup. An independent vault security review is outstanding.

## What gets stored

The owner verifies the intended recipient through a known private channel. The browser keeps the account access token in tab memory. A new private link carries its one-time credential in the URL fragment. The app immediately clears the address bar and exchanges the credential only after the recipient submits a new password. A device username is opt-in and remembers the username and email in local storage. A password always goes to Supabase for verification. Use the forget-name control to clear the saved pair. The production callback is exactly `https://folio-vault-pikalino.pages.dev`. Supabase matches the saved address without a trailing slash. The existing GitHub Pages callback serves the design pilot.

The vault holds notes, receipts, contacts, logins and pictures. Each verified account has a separate IndexedDB entry in this browser profile. Email access alone cannot decrypt it. Each encrypted item collection uses a random AES-256-GCM key. Compact JWE wraps that key separately with the vault passphrase (PBES2-HS512+A256KW, 250,000 iterations and a fresh salt) and with a random 256-bit recovery secret. The authenticated headers identify the format, account, vault and purpose. The encrypted collection binds both key wrappers. Browser code uses the vendored, integrity-checked jose package. An unlocked or compromised device or compromised site delivery can expose the contents.

Locking discards decrypted records, working key references, picture previews and unfinished form inputs. Account expiry can close the vault before the two-hour ceiling. Manual locking also locks open tabs for the same account on this origin. The optional inactivity setting locks the current session after 15 minutes. A fresh secret check protects backup export and access to saved login details. Browser JavaScript cannot guarantee secure memory erasure. Clearing browser storage removes the local vault. Restore a downloaded encrypted backup into an empty vault for the same verified account with the passphrase or recovery code. Both the encrypted file and one of those secrets are needed. Copies already downloaded retain their contents after edits or deletion. Automatic cross-device sync and Drive backup are pending.

## Free operation and limits

| Resource | Bound |
| --- | --- |
| Records | 50 per vault on each device |
| Title and details | 160 and 4,096 UTF-8 bytes per item |
| Receipt or other picture | One per item. JPEG or PNG input up to 2 MiB and 24 megapixels. The stored still image fits within 1,600 × 1,600 and 2 MiB. |
| Encrypted vault or backup | 10 MiB including encryption and file-format overhead |
| Server vault storage | Zero. The browser never uploads vault records or images to the hosting or account provider. |

Full vaults continue to open, export and accept deletions. Failed saves retain the previous encrypted snapshot. A single IndexedDB transaction rejects a write if another tab updated its snapshot first. Restores verify the account, secret, authenticated contents, record count, item sizes and complete envelope size before the first write.

Deploy the static `site/` folder through Pages Direct Upload. The files fit within the free allowance of 20,000 assets per site and 25 MiB per asset. No Pages Functions, Workers, KV, R2, analytics or external font service is required. Keep the Supabase organization on Free. Supabase lists 50,000 monthly active users, a 500 MB database, 1 GB file storage and 5 GB egress on Free. Vault limits apply on the device. They do not cap authentication traffic from all accounts. The owner issues private links with the project’s admin API. Public registration must be disabled in the hosted project. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [Supabase Free allowances](https://supabase.com/pricing) · [Supabase email restrictions](https://supabase.com/docs/guides/auth/auth-smtp)

## Guest chat assessment

The production origin serves the vault. The sample conversation lives on the separate design pilot. A possible maintained E2EE client is the Matrix JavaScript SDK with its Rust crypto implementation. It needs a compatible homeserver; a static Pages deployment cannot operate that server. Standard room retention uses message age, can delay physical purge and preserves the last message. An owner-configured room deadline, encrypted attachment cleanup and invalidating every guest access path need separate server tests. A public federated homeserver provides insufficient control over retention. [Matrix client SDK](https://github.com/matrix-org/matrix-js-sdk) · [Synapse retention behavior](https://element-hq.github.io/synapse/latest/message_retention_policies.html)

Cloudflare's SQLite Durable Objects have a Free plan with request and compute ceilings; excess operations fail. This could host a bounded relay. It does not implement the messaging protocol, recipient verification or key management. Keep live chat disabled until a maintained protocol and compatible free relay have verified support for two parties, account-free guests with chosen display names, a single-use invite, two-hour viewing sessions, 24-hour expiry, encrypted photos, server-side limits per room and globally, and rejection of a third party. Expiry cannot retract copies participants already saved. [Durable Objects Free](https://developers.cloudflare.com/durable-objects/platform/pricing/)

## Release checks

Run `node --test tests/vault.test.mjs tests/username.test.mjs` for crypto, integrity and limits. Run `node tests/cabinet.cjs`, `node tests/accounts.cjs` and `node tests/pilot.cjs` with Playwright Core and Edge available. The browser fixtures exercise the public callback shape without sending email. Check the deployed HTML, script MIME types, CSP, no-store, frame protections, public email redirect and absence of demo routes over HTTPS. Complete a real-device invitation, password recovery, synthetic photo, backup and restore rehearsal and an independent security review before trusting real secrets.
## Урилга ба нууц үг сэргээх

1. Supabase → Authentication → Sign In / Providers дотор **Allow new users to sign up** болон зочин бүртгэлийг унтраана. Имэйлээр нэвтрэх үйлчилгээг асаалттай үлдээнэ. Энэ тохиргоо нь төслийн бүх сайтад үйлчилнэ. Өмнө бүртгүүлсэн хэрэглэгчдийн эрх хэвээр үлдэнэ.
2. Зөвшөөрсөн хүний имэйл хаягийг таньдаг хувийн сувгаар нь баталгаажуулна. Админ Windows компьютер дээр [New-FolioLink.cmd](New-FolioLink.cmd) файлыг нээнэ. Имэйл хаяг, зориулалт, тухайн төслийн Supabase → Settings → API Keys хэсгийн `sb_secret_` түлхүүрийг оруулна. Түлхүүрийг зөвхөн өөрийн компьютер дээрх админы цонхонд оруулна. Програм нийтийн бүртгэл хаалттай эсэхийг шалгаад Supabase-ийн `admin/generate_link` үйлчилгээг нэг удаа дуудна.
3. Үүссэн холбоосыг зөвхөн тухайн хүнд хувийн сувгаар дамжуулна. Холбоосыг эзэмшигч нууц үг тохируулах эрхтэй. Найз нь холбоосоо нээж өөрөө нууц үгээ сонгоод имэйл, нууц үгээр нэвтэрнэ. Холбоосын хугацаа Supabase-ийн OTP тохиргоог дагана. Холбоосыг нэг удаа ашиглана.
4. Найз нууц үгээ мартвал хаягийн эзнийг баталгаажуулаад **Бүртгэлийн нууц үг сэргээх** сонголтоор шинэ холбоос өгнө. Supabase-д дансны нууц үгийн давстай хэш хадгалагдана. Өмнөх нууц үгийг админ харах боломжгүй. Санг тайлахад эзэмшигчийн сангийн нууц хэллэг эсвэл сэргээх код хэрэгтэй. Тэдгээрийг хэрэглэгч өөртөө хадгална.

SMTP, Brevo болон тусдаа имэйл илгээгч эдгээр хоёр үйлдэлд шаардлагагүй. Өмнө нь илгээсэн, хугацаа нь дуусаагүй PKCE холбоос анх хүсэлт гаргасан хөтөч дээр ажиллана. Бүртгүүлсэн хүн өөрийн хөтөч дээр нэвтрэх нэр хадгалах боломжтой. Бүх төхөөрөмжид үйлчлэх нэрийн тусдаа функцийн тохиргоог `supabase/functions/username-login/` болон `supabase/migrations/`-аас харна уу.

[Supabase admin link generation](https://supabase.com/docs/reference/javascript/auth-admin-generatelink) · [Supabase password storage](https://supabase.com/docs/guides/auth/password-security)
