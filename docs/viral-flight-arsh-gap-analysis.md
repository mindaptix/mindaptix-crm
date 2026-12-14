# Viral Flight - Arsh QA and CRM Discovery Document

Owner: Arsh Kumar  
Project: Viral Flight App  
Client: Sidhant Kartik  
Repositories: `mindaptix/viralflight`, `mindaptix/viralflight-new-backend`

## Objective

Create an evidence-based view of what is working, what is missing, and what must be confirmed before further Viral Flight development is estimated or started.

## Required evidence

- App version/build number, device model, operating-system version and test date.
- Screen recording or screenshots for every failed flow.
- API request/response evidence with secrets, tokens and personal data redacted.
- Git commit or pull request for every fix proposed during testing.
- A reproducible issue with expected result, actual result and severity.

## Android and iOS test coverage

Test the same checklist on both platforms and record `PASS`, `FAIL`, `BLOCKED` or `NOT PROVIDED`:

1. Fresh install, upgrade, launch, logout and session persistence.
2. Registration, login, OTP/reset-password and invalid-input handling.
3. Influencer, brand and agency onboarding and role-based navigation.
4. Profile creation/editing, profile visibility and duplicate email/phone handling.
5. Campaign creation, discovery, application, approval, rejection and status updates.
6. Agency flow, including agency-created profiles and the same email/phone edge cases.
7. Invitations, chat, notifications, unread counts and deep links.
8. Referral flow, referral attribution, duplicate prevention and reward/status display.
9. Account deletion, logout, expired sessions and re-login.
10. Offline/slow network behavior, API errors, retry states and loading states.
11. Media upload, image/video validation, permissions and failure recovery.
12. Accessibility, keyboard behavior, small screens, rotation where supported and dark/light behavior.
13. Store/TestFlight build installation, production API configuration and crash-free smoke test.

## Known questions and likely gaps to verify

- Exact current Android and iOS build numbers and whether they use the same production API environment.
- Whether referral flow is complete on both apps and backend, including attribution and duplicate prevention.
- Whether agency flow is complete end to end, including agency-created profiles and role permissions.
- Whether Instagram/YouTube production OAuth is connected, approved, and tested on real devices.
- Whether Google/YouTube OAuth URLs, scopes, Privacy Policy, Terms and Search Console verification are production-ready.
- Whether AI Bio, Pitch and Community recommendations use production keys and have tested failure behavior.
- Whether notifications and chat work after a cold start and when the app is backgrounded.
- Whether account deletion removes or anonymizes related data consistently across app, backend and admin views.
- Whether the latest Android APK/TestFlight build is stable and has a clear version number.
- Whether backups, rollback steps and final UAT sign-off are documented.

## Pending CRM development discovery

Before implementation, interview the client and Kartik Sir and capture:

- Every pending CRM module, user role and workflow in priority order.
- Current production behavior, expected behavior and acceptance criteria for each item.
- Data fields, validation, permissions, audit history, notifications and reports required.
- Existing API endpoints, database entities, integrations and migration/backfill needs.
- UI screens, mobile/responsive requirements and admin versus employee access.
- Edge cases, error states, security/privacy constraints and retention rules.
- Dependencies, external credentials/approvals, estimated effort and delivery sequence.
- A decision log for any requirement that remains unclear; do not implement assumptions.

## Deliverables

1. Android test report with build/device details and evidence links.
2. iOS test report with build/device details and evidence links.
3. Updated version of this gap document with confirmed facts, severity, owner and next action.
4. CRM requirements document containing user stories, acceptance criteria, API/data impact, dependencies, estimate and open questions.
5. A concise client/Kartik Sir update in English before marking the tasks ready for review.

No feature should be marked complete from a code review alone. A feature is ready for review only when its platform test evidence, backend/API result and remaining known limitations are attached.
