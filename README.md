# Adjudicator status monitor

Independent checks of Adjudicator's public availability, running outside its hosting servers. This repository contains only the monitor, its public target address and the workflow. It contains no bot application, customer data or credentials.

The workflow checks every ten minutes at minutes 7, 17, 27, 37, 47 and 57, and can be run manually from **Actions → Independent availability checks → Run workflow**. Each run provides a short result table. A failed or unconfirmed check makes the run fail, so it is visible in the Actions list and eligible for your existing GitHub Actions notifications. Notification delivery depends on your GitHub preferences; this project does not configure an email provider, send Discord messages or create issues.

The checker verifies:

- Public website delivery.
- Expected rejection of an unauthenticated dashboard API request.
- Fresh observations for the core bot, website, API and database.
- Complete current deployment coverage, including registered worker deployments, gateway shards and unavailable server connections.

Unknown, stale, missing or conflicting observations do not count as healthy. A failing target receives one retry after ten seconds. The monitor makes read-only public requests and never logs in to the service. No secrets or repository write permissions are needed. There are no uploaded artifacts.

## Cost and scheduling

This workflow is intended for a **public repository** using a standard `ubuntu-24.04` GitHub-hosted runner. [GitHub provides standard hosted runners free for public repositories](https://docs.github.com/en/actions/how-tos/write-workflows/choose-where-workflows-run/choose-the-runner-for-a-job). The job skips itself if the repository becomes private, avoiding accidental private-repository minute usage. Checkout credentials are not persisted.

Scheduling is best effort. [GitHub schedules can be delayed](https://docs.github.com/en/actions/how-tos/troubleshoot-workflows), and scheduled workflows run from the default branch. In public repositories, [schedules may be automatically disabled after 60 days without repository activity](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). Check that recent runs continue to appear; this is not an uptime SLA or a guarantee of immediate alerts.

## Run locally

With Node 20 or newer:

```sh
node monitor/check-deployments.cjs monitor/targets.json
```

Exit status 0 means all checks passed, 1 means availability needs attention, and 2 means the monitor setup was invalid. Run it from outside the application hosts for an independent observation.
