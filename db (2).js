/**
 * Storage layer for the department register.
 *
 * Two backends, same readDb()/writeDb() interface, chosen automatically:
 *
 *  - No DATABASE_URL set  -> local JSON file at data/db.json.
 *    Great for local development. NOT usable on Vercel: serverless
 *    functions get a fresh, read-only-ish filesystem per invocation, so
 *    anything written to disk disappears on the next request.
 *
 *  - DATABASE_URL set (a MongoDB connection string) -> MongoDB Atlas.
 *    The entire app state is stored as a single document, so every route
 *    keeps working unchanged - only this file knows which backend is live.
 *
 * Every route in routes/*.js calls `await readDb()` / `await writeDb(db)`,
 * so switching backends never requires touching route code again.
 */

const fs = require("fs");
const path = require("path");
const { buildSeed } = require("./seed");

const USE_MONGO = Boolean(process.env.DATABASE_URL);

/* ============================================================
   Backend 1: local JSON file (default, used when DATABASE_URL
   is not set - e.g. running locally with `npm start`)
   ============================================================ */

const DATA_DIR = path.join(__dirname, "..", "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

// Chain every write onto this promise so two requests writing at the same
// time can never interleave and corrupt the file.
let writeQueue = Promise.resolve();

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function fileInitDb() {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    const seed = buildSeed();
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), "utf-8");
    console.log(`[db] (local file) created new database with seed data at ${DB_FILE}`);
  } else {
    console.log(`[db] (local file) using existing database at ${DB_FILE}`);
  }
}

async function fileReadDb() {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) fileInitDb();
  const raw = fs.readFileSync(DB_FILE, "utf-8");
  return JSON.parse(raw);
}

async function fileWriteDb(data) {
  writeQueue = writeQueue.then(
    () => fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), "utf-8")
  );
  return writeQueue;
}

/* ============================================================
   Backend 2: MongoDB (used on Vercel / whenever DATABASE_URL
   is set, e.g. a MongoDB Atlas connection string)
   ============================================================ */

let mongoClientPromise = null;
const MONGO_DB_NAME = process.env.MONGODB_DB_NAME || "dept_attendance_register";
const MONGO_COLLECTION = "app_state";
const MONGO_DOC_ID = "singleton"; // the whole app state lives in one document

function getMongoClient() {
  if (!mongoClientPromise) {
    // require() is lazy here so the "mongodb" package is only needed when
    // it's actually going to be used (DATABASE_URL set).
    const { MongoClient } = require("mongodb");
    const client = new MongoClient(process.env.DATABASE_URL);
    // Cache the connection promise on the global object. On Vercel, the
    // module scope can be reused across invocations of the same warm
    // serverless function - caching avoids reconnecting on every request.
    mongoClientPromise = client.connect();
  }
  return mongoClientPromise;
}

async function getMongoCollection() {
  const client = await getMongoClient();
  return client.db(MONGO_DB_NAME).collection(MONGO_COLLECTION);
}

async function mongoInitDb() {
  const collection = await getMongoCollection();
  const existing = await collection.findOne({ _id: MONGO_DOC_ID });
  if (!existing) {
    const seed = buildSeed();
    await collection.insertOne({ _id: MONGO_DOC_ID, ...seed });
    console.log("[db] (MongoDB) created new database with seed data");
  } else {
    console.log("[db] (MongoDB) using existing database");
  }
}

async function mongoReadDb() {
  const collection = await getMongoCollection();
  let doc = await collection.findOne({ _id: MONGO_DOC_ID });
  if (!doc) {
    await mongoInitDb();
    doc = await collection.findOne({ _id: MONGO_DOC_ID });
  }
  const { _id, ...data } = doc;
  return data;
}

async function mongoWriteDb(data) {
  const collection = await getMongoCollection();
  await collection.replaceOne({ _id: MONGO_DOC_ID }, { _id: MONGO_DOC_ID, ...data }, { upsert: true });
  return data;
}

/* ============================================================
   Public interface - picks a backend once, at require() time
   ============================================================ */

async function initDb() {
  if (USE_MONGO) {
    await mongoInitDb();
  } else {
    fileInitDb();
  }
}

async function readDb() {
  return USE_MONGO ? mongoReadDb() : fileReadDb();
}

async function writeDb(data) {
  return USE_MONGO ? mongoWriteDb(data) : fileWriteDb(data);
}

module.exports = { initDb, readDb, writeDb, USE_MONGO, DB_FILE };
