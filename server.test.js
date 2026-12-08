import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "./server.js";

function setup() {
  const database = new DatabaseSync(":memory:");
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      location TEXT NOT NULL,
      capacity INTEGER NOT NULL
    );
    CREATE TABLE bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resource_id INTEGER NOT NULL,
      requester_name TEXT NOT NULL,
      purpose TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  return { app: createApp({ database }), database };
}

test("health endpoint reports the service", async () => {
  const { app } = setup();
  const server = app.listen(0);
  const port = server.address().port;
  const response = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "campus-resource-booking"
  });
  server.close();
});

test("creates a booking and rejects an overlapping booking", async () => {
  const { app, database } = setup();
  database.prepare(`
    INSERT INTO resources (name, category, location, capacity)
    VALUES ('Room 101', 'Room', 'Science Building', 30)
  `).run();
  const server = app.listen(0);
  const port = server.address().port;
  const booking = {
    resourceId: 1,
    requesterName: "Jesse",
    purpose: "Study session",
    startTime: "2026-12-10T10:00:00.000Z",
    endTime: "2026-12-10T11:00:00.000Z"
  };

  const first = await fetch(`http://127.0.0.1:${port}/api/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(booking)
  });
  assert.equal(first.status, 201);

  const overlap = await fetch(`http://127.0.0.1:${port}/api/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...booking, requesterName: "Ada" })
  });
  assert.equal(overlap.status, 409);
  server.close();
});
