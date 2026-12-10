# Scheduled jobs (Hostinger)

The CRM has four scheduled endpoints. Set each up as a cron job on the Hostinger server
(hPanel → Advanced → Cron Jobs, or `crontab -e` on a VPS). Times are UTC; IST = UTC + 5:30.
`CRON_SECRET` must be set in the app's environment and sent as a Bearer token.

| Schedule (UTC) | IST      | Endpoint |
|----------------|----------|----------|
| `0 3 * * *`    | 08:30    | `/api/cron/holiday-reminders` |
| `30 12 * * *`  | 18:00    | `/api/cron/end-of-day-reminders` |
| `30 16 * * *`  | 22:00    | `/api/cron/auto-checkout-adjustment` |
| `30 18 * * *`  | 00:00    | `/api/cron/task-commitment-deductions` |

Example crontab line:

```
0 3 * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://mindaptixcrm.com/api/cron/holiday-reminders > /dev/null
```
