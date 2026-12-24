import dotenv from 'dotenv';
import path from 'path';

// Try loading .env for local dev; on Railway, env vars are set directly
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config(); // also try CWD

export const config = {
  port: parseInt(process.env.PORT || '3001', 10),
  googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || '',
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: process.env.JWT_SECRET || '',

  // OAuth Client IDs (for token validation)
  // Google supports multiple client IDs (web + iOS + android). Any tokens issued
  // for client IDs in googleClientIds will be accepted.
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleIosClientId: process.env.GOOGLE_IOS_CLIENT_ID || '',
  googleAndroidClientId: process.env.GOOGLE_ANDROID_CLIENT_ID || '',
  appleClientId: process.env.APPLE_CLIENT_ID || '',           // e.g. "com.yourapp.midpoint"
  // Used only to revoke Sign in with Apple access on account deletion.
  appleTeamId: process.env.APPLE_TEAM_ID || '',
  appleKeyId: process.env.APPLE_KEY_ID || '',
  // .p8 contents; accepts literal "\\n" in place of newlines.
  applePrivateKey: (process.env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  facebookAppId: process.env.FACEBOOK_APP_ID || '',
  facebookAppSecret: process.env.FACEBOOK_APP_SECRET || '',
};

// All acceptable Google audiences (web, iOS, Android) — filtered for non-empty.
export const googleClientIds: string[] = [
  config.googleClientId,
  config.googleIosClientId,
  config.googleAndroidClientId,
].filter((id): id is string => !!id);
