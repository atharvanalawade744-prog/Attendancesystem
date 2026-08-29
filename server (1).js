require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");

const { initDb } = require("./lib/db");
const branchesRouter = require("./routes/branches");
const rosterRouter = require("./routes/roster");
const attendanceRouter = require("./routes/attendance");
const leaveRouter = require("./routes/leave");

const app = express();
const PORT = process.env.PORT || 3000;

// Make sure the database exists (and is seeded) before anything else runs.
// initDb() is async: on Vercel it's a MongoDB call, locally it's a
// synchronous-feeling file check. We kick it off immediately and every
// route awaits readDb()/writeDb() anyway, so requests that land before
// this resolves still work correctly - they just do the same check again.
const dbReady = initDb().catch((err) => {
  console.error("[db] failed to initialize:", err);
});

app.use(cors());
app.use(express.json());

// Make sure the DB is ready before handling any /api/* request. This
// matters most on a cold serverless start on Vercel.
app.use("/api", async (req, res, next) => {
  try {
    await dbReady;
    next();
  } catch (err) {
    next(err);
  }
});

app.use("/api/branches", branchesRouter);
app.use("/api/roster", rosterRouter);
app.use("/api/attendance", attendanceRouter);
app.use("/api/leave", leaveRouter);

// Serve the frontend (public/index.html + public/app.js) as static files.
app.use(express.static(path.join(__dirname, "public")));
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// On Vercel, this file is imported as a serverless function handler -
// app.listen() must NOT be called there (Vercel manages the server itself).
// Locally (npm start / npm run dev), there's no VERCEL env var, so we start
// a normal HTTP server as usual.
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`\nDepartment Attendance & Leave Register running at http://localhost:${PORT}\n`);
  });
}

module.exports = app;
