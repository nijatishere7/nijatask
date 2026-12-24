const MB = 1024 * 1024;

/** The caps that keep one person, or a rush of sign-ups, from breaking the app for everybody on free hosting */
export const LIMITS = {
  tasksPerUser: 500,
  menteesPerGroup: 50,
  pendingPerGroup: 50,
  fileBytesPerUser: 50 * MB,
  uploadSignaturesPerHour: 20,
  // Of each user, at Cloudinary: its hourly allowance is shared by everybody
  fileLookUpsPerHour: 40,
  // Requests that change something, per user and address in 15 minutes
  writesPerQuarter: 200,
  demoWritesPerQuarter: 60,
  notificationsPerUser: 200,
  videoBytes: 20 * MB,
  // Images and documents
  fileBytes: 10 * MB,
  // MongoDB Atlas M0
  databaseBytes: 512 * MB,
  // Sign-ups, new tasks, comments and submissions pause at this share of the database, uploads at this share of the file storage allowance
  pauseRatio: 0.8,
} as const;
