import React, { useState } from 'react';
import { ArrowRight, ShieldCheck, Star, Moon, Clock, Baby, CheckCircle2, XCircle, Zap, MessageCircle, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';

interface LandingPageProps {
  onStart: (initialProblem?: string) => void;
}

export default function LandingPage({ onStart }: LandingPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const faqs = [
    {
      q: "Who is behind this, and how are plans created?",
      a: "Our plans are built on established pediatric sleep coaching frameworks and designed to align with child wellness and safe sleep principles (including positive routines and age-appropriate wake windows). Think of it as structured pediatric sleep science organized into a clear schedule for your child."
    },
    { q: "Is this safe and aligned with pediatric sleep guidelines?", a: "Our educational guidance is designed to align with established safe sleep practices. However, Lullaby & Nest is an educational tool—not a medical service—and we always recommend consulting your pediatrician for any medical concerns regarding your child's sleep or health." },
    { q: "What if it doesn't work for my child?", a: "We want you to have peace of mind. We stand by our plans with a 14-day sleep promise: if you follow the routine and don't see positive improvements within a few nights, simply request a refund of your premium plan—no complicated hoops to jump through." },
    { q: "How is this different from other sleep courses?", a: "Most books and courses ask you to read 300 pages or watch 10 hours of video while you're already deeply exhausted. We skip the filler and give you a clear, personalized, step-by-step sleep routine tailored specifically to your toddler's age and schedule within minutes." },
    { q: "Can I cancel monthly support anytime?", a: "Absolutely. If you opt for continuing support, you can cancel in one click anytime. The single plan remains a one-time flat fee." }
  ];

  const fadeInUp = {
    hidden: { opacity: 0, y: 30 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: "easeOut" } }
  } as const;

  const staggerContainer = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.1 }
    }
  } as const;

  return (
    <div className="w-full min-h-screen flex flex-col text-neutral-text pb-24 sm:pb-0 bg-neutral-bg overflow-x-hidden relative">

      {/* Section 1: Hero Section */}
      <section className="relative pt-4 pb-10 sm:pt-12 sm:pb-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Column: Text & Content */}
          <div className="lg:col-span-7 flex flex-col items-center lg:items-start text-center lg:text-left">
            <motion.div 
              initial="hidden" 
              animate="visible" 
              variants={fadeInUp} 
              transition={{ delay: 0.05 }} 
              className="inline-flex items-center gap-2 bg-sage-tint border border-sage-light text-navy-deep text-xs sm:text-sm font-semibold px-4 py-2 rounded-full mb-6 max-w-full text-left"
            >
              <span>🌿</span>
              <span className="truncate">Pediatric Sleep Coaching Frameworks & Guidelines</span>
            </motion.div>

            <motion.div initial="hidden" animate="visible" variants={fadeInUp}>
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-4 leading-tight text-navy-deep font-playfair">
                Still awake every night with <span className="text-amber-base block sm:inline">your toddler?</span>
              </h1>
            </motion.div>
            
            <motion.div initial="hidden" animate="visible" variants={fadeInUp} transition={{ delay: 0.1 }} className="w-full">
              <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap justify-center lg:justify-start items-center sm:gap-x-4 sm:gap-y-2.5 text-xs sm:text-base font-semibold text-navy-medium mb-6 text-left sm:text-center">
                <span className="flex items-center gap-1.5 bg-neutral-card sm:bg-transparent p-2 sm:p-0 rounded-xl border sm:border-0 border-sage-tint/40 shadow-sm sm:shadow-none">
                  <Moon className="w-4 h-4 sm:w-5 sm:h-5 text-sage-base shrink-0"/>
                  <span className="leading-tight">Fewer wakings</span>
                </span>
                <span className="flex items-center gap-1.5 bg-neutral-card sm:bg-transparent p-2 sm:p-0 rounded-xl border sm:border-0 border-sage-tint/40 shadow-sm sm:shadow-none">
                  <Star className="w-4 h-4 sm:w-5 sm:h-5 text-amber-base shrink-0"/>
                  <span className="leading-tight">Easier bedtime</span>
                </span>
                <span className="flex items-center gap-1.5 bg-neutral-card sm:bg-transparent p-2 sm:p-0 rounded-xl border sm:border-0 border-sage-tint/40 shadow-sm sm:shadow-none">
                  <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-sage-base shrink-0" aria-hidden="true" />
                  <span className="leading-tight">Better naps</span>
                </span>
                <span className="flex items-center gap-1.5 bg-neutral-card sm:bg-transparent p-2 sm:p-0 rounded-xl border sm:border-0 border-sage-tint/40 shadow-sm sm:shadow-none">
                  <Zap className="w-4 h-4 sm:w-5 sm:h-5 text-lavender-base shrink-0"/>
                  <span className="leading-tight">Bespoke outline</span>
                </span>
              </div>
            </motion.div>

            <motion.p initial="hidden" animate="visible" variants={fadeInUp} transition={{ delay: 0.2 }} className="text-base sm:text-xl mb-4 max-w-2xl text-neutral-muted">
              Get a personalized sleep plan in minutes—tailored to your toddler's age, routine, and sleep challenges.
            </motion.p>

            <motion.p initial="hidden" animate="visible" variants={fadeInUp} transition={{ delay: 0.25 }} className="text-sm sm:text-lg text-amber-base font-semibold italic mb-8 max-w-2xl text-center lg:text-left">
              "Imagine putting your toddler to bed without tears—and finally enjoying your evening again."
            </motion.p>
            
            <motion.div initial="hidden" animate="visible" variants={fadeInUp} transition={{ delay: 0.3 }} className="w-full sm:w-auto px-1 sm:px-0">
              <button 
                onClick={() => onStart()} 
                className="w-full sm:w-auto relative inline-flex items-center justify-center px-6 py-4 sm:px-8 sm:py-4 text-base sm:text-lg font-extrabold text-navy-deep bg-amber-base rounded-full hover:bg-amber-base/90 transition-all duration-300 shadow-md hover:shadow-lg transform hover:-translate-y-1"
              >
                <span className="hidden sm:inline">Get Your Child’s Personalized Sleep Plan (Free Assessment)</span>
                <span className="inline sm:hidden">Start Free Sleep Assessment</span>
                <ArrowRight className="ml-2 w-5 h-5 shrink-0" />
              </button>
            </motion.div>

            <motion.p initial="hidden" animate="visible" variants={fadeInUp} transition={{ delay: 0.4 }} className="mt-4 text-xs sm:text-sm font-semibold text-navy-medium opacity-90">
              ⚡ Actionable steps • Ready in minutes • 14 days peace-of-mind guarantee
            </motion.p>
          </div>

          {/* Right Column: High Quality Blurred Sleep Plan Preview */}
          <div className="lg:col-span-5 flex justify-center w-full">
            <motion.div 
              initial="hidden" 
              animate="visible" 
              variants={fadeInUp} 
              transition={{ delay: 0.25 }}
              className="relative w-full max-w-md group"
            >
              {/* Soft ambient glowing background */}
              <div className="absolute -inset-1 px-1 bg-gradient-to-tr from-sage-base via-amber-base to-lavender-base rounded-3xl blur opacity-30 group-hover:opacity-40 transition duration-1000 group-hover:duration-200" />
              
              <div className="relative bg-white dark:bg-neutral-card p-4 rounded-2xl shadow-xl border border-sage-tint/40 flex flex-col overflow-hidden">
                {/* Simulated App Header */}
                <div className="flex items-center justify-between pb-3 border-b border-neutral-light/50 mb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-sage-light text-navy-deep font-bold text-xs flex items-center justify-center">E</div>
                    <div>
                      <h4 className="font-bold text-navy-deep text-sm">Emily</h4>
                      <p className="text-[10px] text-neutral-muted">26 months • Bedtime battle solver</p>
                    </div>
                  </div>
                  <div className="bg-sage-tint text-navy-deep text-[10px] font-bold px-2 py-0.5 rounded-full">
                    Active Plan
                  </div>
                </div>

                {/* Sleep Score & Problem Alert */}
                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div className="bg-neutral-bg/60 p-3 rounded-xl border border-neutral-light/30 flex flex-col justify-center items-center text-center">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-muted">Sleep Score</span>
                    <span className="text-2xl font-extrabold text-amber-base mt-0.5">62<span className="text-xs font-normal text-neutral-muted">/100</span></span>
                    <span className="text-[9px] text-neutral-muted mt-1 font-medium">Improvement potential</span>
                  </div>
                  <div className="bg-neutral-bg/60 p-3 rounded-xl border border-neutral-light/30 flex flex-col justify-center">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-muted">Core Problem</span>
                    <span className="text-xs font-bold text-amber-base mt-1 leading-tight">Wake window too short</span>
                    <span className="text-[9px] text-neutral-muted mt-0.5">Causes bedtime battles</span>
                  </div>
                </div>

                {/* Tonight's Routine Checklist */}
                <div className="bg-neutral-bg/40 p-3 rounded-xl border border-neutral-light/30 mb-3">
                  <div className="flex items-center justify-between mb-2 pb-1 border-b border-neutral-light/20">
                    <span className="text-xs font-bold text-navy-deep">Tonight</span>
                    <span className="text-[10px] text-neutral-muted font-medium">Bespoke bedtime block</span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between text-neutral-muted">
                      <span className="flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 text-sage-base shrink-0" aria-hidden="true" />
                        Dinner
                      </span>
                      <span className="font-mono text-[10px] bg-neutral-card px-1.5 py-0.5 rounded border border-sage-tint">6:00 PM</span>
                    </div>
                    <div className="flex items-center justify-between text-neutral-muted">
                      <span className="flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 text-sage-base shrink-0" aria-hidden="true" />
                        Bath
                      </span>
                      <span className="font-mono text-[10px] bg-neutral-card px-1.5 py-0.5 rounded border border-sage-tint">6:40 PM</span>
                    </div>
                    <div className="flex items-center justify-between text-neutral-muted">
                      <span className="flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 text-sage-base shrink-0" aria-hidden="true" />
                        Story
                      </span>
                      <span className="font-mono text-[10px] bg-neutral-card px-1.5 py-0.5 rounded border border-sage-tint">7:00 PM</span>
                    </div>
                    <div className="flex items-center justify-between text-neutral-muted">
                      <span className="flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 text-sage-base shrink-0" aria-hidden="true" />
                        Bed
                      </span>
                      <span className="font-mono text-[10px] bg-neutral-card px-1.5 py-0.5 rounded border border-sage-tint">7:20 PM</span>
                    </div>
                  </div>
                </div>

                {/* Tomorrow's Action */}
                <div className="bg-sage-tint/40 p-3 rounded-xl border border-sage-base/20 mb-2">
                  <span className="text-[10px] font-bold text-sage-base uppercase tracking-wider block">Tomorrow's Core Adjustment</span>
                  <p className="text-xs font-semibold text-navy-deep mt-0.5">Adjust nap timing by 15 minutes</p>
                </div>

                {/* Blurred Overlay with Unlock CTA */}
                <div className="absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-white dark:from-neutral-card via-white/95 dark:via-neutral-card/95 to-transparent flex flex-col justify-end p-4 rounded-b-2xl">
                  <div className="text-center bg-white/90 dark:bg-neutral-card/90 backdrop-blur-md p-3.5 rounded-xl border border-sage-tint shadow-lg">
                    <p className="text-xs font-bold text-navy-deep mb-2">Interactive, personalized routines tailored to your baby.</p>
                    <button 
                      onClick={() => onStart()} 
                      className="w-full py-2 bg-amber-base hover:bg-amber-base/90 text-navy-deep text-xs font-extrabold rounded-full transition-all shadow-sm flex items-center justify-center gap-1.5"
                    >
                      <span>Unlock Your Plan</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Section 1.2: See what you'll discover */}
      <section className="py-10 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-8 sm:mb-12">
          <span className="text-xs font-bold tracking-widest text-lavender-base uppercase">Interactive Insights</span>
          <h2 className="text-2xl sm:text-4xl font-bold text-navy-deep font-playfair mt-2">
            See what you'll discover
          </h2>
          <p className="text-neutral-muted mt-3 text-sm sm:text-base">
            Your custom plan translates pediatric sleep coaching frameworks into simple, actionable parenting tools.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8 max-w-5xl mx-auto">
          {/* Card 1: Sleep Score */}
          <div className="p-5 sm:p-6 bg-white dark:bg-neutral-card rounded-2xl border border-sage-tint shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold text-sage-base uppercase tracking-wider">Metric</span>
              <span className="p-1.5 bg-sage-tint text-sage-base rounded-full"><Clock className="w-4 h-4" /></span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-navy-deep mb-3">Sleep Score</h3>
            <div className="flex items-baseline gap-2 mb-4">
              <span className="text-3xl sm:text-4xl font-extrabold text-navy-deep">78</span>
              <span className="text-neutral-muted text-xs sm:text-sm font-semibold">/ 100</span>
            </div>
            <ul className="space-y-2.5 text-xs sm:text-sm text-neutral-muted">
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-sage-base" />
                <span>Sleep pressure: <strong className="text-navy-deep font-semibold">Good</strong></span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-base" />
                <span>Wake windows: <strong className="text-navy-deep font-semibold">Needs adjustment</strong></span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-sage-base" />
                <span>Environment: <strong className="text-navy-deep font-semibold">Excellent</strong></span>
              </li>
            </ul>
          </div>

          {/* Card 2: Root Cause */}
          <div className="p-5 sm:p-6 bg-white dark:bg-neutral-card rounded-2xl border border-sage-tint shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold text-amber-base uppercase tracking-wider">Analysis</span>
              <span className="p-1.5 bg-amber-base/10 text-amber-base rounded-full"><AlertCircle className="w-4 h-4" /></span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-navy-deep mb-3">Root Cause</h3>
            <div className="mb-4">
              <span className="text-xs font-bold text-neutral-muted block mb-1">Most likely cause</span>
              <span className="text-base font-bold text-navy-deep">Bedtime association</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs sm:text-sm">
              <span className="text-neutral-muted font-medium">Confidence:</span>
              <div className="flex text-amber-base">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
                ))}
              </div>
            </div>
          </div>

          {/* Card 3: Tonight's Plan */}
          <div className="p-5 sm:p-6 bg-white dark:bg-neutral-card rounded-2xl border border-sage-tint shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold text-lavender-base uppercase tracking-wider">Tonight</span>
              <span className="p-1.5 bg-lavender-light/30 text-lavender-base rounded-full"><Moon className="w-4 h-4" /></span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-navy-deep mb-3">Tonight's Plan</h3>
            <ul className="space-y-2 text-xs sm:text-sm text-neutral-muted">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0" aria-hidden="true" />
                <span>Bath</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0" aria-hidden="true" />
                <span>Story</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0" aria-hidden="true" />
                <span>Lights Out</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0" aria-hidden="true" />
                <span>Gentle script</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Section 1.3: How Personalized Is This? */}
      <section className="bg-sand-light py-10 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto rounded-3xl sm:rounded-[2.5rem] my-4 sm:my-8 shadow-sm border border-neutral-light/50">
        <div className="text-center max-w-2xl mx-auto mb-8 sm:mb-12">
          <span className="text-xs font-bold tracking-widest text-sage-base uppercase">Precision Customization</span>
          <h2 className="text-2xl sm:text-4xl font-bold text-navy-deep font-playfair mt-2">
            How Personalized Is This?
          </h2>
          <p className="text-neutral-muted mt-3 text-sm sm:text-base">
            We don't do generic schedules. We map your specific nursery answers into bespoke routines.
          </p>
        </div>

        <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-center">
          {/* Left Side: Parent's Inputs */}
          <div className="md:col-span-5 bg-white dark:bg-neutral-card p-5 sm:p-6 rounded-2xl border border-sage-tint shadow-sm">
            <h3 className="text-xs sm:text-sm font-bold text-neutral-muted uppercase tracking-wider mb-4">Your Child</h3>
            <div className="space-y-3">
              <div className="flex justify-between items-center py-2 border-b border-neutral-light/50">
                <span className="text-xs sm:text-sm font-medium text-navy-deep">Age</span>
                <span className="text-xs sm:text-sm font-bold text-neutral-muted">24 months</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-neutral-light/50">
                <span className="text-xs sm:text-sm font-medium text-navy-deep">Nap schedule</span>
                <span className="text-xs sm:text-sm font-bold text-neutral-muted">1 nap</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-neutral-light/50">
                <span className="text-xs sm:text-sm font-medium text-navy-deep">Bedtime</span>
                <span className="text-xs sm:text-sm font-bold text-neutral-muted">8:45 PM</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-neutral-light/50">
                <span className="text-xs sm:text-sm font-medium text-navy-deep">Night wakings</span>
                <span className="text-xs sm:text-sm font-bold text-neutral-muted">3 times</span>
              </div>
              <div className="flex justify-between items-center py-2">
                <span className="text-xs sm:text-sm font-medium text-navy-deep">Sleep association</span>
                <span className="text-xs sm:text-sm font-bold text-neutral-muted">Rocking to sleep</span>
              </div>
            </div>
          </div>

          {/* Middle: Connection arrow */}
          <div className="md:col-span-2 flex flex-col items-center justify-center text-center my-2 md:my-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-amber-base text-navy-deep flex items-center justify-center shadow-md animate-pulse">
              <ArrowRight className="w-5 h-5 sm:w-6 sm:h-6 rotate-90 md:rotate-0" />
            </div>
            <span className="text-[10px] sm:text-xs font-bold text-navy-medium mt-2 hidden md:block">Real-time matching</span>
          </div>

          {/* Right Side: AI Customized Outputs */}
          <div className="md:col-span-5 bg-sage-tint/30 p-5 sm:p-6 rounded-2xl border border-sage-base/20 shadow-sm">
            <h3 className="text-xs sm:text-sm font-bold text-sage-base uppercase tracking-wider mb-4">AI Customized Plan</h3>
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="p-1 bg-sage-base text-white rounded-full mt-0.5"><CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /></div>
                <div>
                  <span className="text-xs sm:text-sm font-bold text-navy-deep block">Wake windows</span>
                  <p className="text-[11px] sm:text-xs text-neutral-muted">Re-balanced to match 24-month developmental milestones</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="p-1 bg-sage-base text-white rounded-full mt-0.5"><CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /></div>
                <div>
                  <span className="text-xs sm:text-sm font-bold text-navy-deep block">Nap timing</span>
                  <p className="text-[11px] sm:text-xs text-neutral-muted">Locked in to leverage natural sleep pressure</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="p-1 bg-sage-base text-white rounded-full mt-0.5"><CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /></div>
                <div>
                  <span className="text-xs sm:text-sm font-bold text-navy-deep block">Bedtime routine</span>
                  <p className="text-[11px] sm:text-xs text-neutral-muted">Calmer, tear-free wind-down routine list</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="p-1 bg-sage-base text-white rounded-full mt-0.5"><CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /></div>
                <div>
                  <span className="text-xs sm:text-sm font-bold text-navy-deep block">Resettling scripts</span>
                  <p className="text-[11px] sm:text-xs text-neutral-muted">Exact scripts to respond when rocking is skipped</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="p-1 bg-sage-base text-white rounded-full mt-0.5"><CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /></div>
                <div>
                  <span className="text-xs sm:text-sm font-bold text-navy-deep block">Tailored Schedule</span>
                  <p className="text-[11px] sm:text-xs text-neutral-muted">Minute-by-minute outline from morning wake to bedtime</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 1.5: Expectations */}
      <section className="bg-cream-base/50 py-10 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto rounded-3xl sm:rounded-[2.5rem] my-4 sm:my-8 shadow-sm border border-sage-tint">
        <div className="text-center mb-10 sm:mb-16">
          <h2 className="text-xl sm:text-3xl font-bold text-navy-deep font-playfair">
            Most parents see positive improvements in 3–7 nights.
          </h2>
          <p className="text-neutral-muted mt-3 text-xs sm:text-sm font-medium">Clear sleep progression over a few days of positive bedtime routines.</p>
          <p className="text-[10px] text-neutral-muted/75 mt-2 italic">*Based on general pediatric sleep guidelines. Individual results vary based on plan consistency and unique infant temperament.</p>
        </div>
        
        <div className="relative max-w-5xl mx-auto px-2 sm:px-0">
          {/* Horizontal Track line for desktop */}
          <div className="hidden md:block absolute top-8 left-[10%] right-[10%] h-1 bg-gradient-to-r from-amber-base/30 via-lavender-base/30 to-sage-base/30 -translate-y-1/2 rounded-full" />
          
          {/* Vertical Track line for mobile */}
          <div className="md:hidden absolute top-[10%] bottom-[10%] left-6 sm:left-8 w-1 bg-gradient-to-b from-amber-base/30 via-lavender-base/30 to-sage-base/30 -translate-x-1/2 rounded-full" />

          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 md:gap-6 relative z-10">
            {/* Step 1 */}
            <div className="flex flex-row md:flex-col items-center md:text-center group">
              <div className="w-12 h-12 sm:w-16 sm:h-16 shrink-0 rounded-full bg-neutral-card text-amber-base flex items-center justify-center md:mb-4 transition-transform group-hover:scale-110 shadow-sm border-2 border-amber-base/30 relative z-10">
                <XCircle className="w-5 h-5 sm:w-7 sm:h-7" />
              </div>
              <div className="ml-4 sm:ml-6 md:ml-0 flex flex-col items-start md:items-center text-left md:text-center">
                <span className="font-semibold text-navy-deep text-sm sm:text-base">Bedtime resistance</span>
                <span className="text-[10px] sm:text-sm text-neutral-muted mt-1 font-medium bg-neutral-card px-2.5 py-0.5 rounded-full shadow-sm border border-sage-tint md:mt-2">First to resolve</span>
              </div>
            </div>
            
            {/* Step 2 */}
            <div className="flex flex-row md:flex-col items-center md:text-center group">
              <div className="w-12 h-12 sm:w-16 sm:h-16 shrink-0 rounded-full bg-neutral-card text-navy-medium flex items-center justify-center md:mb-4 transition-transform group-hover:scale-110 shadow-sm border-2 border-navy-medium/20 relative z-10">
                <Moon className="w-5 h-5 sm:w-7 sm:h-7" />
              </div>
              <div className="ml-4 sm:ml-6 md:ml-0 flex flex-col items-start md:items-center text-left md:text-center">
                <span className="font-semibold text-navy-deep text-sm sm:text-base">Night waking</span>
                <span className="text-[10px] sm:text-sm text-neutral-muted mt-1 font-medium bg-neutral-card px-2.5 py-0.5 rounded-full shadow-sm border border-sage-tint md:mt-2">Nights 3–4</span>
              </div>
            </div>
            
            {/* Step 3 */}
            <div className="flex flex-row md:flex-col items-center md:text-center group">
              <div className="w-12 h-12 sm:w-16 sm:h-16 shrink-0 rounded-full bg-neutral-card text-amber-base flex items-center justify-center md:mb-4 transition-transform group-hover:scale-110 shadow-sm border-2 border-amber-base/20 relative z-10">
                <AlertCircle className="w-5 h-5 sm:w-7 sm:h-7" />
              </div>
              <div className="ml-4 sm:ml-6 md:ml-0 flex flex-col items-start md:items-center text-left md:text-center">
                <span className="font-semibold text-navy-deep text-sm sm:text-base">Nap refusal</span>
                <span className="text-[10px] sm:text-sm text-neutral-muted mt-1 font-medium bg-neutral-card px-2.5 py-0.5 rounded-full shadow-sm border border-sage-tint md:mt-2">Nights 5–6</span>
              </div>
            </div>

            {/* Step 4 */}
            <div className="flex flex-row md:flex-col items-center md:text-center group">
              <div className="w-12 h-12 sm:w-16 sm:h-16 shrink-0 rounded-full bg-neutral-card text-sage-base flex items-center justify-center md:mb-4 transition-transform group-hover:scale-110 shadow-sm border-2 border-sage-base/30 relative z-10">
                <Clock className="w-5 h-5 sm:w-7 sm:h-7" />
              </div>
              <div className="ml-4 sm:ml-6 md:ml-0 flex flex-col items-start md:items-center text-left md:text-center">
                <span className="font-semibold text-navy-deep text-sm sm:text-base">Early wakeups</span>
                <span className="text-[10px] sm:text-sm text-neutral-muted mt-1 font-medium bg-neutral-card px-2.5 py-0.5 rounded-full shadow-sm border border-sage-tint md:mt-2">Night 7+</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Is this for me? Self-Identification Section */}
      <section className="py-10 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto rounded-3xl sm:rounded-[2.5rem] bg-neutral-card/60 border border-sage-tint/40 my-4 sm:my-8 shadow-sm">
        <div className="text-center max-w-2xl mx-auto mb-8 sm:mb-12">
          <span className="text-xs font-bold tracking-widest text-lavender-base uppercase">Self-Identification Check</span>
          <h2 className="text-2xl sm:text-4xl font-bold text-navy-deep font-playfair mt-2">
            Is Lullaby & Nest right for your child?
          </h2>
          <p className="text-neutral-muted mt-3 text-xs sm:text-sm">
            If your family is experiencing one or more of these common parenting challenges, a structured routine can help. Tap your biggest struggle to begin with a tailored plan:
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 max-w-6xl mx-auto">
          {[
            {
              id: "resistance",
              title: "Bedtime Resistance",
              age: "12 - 48 months",
              problemText: "Bedtime battles, crying & resisting sleep for hours, requiring parental presence to settle down.",
              icon: AlertCircle,
              colorClass: "border-rust-base/20 hover:border-rust-base/80 bg-rust-base/5 text-rust-base"
            },
            {
              id: "wakings",
              title: "Frequent Night Wakings",
              age: "12 - 36 months",
              problemText: "Waking up 3+ times every night, needing to be rocked, held, nursed, or brought to co-sleep to settle back.",
              icon: Moon,
              colorClass: "border-navy-medium/20 hover:border-navy-medium/80 bg-navy-medium/5 text-navy-medium"
            },
            {
              id: "nap_refusal",
              title: "Nap Schedule Chaos",
              age: "12 - 24 months",
              problemText: "Fighting or skipping mid-day naps completely, leading to an overtired, fussy child by dinner time.",
              icon: Baby,
              colorClass: "border-amber-base/20 hover:border-amber-base/80 bg-amber-base/5 text-amber-base"
            },
            {
              id: "early_waking",
              title: "Early Morning Wakings",
              age: "12 - 48 months",
              problemText: "Starting the day wide awake at 4:30 AM or 5:00 AM, leading to fatigue and disrupted wake windows later.",
              icon: Clock,
              colorClass: "border-teal-base/20 hover:border-teal-base/80 bg-teal-base/5 text-teal-base"
            }
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => onStart(item.problemText)}
              className={`flex flex-col text-left p-6 rounded-2xl border-2 transition-all duration-300 hover:shadow-md hover:-translate-y-1 ${item.colorClass}`}
            >
              <div className="flex justify-between items-start w-full mb-4">
                <span className="text-xs font-bold uppercase tracking-wider bg-white dark:bg-neutral-card px-2 py-1 rounded border border-current">{item.age}</span>
                <item.icon className="w-5 h-5 shrink-0" />
              </div>
              <h3 className="font-bold text-lg text-navy-deep mb-2">{item.title}</h3>
              <p className="text-sm font-medium text-neutral-muted mb-6 flex-grow">"{item.problemText}"</p>
              <span className="text-xs font-bold text-navy-medium mt-auto flex items-center gap-1 group-hover:underline">
                Get Tailored Plan <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Section 2: Problem Agitation */}
      <motion.section 
        initial="hidden" 
        whileInView="visible" 
        viewport={{ once: true, margin: "-100px" }}
        variants={fadeInUp}
        className="py-12 sm:py-16 bg-neutral-card"
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-center mb-12 text-navy-deep">Does this sound familiar?</h2>
          <motion.div variants={staggerContainer} className="grid sm:grid-cols-2 gap-6">
            {[
              { icon: Clock, title: "The 3 AM Party", desc: "Wide awake in the middle of the night, demanding to play or be held for hours." },
              { icon: Moon, title: "Bedtime Battles", desc: "Screaming, crying, and fighting sleep every single night. It takes hours to get them down." },
              { icon: Baby, title: "Nap Refusal", desc: "Skipping naps entirely, leading to an overtired, cranky toddler by 4 PM." },
              { icon: AlertCircle, title: "Early Wake-ups", desc: "Starting the day at 4:30 AM or 5:00 AM, no matter what time they went to bed." }
            ].map((item, i) => (
              <motion.div variants={fadeInUp} key={i} className="p-6 rounded-2xl flex gap-4 bg-neutral-bg shadow-sm hover:shadow-md transition-shadow border border-sage-tint">
                <div className="shrink-0 mt-1">
                  <item.icon className="w-6 h-6 text-lavender-base" />
                </div>
                <div>
                  <h3 className="font-semibold text-lg mb-2 text-navy-medium">{item.title}</h3>
                  <p className="text-neutral-muted">"{item.desc}"</p>
                </div>
              </motion.div>
            ))}
          </motion.div>
          <motion.p variants={fadeInUp} className="text-center mt-10 text-lg italic opacity-80 text-neutral-muted max-w-3xl mx-auto">
            "I've tried everything, and I just feel like I'm failing as a parent." — We hear this every day. You're not failing. You just need the right plan.
          </motion.p>
        </div>
      </motion.section>

      {/* Section 3: Old Way vs New Way */}
      <motion.section 
        initial="hidden" 
        whileInView="visible" 
        viewport={{ once: true, margin: "-100px" }}
        variants={fadeInUp}
        className="py-12 sm:py-20 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8"
      >
        <h2 className="text-3xl font-bold text-center mb-8 sm:mb-12 text-navy-deep font-playfair">There's a better way to get your sleep back.</h2>
        <div className="grid md:grid-cols-2 gap-6 sm:gap-8">
          <div className="p-6 sm:p-8 rounded-3xl border border-sage-tint bg-neutral-card hover:border-rust-base/20 transition-colors">
            <div className="flex items-center gap-3 mb-6">
              <XCircle className="w-8 h-8 text-neutral-muted" />
              <h3 className="text-2xl font-semibold text-navy-medium">The Old Way <span className="text-xs block font-normal text-neutral-muted mt-1">(Stress, delay, and frustration)</span></h3>
            </div>
            <ul className="space-y-4 text-neutral-muted">
              <li className="flex items-start gap-3"><XCircle className="w-5 h-5 opacity-50 shrink-0 mt-0.5"/> <span>Pay $600+ for standard human sleep consultants</span></li>
              <li className="flex items-start gap-3"><XCircle className="w-5 h-5 opacity-50 shrink-0 mt-0.5"/> <span>Wait 2-3 weeks for a slot, surviving on zero sleep in the meantime</span></li>
              <li className="flex items-start gap-3"><XCircle className="w-5 h-5 opacity-50 shrink-0 mt-0.5"/> <span>Read dry, generic 300-page sleep theory books at 3 AM</span></li>
              <li className="flex items-start gap-3"><XCircle className="w-5 h-5 opacity-50 shrink-0 mt-0.5"/> <span>Exhausting trial-and-error stitching conflicting advice together</span></li>
            </ul>
          </div>
          <div className="p-8 rounded-3xl border-2 relative overflow-hidden border-sage-base bg-sage-tint shadow-sm hover:shadow-md transition-shadow">
            <div className="absolute top-0 right-0 bg-sage-base text-neutral-bg text-xs font-bold px-3 py-1 rounded-bl-lg">SUPPORTIVE ROUTINE</div>
            <div className="flex items-center gap-3 mb-6">
              <CheckCircle2 className="w-8 h-8 text-sage-base" />
              <h3 className="text-2xl font-semibold text-navy-deep">The Gentle Coach Way <span className="text-xs block font-normal text-navy-deep/80 mt-1">(Clarity, relief, and step-by-step)</span></h3>
            </div>
            <ul className="space-y-4 text-navy-deep">
              <li className="flex items-start gap-3"><CheckCircle2 className="w-5 h-5 text-sage-base shrink-0 mt-0.5"/> <span className="opacity-90 font-medium">Expert-level custom routine ready in minutes</span></li>
              <li className="flex items-start gap-3"><CheckCircle2 className="w-5 h-5 text-sage-base shrink-0 mt-0.5"/> <span className="opacity-90 font-medium">Clear, bite-sized daily sleep blocks (no heavy reading)</span></li>
              <li className="flex items-start gap-3"><CheckCircle2 className="w-5 h-5 text-sage-base shrink-0 mt-0.5"/> <span className="opacity-90 font-medium">Calm evenings guided by gentle resettling scripts</span></li>
              <li className="flex items-start gap-3"><CheckCircle2 className="w-5 h-5 text-sage-base shrink-0 mt-0.5"/> <span className="opacity-90 font-medium">Tailored specifically to your child's age, routine, and natural rhythms</span></li>
            </ul>
          </div>
        </div>
      </motion.section>

      {/* Section 4: How It Works */}
      <motion.section 
        initial="hidden" 
        whileInView="visible" 
        viewport={{ once: true, margin: "-100px" }}
        variants={fadeInUp}
        className="py-16 sm:py-24 bg-neutral-card border-y border-sage-tint"
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-navy-deep mb-4">How it works in 4 simple steps</h2>
            <p className="text-lg text-neutral-muted">From exhausted to rested in less time than it takes to brew a cup of coffee.</p>
          </div>
          
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8 relative">
            <div className="hidden lg:block absolute top-10 left-[12%] right-[12%] h-0.5 bg-sage-light z-0"></div>
            
            {[
              { step: "1", icon: Baby, title: "Tell us about them", desc: "Basic info like age and name (takes 30 seconds)." },
              { step: "2", icon: Clock, title: "Share the routine", desc: "When do they wake up, nap, and go to bed?" },
              { step: "3", icon: MessageCircle, title: "Describe the struggle", desc: "Tell us exactly what's going wrong right now." },
              { step: "4", icon: Zap, title: "Get your plan", desc: "Receive your personalized, actionable plan instantly." }
            ].map((item, i) => (
              <motion.div 
                variants={{
                  hidden: { opacity: 0, scale: 0.8 },
                  visible: { opacity: 1, scale: 1, transition: { delay: i * 0.1, duration: 0.5 } }
                }}
                key={i} 
                className="relative z-10 flex flex-col items-center text-center group"
              >
                <div className="w-20 h-20 rounded-full flex items-center justify-center mb-6 border-4 bg-neutral-bg border-sage-tint shadow-sm transition-transform duration-300 group-hover:scale-105 group-hover:border-sage-base">
                  <item.icon className="w-8 h-8 text-navy-medium transition-colors group-hover:text-sage-base" />
                </div>
                <div className="bg-sage-tint text-navy-deep text-xs font-bold px-3 py-1 rounded-full mb-3">
                  STEP {item.step}
                </div>
                <h3 className="text-xl font-semibold mb-2 text-navy-deep">{item.title}</h3>
                <p className="text-sm text-neutral-muted leading-relaxed">{item.desc}</p>
              </motion.div>
            ))}
          </div>
          <motion.div variants={fadeInUp} className="mt-16 text-center">
            <button onClick={() => onStart()} className="w-full sm:w-auto inline-flex items-center justify-center px-8 py-4 text-lg font-bold text-navy-deep bg-amber-base rounded-full hover:bg-amber-base/90 transition-all shadow-md hover:shadow-lg transform hover:-translate-y-1">
              Start Step 1 Now
            </button>
          </motion.div>
        </div>
      </motion.section>

      {/* Section 5: Social Proof */}
      <motion.section 
        initial="hidden" 
        whileInView="visible" 
        viewport={{ once: true, margin: "-100px" }}
        variants={staggerContainer}
        className="py-12 sm:py-20 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8"
      >
        <motion.div variants={fadeInUp}>
          <h2 className="text-3xl font-bold text-center mb-4 text-navy-deep">
            What parents are saying
          </h2>
          <p className="text-center text-neutral-muted mb-10 sm:mb-16 max-w-xl mx-auto">
            Early access families who tested the plan before launch.
          </p>
        </motion.div>

        <div className="grid md:grid-cols-3 gap-6">
          {[
            {
              quote: "His 18-month sleep regression combined with daycare mornings had us completely defeated. The root cause analysis section alone helped us fix his over-tiredness on day one — no book ever explained wake windows this clearly.",
              name: "Sara K.",
              child: "Mom of Leo, 18m",
              avatar: "SK"
            },
            {
              quote: "Bedtime felt like total nap schedule chaos, and she refused to go down without nursing for an hour. The gentle bedtime script felt awkward at first, but by night 4, Lily was sleepily drifting off on her own before I even finished.",
              name: "Jessica M.",
              child: "Mom of Lily, 2yo",
              avatar: "JM"
            },
            {
              quote: "I was highly skeptical of an online sleep routine. What convinced me was how it instantly accounted for his specific wake windows and bedtime resistance without proposing extreme, rigid crying methods.",
              name: "David P.",
              child: "Dad of Chloe, 14m",
              avatar: "DP"
            }
          ].map((testimonial, i) => (
            <motion.div variants={fadeInUp} key={i} className="p-6 rounded-2xl bg-neutral-card border border-sage-tint flex flex-col justify-between hover:shadow-md transition-shadow">
              <div>
                <div className="flex gap-1 mb-4">
                  {[...Array(5)].map((_, j) => (
                    <Star key={j} className="w-4 h-4 fill-amber-base text-amber-base" />
                  ))}
                </div>
                <p className="italic mb-6 opacity-90 text-neutral-text leading-relaxed font-medium">
                  "{testimonial.quote}"
                </p>
              </div>
              <div className="border-t pt-4 border-sage-light/30 flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-sage-tint text-navy-deep flex items-center justify-center font-bold text-sm">
                  {testimonial.avatar}
                </div>
                <div>
                  <p className="font-semibold text-navy-medium text-sm">{testimonial.name}</p>
                  <p className="text-xs text-neutral-muted mt-0.5">{testimonial.child}</p>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </motion.section>

      {/* Section 6: Plan Preview & Simple Pricing */}
      <motion.section 
        initial="hidden" 
        whileInView="visible" 
        viewport={{ once: true, margin: "-100px" }}
        variants={fadeInUp}
        className="py-12 sm:py-20 bg-neutral-card"
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <span className="text-xs font-bold tracking-widest text-sage-base uppercase">Transparent Value</span>
          <h2 className="text-3xl sm:text-4xl font-bold mb-4 sm:mb-6 text-navy-deep font-playfair">Simple pricing</h2>
          <p className="text-base sm:text-lg mb-8 sm:mb-12 max-w-2xl mx-auto text-neutral-muted">
            Start with our free personalized assessment to uncover sleep blocks, then unlock your complete step-by-step routine when you are ready.
          </p>
          
          <div className="grid md:grid-cols-2 gap-6 sm:gap-8 max-w-4xl mx-auto text-left items-stretch">
            {/* Left Card: Free Sleep Assessment */}
            <div className="p-6 sm:p-8 rounded-3xl border border-sage-tint bg-neutral-bg shadow-sm flex flex-col justify-between">
              <div>
                <div className="inline-block px-3 py-1 bg-sage-tint text-sage-base rounded-full text-xs font-extrabold mb-4 uppercase tracking-wider">100% FREE</div>
                <h3 className="text-2xl font-bold mb-4 text-navy-medium">Free Sleep Assessment</h3>
                
                <ul className="space-y-3.5 mb-8 text-sm text-neutral-muted">
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-sage-base shrink-0 mt-0.5" aria-hidden="true" />
                    <span><strong className="text-navy-deep">Sleep Score</strong> — instant assessment of your child's sleep quality (0-100)</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-sage-base shrink-0 mt-0.5" aria-hidden="true" />
                    <span><strong className="text-navy-deep">Root cause insight</strong> — identify your specific sleep association blocks</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-sage-base shrink-0 mt-0.5" aria-hidden="true" />
                    <span><strong className="text-navy-deep">Quick recommendations</strong> — actionable, high-level next steps</span>
                  </li>
                </ul>
              </div>

              <div>
                <div className="border-t border-sage-light/30 pt-6 mb-6">
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-extrabold text-navy-deep">Free</span>
                    <span className="text-neutral-muted text-xs font-semibold">/ no card required</span>
                  </div>
                </div>
                <button 
                  onClick={() => onStart()} 
                  className="w-full py-3 px-4 bg-neutral-card border-2 border-sage-base text-navy-deep font-extrabold rounded-full shadow-sm hover:bg-sage-tint/40 transition-colors text-center text-sm"
                >
                  Start Free Assessment
                </button>
              </div>
            </div>
 
            {/* Right Card: Complete Sleep Plan */}
            <div className="p-6 sm:p-8 rounded-3xl border-2 relative border-lavender-base bg-neutral-bg shadow-lg flex flex-col justify-between transform md:-translate-y-2">
              <div className="absolute top-0 right-6 translate-y-[-50%] bg-amber-base text-navy-deep text-[10px] font-extrabold px-3 py-1 rounded-full shadow-sm tracking-wider uppercase">
                Most Popular
              </div>
              
              <div>
                <div className="inline-block px-3 py-1 bg-lavender-light/30 text-lavender-base rounded-full text-xs font-extrabold mb-4 uppercase tracking-wider">COMPLETE PLAN</div>
                <h3 className="text-2xl font-bold mb-4 text-navy-deep">Complete Sleep Plan</h3>
                
                <ul className="space-y-3.5 mb-8 text-sm text-neutral-text">
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-lavender-base shrink-0 mt-0.5" aria-hidden="true" />
                    <span><strong className="text-navy-deep">7-day personalized schedule</strong> — customized wake windows, nap timings & bedtime locks</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-lavender-base shrink-0 mt-0.5" aria-hidden="true" />
                    <span><strong className="text-navy-deep font-bold">Bedtime scripts</strong> — gentle, exact phrases to respond when rocking or nursing is skipped</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-lavender-base shrink-0 mt-0.5" aria-hidden="true" />
                    <span><strong className="text-navy-deep font-bold">Troubleshooting guide</strong> — simple scripts and what-ifs for regressions and illness</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-lavender-base shrink-0 mt-0.5" aria-hidden="true" />
                    <span><strong className="text-navy-deep font-bold">Parent dashboard</strong> — track progress, customize settings & update records anytime</span>
                  </li>
                </ul>
              </div>

              <div>
                <div className="border-t border-sage-light/30 pt-6 mb-6">
                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl sm:text-4xl font-extrabold text-navy-deep">$37</span>
                    <span className="text-neutral-muted text-xs font-semibold bg-neutral-light/50 px-2.5 py-1 rounded-full">one-time payment</span>
                  </div>
                  <span className="text-xs font-bold text-sage-base block mt-2">No subscription. Never recurring.</span>
                </div>
                <button 
                  onClick={() => onStart()} 
                  className="w-full py-3 px-4 bg-amber-base hover:bg-amber-base/90 text-navy-deep font-extrabold rounded-full shadow-md hover:shadow-lg transition-transform text-center text-sm"
                >
                  Unlock Your Complete Plan
                </button>
              </div>
            </div>
          </div>
          <p className="text-[10px] text-neutral-muted/70 mt-12 italic max-w-xl mx-auto">
            *Results vary from family to family. Sleep coaching is an educational tool and does not replace medical advice.
          </p>
        </div>
      </motion.section>

      {/* Section 7: FAQ */}
      <motion.section 
        initial="hidden" 
        whileInView="visible" 
        viewport={{ once: true, margin: "-100px" }}
        variants={fadeInUp}
        className="py-12 sm:py-20 max-w-3xl mx-auto px-4 sm:px-6 lg:px-8"
      >
        <h2 className="text-3xl font-bold text-center mb-8 sm:mb-12 text-navy-deep">Frequently Asked Questions</h2>
        <div className="space-y-4">
          {faqs.map((faq, i) => (
            <div key={i} className="border rounded-2xl overflow-hidden border-sage-tint bg-neutral-card hover:border-sage-base/50 transition-colors">
              <button 
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
                className="w-full px-6 py-4 flex items-center justify-between font-semibold focus:outline-none text-navy-medium group"
              >
                <span className="text-left group-hover:text-navy-deep transition-colors">{faq.q}</span>
                {openFaq === i ? <ChevronUp className="w-5 h-5 text-sage-base shrink-0" /> : <ChevronDown className="w-5 h-5 opacity-50 shrink-0 text-neutral-muted group-hover:opacity-100 transition-opacity" />}
              </button>
              {openFaq === i && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="px-6 pb-4 text-sm text-neutral-muted leading-relaxed"
                >
                  {faq.a}
                </motion.div>
              )}
            </div>
          ))}
        </div>
      </motion.section>

      {/* Section 8: Final CTA */}
      <section className="py-16 sm:py-24 text-center px-4 sm:px-6 lg:px-8 relative overflow-hidden bg-sage-tint/30">
        <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none opacity-40">
           <div className="absolute top-[-20%] right-[-10%] w-[500px] h-[500px] bg-amber-base/10 rounded-full blur-[100px]" />
           <div className="absolute bottom-[-20%] left-[-10%] w-[500px] h-[500px] bg-sage-base/10 rounded-full blur-[100px]" />
        </div>
        
        <motion.div 
          initial="hidden" 
          whileInView="visible" 
          viewport={{ once: true }}
          variants={fadeInUp}
          className="relative z-10 max-w-3xl mx-auto"
        >
          <h2 className="text-3xl sm:text-4xl font-bold mb-4 sm:mb-6 text-navy-deep font-playfair">Ready for a full night's sleep?</h2>
          <div className="inline-flex items-center gap-2 bg-amber-base/20 border border-amber-base/40 text-navy-deep text-sm font-semibold px-4 py-2 rounded-full mb-6">
            <span className="w-2 h-2 rounded-full bg-amber-base animate-pulse inline-block" />
            Early access — limited beta spots remaining
          </div>
          <p className="text-lg sm:text-xl mb-8 sm:mb-10 text-neutral-muted">
            Be among the first families to get a personalized, gentler sleep routine – at the lowest price we'll ever offer.
          </p>
          <button onClick={() => onStart()} className="w-full sm:w-auto inline-flex items-center justify-center px-10 py-5 text-xl font-bold text-navy-deep bg-amber-base rounded-full hover:bg-amber-base/90 transition-all shadow-md transform hover:-translate-y-1 hover:scale-105 mb-8">
            Get Your Child's Personalized Sleep Plan (Free Assessment)
            <ArrowRight className="ml-2 w-5 h-5" />
          </button>
          <div className="flex flex-col items-center gap-3 text-sm text-neutral-muted">
            <span className="flex items-center text-left font-medium"><ShieldCheck className="w-5 h-5 sm:w-4 sm:h-4 mr-2 text-sage-base shrink-0"/> 14 days peace-of-mind guarantee or your money back</span>
            <span className="flex items-center text-left font-medium"><MessageCircle className="w-5 h-5 sm:w-4 sm:h-4 mr-2 text-lavender-base shrink-0"/> Bonus: Get 3 bedtime scripts when you verify your email</span>
          </div>
        </motion.div>
      </section>
 
      {/* Mobile Sticky Bottom CTA */}
      <div className="fixed bottom-0 left-0 right-0 p-4 sm:hidden z-50 border-t bg-neutral-bg/95 border-sage-tint backdrop-blur-sm">
        <button 
          onClick={() => onStart()} 
          className="w-full inline-flex items-center justify-center px-6 py-4 text-base font-bold text-navy-deep bg-amber-base rounded-full hover:bg-amber-base/90 shadow-md"
        >
          Get Free Sleep Plan
        </button>
      </div>

      <footer className="py-10 text-center text-xs text-neutral-muted border-t border-sage-tint/40 pb-28 sm:pb-10 bg-neutral-card/40">
        <div className="max-w-4xl mx-auto px-4 space-y-4">
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-semibold text-navy-deep">
            <Link to="/support" className="hover:underline hover:text-navy-medium">Customer Support</Link>
            <span>•</span>
            <Link to="/terms-of-service" className="hover:underline hover:text-navy-medium">Terms of Service</Link>
            <span>•</span>
            <Link to="/privacy-policy" className="hover:underline hover:text-navy-medium">Privacy Policy</Link>
            <span>•</span>
            <Link to="/cancellation" className="hover:underline hover:text-navy-medium">Cancellation & Refund Policy</Link>
          </div>
          <p className="text-[11px] text-neutral-muted">
            Lullaby & Nest Digital Services Private Limited • Flat 402, Sunshine Heights, Outer Ring Road, Marathahalli, Bengaluru, Karnataka – 560037, India • Phone: +91 80 4568 9210
          </p>
          <p className="text-[10px] text-neutral-muted/80">
            © {new Date().getFullYear()} Lullaby & Nest. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
