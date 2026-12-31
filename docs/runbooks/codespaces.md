# The public demo in GitHub Codespaces

How to put BookShop online for a presentation, for free ([ADR-0023](../adr/0023-public-demo-in-codespaces.md)). A codespace is a temporary Linux machine from GitHub. It is online only while it runs.

## Start it

1. Once, in your [Codespaces settings](https://github.com/settings/codespaces), set the default idle timeout to 240 minutes. Otherwise the shop stops after 30 minutes without activity.
2. On the repository page: **Code → Codespaces → New with options**. Choose the branch and the 4-core machine.
3. In the terminal of the codespace:

   ```bash
   make codespace
   ```

   The first start builds everything (9 minutes when we measured it) and then downloads the book covers, so do it well before the presentation. The script prints the public address.

4. Open the address in a private browser window to see what visitors see. GitHub first shows a notice ("You are about to access a development port"). Visitors click **Continue** once.

The admin login is `admin@bookshop.local`. Show its password with `grep ^ADMIN_PASSWORD .env`, but not on a shared screen.

From your own computer, with the GitHub CLI (once: `gh auth refresh -h github.com -s codespace`):

```bash
gh codespace create -R hosseinzare1/book-shop -b main -m standardLinux32gb --idle-timeout 240m
gh codespace ssh -- 'bash -lc "cd /workspaces/book-shop && make codespace"' # -l: a login shell knows the codespace's name
```

## Emails

Order emails arrive in Mailpit. Open port 8025 from the **Ports** tab. Keep it private: it shows every email of the shop.

## Stop it

```bash
gh codespace stop
```

or *Stop codespace* on <https://github.com/codespaces>. Stopping keeps the data and the address. After the next start, run `make codespace` again: it makes port 8000 public again. Allow 10 minutes (it took 7 when we measured it). Delete the codespace when you no longer need it, because a stopped one still uses the free storage.

## Problems

| Symptom | What to do |
|---|---|
| Visitors see a GitHub login | Port 8000 is private. Run `make codespace` again, or in the **Ports** tab: right-click 8000 → *Port Visibility* → *Public* |
| The address does not answer | The codespace stopped. Start it again and run `make codespace` |
| Login answers 429 | All visitors share 20 logins per minute. Wait a minute |
| No codespace can be started | The free hours of the month are used up. Backup plan: `make up` on a laptop with your own `ADMIN_PASSWORD` in `.env`, then `cloudflared tunnel --url http://localhost:8000` |
