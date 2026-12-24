// Resolve only the packages already installed by the selected native bridge.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
export async function revoke(lib, logger, dir, number) {
  const { state } = await lib.useMultiFileAuthState(dir);
  const jid = state.creds.me?.id;
  if (!jid || jid.split("@")[0].split(":")[0] !== number) throw Error("Account changed");
  const sock = lib.makeWASocket({
    auth: state,
    logger,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    fireInitQueries: false,
    connectTimeoutMs: 12000,
  });
  try {
    await new Promise((ok, no) => {
      const handle = (e) => {
        if (e.qr || e.connection === "close") {
          sock.ev.off("connection.update", handle);
          no(Error("Not connected"));
        } else if (e.connection === "open") {
          sock.ev.off("connection.update", handle);
          ok();
        }
      };
      sock.ev.on("connection.update", handle);
    });
    if (sock.user?.id !== jid) throw Error("Wrong session");
    await sock.logout("Desk owner unpaired");
  } finally {
    sock.end(undefined);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [bridge, dir, number] = process.argv.slice(2);
  const req = createRequire(bridge);
  const lib = await import(pathToFileURL(req.resolve("@whiskeysockets/baileys")).href);
  const logger = req("pino")({ level: "silent" });
  if (process.argv.includes("--check"))
    process.exit(
      typeof lib.makeWASocket === "function" && typeof lib.useMultiFileAuthState === "function"
        ? 0
        : 1,
    );
  const timeout = setTimeout(() => process.exit(4), 25000);
  try {
    await revoke(lib, logger, dir, number);
    clearTimeout(timeout);
    // Success means request submitted, not remote removal.
    process.exit(0);
  } catch {
    process.exit(4);
  }
}
