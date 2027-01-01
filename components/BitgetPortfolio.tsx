"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, Landmark, RefreshCw, X } from "lucide-react";
import {
  exchangeMessages,
  exchangeValue,
  secureTransport,
  type ExchangeState,
  type Holding,
  type Issue,
} from "@/lib/exchange";
import { decimal } from "@/lib/tracker";
import { MarketTabs } from "./Market";
import { Status, Icon, Change } from "./MarketUI";
import { PortfolioSource } from "./PortfolioSource";
import { useTerminal } from "./Terminal";

function SecretInput({ id, label }: { id: string; label: string }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="hidden-field">
        <input
          id={id}
          required
          type={show ? "text" : "password"}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          maxLength={256}
        />
        <button
          type="button"
          className="icon"
          aria-label={(show ? "Hide " : "Show ") + label}
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  );
}

type Editor =
  | { mode: "connect" | "disconnect" }
  | { mode: "basis"; row: Holding };
type Action = Editor["mode"] | "sync";
function ExchangeDialog({
  editor,
  close,
  submit,
}: {
  editor: Editor;
  close: () => void;
  submit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const connecting = editor.mode === "connect";
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      dialog.close();
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="bitget-dialog" onCancel={close}>
      <form onSubmit={submit} autoComplete="off" method="post">
        <div className="heading">
          <h2 id="bitget-dialog">
            {connecting
              ? "Connect Bitget"
              : editor.mode === "basis"
                ? editor.row.coin + " cost basis"
                : "Disconnect Bitget?"}
          </h2>
          <button
            className="icon"
            type="button"
            onClick={close}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        {connecting ? (
          <>
            <p>
              Use a dedicated Classic Spot read-only key. Disable trades,
              transfers and withdrawals. Allowlist a fixed server IP if
              available.
            </p>
            <p className="warning">
              Bitget may omit permissions. In that case we cannot verify
              read-only access and will mark the connection unverified.
            </p>
            <SecretInput id="bitget-key" label="API key" />
            <SecretInput id="bitget-secret" label="API secret" />
            <SecretInput id="bitget-pass" label="Passphrase" />
            <label className="confirm-read">
              <input type="checkbox" required />I checked the key is read-only.
              Save it encrypted even if Bitget omits the permission list.
            </label>
          </>
        ) : editor.mode === "basis" ? (
          <>
            <label>
              Average buy price (USD per unit)
              <input
                id="basis-usd"
                inputMode="decimal"
                defaultValue={editor.row.averageUsd ?? ""}
                maxLength={30}
                required={!editor.row.averageUsd}
              />
            </label>
            <p>
              This manual override applies to the current Bitget balance. A
              change in amount clears it.
              {editor.row.averageUsd ? " Leave blank to remove it." : ""}
            </p>
          </>
        ) : (
          <p>
            Delete the encrypted key, all synced holdings and manual cost
            overrides from AlgoTerminal? Your manual portfolio stays intact.
            This does not revoke the key at Bitget. Revoke it there separately.
          </p>
        )}
        <div className="row-actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button
            className={editor.mode === "disconnect" ? "danger" : "primary"}
            type="submit"
          >
            {connecting
              ? "Verify and connect"
              : editor.mode === "basis"
                ? "Save basis"
                : "Delete connection"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function SpotRows({
  rows,
  busy,
  open,
}: {
  rows: Holding[];
  busy: boolean;
  open: (e: Editor) => void;
}) {
  const { market, format, search, setSearch } = useTerminal();
  const quotes = market.data ?? [];
  const values = exchangeValue(rows, quotes);
  const results = values.rows
    .map((row) => {
      const asset =
        row.current !== null
          ? quotes.find((q) => q.symbol.toUpperCase() === row.coin)
          : null;
      return { ...row, asset };
    })
    .filter((r) =>
      (r.coin + " " + (r.asset?.name ?? ""))
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
    );
  if (!rows.length)
    return (
      <div className="tracker-empty">
        <h2>No positive spot balances</h2>
        <p>
          Zero balances are hidden. Sync again after your Bitget balance
          changes.
        </p>
      </div>
    );
  return (
    <>
      <dl className="valuation">
        <div>
          <dt>Bitget value</dt>
          <dd>{format(values.total)}</dd>
        </div>
        <div>
          <dt>Priced holdings</dt>
          <dd>
            {rows.length - values.missing} / {rows.length}
          </dd>
        </div>
      </dl>
      {(!market.data || values.missing > 0) && (
        <p className="notice">
          Unavailable or ambiguous top 100 quotes are excluded from Bitget
          value.
        </p>
      )}
      {results.length ? (
        <ul>
          {results.map((row) => (
            <li className="spot-row" key={row.coin}>
              <div className="identity">
                {row.asset ? (
                  <Icon asset={row.asset} />
                ) : (
                  <Landmark size={20} />
                )}
                <div>
                  <strong>{row.coin}</strong>
                  <small>{row.amount}</small>
                </div>
              </div>
              <div>
                <small>Price</small>
                {row.current === null ? "Unavailable" : format(row.current)}
              </div>
              <div>
                <small>Value</small>
                {format(row.value)}
              </div>
              <div>
                <small>Cost basis</small>
                {format(row.cost)}
                <small>
                  {row.averageUsd
                    ? "Manual override"
                    : row.costUsdt
                      ? row.costUsdt + " USDT · Fills"
                      : "Incomplete history"}
                </small>
              </div>
              <div>
                <small>Unrealized PnL</small>
                {format(row.pnl)}
                {row.cost !== null && row.pnl !== null && (
                  <Change value={(row.pnl / row.cost) * 100} />
                )}
              </div>
              <button
                type="button"
                className="text-action"
                onClick={() => open({ mode: "basis", row })}
                disabled={busy}
                aria-label={"Edit " + row.coin + " cost basis"}
              >
                {row.averageUsd ? "Edit basis" : "Set basis"}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="tracker-empty">
          <p>No matching balances.</p>
          <button className="text-action" onClick={() => setSearch("")}>
            Clear search
          </button>
        </div>
      )}
      <p className="notice">
        Estimates use current market quotes. Matched buys use up to 90 days of
        fills and the current USDT rate. Enter a manual USD average for
        incomplete history. Bitget totals exclude manual holdings.
      </p>
    </>
  );
}

function BitgetAccount({ accountKey }: { accountKey: string }) {
  const [state, setState] = useState<ExchangeState>();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [issue, setIssue] = useState<Issue | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);
  const [until, setUntil] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const { setSearch } = useTerminal();
  const link = state?.connection;
  const deadline = Math.max(until, link?.retryAt ?? 0);
  useEffect(() => {
    function tick() {
      setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    }
    tick();
    if (deadline <= Date.now()) return;
    const timer = setInterval(() => {
      tick();
      if (deadline <= Date.now()) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  const secure = secureTransport(
    window.location.href,
    process.env.NODE_ENV === "development",
  );
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const r = await fetch("/api/bitget", {
          headers: { "X-Account-Key": accountKey },
          cache: "no-store",
          redirect: "error",
          signal: controller.signal,
        });
        const data = await r.json();
        if (controller.signal.aborted) return;
        if (!r.ok) setIssue(data.error ?? "unavailable");
        else setState(data);
      } catch {
        if (!controller.signal.aborted) setIssue("unavailable");
      }
    }
    void load();
    return () => controller.abort();
  }, [accountKey, revision]);

  async function mutate(body: string) {
    if (busy || !secure) return;
    setBusy(true);
    setIssue(null);
    try {
      const pending = fetch("/api/bitget", {
        method: "POST",
        headers: {
          "X-Account-Key": accountKey,
          "Content-Type": "application/json",
        },
        body,
        redirect: "error",
        mode: "same-origin",
        cache: "no-store",
      });
      body = "";
      const r = await pending;
      const result = await r.json();
      if (!r.ok) {
        if ([401, 412].includes(r.status)) setState(undefined);
        setIssue(result.error ?? "unavailable");
        if (result.retryAt) setUntil(result.retryAt);
        return;
      }
      setState(result);
      setSearch("");
      setUntil(0);
    } catch {
      setIssue("unavailable");
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editor || !secure || busy) return;
    const form = e.currentTarget;
    const input = (id: string) =>
      form.querySelector<HTMLInputElement>("#" + id)!;
    const action: Action = editor.mode;
    if (editor.mode === "connect") {
      void mutate(
        JSON.stringify({
          action,
          confirmed: true,
          apiKey: input("bitget-key").value,
          secret: input("bitget-secret").value,
          passphrase: input("bitget-pass").value,
        }),
      );
    } else if (editor.mode === "basis") {
      const field = input("basis-usd");
      const raw = field.value.trim().replace(",", ".");
      const averageUsd = decimal(raw);
      if (raw && !averageUsd) {
        field.setCustomValidity(
          "Enter a positive USD amount, up to 15 significant digits and 14 decimal places.",
        );
        field.reportValidity();
        field.oninput = () => field.setCustomValidity("");
        return;
      }
      void mutate(
        JSON.stringify({
          action,
          id: link?.id,
          amount: editor.row.amount,
          coin: editor.row.coin,
          averageUsd,
        }),
      );
    } else void mutate(JSON.stringify({ action, id: link?.id }));
    form.reset();
    setEditor(null);
  }
  const warning = !secure
    ? "insecure"
    : state && !state.enabled
      ? "disabled"
      : null;
  return (
    <>
      {issue && (
        <div role="alert" className="notice warning">
          {exchangeMessages[issue]}{" "}
          <button
            className="text-action"
            disabled={busy}
            onClick={() => {
              setIssue(null);
              setState(undefined);
              reload((n) => n + 1);
            }}
          >
            Reload connection
          </button>
        </div>
      )}
      {warning && <p className="notice warning">{exchangeMessages[warning]}</p>}
      {!state ? (
        !issue && (
          <div className="waiting" role="status">
            Checking Bitget connection…
          </div>
        )
      ) : !link ? (
        <div className="tracker-empty">
          <Landmark size={30} />
          <h2>Connect Bitget Spot</h2>
          <p>
            Import balances on demand with a read-only key. Synced holdings stay
            separate from manual entries.
          </p>
          <button
            className="primary"
            disabled={busy || !!warning || seconds > 0}
            onClick={() => setEditor({ mode: "connect" })}
          >
            {busy
              ? "Checking access…"
              : seconds
                ? "Retry in " + seconds + "s"
                : "Connect Bitget"}
          </button>
        </div>
      ) : (
        <>
          <div className="spot-header">
            <div>
              <h2>{link.label}</h2>
              <p>
                {link.lastError === "unsafe"
                  ? "Permissions rejected"
                  : link.permissions.length
                    ? "Read-only permissions at last sync"
                    : "Permissions unverified"}{" "}
                · Connected {new Date(link.connectedAt).toLocaleDateString()}
              </p>
              <p>
                {link.syncFailed
                  ? "Cached balances from "
                  : "Last balance sync "}
                <time dateTime={new Date(link.syncedAt).toISOString()}>
                  {new Date(link.syncedAt).toLocaleString()}
                </time>
              </p>
            </div>
            <div className="row-actions">
              <button
                className="primary"
                disabled={!!warning || busy || seconds > 0}
                onClick={() =>
                  mutate(JSON.stringify({ action: "sync", id: link.id }))
                }
              >
                <RefreshCw size={16} />
                {busy
                  ? "Updating…"
                  : seconds
                    ? "Sync in " + seconds + "s"
                    : "Sync now"}
              </button>
              <button
                className="loss"
                disabled={busy || !secure}
                onClick={() => setEditor({ mode: "disconnect" })}
              >
                Disconnect
              </button>
            </div>
          </div>
          {link.lastError && (
            <p role="status" className="notice warning">
              {link.syncFailed ? "Sync failed. " : "Partial sync. "}
              {exchangeMessages[link.lastError]}
            </p>
          )}
          <SpotRows
            rows={link.holdings}
            busy={busy || !secure}
            open={setEditor}
          />
        </>
      )}
      {editor && (
        <ExchangeDialog
          editor={editor}
          close={() => setEditor(null)}
          submit={submit}
        />
      )}
    </>
  );
}

export function BitgetPortfolio() {
  const { market, favorites } = useTerminal();
  return (
    <div className="tracker spot">
      <div className="heading">
        <div>
          <h1>Portfolio</h1>
          <p>Bitget Spot · Manual sync</p>
        </div>
      </div>
      <section className="panel" id="assets">
        <div className="table-bar">
          <MarketTabs />
          <Status feed={market} />
        </div>
        <PortfolioSource spot />
        {!favorites.ready ? (
          <div className="waiting" role="status">
            {favorites.failed
              ? "Account unavailable. Retry above."
              : "Checking account…"}
          </div>
        ) : favorites.accountKey ? (
          <BitgetAccount
            key={favorites.accountKey}
            accountKey={favorites.accountKey}
          />
        ) : (
          <div className="tracker-empty">
            <Landmark size={30} />
            <h2>Bitget Spot</h2>
            <p>
              Sign in with GitHub to connect a read-only key. Your manual
              portfolio stays separate.
            </p>
            <button
              className="primary"
              disabled={!favorites.configured || favorites.pending}
              onClick={favorites.account}
            >
              {favorites.configured
                ? "Sign in with GitHub"
                : "Sign-in unavailable"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
