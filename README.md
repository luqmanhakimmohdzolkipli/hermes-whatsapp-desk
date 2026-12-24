# WhatsApp Desk for Hermes Desktop

**Independent community beta · 5.4.0 · MIT**
WhatsApp inbox, sales, catalogues and guided booking for Hermes Desktop. Local Windows and macOS beta.

[Install in Hermes](https://luqmanhakimmohdzolkipli.github.io/hermes-whatsapp-desk/) · [Releases](https://github.com/luqmanhakimmohdzolkipli/hermes-whatsapp-desk/releases) · [Report an issue](https://github.com/luqmanhakimmohdzolkipli/hermes-whatsapp-desk/issues) · [Build from source](BUILD.md)

```sh
hermes plugins install luqmanhakimmohdzolkipli/hermes-whatsapp-desk --no-enable
```

Review the source and the Hermes prompts before enabling the plugin. Open **Capabilities → Plugins**, enable **WhatsApp Desk**, then open it from the sidebar. Requires a compatible Hermes Desktop (target: 1.0.8 or later). The preview images use fictional data. This is a direct GitHub install, not an official Hermes endorsement.

## Start with a sample, not a live number

1. In **WhatsApp Desk**, choose **Try sample inbox**. Review the example business and select **Bookings → Calendar settings → Show example week**. Nothing is sent. The sample is not your business workspace.
2. Switch back to **My business**. To use AI, choose your own non-default local Hermes agent in **Accounts**. Configure your catalogue, permissions and service rules. Do not type credentials into AI chat.
3. In your real workspace, describe your hours in English or Malay, for example “Weekdays 7 to 11 pm, Saturday 9 am to 6 pm, two hours per appointment.” Review the week and saved defaults. Approving the schedule does not enable Auto Reply. Verify payment separately.
4. For a live test, use a dedicated test account, an authorized test contact and **Manual** mode. Check your provider terms and permission to process data first. Connect only an account you control. Authorize any QR scan yourself. **Disconnect** stops the connection; **Unpair** removes its link. Do not use a second active bridge for the same account.

![Review of a fictional weekly schedule](docs/week.png)

## Car sales

1. In **Catalogue**, choose **Car sales**. Add each demo car with its own unique reference, branch, price and availability. Only listings with the Sale offer can be used for a vehicle order. Save the catalogue. Keep stock current. Selecting this business never grants Auto Reply or financial authority. All free-form dealership replies require a person to review them, even if the agent chooses Service instead of Sales. Only a pre-approved fixed Quick reply can be eligible for automatic delivery.
2. In **Pipeline**, choose the buyer. Use the customer profile for name, budget, interest, preferences and owner. In **Bookings**, select the same buyer and use a specific demo unit for the drive. A time suggestion is not a reservation. After attendance, see **Follow-ups** for the private advisor task. No reminder sends a WhatsApp message. New buyer turns invalidate old reminders.
3. Open **Pipeline → buyer → Vehicle deal**. Verify the approved price and record any trade-in review. For financing, adapt the example checklist to your requirements. Record only the document status and opaque staff references. Do not put identity documents, banking codes or income details into chat, notes, labels or references. Record permission for the named lender, the external submission receipt and the lender’s decision separately. Withdrawal stops further progress on the application. Notify the recipient separately.
4. Create an order using the dealership’s unique **retail** stock ID. This reserves that ID inside this workspace only. Record verified credit against that invoice. Test-drive deposits and generic credits cannot settle it. Only mark settled once it is fully paid. Record registration and the signed collection receipt, including delegated authority when needed. Open or resolve an after-sales ticket here.

These are local staff records, not lender, inventory, registry, payment or document-storage integrations. Updating a status does not submit an application, notify a lender, transfer money, alter your external stock system, issue a refund or authorize a vehicle release. Reconcile those records separately. If payment is reversed after delivery, keep the collection history and investigate the flagged sale. Enabling **Car sales** does not reclassify older generic payments as vehicle orders.

## Windows setup

Run the install command above in PowerShell. Use a native local Hermes installation with a managed Python 3.14 environment (`venv\Scripts\python.exe`), the matching workspace and Node.js. Use a private local NTFS user profile. The companion needs `pywin32` and `tzdata` in the Hermes runtime. Do not grant other users access to Desk files. If the runtime or permissions cannot be verified, keep the account disconnected. Never put keys in chat.

Choose Desk-only scheduling or connect Google Calendar. Apple Calendar requires macOS. If you move a schedule from a Mac, review all busy calendars and the write destination before enabling bookings. No automatic calendar substitution.

## Compatibility and limitations

Use a managed local installation of Hermes Desktop, Dashboard and CLI under one user and the default Hermes home. Target platforms: native Windows x64 and macOS. Linux, WSL and Microsoft Store sealed runtimes are unverified. Not a hosted service, a shared tenant system or an official Meta product. Do not install over an existing standalone `whatsapp-desk` installation. Onboarding requires the agent plugin and its desktop panel enabled. Reopen Hermes if the backend has not loaded.

- The local worker uses Hermes WhatsApp adapters and their dependencies, a compatible Node runtime and the managed Python environment (including FastAPI, aiohttp and qrcode). Linked-device and Cloud routes depend on the transport installed on your machine. No automatic download of a replacement runtime. Use a dedicated supported account. Real sends, pairing, and third-party calendars have not been verified by this release's isolated tests.
- Desk-only scheduling needs no external calendar. Optional Google Calendar needs a private desktop OAuth client (`google_client_secret.json` in the local default Hermes home) with the Calendar API, google-auth-oauthlib, google-auth and requests. Access requires owner consent. The Apple Calendar helper is distributed as Swift source only. See [build notes](BUILD.md). Do not assume external conflicts are checked before connecting and selecting the relevant calendars.
- The calendar and WhatsApp connectors depend on private Hermes adapter interfaces. The desktop panel explicitly targets the local default profile using the native desktop API to avoid routing live messages through a different active chat. These dependencies may break across releases. This is not a Marketplace-approved plugin. Workflow event forwarding requires a separate configured local connector, not bundled here.

## Security, network and storage

Installation alone does not link WhatsApp, start message delivery or turn on automatic replies. Connecting starts a local worker that can receive account data and send messages or attachments under your policy. Automatic reconnect is off by default for managed links, existing named profiles and Cloud, including older saved connections. To opt in, check **Automatically reconnect this inbox** before connecting. Desk can then reconnect after interruptions and when Hermes opens, and resume Draft or Auto Reply if you enabled it. In Accounts, turn off automatic reconnect to keep only this session, or Disconnect to stop it and clear consent. Account setup can create local profiles, launch Hermes/Node processes and use your selected adapter. Linked sessions, contact data, account credentials, attachments, customer information and message history can persist locally in Desktop storage, IndexedDB, profile and plugin data. Optional calendar authorization saves private OAuth data and calendar selections locally, and connects to Google or macOS EventKit. Do not share these folders. No analytics added.

Selected AI agents and their configured providers may process messages, supplied business details and authorized files. Review contact and Library permissions, costs, proposed replies and bookings. Enabling automatic replies permits real outgoing messages. Use manual review first. Pause or disconnect immediately if behavior is unexpected. Optional routing can send selected events to configured local workflows. Review privacy obligations, data retention and backups for your business before live use.

Disconnect and stop any active listener before changing versions. Use `hermes plugins update whatsapp-desk` or `hermes plugins remove whatsapp-desk`. Uninstallation is not session revocation or data erasure. See [security reporting](SECURITY.md) and [third-party notices](THIRD-PARTY.txt).
