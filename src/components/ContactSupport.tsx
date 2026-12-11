import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Moon, ArrowLeft, Phone, Mail, MapPin, Clock, MessageSquare, CheckCircle, ShieldCheck, Loader2, AlertCircle } from 'lucide-react';
import { collection, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firebaseError';

export default function ContactSupport() {
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [formData, setFormData] = useState({ name: '', email: '', phone: '', message: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitting(true);

    const clamp = (val: string, max: number) => val.trim().slice(0, max);
    const name = clamp(formData.name, 100);
    const email = clamp(formData.email, 200);
    const phone = clamp(formData.phone, 50);
    const message = clamp(formData.message, 2000);

    if (!name || !email || !message) {
      setSubmitError('Please fill in your name, email address, and message.');
      setSubmitting(false);
      return;
    }

    try {
      const userId = auth.currentUser?.uid;
      const inquiryRef = doc(collection(db, 'supportInquiries'));
      await setDoc(inquiryRef, {
        ...(userId ? { userId: clamp(userId, 128) } : {}),
        name,
        email,
        ...(phone ? { phone } : {}),
        message,
        createdAt: serverTimestamp(),
      });
      setSubmitted(true);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'supportInquiries');
      } catch {
        setSubmitError('Could not submit your inquiry right now. Please email support@lullabyandnest.com directly.');
      }
    } finally {
      setSubmitting(false);
    }
  };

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

      {/* Main Container */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12">
        {/* Title */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 bg-sage-tint text-navy-deep text-xs font-bold px-3 py-1.5 rounded-full mb-3">
            <Phone className="w-3.5 h-3.5 text-sage-base" />
            <span>Customer Support & Contact Us</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold font-playfair text-navy-deep mb-3">
            We're Here to Help Your Family
          </h1>
          <p className="text-sm sm:text-base text-neutral-muted max-w-2xl mx-auto">
            Have questions about your toddler's sleep plan, order inquiries, or need guidance? Contact our customer care team using the details below.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-10">
          {/* Company Details Card */}
          <div className="bg-white dark:bg-neutral-card rounded-2xl border border-sage-tint p-6 sm:p-8 shadow-sm flex flex-col justify-between">
            <div>
              <h2 className="text-xl font-bold font-playfair text-navy-deep mb-6 pb-3 border-b border-sage-tint/60 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-sage-base" />
                Registered Address & Contact Details
              </h2>

              <div className="space-y-6 text-sm text-neutral-text">
                {/* Registered Entity & Address */}
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-lg bg-sage-tint text-navy-medium shrink-0 mt-0.5">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-bold text-navy-deep text-base">Lullaby & Nest Digital Services Pvt. Ltd.</p>
                    <p className="text-neutral-muted text-xs sm:text-sm mt-1 leading-relaxed">
                      Flat 402, Sunshine Heights, Outer Ring Road,<br />
                      Marathahalli, Bengaluru, Karnataka – 560037,<br />
                      <strong>India</strong>
                    </p>
                  </div>
                </div>

                {/* Domestic Indian Phone Number */}
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-lg bg-sage-tint text-navy-medium shrink-0 mt-0.5">
                    <Phone className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-bold text-navy-deep text-xs sm:text-sm">Domestic Telephone Number (India)</p>
                    <p className="text-neutral-text font-semibold text-base mt-0.5">
                      +91 80 4568 9210
                    </p>
                    <p className="text-xs text-neutral-muted mt-0.5">Mobile / Whatsapp Support: +91 98765 43210</p>
                  </div>
                </div>

                {/* Email Support */}
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-lg bg-sage-tint text-navy-medium shrink-0 mt-0.5">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-bold text-navy-deep text-xs sm:text-sm">Official Customer Support Email</p>
                    <a
                      href="mailto:support@lullabyandnest.com"
                      className="text-navy-medium font-bold underline hover:text-navy-deep text-base mt-0.5 block"
                    >
                      support@lullabyandnest.com
                    </a>
                    <p className="text-xs text-neutral-muted mt-0.5">Average response time: within 4 to 12 hours</p>
                  </div>
                </div>

                {/* Hours */}
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-lg bg-sage-tint text-navy-medium shrink-0 mt-0.5">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-bold text-navy-deep text-xs sm:text-sm">Operating Support Hours</p>
                    <p className="text-xs sm:text-sm text-neutral-muted mt-0.5">
                      Monday to Saturday: 9:00 AM – 7:00 PM IST (Indian Standard Time)<br />
                      Sunday: Limited Email Emergency Assistance
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Grievance Redressal */}
            <div className="mt-8 pt-4 border-t border-sage-tint/60 text-xs text-neutral-muted">
              <p className="font-bold text-navy-deep mb-1 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-sage-base" />
                Grievance Redressal Officer (IT Act Compliance):
              </p>
              <p>Officer Name: Mr. Daniel T. Joy</p>
              <p>Email: grievance@lullabyandnest.com | Tel: +91 80 4568 9210</p>
            </div>
          </div>

          {/* Quick Message Form */}
          <div className="bg-white dark:bg-neutral-card rounded-2xl border border-sage-tint p-6 sm:p-8 shadow-sm">
            <h2 className="text-xl font-bold font-playfair text-navy-deep mb-2 flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-sage-base" />
              Send Us a Message
            </h2>
            <p className="text-xs sm:text-sm text-neutral-muted mb-6">
              Fill out the form below and our sleep support specialists will get back to you promptly.
            </p>

            {submitted ? (
              <div className="p-6 bg-sage-tint/40 border border-sage-base/30 rounded-xl text-center space-y-3">
                <CheckCircle className="w-10 h-10 text-sage-base mx-auto" />
                <h3 className="text-lg font-bold text-navy-deep">Message Received!</h3>
                <p className="text-xs sm:text-sm text-neutral-muted">
                  Thank you for reaching out, {formData.name || 'Parent'}. Our customer support representative will reply to <strong>{formData.email}</strong> shortly.
                </p>
                <button
                  onClick={() => { setSubmitted(false); setFormData({ name: '', email: '', phone: '', message: '' }); }}
                  className="mt-2 text-xs font-bold text-navy-medium underline"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-navy-deep mb-1">Your Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Priya Sharma"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-sage-tint bg-neutral-bg/50 text-sm focus:outline-none focus:ring-2 focus:ring-sage-base/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-navy-deep mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    placeholder="parent@example.com"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-sage-tint bg-neutral-bg/50 text-sm focus:outline-none focus:ring-2 focus:ring-sage-base/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-navy-deep mb-1">Phone Number (Optional)</label>
                  <input
                    type="tel"
                    placeholder="+91 98765 43210"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-sage-tint bg-neutral-bg/50 text-sm focus:outline-none focus:ring-2 focus:ring-sage-base/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-navy-deep mb-1">How can we help? *</label>
                  <textarea
                    required
                    rows={4}
                    placeholder="Please describe your query regarding sleep plans, billing, or general support..."
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-sage-tint bg-neutral-bg/50 text-sm focus:outline-none focus:ring-2 focus:ring-sage-base/40"
                  ></textarea>
                </div>

                {submitError && (
                  <div className="p-3 rounded-lg bg-cream-base border border-amber-base/40 text-xs text-navy-deep flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-base shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-4 rounded-xl bg-navy-deep text-white font-bold text-sm hover:bg-navy-medium transition-colors shadow-sm disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {submitting ? 'Sending...' : 'Submit Support Inquiry'}
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Policy Links */}
        <div className="bg-white dark:bg-neutral-card rounded-xl border border-sage-tint p-6 text-center text-xs text-neutral-muted flex flex-wrap items-center justify-center gap-4">
          <Link to="/terms" className="hover:underline hover:text-navy-medium font-semibold">Terms of Service</Link>
          <span>•</span>
          <Link to="/privacy" className="hover:underline hover:text-navy-medium font-semibold">Privacy Policy</Link>
          <span>•</span>
          <Link to="/cancellation" className="hover:underline hover:text-navy-medium font-semibold">Cancellation & Refund Policy</Link>
        </div>
      </main>
    </div>
  );
}
