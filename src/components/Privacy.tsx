import React from 'react';
import { Link } from 'react-router-dom';
import { Moon, ArrowLeft, ShieldCheck, Lock, CheckCircle2, Server, Eye, FileText } from 'lucide-react';

export default function Privacy() {
  return (
    <div className="min-h-screen font-sans bg-neutral-bg text-neutral-text pb-16 selection:bg-sage-tint">
      {/* Header */}
      <header className="border-b sticky top-0 z-20 bg-neutral-card/90 backdrop-blur-md border-sage-tint">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 group">
            <Moon className="w-6 h-6 text-navy-medium group-hover:text-navy-deep transition-colors" />
            <span className="text-xl font-bold font-playfair tracking-tight text-navy-deep">Lullaby & Nest</span>
          </Link>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-sage-tint bg-white dark:bg-neutral-card text-xs sm:text-sm font-semibold text-navy-deep hover:bg-sage-tint/40 transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Home
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12">
        <div className="bg-white dark:bg-neutral-card rounded-2xl border border-sage-tint p-6 sm:p-10 shadow-sm">
          {/* Badge & Title */}
          <div className="flex items-center gap-2 bg-sage-tint text-navy-deep text-xs font-bold px-3 py-1.5 rounded-full w-fit mb-4">
            <Lock className="w-3.5 h-3.5 text-sage-base" />
            <span>Data Protection & Privacy Policy</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold font-playfair text-navy-deep mb-2">
            Privacy Policy
          </h1>
          <p className="text-xs sm:text-sm text-neutral-muted mb-8 pb-6 border-b border-sage-tint/50">
            Last Updated: December 2026 • Applies to Lullaby &amp; Nest Educational Sleep Guidance Services
          </p>

          <div className="space-y-8 text-sm sm:text-base leading-relaxed text-neutral-text">
            {/* Guarantee Callout */}
            <div className="p-4 bg-sage-tint/40 border border-sage-base/20 rounded-xl flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-sage-base shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-navy-deep text-sm">We Never Sell Your Data</p>
                <p className="text-xs sm:text-sm text-neutral-muted mt-0.5">
                  Lullaby & Nest Digital Services Private Limited only collects necessary information to generate your child’s customized sleep routine and support your account. We will never sell, rent, or trade your personal or family data to third-party advertisers.
                </p>
              </div>
            </div>

            {/* Section 1 */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">1</span>
                Information We Collect
              </h2>
              <p className="text-neutral-muted">
                To create an accurate and personalized sleep plan for your toddler, we collect:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-neutral-muted text-xs sm:text-sm">
                <li><strong>Child Assessment &amp; Living Sleep Profile Details:</strong> Toddler's first name or nickname, optional date of birth, age in months, time zone, current nap/bedtime routine, daily sleep log observations, and saved assessment history.</li>
                <li><strong>Parent & Account Contact Info:</strong> Parent name, phone number, and email address provided during account login or assessment submission.</li>
                <li><strong>Payment Transaction Data (when paid plans apply):</strong> Payment metadata processed securely via encrypted payment partners. We do not store full credit card or banking PIN numbers on our servers.</li>
                <li><strong>Technical Data & Cookies:</strong> Browser type, time zone preference, and authentication session tokens used to maintain secure active sessions and load your saved profiles and sleep plans.</li>
              </ul>
            </section>

            {/* Section 2 */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">2</span>
                How We Use Your Information
              </h2>
              <p className="text-neutral-muted">
                Your data is used strictly for legitimate operational purposes:
              </p>
              <ul className="space-y-2 text-xs sm:text-sm text-neutral-muted">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0 mt-0.5" />
                  <span>Generating tailored bedtime routines, wake window schedules, and customized pediatric sleep coaching advice informed by your child&apos;s Living Sleep Profile when signed in.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0 mt-0.5" />
                  <span>Enabling you to record daily sleep logs, inspect historical patterns across dates in your child&apos;s time zone, and manage or export your saved sleep plans from your Parent Dashboard.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0 mt-0.5" />
                  <span>Sending sleep plan confirmation receipts, customer service updates, and account security notifications.</span>
                </li>
              </ul>
            </section>

            {/* Section 2A: Data Retention, Archival & Deletion */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">2A</span>
                Living Sleep Profile Retention, Archival &amp; Deletion
              </h2>
              <div className="space-y-2 text-xs sm:text-sm text-neutral-muted">
                <p>
                  <strong>Archiving a Child Profile:</strong> Archiving a child profile hides it from your default active view while retaining historical daily sleep logs, previous assessments, and saved sleep plans so you can restore the profile later without data loss.
                </p>
                <p>
                  <strong>Deleting a Child Profile:</strong> Using the permanent deletion option in Account Settings removes the child profile, all associated daily sleep logs, and child-linked assessments from Firestore, and removes linked child plans unless you choose to retain unlinked plan copies. Lead submission records collected during guest checkout follow administrative retention limits.
                </p>
                <p>
                  <strong>Shareable Plan Links:</strong> Saved plans are private to the verified signed-in parent account. Optional read-only share links use cryptographically random tokens stored only as SHA-256 hashes, expire automatically (up to 90 days), can be revoked immediately by the owner, and expose only a redacted non-premium summary without child names, contact fields, or internal plan IDs.
                </p>
              </div>
            </section>

            {/* Section 3 */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">3</span>
                Parties to Whom Data Is Disclosed & Disclosure Method
              </h2>
              <p className="text-neutral-muted text-xs sm:text-sm">
                We do not share your personal data with third parties except under necessary operational requirements:
              </p>
              <div className="space-y-2 text-xs sm:text-sm text-neutral-text">
                <div className="p-3 bg-neutral-bg rounded-lg border border-sage-tint/40">
                  <strong>AI Processing Partner (Google Gemini API):</strong> Assessment and sleep log context (excluding account email/phone where not needed for the prompt) are processed server-side via Google Gemini to generate customized educational sleep guidance.
                </div>
                <div className="p-3 bg-neutral-bg rounded-lg border border-sage-tint/40">
                  <strong>Payment Gateways (when enabled):</strong> Payment information is transmitted directly via HTTPS/TLS encrypted endpoints to PCI-DSS compliant payment gateways for authorization.
                </div>
                <div className="p-3 bg-neutral-bg rounded-lg border border-sage-tint/40">
                  <strong>Cloud Infrastructure Providers (Google Cloud Platform / Firebase):</strong> Encrypted database storage and verified authentication services used to store saved plans, child profiles, assessments, and daily sleep history.
                </div>
                <div className="p-3 bg-neutral-bg rounded-lg border border-sage-tint/40">
                  <strong>Legal Compliance:</strong> We may disclose information if required by applicable law, regulation, or valid court or regulatory order.
                </div>
              </div>
            </section>

            {/* Section 3B: Parent-Directed Children's Privacy & International Disclosures */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">3A</span>
                Children&apos;s Privacy (Parent-Directed Service) &amp; International Users
              </h2>
              <div className="space-y-2 text-xs sm:text-sm text-neutral-muted">
                <p>
                  <strong>Parent-Directed Service (US COPPA Notice):</strong> Lullaby &amp; Nest is directed exclusively to parents and adult legal guardians—never directly to children under 13. We do not knowingly collect personal information directly from children. Child sleep attributes (first name/nickname, optional date of birth, age in months, and sleep routine records) are submitted by a parent or guardian solely to generate educational sleep guidance. Parents may review, export, archive, correct, or delete stored child sleep records directly in their dashboard or by contacting <strong>support@lullabyandnest.com</strong>.
                </p>
                <p>
                  <strong>Cross-Border &amp; Regional Privacy Notice:</strong> Families accessing the Service from outside the cloud region (including the UAE, India, UK, EU, or US) should note that child routine records are processed on Google Cloud / Firebase infrastructure based on parent consent to operate the service. Statutory regulatory compliance under local frameworks (such as COPPA, GDPR, UK GDPR, UAE PDPL, or India DPDP) depends on final operational policies and should be reviewed with qualified legal counsel prior to commercial launch in each jurisdiction.
                </p>
              </div>
            </section>

            {/* Section 4 */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">4</span>
                Security Practices & Safeguards
              </h2>
              <div className="p-4 bg-sage-tint/30 border border-sage-tint rounded-xl space-y-2 text-xs sm:text-sm text-neutral-text">
                <p className="font-bold text-navy-deep flex items-center gap-2">
                  <Server className="w-4 h-4 text-sage-base" />
                  Technical Security Measures in Place:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-neutral-muted">
                  <li>HTTPS/TLS encryption for all data in transit.</li>
                  <li>Server-side Firebase ID token verification for authenticated AI plan context and adaptive sleep check-ins.</li>
                  <li>Database security rules strictly scope private child profiles, sleep logs, assessments, and saved plans to the verified signed-in parent account.</li>
                  <li>Optional read-only share links store only a SHA-256 token hash, enforce expiration and immediate one-way revocation, place the token in the URL fragment, and omit personal details and premium plan sections.</li>
                </ul>
              </div>
            </section>

            {/* Section 5 */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">5</span>
                Your Data Rights & Grievance Redressal
              </h2>
              <p className="text-neutral-muted text-xs sm:text-sm">
                You have the right to review, update, archive, or delete your child&apos;s Living Sleep Profile, sleep history, and assessments in Account Settings, or contact our team for assistance.
              </p>
              <div className="p-4 bg-neutral-bg rounded-xl border border-sage-tint text-xs sm:text-sm text-neutral-muted space-y-1">
                <p className="font-bold text-navy-deep">Grievance Officer (IT Act Compliance):</p>
                <p>Officer Name: Mr. Daniel T. Joy</p>
                <p>Lullaby & Nest Digital Services Private Limited</p>
                <p>Flat 402, Sunshine Heights, Outer Ring Road, Marathahalli, Bengaluru, Karnataka – 560037, India</p>
                <p>Email: <strong>grievance@lullabyandnest.com</strong> | Tel: <strong>+91 80 4568 9210</strong></p>
              </div>
            </section>
          </div>

          {/* Bottom Actions */}
          <div className="mt-10 pt-6 border-t border-sage-tint flex flex-wrap items-center justify-between gap-4">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-navy-deep hover:text-navy-medium transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Return to Sleep Plan Generator
            </Link>
            <div className="flex items-center gap-4 text-xs text-neutral-muted">
              <Link to="/support" className="hover:underline hover:text-navy-medium">Contact Support</Link>
              <span>•</span>
              <Link to="/terms" className="hover:underline hover:text-navy-medium">Terms of Service</Link>
              <span>•</span>
              <Link to="/cancellation" className="hover:underline hover:text-navy-medium">Cancellation & Refunds</Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
