# Super Productivity Google Tasks Sync Plugin

This plugin provides a two-way synchronization between your Super Productivity projects and Google Tasks lists. 

## Installation

1. Open Super Productivity and go to **Settings** > **Plugins**.
2. Click **Choose Plugin File** and select the `google-tasks-sync.zip` file.
3. Reload Super Productivity.

## Configuration

You log in with a **Connect with Google** button: your browser opens Google's consent page, you click Allow, and you are sent back to Super Productivity. No OAuth Playground and no copying tokens.

Google requires every app to have its own Client ID, so there is a one-time setup (about 3 minutes):

1. Open the [Google Tasks API page](https://console.cloud.google.com/apis/library/tasks.googleapis.com), create or select a project, and click **Enable**.
2. Open the [OAuth consent screen](https://console.cloud.google.com/auth/overview), choose **External**, and fill in the app name and your email.
3. Under **Audience**, click **Publish app**. If the app stays in "Testing", Google logs you out every 7 days.
4. Open [Credentials](https://console.cloud.google.com/apis/credentials) > **Create credentials** > **OAuth client ID**, choose **Desktop app**, and click Create. No redirect URI is needed.
5. In the plugin's side panel, paste the **Client ID** and **Client Secret** and click **Connect with Google**.
6. Google shows "Google hasn't verified this app". Click **Advanced** > **Go to (your app)**: it is your own app.

Requires Super Productivity with plugin OAuth support (desktop app).

## Features

- **Date Sync Attribute**: Choose whether to sync Google Tasks due dates to Super Productivity's **Scheduled Date** (`dueDay`, default), **Deadline Date** (`deadlineDay`), **Both**, or **None**.
- **Default to Today Option**: Optionally set newly imported tasks without a deadline in Google Tasks to "Today".
- **Two-Way Completion Sync**: Tasks marked complete in Google Tasks or Super Productivity (including on mobile apps synced via cloud) are kept in sync across both platforms.
- **Auto-Sync Frequency**: Configure how often the plugin syncs in the background (default is every 1 minute).
- **Manual Sync**: Click the large "Sync Google Tasks Now" button in the side panel to force an immediate sync.
- **Dynamic Mappings**: Map specific Google Tasks Lists to specific Super Productivity Projects using intuitive dropdown menus.

## Troubleshooting

- **Status: Google login expired**: click **Connect with Google** again. If this happens every 7 days, publish your app on the OAuth consent screen (step 3).
- **Google login fails right away**: check that the OAuth client type is **Desktop app**. "Web application" clients reject the login redirect.
- **Sync is not happening**: Check your list mappings in the Side Panel. Ensure you have mapped at least one Google List to an existing Super Productivity Project.
