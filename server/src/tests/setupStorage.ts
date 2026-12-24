// Must be imported BEFORE other modules (the env module reads these values at load time).
import './setup';
// Invented: signing works with them, and the tests replace every method that would contact Cloudinary
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
process.env.CLOUDINARY_API_KEY = 'test-key';
process.env.CLOUDINARY_API_SECRET = 'test-storage-secret';
process.env.RENDER_EXTERNAL_URL = 'https://api.example.com';
