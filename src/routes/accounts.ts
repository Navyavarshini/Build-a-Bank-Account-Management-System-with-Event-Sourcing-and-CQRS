import { pool } from "../db";
import { Router } from "express";
import { EventStore } from "../services/EventStore";
import { SnapshotService } from "../services/SnapshotService";
import { BankAccount } from "../domain/BankAccount";

const router = Router();
const eventStore = new EventStore();
const snapshotService = new SnapshotService();

// helper: rebuild aggregate
async function loadAccount(accountId: string) {
  const snapshot = await snapshotService.getSnapshot(accountId);

  let account = new BankAccount(
    snapshot ? snapshot.snapshot_data : undefined
  );

  let events = await eventStore.getEvents(accountId);

  for (const e of events) {
    if (!snapshot || e.event_number > snapshot.last_event_number) {
      account.apply({
        eventType: e.event_type,
        eventData: e.event_data,
        eventNumber: e.event_number,
      });
    }
  }

  return account;
}

// ========================================
// CREATE ACCOUNT
// ========================================
router.post("/", async (req, res) => {
  try {
    const { accountId, ownerName, initialBalance, currency } = req.body;

    const account = await loadAccount(accountId);

    if (account.state.accountId) {
      return res.status(409).json({ message: "Account already exists" });
    }

    const event = account.createAccount({
      accountId,
      ownerName,
      initialBalance,
      currency,
    });

    await eventStore.appendEvent(
      accountId,
      "BankAccount",
      event.eventType,
      event.data,
      account.state.lastEventNumber + 1
    );

    res.status(202).json({ message: "Account creation accepted" });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ========================================
// DEPOSIT
// ========================================
router.post("/:accountId/deposit", async (req, res) => {
  try {
    const { accountId } = req.params;
    const { amount, description, transactionId } = req.body;

    const account = await loadAccount(accountId);

    if (!account.state.accountId) {
      return res.status(404).json({ message: "Account not found" });
    }

    const event = account.deposit({
      amount,
      description,
      transactionId,
    });

    await eventStore.appendEvent(
      accountId,
      "BankAccount",
      event.eventType,
      event.data,
      account.state.lastEventNumber + 1
    );

    res.status(202).json({ message: "Deposit accepted" });
  } catch (err: any) {
  if (
    err.message === "Account is closed" ||
    err.message === "Duplicate transaction"
  ) {
    return res.status(409).json({ error: err.message });
  }

  res.status(400).json({ error: err.message });
}
});

// ========================================
// WITHDRAW
// ========================================
router.post("/:accountId/withdraw", async (req, res) => {
  try {
    const { accountId } = req.params;
    const { amount, description, transactionId } = req.body;

    const account = await loadAccount(accountId);

    if (!account.state.accountId) {
      return res.status(404).json({ message: "Account not found" });
    }

    const event = account.withdraw({
      amount,
      description,
      transactionId,
    });

    await eventStore.appendEvent(
      accountId,
      "BankAccount",
      event.eventType,
      event.data,
      account.state.lastEventNumber + 1
    );

    res.status(202).json({ message: "Withdraw accepted" });
  } catch (err: any) {
  if (
    err.message === "Insufficient funds" ||
    err.message === "Account is closed" ||
    err.message === "Duplicate transaction"
  ) {
    return res.status(409).json({ error: err.message });
  }

  res.status(400).json({ error: err.message });
}
});

// ========================================
// CLOSE ACCOUNT
// ========================================
router.post("/:accountId/close", async (req, res) => {
  try {
    const { accountId } = req.params;
    const { reason } = req.body;

    const account = await loadAccount(accountId);

    if (!account.state.accountId) {
      return res.status(404).json({ message: "Account not found" });
    }

    const event = account.close({ reason });

    await eventStore.appendEvent(
      accountId,
      "BankAccount",
      event.eventType,
      event.data,
      account.state.lastEventNumber + 1
    );

    res.status(202).json({ message: "Account close accepted" });
  } catch (err: any) {
    if (err.message.includes("Balance must be zero")) {
      return res.status(409).json({ error: err.message });
    }

    res.status(400).json({ error: err.message });
  }
});


router.get("/:accountId", async (req, res) => {
  const { accountId } = req.params;

  const result = await pool.query(
    "SELECT * FROM account_summaries WHERE account_id=$1",
    [accountId]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ message: "Account not found" });
  }

  const acc = result.rows[0];

  res.json({
    accountId: acc.account_id,
    ownerName: acc.owner_name,
    balance: Number(acc.balance),
    currency: acc.currency,
    status: acc.status,
  });
});

router.get("/:accountId/transactions", async (req, res) => {
  const { accountId } = req.params;
  const page = parseInt(req.query.page as string) || 1;
  const pageSize = parseInt(req.query.pageSize as string) || 10;

  const offset = (page - 1) * pageSize;

  const totalRes = await pool.query(
    "SELECT COUNT(*) FROM transaction_history WHERE account_id=$1",
    [accountId]
  );

  const totalCount = parseInt(totalRes.rows[0].count);
  const totalPages = Math.ceil(totalCount / pageSize);

  const data = await pool.query(
    `SELECT * FROM transaction_history
     WHERE account_id=$1
     ORDER BY timestamp DESC
     LIMIT $2 OFFSET $3`,
    [accountId, pageSize, offset]
  );

  res.json({
    currentPage: page,
    pageSize,
    totalPages,
    totalCount,
    items: data.rows,
  });
});

// GET EVENTS
router.get("/:accountId/events", async (req, res) => {
  const { accountId } = req.params;

  const events = await eventStore.getEvents(accountId);

  res.json(
    events.map((e: any) => ({
      eventId: e.event_id,
      eventType: e.event_type,
      eventNumber: e.event_number,
      data: e.event_data,
      timestamp: e.timestamp,
    }))
  );
});
router.get("/:accountId/balance-at/:timestamp", async (req, res) => {
  const { accountId, timestamp } = req.params;

  const events = await eventStore.getEvents(accountId);

  // return 404 if no events exist
  if (events.length === 0) {
    return res.status(404).json({ message: "Account not found" });
  }

  let balance = 0;

  for (const e of events) {
    // ❗ STOP when event is AFTER requested timestamp
    if (new Date(e.timestamp) > new Date(timestamp)) break;

    if (e.event_type === "AccountCreated") {
      balance = e.event_data.initialBalance;
    } else if (e.event_type === "MoneyDeposited") {
      balance += e.event_data.amount;
    } else if (e.event_type === "MoneyWithdrawn") {
      balance -= e.event_data.amount;
    }
  }

  res.json({
    accountId,
    balanceAt: balance,
    timestamp,
  });
});

export default router;