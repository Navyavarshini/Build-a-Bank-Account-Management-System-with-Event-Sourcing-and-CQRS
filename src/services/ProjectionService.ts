import { pool } from "../db";

export class ProjectionService {
  async project(event: any) {
    const { eventType, eventData, aggregateId, timestamp } = event;

    switch (eventType) {
      case "AccountCreated":
        await pool.query(
          `INSERT INTO account_summaries(account_id, owner_name, balance, currency, status, version)
           VALUES($1,$2,$3,$4,$5,$6)`,
          [
            eventData.accountId,
            eventData.ownerName,
            eventData.initialBalance,
            eventData.currency,
            "OPEN",
            1,
          ]
        );
        break;

      case "MoneyDeposited":
        await pool.query(
          `UPDATE account_summaries
           SET balance = balance + $1, version = version + 1
           WHERE account_id = $2`,
          [eventData.amount, aggregateId]
        );

        await pool.query(
          `INSERT INTO transaction_history(transaction_id, account_id, type, amount, description, timestamp)
           VALUES($1,$2,$3,$4,$5,$6)
           ON CONFLICT (transaction_id) DO NOTHING`,
          [
            eventData.transactionId,
            aggregateId,
            "DEPOSIT",
            eventData.amount,
            eventData.description,
            timestamp,
          ]
        );
        break;

      case "MoneyWithdrawn":
        await pool.query(
          `UPDATE account_summaries
           SET balance = balance - $1, version = version + 1
           WHERE account_id = $2`,
          [eventData.amount, aggregateId]
        );

        await pool.query(
          `INSERT INTO transaction_history(transaction_id, account_id, type, amount, description, timestamp)
           VALUES($1,$2,$3,$4,$5,$6)
           ON CONFLICT (transaction_id) DO NOTHING`,
          [
            eventData.transactionId,
            aggregateId,
            "WITHDRAW",
            eventData.amount,
            eventData.description,
            timestamp,
          ]
        );
        break;

      case "AccountClosed":
        await pool.query(
          `UPDATE account_summaries
           SET status='CLOSED', version = version + 1
           WHERE account_id=$1`,
          [aggregateId]
        );
        break;
    }
  }
}