import "server-only";
import dns from "node:dns";
import { Resolver } from "node:dns/promises";
import type { Mongoose } from "mongoose";

type Cached = { conn: Mongoose | null; promise: Promise<Mongoose> | null };
const globalWithMongoose = globalThis as typeof globalThis & { mongooseCache?: Cached };
const cache = globalWithMongoose.mongooseCache ?? { conn: null, promise: null };
globalWithMongoose.mongooseCache = cache;

async function resolveSrvUri(uri: string): Promise<string> {
  // Convert mongodb+srv:// into a standard mongodb:// URI using an explicit
  // DNS resolver. This avoids relying on Windows' default DNS resolver, which
  // was returning ECONNREFUSED even though public DNS could resolve the SRV.
  const parsed = new URL(uri);
  const host = parsed.hostname;
  if (!host) throw new Error("MongoDB URI does not contain a cluster hostname");

  const resolver = new Resolver();
  resolver.setServers(["8.8.8.8", "1.1.1.1"]);

  const [srvRecords, txtRecords] = await Promise.all([
    resolver.resolveSrv(`_mongodb._tcp.${host}`),
    resolver.resolveTxt(host).catch(() => [] as string[][])
  ]);

  if (!srvRecords.length) throw new Error(`No MongoDB SRV records found for ${host}`);
  const hosts = srvRecords
    .sort((a, b) => a.priority - b.priority || b.weight - a.weight)
    .map(record => `${record.name.replace(/\.$/, "")}:${record.port}`)
    .join(",");

  const txtOptions = (txtRecords[0] || []).join("");
  const query = new URLSearchParams(parsed.search);
  if (txtOptions) {
    for (const [key, value] of new URLSearchParams(txtOptions)) {
      if (!query.has(key)) query.set(key, value);
    }
  }

  // Atlas SRV URIs normally default to TLS; preserve any explicit URI options.
  if (!query.has("tls") && !query.has("ssl")) query.set("tls", "true");
  const credentials = parsed.username
    ? `${parsed.username}${parsed.password ? `:${parsed.password}` : ""}@`
    : "";
  const path = parsed.pathname || "/";
  const search = query.toString();
  return `mongodb://${credentials}${hosts}${path}${search ? `?${search}` : ""}`;
}

export async function connectDB() {
  if (cache.conn) return cache.conn;
  if (!cache.promise) {
    cache.promise = (async () => {
      const uri = process.env.MONGO_URI;
      if (!uri) throw new Error("MONGO_URI is not configured");

      // Import Mongoose only after the explicit resolver has completed.
      const connectionUri = uri.startsWith("mongodb+srv://")
        ? await resolveSrvUri(uri)
        : uri;
      const mongoose = (await import("mongoose")).default;
      return mongoose.connect(connectionUri, {
        dbName: "genvision27",
        bufferCommands: false,
        serverSelectionTimeoutMS: 15000
      });
    })().catch(error => {
      cache.promise = null;
      throw error;
    });
  }
  cache.conn = await cache.promise;
  return cache.conn;
}
