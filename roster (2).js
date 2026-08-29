const express = require("express");
const router = express.Router();
const { readDb } = require("../lib/db");
const { toISODate } = require("../lib/seed");

// GET /api/roster/:branch?date=YYYY-MM-DD  (date optional, defaults to today)
router.get("/:branch", async (req, res) => {
  const db = await readDb();
  const branch = req.params.branch;
  const date = req.query.date || toISODate(new Date());

  const students = db.students.filter((s) => s.branch === branch);
  if (students.length === 0) {
    return res.status(404).json({ error: `No roster found for branch "${branch}".` });
  }

  const roster = students.map((s) => {
    const record = db.attendance.find((a) => a.studentId === s.id && a.date === date);
    return { roll: s.roll, name: s.name, status: record ? record.status : "unmarked" };
  });

  res.json({ branch, date, roster });
});

module.exports = router;
