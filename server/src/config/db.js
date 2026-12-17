import mongoose from 'mongoose';
import { env } from './env.js';

let memoryServer = null;

export async function connectDB() {
  let uri = env.mongoUri;
  if (env.useMemoryDb) {
    const { MongoMemoryServer } = await import('mongodb-memory-server-core');
    console.log('[db] Starting in-memory MongoDB (first run downloads a MongoDB binary, ~1 min)...');
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri('pulsecare');
  }
  mongoose.set('strictQuery', true);
  mongoose.set('bufferCommands', false);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: env.mongo.serverSelectionTimeoutMS,
    maxPoolSize: env.mongo.maxPoolSize,
    minPoolSize: env.mongo.minPoolSize,
  });
  console.log(`[db] Connected ${env.useMemoryDb ? '(in-memory)' : 'MongoDB'}`);
  return { inMemory: env.useMemoryDb };
}

export async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
