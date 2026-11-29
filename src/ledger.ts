/**
 * Receipts and approvals in SQLite (node:sqlite, no native deps).
 *
 * The ledger is also the spend counter: Altana's SDK only remembers x402 spend inside one process,
 * so the running total for the daily cap lives here. See SPIKE.md gotcha 2.
 */
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";

export type ReceiptStatus = "signed" | "settled" | "failed" | "refused";

export type Receipt = {
  id: string;
  ts: number;
  url: string;
  host: string;
  method: string;
  reason: string;
  token: string | null;
  amount_atomic: string | null;
  amount_usd: number;
  pay_to: string | null;
  status: ReceiptStatus;
  tx: string | null;
  http_status: number | null;
  error: string | null;
  chain_id: number;
};

export type Approval = {
  id: string;
  ts: number;
  host: string;
  url: string;
  max_usd: number;
  reason: string;
  status: "pending" | "approved" | "denied" | "used";
  decided_at: number | null;
};

const newId = (p: string) => `${p}_${randomBytes(4).toString("hex")}`;

export function startOfUtcDay(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export class Ledger {
  readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS receipts (
        id TEXT PRIMARY KEY, ts INTEGER NOT NULL, url TEXT NOT NULL, host TEXT NOT NULL,
        method TEXT NOT NULL, reason TEXT NOT NULL, token TEXT, amount_atomic TEXT,
        amount_usd REAL NOT NULL DEFAULT 0, pay_to TEXT, status TEXT NOT NULL, tx TEXT,
        http_status INTEGER, error TEXT, chain_id INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS receipts_ts ON receipts(ts);
      CREATE TABLE IF NOT EXISTS approvals (
        id TEXT PRIMARY KEY, ts INTEGER NOT NULL, host TEXT NOT NULL, url TEXT NOT NULL,
        max_usd REAL NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL, decided_at INTEGER);
    `);
  }

  /**
   * Spend that counts against the cap: anything signed, including payments the seller rejected,
   * since a signed authorization stays valid until its deadline and could still settle.
   */
  spentSince(ms: number, chainId: number): number {
    const row = this.db
      .prepare(`SELECT COALESCE(SUM(amount_usd),0) AS s FROM receipts WHERE ts >= ? AND chain_id = ? AND status IN ('signed','settled','failed')`)
      .get(ms, chainId) as { s: number };
    return row.s;
  }

  addReceipt(r: Omit<Receipt, "id">): Receipt {
    const rec = { id: newId("rcpt"), ...r };
    this.db
      .prepare(`INSERT INTO receipts VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(rec.id, rec.ts, rec.url, rec.host, rec.method, rec.reason, rec.token, rec.amount_atomic, rec.amount_usd, rec.pay_to, rec.status, rec.tx, rec.http_status, rec.error, rec.chain_id);
    return rec;
  }

  updateReceipt(id: string, patch: Partial<Pick<Receipt, "status" | "tx" | "http_status" | "error">>): void {
    const cur = this.db.prepare(`SELECT * FROM receipts WHERE id = ?`).get(id) as Receipt | undefined;
    if (!cur) throw new Error(`no receipt ${id}`);
    const n = { ...cur, ...patch };
    this.db.prepare(`UPDATE receipts SET status=?, tx=?, http_status=?, error=? WHERE id=?`).run(n.status, n.tx, n.http_status, n.error, id);
  }

  receipts(limit = 20, sinceMs = 0): Receipt[] {
    return this.db.prepare(`SELECT * FROM receipts WHERE ts >= ? ORDER BY ts DESC LIMIT ?`).all(sinceMs, limit) as Receipt[];
  }

  requestApproval(a: Pick<Approval, "host" | "url" | "max_usd" | "reason">, now = Date.now()): Approval {
    const ap: Approval = { id: newId("appr"), ts: now, status: "pending", decided_at: null, ...a };
    this.db.prepare(`INSERT INTO approvals VALUES (?,?,?,?,?,?,?,?)`).run(ap.id, ap.ts, ap.host, ap.url, ap.max_usd, ap.reason, ap.status, ap.decided_at);
    return ap;
  }

  approval(id: string): Approval | undefined {
    return this.db.prepare(`SELECT * FROM approvals WHERE id = ?`).get(id) as Approval | undefined;
  }

  approvals(status?: Approval["status"]): Approval[] {
    return (status
      ? this.db.prepare(`SELECT * FROM approvals WHERE status = ? ORDER BY ts DESC`).all(status)
      : this.db.prepare(`SELECT * FROM approvals ORDER BY ts DESC LIMIT 50`).all()) as Approval[];
  }

  decide(id: string, status: "approved" | "denied" | "used", now = Date.now()): void {
    const r = this.db.prepare(`UPDATE approvals SET status=?, decided_at=? WHERE id=?`).run(status, now, id);
    if (r.changes === 0) throw new Error(`no approval ${id}`);
  }

  close(): void {
    this.db.close();
  }
}
