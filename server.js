import express from "express";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = path.dirname(fileURLToPath(import.meta.url));

function createDatabase(filename = ":memory:") {
  const database = new DatabaseSync(filename);
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      location TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK (capacity > 0)
    );
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resource_id INTEGER NOT NULL,
      requester_name TEXT NOT NULL,
      purpose TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (resource_id) REFERENCES resources(id)
    );
    INSERT OR IGNORE INTO resources (name, category, location, capacity) VALUES
      ('Science Lab 101', 'Laboratory', 'Science Building', 24),
      ('Conference Room A', 'Room', 'Administration Building', 12),
      ('Projector Kit 4', 'Equipment', 'ICT Centre', 1);
  `);
  return database;
}

function overlaps(database, resourceId, startTime, endTime, excludeId = null) {
  const sql = excludeId
    ? `SELECT id FROM bookings
       WHERE resource_id = ? AND status = 'confirmed'
       AND id != ? AND start_time < ? AND end_time > ?`
    : `SELECT id FROM bookings
       WHERE resource_id = ? AND status = 'confirmed'
       AND start_time < ? AND end_time > ?`;
  const params = excludeId
    ? [resourceId, excludeId, endTime, startTime]
    : [resourceId, endTime, startTime];
  return database.prepare(sql).get(...params);
}

export function createApp({ database = createDatabase() } = {}) {
  const app = express();
  app.use(express.json({ limit: "16kb" }));
  app.use(express.static(path.join(projectDir, "public")));

  app.get("/api/health", (_request, response) => {
    response.json({ status: "ok", service: "campus-resource-booking" });
  });

  app.get("/api/resources", (_request, response) => {
    const rows = database.prepare(`
      SELECT r.*,
        COUNT(CASE WHEN b.status = 'confirmed'
          AND b.end_time >= datetime('now') THEN 1 END) AS active_bookings
      FROM resources r
      LEFT JOIN bookings b ON b.resource_id = r.id
      GROUP BY r.id
      ORDER BY r.category, r.name
    `).all();
    response.json({ resources: rows });
  });

  app.post("/api/resources", (request, response) => {
    const { name, category, location, capacity } = request.body ?? {};
    if (!name || !category || !location || !Number.isInteger(capacity) || capacity < 1) {
      return response.status(400).json({
        error: "Name, category, location, and a positive integer capacity are required."
      });
    }

    try {
      const result = database.prepare(`
        INSERT INTO resources (name, category, location, capacity)
        VALUES (?, ?, ?, ?)
      `).run(name.trim(), category.trim(), location.trim(), capacity);
      const resource = database.prepare("SELECT * FROM resources WHERE id = ?")
        .get(Number(result.lastInsertRowid));
      return response.status(201).json({ resource });
    } catch (error) {
      if (String(error).includes("UNIQUE")) {
        return response.status(409).json({ error: "A resource with that name already exists." });
      }
      throw error;
    }
  });

  app.get("/api/bookings", (request, response) => {
    const status = request.query.status ?? "confirmed";
    const rows = database.prepare(`
      SELECT b.*, r.name AS resource_name, r.location
      FROM bookings b
      JOIN resources r ON r.id = b.resource_id
      WHERE b.status = ?
      ORDER BY b.start_time
    `).all(status);
    response.json({ bookings: rows });
  });

  app.post("/api/bookings", (request, response) => {
    const { resourceId, requesterName, purpose, startTime, endTime } = request.body ?? {};
    if (!Number.isInteger(resourceId) || !requesterName || !purpose || !startTime || !endTime) {
      return response.status(400).json({
        error: "Resource, requester name, purpose, start time, and end time are required."
      });
    }

    const start = new Date(startTime);
    const end = new Date(endTime);
    if (Number.isNaN(start.valueOf()) || Number.isNaN(end.valueOf()) || end <= start) {
      return response.status(400).json({ error: "Start and end times must be valid and end time must be later." });
    }
    if (!database.prepare("SELECT id FROM resources WHERE id = ?").get(resourceId)) {
      return response.status(404).json({ error: "Resource not found." });
    }
    if (overlaps(database, resourceId, start.toISOString(), end.toISOString())) {
      return response.status(409).json({ error: "This resource is already booked during that time." });
    }

    const result = database.prepare(`
      INSERT INTO bookings
        (resource_id, requester_name, purpose, start_time, end_time)
      VALUES (?, ?, ?, ?, ?)
    `).run(resourceId, requesterName.trim(), purpose.trim(), start.toISOString(), end.toISOString());
    const booking = database.prepare(`
      SELECT b.*, r.name AS resource_name, r.location
      FROM bookings b JOIN resources r ON r.id = b.resource_id
      WHERE b.id = ?
    `).get(Number(result.lastInsertRowid));
    response.status(201).json({ booking });
  });

  app.patch("/api/bookings/:id/cancel", (request, response) => {
    const id = Number(request.params.id);
    if (!Number.isInteger(id)) {
      return response.status(400).json({ error: "Invalid booking ID." });
    }
    const booking = database.prepare("SELECT * FROM bookings WHERE id = ?").get(id);
    if (!booking) {
      return response.status(404).json({ error: "Booking not found." });
    }
    database.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(id);
    response.json({ booking: { ...booking, status: "cancelled" } });
  });

  app.use((error, _request, response, _next) => {
    console.error(error);
    response.status(500).json({ error: "Internal server error." });
  });

  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const database = createDatabase(process.env.DATABASE_PATH ?? "campus-booking.sqlite");
  const app = createApp({ database });
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, () => {
    console.log(`Campus Resource Booking running at http://localhost:${port}`);
  });
}
