import mongoose from 'mongoose';
import { env } from './env';

export const connectDB = async (uri: string = env.mongoUri): Promise<void> => {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
};

export const disconnectDB = async (): Promise<void> => {
  await mongoose.disconnect();
};
