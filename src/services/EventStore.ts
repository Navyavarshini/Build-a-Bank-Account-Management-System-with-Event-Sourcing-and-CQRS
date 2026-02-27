import { pool } from "../db";
import { v4 as uuidv4 } from "uuid";
import { ProjectionService } from "./ProjectionService";
import { SnapshotService } from "./SnapshotService";
import { BankAccount } from "../domain/BankAccount";   // add at top
const projectionService = new ProjectionService();
const snapshotService = new SnapshotService();
const account = new BankAccount();
export class EventStore {
  async getEvents(aggregateId: string) {
    const res = await pool.query(
      "SELECT * FROM events WHERE aggregate_id=$1 ORDER BY event_number ASC",
      [aggregateId]
    );
    return res.rows;
  }
  async appendEvent(
  aggregateId: string,
  aggregateType: string,
  eventType: string,
  eventData: any,
  eventNumber: number
) {
  const result = await pool.query(
    `INSERT INTO events(event_id, aggregate_id, aggregate_type, event_type, event_data, event_number)
     VALUES($1,$2,$3,$4,$5,$6)
     RETURNING *`,
    [
      uuidv4(),
      aggregateId,
      aggregateType,
      eventType,
      eventData,
      eventNumber,
    ]
  );

  const insertedEvent = result.rows[0];

  // project to read model
  await projectionService.project({
    eventType,
    eventData,
    aggregateId,
    timestamp: insertedEvent.timestamp,
  });

  // 🔥 SNAPSHOT every 50 events
  if (eventNumber % 50 === 0) {
    const events = await this.getEvents(aggregateId);

    for (const e of events) {
  account.apply({
    eventType: e.event_type,
    eventData: e.event_data,
    eventNumber: e.event_number,
  });
}

const state = {
  ...account.state,
  processedTransactionIds: Array.from(account.state.processedTransactionIds),
};

    await snapshotService.saveSnapshot(
      aggregateId,
      state,
      eventNumber
    );
  }
}
}