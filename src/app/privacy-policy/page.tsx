import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy | Mindaptix CRM",
  description:
    "Privacy Policy for the Mindaptix CRM employee attendance and workplace management application.",
  robots: { index: true, follow: true },
};

const updatedOn = "7 December 2026";

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#f6f4fb] px-4 py-10 text-[#17151f] sm:px-6 lg:px-8">
      <article className="mx-auto max-w-4xl overflow-hidden rounded-3xl border border-[#e7e2f2] bg-white shadow-[0_20px_70px_rgba(55,40,105,0.10)]">
        <header className="border-b border-[#ece8f5] bg-gradient-to-br from-[#17151f] to-[#5f42b5] px-6 py-10 text-white sm:px-10">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-xl font-black">
            M
          </div>
          <p className="text-sm font-semibold uppercase tracking-[0.22em] text-[#ddd3ff]">
            Mindaptix CRM
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
            Privacy Policy
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-white/75">
            This policy explains how Mindaptix collects, uses, stores and protects
            information when authorised employees use the Mindaptix CRM mobile
            application and web service.
          </p>
          <p className="mt-5 text-xs font-medium text-white/60">
            Last updated: {updatedOn}
          </p>
        </header>

        <div className="space-y-10 px-6 py-10 text-[0.98rem] leading-7 text-[#4a4654] sm:px-10">
          <PolicySection title="1. Who we are">
            <p>
              Mindaptix CRM is a private employee attendance and workplace
              management application operated by Mindaptix in Mohali, Punjab,
              India. It is intended only for authorised Mindaptix employees.
              Employee accounts are created and managed by authorised company
              administrators; the app does not offer public account registration.
            </p>
          </PolicySection>

          <PolicySection title="2. Information we collect">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Account and employment information:</strong> name, work
                email address, employee identifier, role, department,
                designation, manager and profile information.
              </li>
              <li>
                <strong>Attendance information:</strong> check-in and check-out
                times, work mode, attendance status, working duration and
                attendance correction requests.
              </li>
              <li>
                <strong>Location information:</strong> precise device location,
                including latitude, longitude and accuracy, when you actively
                check in or check out. Location is used to verify attendance
                against an authorised workplace and is not collected continuously
                in the background.
              </li>
              <li>
                <strong>Workplace content:</strong> assigned tasks, task updates,
                comments, projects, daily status reports, leave requests and
                work evidence that you choose to submit.
              </li>
              <li>
                <strong>Employee records:</strong> salary or payslip information
                and documents uploaded to the employee workspace, where these
                features are enabled for your account.
              </li>
              <li>
                <strong>Device and technical information:</strong> session data,
                notification token, app version, device platform, IP address and
                diagnostic information needed for security, notifications and
                service reliability.
              </li>
            </ul>
          </PolicySection>

          <PolicySection title="3. How we use information">
            <p>We use the information described above to:</p>
            <ul className="mt-3 list-disc space-y-2 pl-5">
              <li>authenticate authorised employees and secure their sessions;</li>
              <li>record, verify and administer employee attendance;</li>
              <li>provide tasks, projects, DSR, leave and workplace workflows;</li>
              <li>provide authorised salary and employee-document access;</li>
              <li>send operational and workplace notifications;</li>
              <li>prevent misuse, investigate errors and maintain security; and</li>
              <li>meet employment, accounting and legal obligations.</li>
            </ul>
          </PolicySection>

          <PolicySection title="4. Permissions used by the app">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Location:</strong> requested during attendance check-in or
                check-out for workplace verification.
              </li>
              <li>
                <strong>Notifications:</strong> used for task, attendance and
                workplace alerts. You can disable notifications in device settings.
              </li>
              <li>
                <strong>Files or photos:</strong> accessed only when you choose a
                document or work-evidence file to upload.
              </li>
            </ul>
          </PolicySection>

          <PolicySection title="5. Sharing and disclosure">
            <p>
              Information is visible only to the employee and authorised
              Mindaptix personnel according to their roles. We may use service
              providers for hosting, database infrastructure, file storage,
              notifications and application operations. These providers process
              data only to deliver services to Mindaptix. We do not sell personal
              information, use it for third-party advertising or share it with
              data brokers. We may disclose information when required by law or
              to protect the rights, safety and security of users or the company.
            </p>
          </PolicySection>

          <PolicySection title="6. Data storage, security and retention">
            <p>
              We use reasonable administrative, technical and organisational
              safeguards, including authenticated access, role-based permissions
              and encrypted network communication. No system is completely secure,
              but access is limited to authorised personnel with a business need.
              Information is retained for as long as required for employment,
              attendance, payroll, security, audit and legal purposes. It is then
              deleted or anonymised where appropriate.
            </p>
          </PolicySection>

          <PolicySection title="7. Your choices and rights">
            <p>
              Employees may request access to or correction of their personal
              information through an authorised Mindaptix administrator. Because
              accounts are issued by the employer rather than created publicly,
              account deactivation and deletion are managed by Mindaptix subject
              to employment and record-retention requirements. You may revoke app
              permissions through your device settings, although some features may
              stop working.
            </p>
          </PolicySection>

          <PolicySection title="8. Children’s privacy">
            <p>
              Mindaptix CRM is an employee workplace application and is not
              directed to children. We do not knowingly collect personal
              information from children through this service.
            </p>
          </PolicySection>

          <PolicySection title="9. International access">
            <p>
              The app is intended for authorised Mindaptix personnel. Where
              information is processed in another region by an infrastructure
              provider, Mindaptix applies appropriate safeguards consistent with
              applicable law.
            </p>
          </PolicySection>

          <PolicySection title="10. Changes to this policy">
            <p>
              We may update this policy when the app, our practices or legal
              requirements change. The current version and its effective date will
              always be published on this page.
            </p>
          </PolicySection>

          <PolicySection title="11. Contact us">
            <p>
              For privacy questions, data requests or complaints, contact
              Mindaptix at{" "}
              <a
                className="font-bold text-[#6548b8] underline underline-offset-4"
                href="mailto:tech@mindaptix.com"
              >
                tech@mindaptix.com
              </a>
              .
            </p>
            <p className="mt-2">
              Mindaptix, Phase 8B, Industrial Area, Sector 74, Sahibzada Ajit
              Singh Nagar (Mohali), Punjab, India.
            </p>
          </PolicySection>

          <div className="rounded-2xl border border-[#ded6f3] bg-[#f7f4ff] p-5 text-sm">
            <p className="font-bold text-[#33265d]">Public policy URL</p>
            <p className="mt-1 break-all text-[#6548b8]">
              https://mindaptixcrm.com/privacy-policy
            </p>
          </div>

          <footer className="flex flex-col gap-3 border-t border-[#ece8f5] pt-7 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Mindaptix. All rights reserved.</p>
            <Link
              className="font-bold text-[#6548b8] hover:underline"
              href="/login"
            >
              Return to Mindaptix CRM
            </Link>
          </footer>
        </div>
      </article>
    </main>
  );
}

function PolicySection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-3 text-xl font-black tracking-tight text-[#201b2d]">
        {title}
      </h2>
      {children}
    </section>
  );
}
