import React from 'react';
import { Link } from 'react-router-dom';
import { Moon, ArrowLeft, ShieldCheck, FileText, CheckCircle, RotateCcw, Building2 } from 'lucide-react';

export default function Terms() {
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
            <FileText className="w-3.5 h-3.5 text-sage-base" />
            <span>Terms of Service & Usage Agreement</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold font-playfair text-navy-deep mb-2">
            Terms of Service
          </h1>
          <p className="text-xs sm:text-sm text-neutral-muted mb-8 pb-6 border-b border-sage-tint/50">
            Last Updated: July 2026 • Applies to Lullaby & Nest Sleep Coaching Services (Operated in India)
          </p>

          <div className="space-y-8 text-sm sm:text-base leading-relaxed text-neutral-text">
            {/* Section 1 */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">1</span>
                Acceptance of Terms
              </h2>
              <p className="text-neutral-muted">
                By accessing or using the Lullaby & Nest website, sleep plan assessment generators, custom routines, or parent dashboard (collectively, the "Service"), operated by <strong>Lullaby & Nest Digital Services Private Limited</strong>, you agree to be bound by these Terms of Service. If you do not agree with any part of these terms, you should not access or use our Service.
              </p>
            </section>

            {/* Section 2 */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">2</span>
                Educational & Coaching Purpose Disclaimer
              </h2>
              <div className="p-4 bg-amber-base/10 border border-amber-base/30 rounded-xl space-y-2">
                <p className="font-semibold text-navy-deep text-sm flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-base shrink-0" />
                  Important Health & Pediatric Medical Notice:
                </p>
                <p className="text-xs sm:text-sm text-neutral-text leading-relaxed">
                  Lullaby & Nest provides educational sleep coaching tools, wake window estimations, bedtime routine recommendations, and pediatric sleep frameworks. <strong>Lullaby & Nest is not a medical provider or licensed pediatric medical service.</strong> Content, plans, and guidance provided through this service are for informational and educational purposes only and do not constitute medical advice, diagnosis, or treatment. Always seek the advice of your pediatrician or qualified healthcare provider regarding any child health or sleep concerns.
                </p>
              </div>
            </section>

            {/* Section 3 */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">3</span>
                Personalized Sleep Plans & User Accounts
              </h2>
              <p className="text-neutral-muted">
                When you complete a sleep assessment, you agree to provide accurate information regarding your child’s age, current sleep routines, and wake windows to receive an appropriate sleep plan outline.
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-neutral-muted text-xs sm:text-sm">
                <li>Your personalized plans are for your household's personal use only.</li>
                <li>You are responsible for maintaining the confidentiality of any login or account links used to access your saved plans.</li>
                <li>You may save, print, or share your generated plan with household caregivers.</li>
              </ul>
            </section>

            {/* Distinct Section 4: Cancellation Policy */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">4</span>
                Cancellation Policy
              </h2>
              <p className="text-neutral-muted">
                Our Cancellation Policy applies as follows:
              </p>
              <div className="p-4 bg-neutral-bg rounded-xl border border-sage-tint/60 space-y-2 text-xs sm:text-sm text-neutral-text">
                <p>
                  <strong>Digital Assessment Orders:</strong> Digital custom sleep plan generation begins immediately upon payment authorization. Therefore, orders cannot be cancelled once digital processing has initiated.
                </p>
                <p>
                  <strong>Recurring Coaching Subscriptions (if applicable):</strong> Users can cancel active subscriptions at any time through their Parent Dashboard or by contacting support before the next scheduled billing date.
                </p>
                <p className="pt-1">
                  For complete details, please refer to our dedicated <Link to="/cancellation" className="text-navy-medium font-bold underline hover:text-navy-deep">Cancellation & Refund Policy</Link>.
                </p>
              </div>
            </section>

            {/* Distinct Section 5: Refund Policy */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">5</span>
                Refund Policy & 14-Day Guarantee
              </h2>
              <p className="text-neutral-muted">
                Lullaby & Nest offers a transparent, consumer-friendly refund policy abiding by Indian e-commerce guidelines and payment gateway rules.
              </p>
              <div className="p-4 bg-sage-tint/40 border border-sage-base/20 rounded-xl space-y-2">
                <p className="font-semibold text-navy-deep text-sm flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-sage-base shrink-0" />
                  14-Day Money-Back Guarantee:
                </p>
                <p className="text-xs sm:text-sm text-neutral-text">
                  If you purchase a sleep plan, implement the recommended schedule for 14 days, and do not experience sleep improvement, you may contact customer support to receive a 100% full refund.
                </p>
                <p className="text-xs text-neutral-muted pt-1">
                  <strong>Refund Method & Timeframe:</strong> Approved refunds are credited back to the original payment source (UPI, Debit/Credit Card, Netbanking) within 5 to 7 business days.
                </p>
              </div>
            </section>

            {/* Section 6 */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">6</span>
                Intellectual Property
              </h2>
              <p className="text-neutral-muted">
                All software, sleep framework algorithms, text, designs, scripts, and media generated or displayed by Lullaby & Nest remain the intellectual property of Lullaby & Nest Digital Services Private Limited. You may not duplicate, reverse engineer, sell, or redistribute our proprietary sleep guides without prior written consent.
              </p>
            </section>

            {/* Section 7 */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">7</span>
                Governing Law & Legal Jurisdiction (India)
              </h2>
              <p className="text-neutral-muted">
                These Terms of Service and any separate agreements shall be governed by and construed in accordance with the laws of India. Any disputes arising out of or in connection with these terms shall be subject to the exclusive jurisdiction of the courts located in <strong>Bengaluru, Karnataka, India</strong>.
              </p>
            </section>

            {/* Section 8 */}
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-navy-deep font-playfair flex items-center gap-2">
                <span className="text-sage-base font-sans text-sm font-bold bg-sage-tint px-2 py-0.5 rounded-md">8</span>
                Company Address & Support Contact
              </h2>
              <div className="p-4 bg-neutral-bg border border-sage-tint rounded-xl text-xs sm:text-sm space-y-1 text-neutral-muted">
                <p className="font-bold text-navy-deep flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-sage-base" />
                  Lullaby & Nest Digital Services Private Limited
                </p>
                <p>Flat 402, Sunshine Heights, Outer Ring Road, Marathahalli, Bengaluru, Karnataka – 560037, India</p>
                <p>Domestic Tel (India): <strong>+91 80 4568 9210</strong> | Email: <strong>support@lullabyandnest.com</strong></p>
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
              <Link to="/cancellation" className="hover:underline hover:text-navy-medium">Cancellation & Refunds</Link>
              <span>•</span>
              <Link to="/privacy" className="hover:underline hover:text-navy-medium">Privacy Policy</Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
