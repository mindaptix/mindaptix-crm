# Scheduled jobs (Hostinger)

The CRM has five scheduled endpoints. Set each up as a cron job on the Hostinger server
(hPanel → Advanced → Cron Jobs, or `crontab -e` on a VPS). Times are UTC; IST = UTC + 5:30.
`CRON_SECRET` must be set in the app's environment and sent as a Bearer token.

| Schedule (UTC) | IST      | Endpoint |
|----------------|----------|----------|
| `0 3 * * *`    | 08:30    | `/api/cron/holiday-reminders` |
| `30 12 * * *`  | 18:00    | `/api/cron/end-of-day-reminders` |
| `30 16 * * *`  | 22:00    | `/api/cron/auto-checkout-adjustment` |
| `30 18 * * *`  | 00:00    | `/api/cron/task-commitment-deductions` |
| `*/15 * * * *` | every 15 min | `/api/cron/task-deadline-reminders` |

Example crontab line:

```
0 3 * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://mindaptixcrm.com/api/cron/holiday-reminders > /dev/null
```

## Task deadline reminders (mobile push)

`/api/cron/task-deadline-reminders` runs every 15 minutes. For every open task (PENDING / IN_PROGRESS)
it notifies the assigned employee once at each stage: due within 24 hours, within 2 hours, within
30 minutes, and once just after the deadline is missed. Each reminder is a normal CRM notification
(bell icon on the web) and is also pushed to the employee's phones through Firebase Cloud Messaging.

Push needs a Firebase service account (Firebase console → Project settings → Service accounts →
Generate new private key) for the `mindaptixcrm` project, set as `FIREBASE_SERVICE_ACCOUNT_JSON`
(raw JSON or base64). Without it, reminders still appear inside the CRM and the response shows
`"pushConfigured": false`.
