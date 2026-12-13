# Security

## Reporting a problem
Please open a private security advisory on this repository (Security → Report a vulnerability) rather than a public issue. Include the steps to reproduce and what you expected.

## How BillFlow handles data
- **Local first.** Bills, customers and the udhaar ledger are saved in the browser on the device. The app works with no account and no server.
- **Optional cloud backup.** Only after the shopkeeper signs in. It uses Supabase with row-level security limited to the user's own shop; `npm run test:db` checks this against a live database inside rolled-back transactions.
- **No secrets in the repository.** Cloud settings are read from `.env.local`, which git ignores; see [.env.example](.env.example).
- **Audio is not stored.** The local speech services process each sentence in memory and return text. Chrome's own speech recognition sends audio to the browser vendor's service and needs internet.
- **Local services bind to `127.0.0.1`**, and the voice service accepts requests only from the app's own pages.
- **The PIN lock** stops casual access on an unattended phone. It does not encrypt the stored data.
- **Messages are never sent automatically.** Reminders and receipts open WhatsApp or SMS with the text filled in; the shopkeeper presses send.
