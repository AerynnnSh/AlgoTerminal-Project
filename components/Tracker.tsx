"use client";
import { useFormHistory } from "@/lib/useFormHistory";
import { useLayoutEffect, useState, useRef, type FormEvent } from "react";
import { Pencil, Trash2, Plus, X, Bell, Wallet } from "lucide-react";
import {
  decimal,
  portfolio,
  price,
  ruleId,
  type Holding,
  type AlertRule,
} from "@/lib/tracker";
import { percent } from "@/lib/markets";
import { useTerminal } from "./Terminal";
import { Icon, Change, Status } from "./MarketUI";
import { PortfolioSource } from "./PortfolioSource";

type Editor =
  | { mode: "new" }
  | { mode: "edit"; holding: Holding }
  | { mode: "remove"; holding: Holding }
  | { mode: "delete"; alert: AlertRule };

function Summary({ totals: t }: { totals: ReturnType<typeof portfolio> }) {
  const { format, market } = useTerminal();
  const symbol = (id: string) =>
    market.data?.find((a) => a.id === id)?.symbol.toUpperCase();
  return (
    <>
      <dl className="valuation">
        <div>
          <dt>{t.missing ? "Manual · priced value" : "Manual value"}</dt>
          <dd>{format(t.value)}</dd>
        </div>
        <div>
          <dt>Total cost basis</dt>
          <dd>{format(t.cost)}</dd>
        </div>
        <div>
          <dt>Unrealized PnL</dt>
          <dd>
            {format(t.pnl)} <Change value={t.change} />
          </dd>
        </div>
        {t.best && t.worst && (
          <div className="leaders">
            <dt>Best / worst return</dt>
            <dd>
              {symbol(t.best.coinId)} <Change value={t.best.change} /> ·{" "}
              {symbol(t.worst.coinId)} <Change value={t.worst.change} />
            </dd>
          </div>
        )}
      </dl>
      {t.missing > 0 && (
        <p className="notice">
          {t.missing} unpriced. Cost includes all holdings. Value, returns and
          allocation include priced assets only.
        </p>
      )}
    </>
  );
}

export function Tracker({ alerts = false }: { alerts?: boolean }) {
  const { favorites } = useTerminal();
  return (
    <TrackerView
      key={favorites.ready ? (favorites.accountKey ?? "guest") : "pending"}
      alerts={alerts}
    />
  );
}
function TrackerView({ alerts = false }: { alerts?: boolean }) {
  const { tracker, favorites, market, search, setSearch, format, currency } =
    useTerminal();
  const { book, busy, save } = tracker;
  const quotes = market.data ?? [];
  const noun = alerts ? "alert" : "holding";
  const form = useFormHistory<Editor>(noun, { mode: "new" });
  const editor = form.editor!;
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  function open(next: Editor) {
    setError("");
    form.open(next);
  }
  const shown =
    form.active && !!book && (editor.mode !== "new" || quotes.length > 0);
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!shown || !el) return;
    el.showModal();
    return () => el.close();
  }, [shown]);
  const edit = editor.mode === "edit" ? editor.holding : null;
  const removing = editor.mode === "remove" || editor.mode === "delete";
  const title = (removing ? "Delete" : edit ? "Edit" : "Add") + " " + noun;
  const totals = portfolio(book?.holdings ?? [], quotes);
  const rows = alerts ? (book?.alerts ?? []) : totals.rows;
  const asset = (id: string) => quotes.find((q) => q.id === id);
  const name = (id: string) => asset(id)?.name ?? id;
  const filtered = rows.filter((r) =>
    [name(r.coinId), r.coinId, asset(r.coinId)?.symbol ?? ""].some((s) =>
      s.toLowerCase().includes(search.toLowerCase().trim()),
    ),
  );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    let ok = false;
    if (removing)
      ok = await save(
        editor.mode === "remove"
          ? { action: "remove", holding: editor.holding }
          : { action: "delete", alert: editor.alert },
      );
    else {
      const form = new FormData(e.currentTarget);
      const coinId = edit?.coinId ?? String(form.get("coin"));
      const parse = (key: string) =>
        decimal(String(form.get(key)).trim().replace(",", "."));
      const value = parse("value");
      const amount = parse("amount");
      if (!value || (!alerts && !amount)) {
        setError(
          "Use positive decimals with up to 15 significant digits and 14 decimal places. Do not use thousands separators.",
        );
        return;
      }
      if (alerts)
        ok = await save({
          action: "create",
          alert: {
            coinId,
            condition: form.get("condition") === "above" ? "above" : "below",
            target: value,
            enabled: true,
            triggered: null,
          },
        });
      else
        ok = await save({
          action: edit ? "edit" : "add",
          holding: { coinId, average: value, amount: amount! },
        });
    }
    if (ok) {
      form.finish();
      setSearch("");
    }
  }
  const EmptyIcon = alerts ? Bell : Wallet;
  const available = quotes.filter(
    (q) => alerts || !book?.holdings.some((h) => h.coinId === q.id),
  );
  const hasMarket = quotes.length > 0;
  const emptyAlerts = alerts && book && !rows.length;
  const addButton = (
    <button
      className="primary"
      disabled={!book || busy || !available.length}
      onClick={() => open({ mode: "new" })}
    >
      <Plus size={18} />
      Add {noun}
    </button>
  );
  return (
    <div className="tracker">
      <div className="heading">
        <div>
          <h1>{alerts ? "Price alerts" : "Portfolio"}</h1>
          <p>
            {book
              ? favorites.user
                ? "Synced to account"
                : "Saved on this device"
              : ""}
          </p>
        </div>
        {!emptyAlerts && addButton}
      </div>
      <section className="panel" id="assets">
        {alerts ? (
          <div className="table-bar">
            <h2>Alert rules</h2>
            <Status feed={market} />
          </div>
        ) : (
          <PortfolioSource />
        )}
        {!hasMarket && (
          <p className="notice">
            {market.busy
              ? "Loading the top 100…"
              : "Market prices unavailable. New entries need a market snapshot."}
          </p>
        )}
        {!book ? (
          <div role="status" className="waiting">
            {tracker.message || favorites.failed
              ? "Sync unavailable. Retry above."
              : "Loading " + noun + "s…"}
          </div>
        ) : (
          <>
            {!alerts && rows.length > 0 && <Summary totals={totals} />}
            {alerts && (
              <p className="notice">
                Checked on open and on fresh market snapshots while the terminal
                is open. A match stays triggered until deleted. No push
                notifications.
              </p>
            )}
            {!filtered.length ? (
              <div
                className={
                  alerts ? "tracker-empty empty-alerts" : "tracker-empty"
                }
              >
                <EmptyIcon size={30} />
                <h2>
                  {rows.length
                    ? "No matches"
                    : alerts
                      ? "No price alerts yet"
                      : "No holdings yet"}
                </h2>
                {rows.length ? (
                  <button className="text-action" onClick={() => setSearch("")}>
                    Clear search
                  </button>
                ) : (
                  <p>
                    {alerts
                      ? "Set a USD target for a top 100 asset."
                      : "Add a top 100 asset, its amount and your average buy price in USD."}
                  </p>
                )}
                {emptyAlerts && addButton}
              </div>
            ) : (
              <ul>
                {filtered.map((row) => {
                  const id = row.coinId;
                  const q = asset(id);
                  const current = price(quotes, id);
                  const isAlert = "target" in row;
                  return (
                    <li
                      key={isAlert ? ruleId(row) : id}
                      className={"position " + (isAlert ? "rule" : "")}
                    >
                      <div className="identity">
                        {q && <Icon asset={q} />}
                        <div>
                          <strong>{name(id)}</strong>
                          <small>
                            {isAlert
                              ? q?.symbol.toUpperCase()
                              : row.amount +
                                " " +
                                (q?.symbol.toUpperCase() ?? "units")}
                          </small>
                        </div>
                      </div>
                      <div>
                        <small>Current price</small>
                        {current ? format(current) : "Price unavailable"}
                      </div>
                      {isAlert ? (
                        <>
                          <div>
                            <small>
                              {row.condition === "above"
                                ? "At or above"
                                : "At or below"}
                            </small>
                            {format(Number(row.target))}
                          </div>
                          <div>
                            <small>Distance to target</small>
                            {percent(
                              current
                                ? (Math.abs(Number(row.target) - current) /
                                    current) *
                                    100
                                : null,
                              false,
                            )}
                          </div>
                          <div>
                            {row.triggered ? (
                              <>
                                <strong className="matched">Triggered</strong>
                                <small>
                                  {new Date(row.triggered).toLocaleString()}
                                </small>
                              </>
                            ) : (
                              <strong
                                className={
                                  row.enabled ? "waiting-rule" : "paused-rule"
                                }
                              >
                                {!row.enabled
                                  ? "Paused"
                                  : current
                                    ? "Waiting"
                                    : "Awaiting price"}
                              </strong>
                            )}
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <small>Avg. buy</small>
                            {format(Number(row.average))}
                            <small>Cost {format(row.cost)}</small>
                          </div>
                          <div>
                            <small>Value</small>
                            {format(row.value)}
                          </div>
                          <div>
                            <small>Unrealized PnL</small>
                            {format(row.pnl)} <Change value={row.change} />
                          </div>
                          <div>
                            <small>Allocation</small>
                            {percent(row.allocation, false)}
                            {row.allocation !== null && (
                              <div className="weight">
                                <i style={{ width: row.allocation + "%" }} />
                              </div>
                            )}
                          </div>
                        </>
                      )}
                      <div className="row-actions">
                        {isAlert && !row.triggered && (
                          <button
                            disabled={busy}
                            className="text-action"
                            onClick={() =>
                              save({ action: "toggle", alert: row })
                            }
                          >
                            {row.enabled ? "Pause" : "Resume"}
                          </button>
                        )}
                        {!isAlert && (
                          <button
                            disabled={busy}
                            className="icon"
                            aria-label={"Edit " + name(id) + " holding"}
                            onClick={() => open({ mode: "edit", holding: row })}
                          >
                            <Pencil size={17} />
                          </button>
                        )}
                        <button
                          disabled={busy}
                          className="icon"
                          aria-label={"Delete " + name(id) + " " + noun}
                          onClick={() =>
                            open(
                              isAlert
                                ? { mode: "delete", alert: row }
                                : {
                                    mode: "remove",
                                    holding: {
                                      coinId: id,
                                      amount: row.amount,
                                      average: row.average,
                                    },
                                  },
                            )
                          }
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>
      {shown && (
        <dialog
          ref={dialog}
          aria-labelledby="tracker-title"
          onCancel={(e) => {
            e.preventDefault();
            form.close();
          }}
        >
          <form autoComplete="off" onSubmit={submit}>
            <div className="heading">
              <h2 id="tracker-title">{title}</h2>
              <button
                type="button"
                className="icon"
                onClick={form.close}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            {removing ? (
              <p>
                Delete the{" "}
                {name(
                  editor.mode === "delete"
                    ? editor.alert.coinId
                    : editor.holding.coinId,
                )}{" "}
                {noun}
                {editor.mode === "delete"
                  ? " " +
                    editor.alert.condition +
                    " " +
                    format(Number(editor.alert.target))
                  : ""}
                ? This cannot be undone.
              </p>
            ) : (
              <>
                {edit ? (
                  <strong>{name(edit.coinId)}</strong>
                ) : (
                  <label>
                    Asset · top 100
                    <select required name="coin" defaultValue="">
                      <option disabled value="">
                        Select asset
                      </option>
                      {available.map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.name} ({q.symbol.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {alerts ? (
                  <label>
                    Trigger when price is
                    <select name="condition">
                      <option value="above">At or above</option>
                      <option value="below">At or below</option>
                    </select>
                  </label>
                ) : (
                  <label>
                    Amount
                    <input
                      required
                      name="amount"
                      inputMode="decimal"
                      defaultValue={edit?.amount}
                    />
                  </label>
                )}
                <label>
                  {alerts ? "Target price" : "Average buy price"} (USD)
                  <input
                    required
                    name="value"
                    inputMode="decimal"
                    defaultValue={edit?.average}
                  />
                </label>
                {currency === "IDR" && (
                  <p>Enter USD. The list converts prices to IDR.</p>
                )}
              </>
            )}
            {(error || tracker.message) && (
              <p role="alert" className="loss">
                {error || tracker.message}
              </p>
            )}
            <div className="row-actions">
              <button type="button" onClick={form.close}>
                Cancel
              </button>
              <button
                type="submit"
                className={removing ? "danger" : "primary"}
                disabled={busy}
              >
                {busy
                  ? "Saving…"
                  : removing
                    ? "Delete"
                    : edit
                      ? "Save changes"
                      : alerts
                        ? "Create alert"
                        : "Save holding"}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}
