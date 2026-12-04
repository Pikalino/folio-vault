# Folio

The encrypted device vault uses owner-issued setup links on Cloudflare Pages. The owner can invite a friend or reset account access with the [Windows link tool](New-FolioLink.cmd). The release notes cover quotas, backup recovery, security checks and the guest chat assessment. [Open Folio](https://folio-vault-pikalino.pages.dev/) · [Private beta release notes](RELEASE.md)

## GitHub Pages design pilot

A public interface pilot for a browser-based personal vault. [Open the pilot](https://pikalino.github.io/folio-vault/).

Sign in and Create account use Supabase passwordless email with PKCE. Sign in disables account creation. Email verification is checked with the provider. The tab keeps the access token in memory and clears it at sign-out, page exit or token expiry. The browser temporarily stores the PKCE verifier so an email can open another tab on the same device. Requesting a newer link supersedes the older verifier.

Guests can choose a chat display name or use Guest. The sample chat and vault run in the browser. They demonstrate interface behavior, account-free invitations, a two-hour viewing window, and a fixed 24-hour conversation lifetime. The two demo perspectives share local JavaScript state. Use fictional records. Production encrypted vault storage, cross-device messaging and server-enforced chat deletion are future work.

## Hosting

GitHub Pages publishes the `docs/` directory on the `main` branch. The public Supabase project URL and publishable key in `docs/auth.js` are client configuration. No vault records, chat content, passwords, database credentials, or elevated keys belong in this repository.

Configure the Supabase Site URL and exact allowed redirect URL as `https://pikalino.github.io/folio-vault/`. For email links, use a confirmation template that directs the recipient to Supabase using `{{ .ConfirmationURL }}`. Supabase’s built-in mail service restricts delivery to project team addresses. Configure an authorized SMTP sender before inviting public account testers. See [email delivery](https://supabase.com/docs/guides/auth/auth-smtp) and [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).
