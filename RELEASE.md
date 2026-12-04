# Folio release status

Open [Folio on Cloudflare Pages](https://folio-vault-pikalino.pages.dev/). Sign in with an email and account password, or a configured username. Signup confirmation and password recovery links open in the browser where they were requested. Choose a separate vault passphrase and save the displayed recovery code somewhere separate from the encrypted backup. The independent vault security review and a successful public signup and recovery delivery check are still outstanding.

## What gets stored

Supabase verifies the email address. The browser keeps the account access token in tab memory. Signup and recovery temporarily store a PKCE verifier on this origin. A device username is opt-in and remembers the username and email in local storage. A password always goes to Supabase for verification. Use the forget-name control to clear the saved pair. The production callback is exactly `https://folio-vault-pikalino.pages.dev`. Supabase matches the saved address without a trailing slash. The existing GitHub Pages callback serves the design pilot.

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

Deploy the static `site/` folder through Pages Direct Upload. The files fit within the free allowance of 20,000 assets per site and 25 MiB per asset. No Pages Functions, Workers, KV, R2, analytics or external font service is required. Keep the Supabase organization on Free. Supabase lists 50,000 monthly active users, a 500 MB database, 1 GB file storage and 5 GB egress on Free. Vault limits apply on the device. They do not cap authentication traffic from all accounts. The built-in email sender is restricted to project team addresses and has a small sending rate limit. Before expanding enrollment, verify both account plans in their dashboards, configure a sender with a hard free allowance, verify its rate limits, and check the project's signup and abuse controls. A public URL with a beta label does not enforce an invite list. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [Supabase Free allowances](https://supabase.com/pricing) · [Supabase email restrictions](https://supabase.com/docs/guides/auth/auth-smtp)

## Guest chat assessment

The production origin serves the vault. The sample conversation lives on the separate design pilot. A possible maintained E2EE client is the Matrix JavaScript SDK with its Rust crypto implementation. It needs a compatible homeserver; a static Pages deployment cannot operate that server. Standard room retention uses message age, can delay physical purge and preserves the last message. An owner-configured room deadline, encrypted attachment cleanup and invalidating every guest access path need separate server tests. A public federated homeserver provides insufficient control over retention. [Matrix client SDK](https://github.com/matrix-org/matrix-js-sdk) · [Synapse retention behavior](https://element-hq.github.io/synapse/latest/message_retention_policies.html)

Cloudflare's SQLite Durable Objects have a Free plan with request and compute ceilings; excess operations fail. This could host a bounded relay. It does not implement the messaging protocol, recipient verification or key management. Keep live chat disabled until a maintained protocol and compatible free relay have verified support for two parties, account-free guests with chosen display names, a single-use invite, two-hour viewing sessions, 24-hour expiry, encrypted photos, server-side limits per room and globally, and rejection of a third party. Expiry cannot retract copies participants already saved. [Durable Objects Free](https://developers.cloudflare.com/durable-objects/platform/pricing/)

## Release checks

Run `node --test tests/vault.test.mjs tests/username.test.mjs` for crypto, integrity and limits. Run `node tests/cabinet.cjs`, `node tests/accounts.cjs` and `node tests/pilot.cjs` with Playwright Core and Edge available. The browser fixtures exercise the public callback shape without sending email. Check the deployed HTML, script MIME types, CSP, no-store, frame protections, public email redirect and absence of demo routes over HTTPS. Complete a real-device email, synthetic photo, backup and restore rehearsal and an independent security review before trusting real secrets.
## Нэвтрэх нэр ба имэйл

Шуудангийн холбоос зөвхөн анх бүртгүүлэх болон нууц үг сэргээхэд хэрэгтэй. Өдөр тутам имэйл, нууц үгээр нэвтэрнэ. Бүртгэлийн нууц үг солигдоход сангийн нууц хэллэг өөрчлөгдөхгүй. Хуучин бүртгэл нууц үггүй бол «Нууц үгээ мартсан уу?» сонголтыг ашиглана.

Хэрэглэгч нэвтэрсний дараа энэ хөтөч дээр ашиглах нэрээ сонгож болно. Ингэхэд зөвхөн нэр, имэйл хадгалагдана. Нийтийн төхөөрөмж дээр энэ сонголтыг алгасах эсвэл хадгалсан нэрээ арилгах боломжтой.

Бүх төхөөрөмжид ижил нэр ашиглахын тулд төслийн админ дараах өөрчлөлтийг Folio төсөлд хийнэ.

1. `supabase/migrations/202612040001_username.sql` шилжүүлгийг хэрэглэнэ. Хэрэглэгч өөртөө нэр онооно. Нэрээс имэйл олох функцийг зөвхөн сервер дуудаж чадна.
2. `supabase/functions/username-login/` функцийг `supabase/config.toml` дахь JWT тохиргоогоор байршуулна. Нэвтрэхийн өмнө дуудагддаг тул нууц үгийг Supabase Auth шалгана. Түлхүүрүүд зөвхөн серверийн орчинд байна. Таван минутад нийт 120, нэрийн хэшээр хуваасан бүлэг бүрд 12 хүртэл оролдлого зөвшөөрнө. Функц бэлэн болмогц сайт бүх төхөөрөмжийн нэрийг дэмжинэ. Өмнө нь тухайн хөтөч дээр хадгалсан нэр тэр хөтөч дээрээ давуу үйлчилнэ.
3. Supabase Auth-ийн бүртгэл баталгаажуулах болон нууц үг сэргээх имэйлийн гарчиг, загварыг `supabase/config.toml`, `supabase/templates/`-аас тохируулна. Хуучин туршилтын сайтын холбоосыг хадгална.
4. Хоёр тусдаа хөтчөөр туршина. Нэгэнд нь нэр сонгоод нөгөөд нь нэр, нууц үгээр нэвтэрнэ. Буруу нууц үгээр татгалзах, Монгол гарчигтай сэргээх имэйл ирэх, сэргээсний дараа сан тусдаа нууц хэллэг шаардахыг шалгана.
## Нийтийн бүртгэлийн имэйл

Бүртгэл болон нууц үг сэргээхэд имэйл баталгаажуулалт шаардлагатай. Үндсэн илгээгчийн хязгаар нь харагдах анхааруулгыг арилгахад өөрчлөгдөхгүй. Үйлчилгээ хүлээх хугацаа өгвөл сайт дахин хүсэлт илгээх боломжтой орон нутгийн цагийг харуулна. Татгалзсан давтан хүсэлт өмнөх холбоосын баталгаажуулалтын түлхүүрийг солихгүй.

Өөрийн домэйнгүй үед Brevo Free дээр илгээгчийн хаягаа баталгаажуулж, гүйлгээний имэйл илгээх эрх нээгдсэн эсэхийг шалгана. Supabase Auth → Email → SMTP Settings хэсэгт серверийг `smtp-relay.brevo.com`, портыг `587`, илгээгчийн нэрийг `Хувийн сан` гэж тохируулна. Илгээгчийн хаяг нь Brevo-д баталгаажуулсан хаяг байна. Нэвтрэх нэр нь Brevo-ийн SMTP login, нууц үг нь тухайн төсөлд зориулсан SMTP түлхүүр байна. Түлхүүрийг зөвхөн Supabase-ийн нууц талбарт оруулна. Имэйл дэх баталгаажуулах холбоос дахин бичигдэхээс сэргийлж холбоосын хяналтыг унтраана.

Нийтэд нээхийн өмнө төслийн багт бүртгэлгүй хяналтын хаягаар бүртгүүлж, имэйлээ баталгаажуулж, нууц үгээр нэвтэрнэ. Дараа нь нууц үг сэргээх имэйл хүлээн авч, нууц үгээ шинэчлэн дахин нэвтэрч шалгана. Brevo Free нь өдөрт 300 имэйл илгээх эрхтэй. Өөрийн домэйнгүй үед Brevo түр орлуулах хаяг ашиглаж болно. [SMTP тохиргоо](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP) · [Үнэгүй багцын хязгаар](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan)
