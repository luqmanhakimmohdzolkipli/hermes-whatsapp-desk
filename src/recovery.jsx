import { useState } from "react";
import { seal, openCopy, maxBackup } from "./history.mjs";
import { blob, saveFile, un64 } from "./runtime.mjs";
export function Recovery({ rt }) {
  const [packet, set] = useState(null),
    [file, choose] = useState(),
    [key, pick] = useState(),
    [restored, show] = useState(null),
    [error, note] = useState(""),
    [busy, lock] = useState(false),
    [index, select] = useState(0);
  const work = async (fn) => {
    if (busy) return;
    lock(true);
    note("");
    try {
      await fn();
    } catch (e) {
      note(e.message || "Could not finish the backup.");
    } finally {
      lock(false);
    }
  };
  const snapshot = restored?.workspace,
    chat = snapshot?.chats?.[index];
  const give = (name, bytes) => saveFile(name, bytes, "application/octet-stream");
  return (
    <section className="wcard wstack">
      <h3>Backup and recovery</h3>
      <p>
        Save chats, business records, settings and Library files. Excludes login data, live access,
        pending drafts and temporary WhatsApp downloads. Restore opens an offline copy for review,
        never a connected inbox.
      </p>
      {rt?.readOnly && (
        <strong>Saving stopped. This copy includes unsaved changes visible here.</strong>
      )}
      {rt && !packet && (
        <button
          disabled={busy}
          onClick={() =>
            work(async () => {
              const p = await seal(rt.d, blob);
              set({ ...p, id: crypto.randomUUID() });
            })
          }
        >
          Create encrypted copy
        </button>
      )}
      {packet && (
        <>
          <p>
            Download both files. Move the recovery key to a separate secure location. Anyone with
            both can read the copy. Without the key it cannot be recovered.
          </p>
          <div className="wrow wrap">
            <button onClick={() => give("desk-" + packet.id + ".desk", packet.data)}>
              Download backup
            </button>
            <button onClick={() => give("desk-" + packet.id + ".key", packet.key)}>
              Download recovery key
            </button>
            <button
              onClick={() => {
                packet.key.fill(0);
                set(null);
              }}
            >
              Forget generated copy
            </button>
          </div>
        </>
      )}
      <label className="wfld">
        Backup file
        <input
          type="file"
          accept=".desk"
          onChange={(e) => {
            choose(e.target.files[0]);
            show(null);
          }}
        />
      </label>
      <label className="wfld">
        Recovery key file
        <input
          type="file"
          accept=".key"
          onChange={(e) => {
            pick(e.target.files[0]);
            show(null);
          }}
        />
      </label>
      <button
        disabled={busy || !file || !key}
        onClick={() =>
          work(async () => {
            if (file.size > maxBackup || key.size !== 32)
              throw Error("Check your backup and key files.");
            const record = await openCopy(
              new Uint8Array(await file.arrayBuffer()),
              new Uint8Array(await key.arrayBuffer()),
            );
            select(0);
            show(record);
          })
        }
      >
        Restore for review
      </button>
      {busy && <small role="status">Checking local files…</small>}
      {error && <p role="alert">{error}</p>}
      {snapshot && (
        <>
          <strong>{snapshot.chats.length} conversations restored · Read only</strong>
          <small>
            Nothing was sent or replaced. Closing this view clears the restored records from the
            screen.
          </small>
          {chat && (
            <>
              <select
                aria-label="Restored conversation"
                value={index}
                onChange={(e) => select(Number(e.target.value))}
              >
                {snapshot.chats.map((c, i) => (
                  <option key={i} value={i}>
                    {String(c.name)} · {String(c.peer)}
                  </option>
                ))}
              </select>
              <details>
                <summary>Messages and records</summary>
                <pre
                  style={{
                    whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere",
                    maxHeight: 340,
                    overflow: "auto",
                  }}
                >
                  {JSON.stringify(chat, null, 2)}
                </pre>
              </details>
            </>
          )}
          <details>
            <summary>All saved records and settings</summary>
            <pre
              style={{
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
                maxHeight: 340,
                overflow: "auto",
              }}
            >
              {JSON.stringify({ ...snapshot, chats: undefined }, null, 2)}
            </pre>
          </details>
          {snapshot.assets
            .filter((a) => a.file)
            .map((a, i) => (
              <button
                key={i}
                onClick={() =>
                  give(
                    "library-" + (i + 1) + ".bin",
                    un64(restored.files.find((f) => f.id === a.file.id).bytes),
                  )
                }
              >
                Save file: {String(a.file.name)}
              </button>
            ))}
          <button onClick={() => show(null)}>Close restored copy</button>
        </>
      )}
    </section>
  );
}
