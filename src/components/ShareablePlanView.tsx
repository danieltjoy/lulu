import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Clock, Loader2, Moon, Baby } from 'lucide-react';
import { handleFirestoreError, OperationType } from '../utils/firebaseError';
import { parseSleepReport } from '../utils/sleepValidation';
import { containsUnsafeSleepAdvice } from '../utils/adaptiveSafety';

export default function ShareablePlanView() {
  const { id } = useParams<{ id: string }>();
  const [content, setContent] = useState<string | null>(null);
  const [toddlerName, setToddlerName] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (toddlerName) {
      document.title = `${toddlerName}'s Personalized Sleep Plan | Lullaby & Nest`;
    } else {
      document.title = "Personalized Sleep Plan | Lullaby & Nest";
    }
  }, [toddlerName]);

  useEffect(() => {
    async function fetchPlan() {
      if (!id || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
        setError('This sleep plan link is invalid.');
        setLoading(false);
        return;
      }
      try {
        const planRef = doc(db, 'plans', id);
        const planSnap = await getDoc(planRef);
        
        if (planSnap.exists()) {
          const data = planSnap.data();
          const raw = data.content || '';
          const parsed = parseSleepReport(raw, true);
          const combined = parsed.hasPremiumSplit
            ? `${parsed.freeSection.trim()}\n\n${parsed.premiumSection.trim()}`
            : raw;

          if (containsUnsafeSleepAdvice(combined)) {
            setError('This saved sleep plan did not pass our updated pediatric safety check and has been withheld. Please generate a fresh sleep plan instead.');
            return;
          }

          setContent(combined);
          setToddlerName(data.toddlerName || 'Toddler');
        } else {
          setError('This sleep plan could not be found or may have expired.');
        }
      } catch (err: any) {
        try {
          handleFirestoreError(err, OperationType.GET, `plans/${id}`);
        } catch {
          setError('Failed to load the sleep plan. Please check your connection and try again.');
        }
      } finally {
        setLoading(false);
      }
    }
    
    fetchPlan();
  }, [id]);

  const MarkdownComponents = {
    input: ({ node, ...props }: any) => {
      if (props.type === 'checkbox') {
        return (
          <input
            type="checkbox"
            className="w-5 h-5 mt-1 text-sage-base rounded border-sage-light focus:ring-sage-base cursor-pointer"
            defaultChecked={props.checked}
            disabled={true}
          />
        );
      }
      return <input {...props} />;
    },
    li: ({ node, ...props }: any) => {
      if (props.className && props.className.includes('task-list-item')) {
        return <li className="flex items-start gap-3 my-2 list-none" {...props} />;
      }
      return <li {...props} />;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen font-sans bg-neutral-bg flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-sage-base" />
      </div>
    );
  }

  if (error || !content) {
    return (
      <div className="min-h-screen font-sans bg-neutral-bg flex flex-col items-center justify-center p-4">
        <Moon className="w-16 h-16 text-sage-base mb-6" />
        <h2 className="text-2xl font-bold text-navy-deep text-center mb-2">Oops! The stars aren't aligned.</h2>
        <p className="text-neutral-muted text-center max-w-sm mb-8">{error || 'Could not find the requested plan.'}</p>
        <Link to="/" className="bg-navy-deep text-white px-6 py-3 rounded-full font-medium hover:bg-navy-medium transition-colors">
          Create a New Plan
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen font-sans bg-neutral-bg text-neutral-text pb-24">
      <header className="border-b sticky top-0 z-20 shadow-sm bg-neutral-card border-sage-tint">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <Moon className="w-6 h-6 text-navy-medium" />
            <h1 className="text-xl font-semibold tracking-tight text-navy-deep">Lullaby & Nest ✨</h1>
          </Link>
          <div className="flex items-center gap-2 text-sm font-medium text-navy-medium bg-sage-tint px-3 py-1.5 rounded-full">
            <Baby className="w-4 h-4" />
            {toddlerName}'s Plan
          </div>
        </div>
      </header>
      
      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="bg-neutral-card rounded-3xl shadow-sm border border-sage-tint overflow-hidden">
          <div className="bg-sage-tint px-8 py-6 border-b border-sage-light/50 flex items-center justify-between">
             <h2 className="text-xl font-semibold flex items-center gap-2 text-navy-deep">
                <Clock className="w-6 h-6 text-sage-base" />
                Custom Sleep Plan for {toddlerName}
             </h2>
          </div>
          <div className="p-8 sm:p-10 markdown-body">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MarkdownComponents}>
              {content}
            </ReactMarkdown>
          </div>
        </div>
      </main>

      <footer className="py-8 text-center text-xs text-neutral-muted border-t border-sage-tint/30 mt-12">
        <p>Generated by Lullaby & Nest ✨</p>
        <Link to="/" className="text-navy-medium underline mt-2 inline-block">Get your own custom sleep plan</Link>
      </footer>
    </div>
  );
}
