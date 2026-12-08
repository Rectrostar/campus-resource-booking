# Campus Resource Booking

A full-stack web application for reserving campus rooms and equipment. It uses
Node.js, Express, SQLite, HTML, CSS, and vanilla JavaScript.

## Features

- Create campus resources with capacity and location
- Prevent double-booking with overlap validation
- Cancel confirmed bookings
- Filter bookings by status
- Responsive dashboard for creating and reviewing bookings
- REST API health check

## Run

```powershell
npm install
npm start
```

Open `http://localhost:3000`.

## Test

```powershell
npm test
```

Set `DATABASE_PATH` to persist SQLite data to a file. By default, the app uses
an in-memory database.
