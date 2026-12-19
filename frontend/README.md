# Frontend configuration

## Google Drive report backups

CSV downloads work without additional setup. To enable the **Back up to Google
Drive** button:

1. In Google Cloud Console, enable the Google Drive API and configure the OAuth
   consent screen for the Google accounts that will use the app.
2. Create an OAuth 2.0 **Web application** client ID. Add the deployed frontend
   origin (and local development origin, if needed) under **Authorized
   JavaScript origins**.
3. Set `VITE_GOOGLE_CLIENT_ID` to that client ID in the frontend's local
   environment or deployment build environment (for example, Vercel), then
   rebuild and redeploy the frontend.

The client ID is public configuration, not a client secret. The user authorizes
the app through Google, and backups create a CSV in that user's Google Drive.
Only the `drive.file` permission is requested. Reports are read from the
existing report view; downloading or backing them up does not edit application
records.
