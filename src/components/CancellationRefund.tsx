import React from 'react';
import { Link } from 'react-router-dom';
import { Moon, ArrowLeft, RotateCcw, CheckCircle, ShieldAlert, Clock, CreditCard, HelpCircle } from 'lucide-react';

export default function CancellationRefund() {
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
            <RotateCcw className="w-3.5 h-3.5 text-sage-base" />
            <span>Customer Satisfaction & Refunds</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold font-playfair text-navy-deep mb-2">
            Cancellation & Refund Policy
          </h1>
          <p className="text-xs sm:text-sm text-neutral-muted mb-8 pb-6 border-b border-sage-tint/50">
            Last Updated: July 2026 • Compliant with Indian Consumer Protection Rules & RBI Digital Payment Guidelines
          </p>

          <div className="space-y-8 text-sm sm:text-base leading-relaxed text-neutral-text">
            {/* Highlights Box */}
            <div className="p-5 bg-sage-tint/40 border border-sage-base/30 rounded-xl space-y-3">
              <div className="flex items-center gap-2 text-navy-deep font-bold text-base">
                <CheckCircle className="w-5 h-5 text-sage-base shrink-0" />
                <span>Our 100% Risk-Free 14-Day Peace-of-Mind Promise</span>
              </div>
              <p className="text-xs sm:text-sm text-neutral-text leading-relaxed">
                We stand behind our personalized toddler sleep plans and frameworks. If you follow the recommended wake windows and bedtime routines for 14 days and do not see positive sleep improvements for your toddler, you are entitled to a 100% full refund with no hidden hassle.
              </p>
            </div>

            {/* Section 1: Cancellation Policy */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">1</span>
                Order Cancellation Policy
              </h2>
              <div className="space-y-2 text-neutral-muted text-xs sm:text-sm">
                <p>
                  <strong>Digital Goods / One-Time Sleep Assessment Purchases:</strong> Because digital sleep plans are processed and made available immediately upon completing payment, one-time assessment orders cannot be cancelled once digital plan generation has initiated.
                </p>
                <p>
                  <strong>Subscription / Ongoing Coaching Services (if applicable):</strong> You may cancel any recurring subscription or coaching plan at any time directly from your Parent Dashboard or by contacting customer support prior to your next renewal billing cycle. Upon cancellation, you will retain access to your plan until the end of your current paid billing period.
                </p>
              </div>
            </section>

            {/* Section 2: Refund Eligibility */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">2</span>
                Refund Eligibility Conditions
              </h2>
              <p className="text-neutral-muted text-xs sm:text-sm">
                You are eligible for a complete refund under any of the following circumstances:
              </p>
              <ul className="space-y-2 text-xs sm:text-sm text-neutral-text">
                <li className="flex items-start gap-2.5 p-3 rounded-lg bg-neutral-bg/60 border border-sage-tint/40">
                  <CheckCircle className="w-4 h-4 text-sage-base shrink-0 mt-0.5" />
                  <div>
                    <strong>14-Day Guarantee:</strong> You implemented the sleep routine and wake windows for 14 days without noticeable sleep improvement.
                  </div>
                </li>
                <li className="flex items-start gap-2.5 p-3 rounded-lg bg-neutral-bg/60 border border-sage-tint/40">
                  <CheckCircle className="w-4 h-4 text-sage-base shrink-0 mt-0.5" />
                  <div>
                    <strong>Technical Failure:</strong> System error prevented your custom sleep report from generating or being delivered to your dashboard/email.
                  </div>
                </li>
                <li className="flex items-start gap-2.5 p-3 rounded-lg bg-neutral-bg/60 border border-sage-tint/40">
                  <CheckCircle className="w-4 h-4 text-sage-base shrink-0 mt-0.5" />
                  <div>
                    <strong>Duplicate Transaction:</strong> You were accidentally charged more than once for the same assessment order.
                  </div>
                </li>
              </ul>
            </section>

            {/* Section 3: Refund Request Process & Timeframe */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">3</span>
                How to Request a Refund & Processing Timeline
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-2">
                <div className="p-4 rounded-xl border border-sage-tint bg-white dark:bg-neutral-card space-y-1.5">
                  <div className="flex items-center gap-2 text-navy-deep font-bold text-sm">
                    <Clock className="w-4 h-4 text-sage-base" />
                    <span>Processing Timeframe</span>
                  </div>
                  <p className="text-xs text-neutral-muted">
                    Refund requests are reviewed within 24 hours. Once approved, the refund will be initiated immediately.
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-sage-tint bg-white dark:bg-neutral-card space-y-1.5">
                  <div className="flex items-center gap-2 text-navy-deep font-bold text-sm">
                    <CreditCard className="w-4 h-4 text-sage-base" />
                    <span>Refund Method & Banking Credit</span>
                  </div>
                  <p className="text-xs text-neutral-muted">
                    Refunds will be credited back to the <strong>original payment method</strong> (UPI, Credit Card, Debit Card, Netbanking) within <strong>5 to 7 business days</strong> as per Indian banking norms.
                  </p>
                </div>
              </div>

              <div className="p-4 bg-neutral-bg rounded-xl border border-sage-tint/60 space-y-2">
                <p className="font-bold text-navy-deep text-sm flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-navy-medium shrink-0" />
                  Steps to submit your refund request:
                </p>
                <ol className="list-decimal pl-5 space-y-1 text-xs sm:text-sm text-neutral-muted">
                  <li>Send an email to <a href="mailto:support@lullabyandnest.com" className="text-navy-medium font-semibold underline">support@lullabyandnest.com</a> or call us at <strong>+91 80 4568 9210</strong>.</li>
                  <li>Include your registered Email Address and Order Transaction ID.</li>
                  <li>Mention a brief reason for your refund request.</li>
                  <li>Our customer support team will process your request and issue the credit confirmation number.</li>
                </ol>
              </div>
            </section>

            {/* Section 4: Contact Us & Company Info */}
            <section className="space-y-3 pt-2">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">4</span>
                Support Contact Information
              </h2>
              <div className="text-xs sm:text-sm text-neutral-muted space-y-1 bg-sage-tint/30 p-4 rounded-xl border border-sage-tint/50">
                <p className="font-bold text-navy-deep">Lullaby & Nest Digital Services Pvt. Ltd.</p>
                <p>Flat 402, Sunshine Heights, Outer Ring Road, Marathahalli, Bengaluru, Karnataka – 560037, India</p>
                <p>Telephone: <strong>+91 80 4568 9210</strong> | Email: <strong>support@lullabyandnest.com</strong></p>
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
              <Link to="/privacy" className="hover:underline hover:text-navy-medium">Privacy Policy</Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
