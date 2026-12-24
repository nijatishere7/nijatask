// Must be imported BEFORE other modules (the env module reads these values at load time).
import './setup';
process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
process.env.SIGNUP_OPEN = '1';
