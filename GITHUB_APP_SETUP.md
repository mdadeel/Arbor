# GitHub App setup

Arbor signs users in and reaches their repositories through a GitHub App. Users pick the repositories, and access tokens expire after 8 hours.

Leave `GITHUB_APP_SLUG` empty to keep using an OAuth App. It works, but needs the broad `repo` scope.

## 1. Register the App

Create it at **GitHub → Settings → Developer settings → GitHub Apps → New GitHub App**. For a company, create it from the organisation's settings. Replace `https://your-domain` with your `APP_URL`.

| Setting | Value |
| --- | --- |
| Callback URL | `https://your-domain/api/auth/callback/github` |
| Expire user authorization tokens | On |
| Request user authorization (OAuth) during installation | **Off** (sign-in fails if this is on) |
| Setup URL | `https://your-domain/projects/new` |
| Redirect on update | On |
| Webhook URL | `https://your-domain/api/github/webhook` |
| Webhook secret | A new random value, for example from `openssl rand -hex 32` |
| Where can this App be installed? | Any account, if customers will use it |

**Repository permissions**

| Permission | Access | Used for |
| --- | --- | --- |
| Contents | Read and write | Cloning, merging |
| Pull requests | Read and write | Pull request list, updating a branch |
| Actions | Read and write | Workflow runs, re-running failed jobs |
| Commit statuses | Read and write | `arbor/code-health` status |
| Issues | Read and write | Creating an issue from a finding |
| Checks | Read | Check results on pull requests |
| Metadata | Read | Required by GitHub |

**Account permissions:** Email addresses, read.

**Subscribe to events:** Pull request.

GitHub may also require the Workflows permission to merge a pull request that changes files in `.github/workflows`. Add it only if you need that.

## 2. Update an existing database

Run this once, before deploying the new version. It only adds columns and keeps pull request checks on for projects that already use them.

```bash
npx prisma db execute --file prisma/2026-12-23-github-app.sql --schema prisma/schema.prisma
```

New installations can use `npx prisma db push` instead.

## 3. Set the environment variables

| Variable | Value |
| --- | --- |
| `GITHUB_CLIENT_ID` | The App's client ID (not the App ID) |
| `GITHUB_CLIENT_SECRET` | A client secret generated on the App page |
| `GITHUB_APP_SLUG` | The name in `github.com/apps/<slug>` |
| `GITHUB_WEBHOOK_SECRET` | The webhook secret from step 1 |

No private key is needed: Arbor acts only as the signed-in user.

## 4. Deploy and switch over

1. Deploy, sign in again, and use **Choose repositories** to install the App.
2. Check a private scan, a pull request check, a merge, a re-run, and an issue on a test repository.
3. Existing users keep their old access until they sign in again.
4. When everything works, delete the old OAuth App. Until then, you can switch back by restoring the old client ID and secret and clearing `GITHUB_APP_SLUG`; users then sign in again.

Because the webhook secret changed, webhooks that Arbor added to repositories earlier are rejected with a 401 and can be deleted.
