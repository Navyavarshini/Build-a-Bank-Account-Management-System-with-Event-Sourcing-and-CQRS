import { pool } from "../db";
import { v4 as uuidv4 } from "uuid";

export class SnapshotService {
  async getSnapshot(aggregateId: string) {
    const res = await pool.query(
      "SELECT * FROM snapshots WHERE aggregate_id=$1",
      [aggregateId]
    );
    return res.rows[0];
  }

  async saveSnapshot(
    aggregateId: string,
    state: any,
    lastEventNumber: number
  ) {
    await pool.query(
      `INSERT INTO snapshots(snapshot_id, aggregate_id, snapshot_data, last_event_number)
       VALUES($1,$2,$3,$4)
       ON CONFLICT (aggregate_id)
       DO UPDATE SET snapshot_data=$3, last_event_number=$4`,
      [uuidv4(), aggregateId, state, lastEventNumber]
    );
  }
}