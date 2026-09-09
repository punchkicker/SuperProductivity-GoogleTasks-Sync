# Super Productivity Google Tasks Sync Plugin

This plugin provides a two-way synchronization between your Super Productivity projects and Google Tasks lists. 

## Installation

1. Open Super Productivity and go to **Settings** > **Plugins**.
2. Click **Choose Plugin File** and select the `google-tasks-sync.zip` file.
3. Reload Super Productivity.

## Configuration

To use this plugin, you must configure it with a Google API Client ID, Client Secret, and a long-lived Refresh Token.

### Step 1: Create a Google Cloud Project & Enable APIs
1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project or select an existing one.
3. In the left sidebar, navigate to **APIs & Services > Library**.
4. Search for **Google Tasks API** and click **Enable**.

### Step 2: Generate Client ID and Secret
1. In the left sidebar, navigate to **APIs & Services > Credentials**.
2. Click **+ Create Credentials** at the top and select **OAuth client ID**.
   *(If prompted, configure your OAuth Consent Screen first. Set user type to External and publish the app).*
3. For Application Type, select **Web application**.
4. Under **Authorized redirect URIs**, add exactly: `https://developers.google.com/oauthplayground`
5. Click **Create**.
6. Copy your **Client ID** and **Client Secret**.

### Step 3: Get a Refresh Token
1. Go to the [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground/).
2. Click the gear icon (⚙️) in the top right to open **OAuth 2.0 configuration**.
3. Check **Use your own OAuth credentials** and paste in your Client ID and Client Secret.
4. Close the settings panel.
5. In Step 1 on the left side, scroll down to **Tasks API v1**, click to expand it, and check `https://www.googleapis.com/auth/tasks`.
6. Click **Authorize APIs**. Allow access when prompted by Google.
7. You will be redirected back. In Step 2, click the **Exchange authorization code for tokens** button.
8. Copy the **Refresh token** from the response payload.

### Step 4: Add to Super Productivity
1. Open the plugin's Side Panel in Super Productivity (look for the Checklist icon in the right sidebar).
2. Paste your Client ID, Client Secret, and Refresh Token.
3. Click **Save Credentials & Connect**.

## Features

- **Date Sync Attribute**: Choose whether to sync Google Tasks due dates to Super Productivity's **Scheduled Date** (`dueDay`, default), **Deadline Date** (`deadlineDay`), **Both**, or **None**.
- **Default to Today Option**: Optionally set newly imported tasks without a deadline in Google Tasks to "Today".
- **Two-Way Completion Sync**: Tasks marked complete in Google Tasks or Super Productivity (including on mobile apps synced via cloud) are kept in sync across both platforms.
- **Auto-Sync Frequency**: Configure how often the plugin syncs in the background (default is every 1 minute).
- **Manual Sync**: Click the large "Sync Google Tasks Now" button in the side panel to force an immediate sync.
- **Dynamic Mappings**: Map specific Google Tasks Lists to specific Super Productivity Projects using intuitive dropdown menus.

## Troubleshooting

- **Status: Token Expired or Invalid**: Ensure you copied the entire Refresh Token and did not accidentally copy the Access Token.
- **Sync is not happening**: Check your list mappings in the Side Panel. Ensure you have mapped at least one Google List to an existing Super Productivity Project.
