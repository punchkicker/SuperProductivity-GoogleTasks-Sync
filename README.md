# Super Productivity Google Tasks Sync Plugin

This plugin provides a two-way synchronization between your Super Productivity projects and Google Tasks lists. 

## Installation

1. Open Super Productivity and go to **Settings** > **Plugins**.
2. Click **Install from file** (older versions: **Choose Plugin File**) and select the `google-tasks-sync.zip` file.
3. Reload Super Productivity.

Requires the Super Productivity **desktop app** with plugin OAuth support (`PluginAPI.startOAuthFlow`).

## How connecting works

The plugin uses Super Productivity's built-in OAuth helper, the same login flow as the bundled Google Calendar plugin:

1. You click **Connect with Google** in the plugin's side panel.
2. Super Productivity starts a temporary local server on `http://127.0.0.1:<random port>` and opens Google's consent page in your browser.
3. You choose your Google account and click **Allow**. The plugin only asks for the Google Tasks scope (`https://www.googleapis.com/auth/tasks`).
4. Google redirects the browser back to the local server. Super Productivity exchanges the code for tokens (OAuth 2.0 Authorization Code flow with PKCE) and gives them to the plugin.
5. The plugin stores the refresh token and uses it in the background to get new access tokens. You stay connected until you click **Disconnect** or revoke access in your Google account.

There is no OAuth Playground and no copying of tokens.

## Setup

### Option A: plugin build with a built-in Client ID

If the plugin you installed ships with a built-in Client ID (see [For maintainers](#for-maintainers)), there is nothing to configure:

1. Open the plugin's side panel (checklist icon in the right sidebar).
2. Click **Connect with Google**, choose your account and click **Allow**.

### Option B: use your own Google Client ID (one-time, about 5 minutes)

Google requires every app that accesses Google Tasks to have an OAuth Client ID. If the plugin has no built-in one, create your own once:

1. **Enable the API.** Open the [Google Tasks API page](https://console.cloud.google.com/apis/library/tasks.googleapis.com), create or select a project, and click **Enable**.
2. **Set up the consent screen.** Open [Google Auth Platform](https://console.cloud.google.com/auth/overview), click **Get started**, enter an app name and your email, choose **External**, and create it.
3. **Fill in Branding.** Under **Branding**, Google requires these before you can publish:
   - App name, user support email and developer contact email.
   - An **application home page** and a **privacy policy** link. Any public pages you control work, for example a GitHub Pages site of your fork.
   - The domain of those links under **Authorized domains** (for example `yourname.github.io`).
   - Do **not** upload a logo: that forces a Google verification review.
4. **Publish.** Under **Audience**, click **Publish app** so the status is **In production**. Apps left in **Testing** are logged out by Google every 7 days.
5. **Create the client.** Under **Clients**, click **Create client**, choose **Desktop app**, and click **Create**. No redirect URI is needed: Desktop clients accept the local `127.0.0.1` redirect on any port.
6. **Connect.** In the plugin's side panel, open **Advanced: use your own Google Client ID**, paste the **Client ID** and **Client Secret**, and click **Connect with Google**.
7. Google shows **"Google hasn't verified this app"**. Click **Advanced** > **Go to (your app)**. It is your own app.

You can skip steps 3 and 4 and stay in Testing. Everything works, but you will need to click **Connect with Google** again every 7 days.

### What you will see when connecting (this is normal)

Google shows a few warnings the first time you connect. They are expected and do not mean something is wrong:

1. **"Google hasn't verified this app"**. The OAuth app is your own (or the plugin's), and it hasn't been through Google's paid verification review. Click **Advanced**, then **Go to (app name) (unsafe)**. The word "unsafe" is Google's standard text for every unverified app.
2. **The consent screen** lists what the app may do: *"See, edit, create, and delete all your tasks"*. That is the only permission the plugin asks for. It cannot read your email, files or calendar. Click **Continue** / **Allow**.
3. **The browser says you can close the tab.** Go back to Super Productivity. The status shows **Connected ✔️**.
4. **A "Security alert" email from Google**, for example *"You allowed (app name) access to some of your Google Account data"*. Google sends this every time you give any app access. If you just clicked Connect, it was you, and you don't need to do anything.

   Tip: don't click links in security emails out of habit. To check which apps can access your account, type [myaccount.google.com/connections](https://myaccount.google.com/connections) into your browser yourself. The plugin's app is listed there with access to Google Tasks only, and you can remove it from there at any time.

If you see any of these **without** having clicked Connect, someone else may be trying to use your account. Remove the app at myaccount.google.com/connections and change your Google password.

### After connecting

1. Under **List Mappings**, click **Add Mapping** and pick a Google Tasks list and a Super Productivity project for each pair.
2. Click **Save Mappings**.
3. Click **Sync Google Tasks Now**, or wait for the automatic sync.

### Upgrading from 1.1.x

Your mappings and settings are kept. The old setup used a "Web application" client with a refresh token from the OAuth Playground, which does not work with the new login. Create a **Desktop app** client (step 5) or use a build with a built-in Client ID, and click **Connect with Google** once.

## Privacy

- All syncing runs inside Super Productivity on your own device. The plugin talks only to Google's servers (`oauth2.googleapis.com`, `tasks.googleapis.com`, `www.googleapis.com`).
- The Client ID and tokens are stored in Super Productivity's plugin storage on your device, and in any sync backend you set up for Super Productivity yourself.
- To remove access, click **Disconnect** in the plugin, or remove the app at [myaccount.google.com/connections](https://myaccount.google.com/connections).

## For maintainers

`index.html` has two constants near the top of its script:

```js
const BUILTIN_CLIENT_ID = '';
const BUILTIN_CLIENT_SECRET = '';
```

Fill them with a published **Desktop app** OAuth client to let users connect with one click and no Google Cloud setup. The secret of a Desktop (installed) app client is not confidential: Google's documentation and RFC 8252 treat it as public, and the bundled Google Calendar plugin ships its client the same way. Notes:

- Publish the client's consent screen (see Option B, steps 3 and 4), or every user is logged out after 7 days.
- Until the app passes Google's verification for the `tasks` scope, users see the "unverified app" screen and the app is limited to 100 users in total.
- Users can still override the built-in client under **Advanced**. The plugin remembers which client issued each refresh token and refreshes with that same client.

## Features

- **Date Sync Attribute**: Choose whether to sync Google Tasks due dates to Super Productivity's **Scheduled Date** (`dueDay`, default), **Deadline Date** (`deadlineDay`), **Both**, or **None**.
- **Default to Today Option**: Optionally set newly imported tasks without a deadline in Google Tasks to "Today".
- **Send New Tasks to Google (optional)**: Turn on **Send new Super Productivity tasks to Google Tasks** to create tasks you add in a mapped Super Productivity project in the mapped Google list too. Only tasks created after you turn it on are sent, so existing tasks are never copied in bulk. Subtasks are created under their parent, and the due date follows the **Sync Google Tasks Due Date To** setting. Once sent, completion and date changes sync both ways like imported tasks.
- **Deleting Syncs to Google**: Deleting a linked task in Super Productivity also deletes it in Google Tasks, so it is not imported again on the next sync. If Google can't be reached, the deletion is retried on every sync, and the task is not re-imported in the meantime. Deleting a task in Google Tasks does not delete it in Super Productivity.
- **Two-Way Completion Sync**: Tasks marked complete in Google Tasks or Super Productivity (including on mobile apps synced via cloud) are kept in sync across both platforms.
- **Auto-Sync Frequency**: Configure how often the plugin syncs in the background (default is every 1 minute).
- **Manual Sync**: Click the large "Sync Google Tasks Now" button in the side panel to force an immediate sync.
- **Dynamic Mappings**: Map specific Google Tasks Lists to specific Super Productivity Projects using intuitive dropdown menus.

## How syncing stays consistent

- Each linked task stores its Google task id invisibly in its Super Productivity title, and the plugin also keeps its own record of which task is linked to which. If you retype a title and the hidden id is lost, the record restores it instead of creating a duplicate.
- A Google task that was linked before is never imported again, even if its Super Productivity task was deleted while the plugin wasn't running.
- If Google returns an error or can't be reached, the sync stops for that run. Nothing is marked done and nothing is imported from a partial list.
- A task is never uploaded twice. The plugin remembers each upload as soon as Google confirms it.
- If you use Super Productivity on several devices, turn on **Send new Super Productivity tasks to Google Tasks** on only one of them. Otherwise a new task can be uploaded from more than one device before the link reaches the others.

### Running the tests

`test/sync-test.js` runs `plugin.js` against a fake Google Tasks API and a fake Super Productivity. It checks imports, uploads, renames, deletes, completion and error cases for duplicates:

```bash
node test/sync-test.js plugin.js
```

## Troubleshooting

- **Status: Google login expired. Click "Connect with Google" again**: Google rejected the saved refresh token. Reconnect. If it happens every 7 days, the app's consent screen is still in **Testing**: publish it (Option B, step 4).
- **Google shows `Error 400: redirect_uri_mismatch`**: the client is a **Web application** client (for example the one from the old setup). Create a **Desktop app** client and use that.
- **"No built-in Client ID in this build"**: this build has no built-in client. Follow Option B.
- **Browser does not open, or the status stays at "Waiting for Google login"**: finish or cancel the login in your browser. The login times out after 5 minutes; then click **Connect with Google** again.
- **Sync is not happening**: check your list mappings in the side panel. Make sure at least one Google list is mapped to an existing Super Productivity project, then click **Save Mappings**.
- **More details**: click **View Debug Log** at the bottom of the side panel.
