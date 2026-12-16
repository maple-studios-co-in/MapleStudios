import http from "node:http";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { beforeAll, afterAll, afterEach } from "vitest";

// Generating video with a person's own provider account is off unless a server switches it on. The tests describe it
// switched on; what a person sees with it off has tests of its own.
process.env.CONTENT_VIDEO_CLIPS_ENABLED = "true";

// supertest starts each server on any free port of every address. macOS then hands out a port that another program already
// holds on 127.0.0.1, and that program answers the test, usually with an empty 404. Asking for 127.0.0.1 prevents it.
const listen = http.Server.prototype.listen as (...args: unknown[]) => http.Server;
http.Server.prototype.listen = function (this: http.Server, ...args: unknown[]) {
  return listen.apply(this, args[0] === 0 && typeof args[1] !== "string" ? [0, "127.0.0.1", ...args.slice(1)] : args);
} as typeof http.Server.prototype.listen;

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "test" });
  // Tests rely on the unique (date,time) index, so build indexes here.
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
});

afterEach(async () => {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
