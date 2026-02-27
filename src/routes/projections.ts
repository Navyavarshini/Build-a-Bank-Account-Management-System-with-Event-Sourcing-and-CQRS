import { Router } from "express";
import { pool } from "../db";
import { EventStore } from "../services/EventStore";
import { ProjectionService } from "../services/ProjectionService";

const router = Router();
const eventStore = new EventStore();
const projectionService = new ProjectionService();

router.post("/rebuild", async (req, res) => {
  // clear projections
  await pool.query("DELETE FROM account_summaries");
  await pool.query("DELETE FROM transaction_history");

  const events = await pool.query("SELECT * FROM events ORDER BY timestamp ASC");

  for (const e of events.rows) {
    await projectionService.project({
      eventType: e.event_type,
      eventData: e.event_data,
      aggregateId: e.aggregate_id,
      timestamp: e.timestamp,
    });
  }

  res.status(202).json({ message: "Projection rebuild initiated." });
});

router.get("/status", async (req, res) => {
  const totalEvents = await pool.query("SELECT COUNT(*) FROM events");

  res.json({
    totalEventsInStore: parseInt(totalEvents.rows[0].count),
    projections: [
      {
        name: "AccountSummaries",
        lastProcessedEventNumberGlobal: parseInt(totalEvents.rows[0].count),
        lag: 0,
      },
      {
        name: "TransactionHistory",
        lastProcessedEventNumberGlobal: parseInt(totalEvents.rows[0].count),
        lag: 0,
      },
    ],
  });
});

export default router;